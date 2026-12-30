/*
 * Copied into the `full` row's app by the `codegen` check, so the client orval
 * generates is compiled and run against the package it sends its requests
 * through. Only a generated workspace has both.
 */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiError } from '@angular-capacitor-workspace/api';

import { WidgetsService } from './generated/widgets/widgets.service';
import type { Widget } from './generated/model';

describe('the generated API client', () => {
  function setup() {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    return {
      widgets: TestBed.inject(WidgetsService),
      backend: TestBed.inject(HttpTestingController),
    };
  }

  it("sends a typed request to the app's API", () => {
    const { widgets, backend } = setup();
    let found: Widget[] | undefined;
    widgets.listWidgets({ status: 'active', limit: 5 }).subscribe((value) => (found = value));
    const answer: Widget[] = [
      { id: '1', name: 'One', status: 'active', createdAt: '2026-01-01T00:00:00Z' },
    ];
    backend.expectOne('/api/widgets?status=active&limit=5').flush(answer);
    expect(found).toEqual(answer);
  });

  it('fails with an ApiError that says what the API said', () => {
    const { widgets, backend } = setup();
    let failure: unknown;
    widgets.createWidget({ name: '' }).subscribe({ error: (error) => (failure = error) });
    backend
      .expectOne('/api/widgets')
      .flush(
        { title: 'Invalid', status: 422, detail: 'A name is required.' },
        { status: 422, statusText: 'Unprocessable Content' },
      );
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({ code: 'Invalid', detail: 'A name is required.' });
  });
});
