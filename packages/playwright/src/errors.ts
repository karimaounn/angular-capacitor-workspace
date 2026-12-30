import type { Page } from '@playwright/test';

/**
 * Collects what the browser reports as an error from now on: uncaught
 * exceptions, and everything logged with `console.error`.
 *
 * Call it before the first `goto`, and assert on the array once the page has
 * settled. Angular logs a hydration mismatch, and most of what an
 * `ErrorHandler` sees, rather than throwing it: the page still renders, and
 * only the console says something was wrong.
 */
export function collectBrowserErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}
