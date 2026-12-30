/*
 * The HTTP client behind an angular-capacitor-workspace's generated API client.
 *
 * `angular-capacitor-workspace codegen` generates a typed service per tag of an
 * app's OpenAPI document, and every one of them sends its requests through the
 * function `createApiClient` returns: under the app's base URL, with a time
 * limit and safe retries, failing with an `ApiError`. Codegen writes the call
 * too, so an app imports the generated services, and `ApiError` from here.
 */

export { createApiClient } from './client';
export type { ApiClient, ApiRequest, ApiSettings } from './client';
export { ApiError } from './errors';
export type { ApiErrorCode } from './errors';
