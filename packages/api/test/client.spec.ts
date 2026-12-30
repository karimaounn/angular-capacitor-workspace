import {
  HttpClient,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptors,
  type HttpInterceptorFn,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, createApiClient, type ApiRequest, type ApiSettings } from '../src/public-api';

const GET: ApiRequest = { url: '/widgets', method: 'GET' };
const POST: ApiRequest = { url: '/widgets', method: 'POST', data: { name: 'a' } };

let backend: HttpTestingController;

function configure(...interceptors: HttpInterceptorFn[]): void {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideHttpClient(withInterceptors(interceptors)), provideHttpClientTesting()],
  });
  backend = TestBed.inject(HttpTestingController);
}

beforeEach(() => {
  vi.useFakeTimers();
  configure();
});

afterEach(() => {
  backend.verify();
  vi.useRealTimers();
});

/** Sends `request`, and records what comes back. */
function send(request: ApiRequest, settings: Partial<ApiSettings> = {}) {
  const seen: { value?: unknown; error?: unknown } = {};
  createApiClient({ baseUrl: '/api', ...settings })(request, TestBed.inject(HttpClient)).subscribe({
    next: (value) => (seen.value = value),
    error: (error: unknown) => (seen.error = error),
  });
  return seen;
}

function fail(status: number, body: unknown = null): void {
  const request = backend.expectOne('/api/widgets');
  if (status === 0) {
    request.error(new ProgressEvent('error'));
  } else {
    request.flush(body as object, { status, statusText: 'Failed' });
  }
}

describe('a request', () => {
  it('goes to the base URL, with what the service passed', () => {
    const seen = send(
      { ...GET, params: { status: 'active', tag: ['a', 'b'] }, headers: { 'X-Trace': '1' } },
      { baseUrl: 'https://api.example.com/v1/' },
    );
    const request = backend.expectOne(({ url }) => url === 'https://api.example.com/v1/widgets');
    expect(request.request.params.toString()).toBe('status=active&tag=a&tag=b');
    expect(request.request.headers.get('X-Trace')).toBe('1');
    request.flush([{ id: '1' }]);
    expect(seen.value).toEqual([{ id: '1' }]);
  });

  it('has its base URL before any interceptor sees it', () => {
    // Sign-in's sends the token to requests under the base URL and to no others.
    const urls: string[] = [];
    configure((request, next) => {
      urls.push(request.url);
      return next(request);
    });
    send(POST);
    const request = backend.expectOne('/api/widgets');
    expect(request.request.body).toEqual({ name: 'a' });
    request.flush({});
    expect(urls).toEqual(['/api/widgets']);
  });
});

describe('a failure', () => {
  it.each([
    [400, 'Invalid'],
    [401, 'Unauthorized'],
    [403, 'Forbidden'],
    [404, 'NotFound'],
    [409, 'Conflict'],
    [418, 'Unknown'],
    [422, 'Invalid'],
    [429, 'TooManyRequests'],
    [500, 'Server'],
  ])('%i is an ApiError with the code %s', (status, code) => {
    const seen = send(GET);
    fail(status);
    expect(seen.error).toBeInstanceOf(ApiError);
    expect(seen.error).toMatchObject({ code, status });
  });

  it('is still an HttpErrorResponse, so code written for one goes on working', () => {
    const seen = send(POST);
    fail(422, { title: 'Bad widget', detail: 'A name is required.' });
    expect(seen.error).toBeInstanceOf(HttpErrorResponse);
    const error = seen.error as ApiError;
    expect(error.error).toEqual({ title: 'Bad widget', detail: 'A name is required.' });
    expect(error.url).toBe('/api/widgets');
    expect(error.message).toContain('/api/widgets: 422');
    expect(error.detail).toBe('A name is required.');
  });

  it('has no detail when the API gave none', () => {
    const seen = send(POST);
    fail(400, 'nope');
    expect((seen.error as ApiError).detail).toBeUndefined();
  });

  it('that the app threw itself is passed on as it is', () => {
    const own = new Error('from an interceptor');
    configure(() => {
      throw own;
    });
    expect(send(GET).error).toBe(own);
  });
});

describe('retries', () => {
  it.each([0, 502, 503, 504])('a read again after %i, waiting longer each time', (status) => {
    const seen = send(GET);
    fail(status);
    vi.advanceTimersByTime(499);
    backend.expectNone('/api/widgets');
    vi.advanceTimersByTime(1);
    fail(status);
    vi.advanceTimersByTime(1000);
    backend.expectOne('/api/widgets').flush(['ok']);
    expect(seen).toEqual({ value: ['ok'] });
  });

  it('gives up after two, with the last failure', () => {
    const seen = send(GET);
    fail(0);
    vi.advanceTimersByTime(500);
    fail(0);
    vi.advanceTimersByTime(1000);
    fail(503);
    vi.advanceTimersByTime(60_000);
    expect(seen.error).toMatchObject({ code: 'Server', status: 503 });
  });

  it('never sends a request that changes something twice', () => {
    const seen = send(POST);
    fail(0);
    vi.advanceTimersByTime(60_000);
    expect(seen.error).toMatchObject({ code: 'Network' });
  });

  it('are not for failures that would only repeat, or when turned off', () => {
    const refused = send(GET);
    fail(404);
    const off = send(GET, { retries: 0 });
    fail(503);
    vi.advanceTimersByTime(60_000);
    expect(refused.error).toMatchObject({ code: 'NotFound' });
    expect(off.error).toMatchObject({ code: 'Server' });
  });
});

describe('the time limit', () => {
  it('ends the request, once, with a Timeout', () => {
    const seen = send(GET, { timeout: 1000 });
    const request = backend.expectOne('/api/widgets');
    vi.advanceTimersByTime(999);
    expect(seen.error).toBeUndefined();
    vi.advanceTimersByTime(1);
    expect(request.cancelled).toBe(true);
    expect(seen.error).toBeInstanceOf(ApiError);
    expect(seen.error).toMatchObject({ code: 'Timeout', url: '/api/widgets' });
    expect((seen.error as ApiError).message).toContain('within 1000 ms');
    vi.advanceTimersByTime(60_000);
  });

  it.each<[string, ApiRequest, Partial<ApiSettings>]>([
    ['an upload', { ...POST, data: new FormData() }, {}],
    ['a download', { ...GET, responseType: 'blob' }, {}],
    ['a client told to wait for ever', GET, { timeout: 0 }],
  ])('does not apply to %s', (_, request, settings) => {
    const seen = send(request, settings);
    vi.advanceTimersByTime(3_600_000);
    expect(seen.error).toBeUndefined();
    expect(backend.expectOne('/api/widgets').cancelled).toBe(false);
  });
});
