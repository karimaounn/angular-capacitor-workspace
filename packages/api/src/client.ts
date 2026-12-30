import {
  HttpErrorResponse,
  type HttpClient,
  type HttpContext,
  type HttpHeaders,
} from '@angular/common/http';
import { TimeoutError, catchError, retry, throwError, timeout, timer, type Observable } from 'rxjs';

import { fromResponse, timedOut } from './errors';

/**
 * An app's API settings: the `api` group of its `environment`.
 *
 * Only `baseUrl` is required, and the generator adds it. The rest have
 * defaults that suit most apps, and go beside it when they do not.
 */
export interface ApiSettings {
  /** Where the API is: `/api` behind a reverse proxy, or `https://api.example.com/v1`. */
  readonly baseUrl: string;

  /**
   * How long to wait for a response, in milliseconds, before failing as
   * `Timeout`. Defaults to 60 000; `0` waits for ever. Uploads of files and
   * downloads of binary data have no limit, since how long one takes says
   * nothing about whether it is stuck.
   */
  readonly timeout?: number;

  /**
   * How many times to try a read again when nothing came back, or a gateway
   * said the API was unavailable. Defaults to 2; `0` never retries. A request
   * that changes something is never sent twice, whatever this is.
   */
  readonly retries?: number;
}

/** A request as orval's generated Angular services describe it. */
export interface ApiRequest {
  readonly url: string;
  readonly method: string;
  readonly params?: Record<
    string,
    string | number | boolean | readonly (string | number | boolean)[]
  >;
  readonly headers?: HttpHeaders | Record<string, string | string[]>;
  readonly data?: unknown;
  readonly responseType?: 'json' | 'text' | 'blob' | 'arraybuffer';
  readonly context?: HttpContext;
  readonly withCredentials?: boolean;
}

/**
 * Sends one request. The generated service passes its own `HttpClient`, so the
 * app's interceptors apply, sign-in's among them.
 */
export type ApiClient = <T>(request: ApiRequest, http: HttpClient) => Observable<T>;

const DEFAULT_TIMEOUT = 60_000;
const DEFAULT_RETRIES = 2;
const FIRST_RETRY_AFTER = 500;

/** Methods that change nothing, so sending one twice does no harm. */
const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Nothing came back, or a gateway answered for an API that was not there. */
const TRANSIENT = new Set([0, 502, 503, 504]);

/**
 * The function every generated service sends its requests through.
 *
 * The base URL is on the request before any interceptor sees it, so an
 * interceptor that decides by URL — sign-in's, which sends the token only to
 * the API — decides the same wherever it is in the list.
 *
 * Settings rather than something injected, because orval calls this from a
 * service's method, which is not an injection context.
 */
export function createApiClient(settings: ApiSettings): ApiClient {
  const baseUrl = settings.baseUrl.replace(/\/+$/, '');
  const limit = settings.timeout ?? DEFAULT_TIMEOUT;
  const retries = settings.retries ?? DEFAULT_RETRIES;

  return <T>(request: ApiRequest, http: HttpClient): Observable<T> => {
    const url = `${baseUrl}${request.url}`;
    let response = http.request<T>(request.method, url, {
      body: request.data,
      params: request.params,
      headers: request.headers,
      // HttpClient's overloads narrow the return type on the literal; the
      // generated service states the type of whatever it asks for.
      responseType: (request.responseType ?? 'json') as 'json',
      context: request.context,
      withCredentials: request.withCredentials,
    });

    if (limit > 0 && !transfersFile(request)) {
      response = response.pipe(timeout({ first: limit }));
    }
    if (retries > 0 && READS.has(request.method.toUpperCase())) {
      response = response.pipe(
        retry({
          count: retries,
          delay: (error: unknown, attempt: number) =>
            isTransient(error)
              ? timer(FIRST_RETRY_AFTER * 2 ** (attempt - 1))
              : throwError(() => error),
        }),
      );
    }

    return response.pipe(
      catchError((error: unknown) =>
        throwError(() => {
          if (error instanceof TimeoutError) {
            return timedOut(url, limit);
          }
          // Anything else was thrown by the app — an interceptor, say — and
          // calling it an API failure would hide where it came from.
          return error instanceof HttpErrorResponse ? fromResponse(error) : error;
        }),
      ),
    );
  };
}

function isTransient(error: unknown): boolean {
  return error instanceof HttpErrorResponse && TRANSIENT.has(error.status);
}

function transfersFile({ data, responseType }: ApiRequest): boolean {
  return (
    responseType === 'blob' ||
    responseType === 'arraybuffer' ||
    data instanceof Blob ||
    data instanceof FormData
  );
}
