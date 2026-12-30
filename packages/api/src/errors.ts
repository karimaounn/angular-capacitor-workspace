import { HttpErrorResponse } from '@angular/common/http';

/**
 * What went wrong with a request, as far as an app reacts to it differently.
 *
 * The status is still there for the rest; these are the cases a screen
 * branches on.
 */
export type ApiErrorCode =
  /** Nothing came back: offline, DNS, or a browser refusing a cross-origin response. */
  | 'Network'
  /** The API took longer than the time limit. */
  | 'Timeout'
  /** 400 or 422: the request was not valid. `detail` may say why. */
  | 'Invalid'
  /** 401: signed out, or the session has expired. */
  | 'Unauthorized'
  /** 403: signed in, and not allowed. */
  | 'Forbidden'
  /** 404 or 410. */
  | 'NotFound'
  /** 409 or 412: someone else changed it first, or it exists already. */
  | 'Conflict'
  /** 429. */
  | 'TooManyRequests'
  /** 5xx. */
  | 'Server'
  | 'Unknown';

/**
 * A failed API request.
 *
 * An `HttpErrorResponse`, so code that reads `status` or the body in `error`,
 * or tests `instanceof HttpErrorResponse`, goes on working, with what every
 * app ends up deriving from one: a `code` to branch on, and the API's own
 * explanation when it sent one.
 */
export class ApiError extends HttpErrorResponse {
  readonly code: ApiErrorCode;

  /**
   * What the API said was wrong: `detail`, `title` or `message` of a JSON
   * body, in that order, which covers RFC 9457 problem details. `undefined`
   * when it said nothing. In the API's words, so not always fit for a user.
   */
  readonly detail: string | undefined;

  override readonly message: string;

  constructor(code: ApiErrorCode, failure: HttpErrorResponse, message = failure.message) {
    super({
      error: failure.error,
      headers: failure.headers,
      status: failure.status,
      statusText: failure.statusText,
      url: failure.url ?? undefined,
    });
    this.code = code;
    this.detail = detailOf(failure.error);
    this.message = message;
  }
}

/** The `ApiError` for a response, or for the lack of one. */
export function fromResponse(failure: HttpErrorResponse): ApiError {
  return failure instanceof ApiError ? failure : new ApiError(codeFor(failure.status), failure);
}

/** The `ApiError` for a request the time limit ended. */
export function timedOut(url: string, limit: number): ApiError {
  return new ApiError(
    'Timeout',
    new HttpErrorResponse({ status: 0, statusText: 'Timeout', url }),
    `No response from ${url} within ${limit} ms.`,
  );
}

function codeFor(status: number): ApiErrorCode {
  switch (status) {
    case 0:
      return 'Network';
    case 400:
    case 422:
      return 'Invalid';
    case 401:
      return 'Unauthorized';
    case 403:
      return 'Forbidden';
    case 404:
    case 410:
      return 'NotFound';
    case 409:
    case 412:
      return 'Conflict';
    case 408:
      return 'Timeout';
    case 429:
      return 'TooManyRequests';
    default:
      return status >= 500 ? 'Server' : 'Unknown';
  }
}

function detailOf(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) {
    return undefined;
  }
  const { detail, title, message } = body as Record<string, unknown>;
  return [detail, title, message].find(
    (text): text is string => typeof text === 'string' && text !== '',
  );
}
