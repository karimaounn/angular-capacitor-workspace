import { test, type Page } from '@playwright/test';
import { crawl } from './crawl';

const AXE = require.resolve('axe-core/axe.min.js');

/** WCAG 2.2 AA and everything beneath it, plus AXE's own best practices. */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

export interface AuditOptions {
  /** The AXE rule tags to run. Default: WCAG 2.2 AA and `best-practice`. */
  tags?: readonly string[];
  /** AXE rules to leave out, by id. Prefer fixing the page. */
  disableRules?: readonly string[];
}

export interface CrawlOptions extends AuditOptions {
  /**
   * Where the crawl starts. Default: `['/']`. Every other page is found by
   * following links, so a new page is covered as soon as something links to it.
   */
  from?: readonly string[];
  /** Paths to leave out: a route that needs a signed-in visitor, a redirect. */
  exclude?: readonly (string | RegExp)[];
  /** A ceiling, so a looping link generator fails instead of hanging. Default: 200. */
  maxPages?: number;
}

/**
 * Runs AXE on the page as it stands. Returns one line per rule violated, naming
 * the rule and the elements, so `expect(await auditPage(page)).toEqual([])`
 * prints what to fix.
 */
export async function auditPage(page: Page, options: AuditOptions = {}): Promise<string[]> {
  await page.addScriptTag({ path: AXE });
  return page.evaluate(
    async ({ tags, disabled }) => {
      interface Result {
        violations: { id: string; nodes: { target: unknown[] }[] }[];
      }
      const { axe } = window as unknown as {
        axe: { run(context: Document, options: object): Promise<Result> };
      };
      const { violations } = await axe.run(document, {
        runOnly: tags,
        rules: Object.fromEntries(disabled.map((id) => [id, { enabled: false }])),
      });
      return violations.map(
        ({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target.join(' ')).join(', ')}`,
      );
    },
    { tags: [...(options.tags ?? TAGS)], disabled: [...(options.disableRules ?? [])] },
  );
}

/**
 * Runs AXE on every page a visitor can reach by following links. Returns the
 * violations by path, so `expect(…).toEqual({})` prints each page's.
 *
 * Component tests cover components in isolation; this covers the pages around
 * them. Set the colour scheme first, with `page.emulateMedia`.
 */
export async function auditReachablePages(
  page: Page,
  { from = ['/'], exclude = [], maxPages = 200, ...audit }: CrawlOptions = {},
): Promise<Record<string, string[]>> {
  return crawl(
    (path) =>
      test.step(path, async () => {
        // The time allowed grows with the site rather than being guessed up front.
        const info = test.info();
        if (info.timeout > 0) info.setTimeout(info.timeout + 10_000);

        await page.goto(path);
        await rendered(page);
        return {
          problems: await auditPage(page, audit),
          links: await page
            .locator('a[href]')
            .evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href)),
          url: page.url(),
        };
      }),
    { from, exclude, maxPages },
  );
}

/**
 * Waits until Angular has rendered the page.
 *
 * `goto` returns once the document has loaded, which for a client-rendered app
 * is before there is anything in it: an audit then would pass on an empty root
 * element, and find no links to follow. So this waits for the root component's
 * content, and then for the route, whose chunk is loaded on its own.
 */
async function rendered(page: Page): Promise<void> {
  await page.locator('[ng-version] > *').first().waitFor({ state: 'attached' });
  await page
    .waitForFunction(
      () =>
        [...document.querySelectorAll('router-outlet:not([name])')].every(
          // The router renders a route's component as the outlet's next sibling.
          (outlet) => outlet.nextElementSibling !== null,
        ),
      undefined,
      { timeout: 5_000 },
    )
    // An outlet may be empty for good, as in a list with nothing selected yet.
    // The page is then as rendered as it is going to be.
    .catch((error: Error) => {
      if (error.name !== 'TimeoutError') throw error;
    });
}
