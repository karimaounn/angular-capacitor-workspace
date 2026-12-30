/** What visiting one page found. */
export interface Visit {
  /** What is wrong with the page; empty when nothing is. */
  problems: string[];
  /** The hrefs it links to, resolved to absolute URLs. */
  links: string[];
  /** Its own URL. */
  url: string;
}

export interface CrawlLimits {
  /** Where the crawl starts. Every other page is found by following links. */
  from: readonly string[];
  /** Paths never visited, though something links to them. */
  exclude: readonly (string | RegExp)[];
  /** More pages than this fails the crawl instead of letting it run on. */
  maxPages: number;
}

/**
 * Visits every page reachable from `from`, once each, and returns the problems
 * found, by path. An empty object is a clean site.
 *
 * Apart from the browser, so the traversal can be tested without one.
 */
export async function crawl(
  visit: (path: string) => Promise<Visit>,
  { from, exclude, maxPages }: CrawlLimits,
): Promise<Record<string, string[]>> {
  const queue = [...new Set(from)];
  const seen = new Set(queue);
  const problems: Record<string, string[]> = {};

  while (queue.length > 0) {
    const path = queue.shift()!;
    const visited = await visit(path);
    if (visited.problems.length > 0) problems[path] = visited.problems;

    for (const link of pagePaths(visited.links, visited.url)) {
      if (seen.has(link) || exclude.some((pattern) => matches(pattern, link))) continue;
      if (seen.size >= maxPages) {
        throw new Error(
          `More than ${maxPages} pages are reachable from ${from.join(', ')}. Either a link ` +
            'generator is looping, or the site has outgrown the limit: raise `maxPages`.',
        );
      }
      seen.add(link);
      queue.push(link);
    }
  }

  return problems;
}

/** The paths of the links that are pages of the same origin: not files, and not fragments. */
export function pagePaths(links: readonly string[], from: string): string[] {
  const { origin } = new URL(from);
  return links
    .filter((href) => URL.canParse(href))
    .map((href) => new URL(href))
    .filter((url) => url.origin === origin && !/\.[a-z0-9]+$/i.test(url.pathname))
    .map((url) => url.pathname);
}

function matches(pattern: string | RegExp, path: string): boolean {
  // `search`, not `test`: a pattern with the `g` flag remembers where it left off.
  return typeof pattern === 'string' ? pattern === path : path.search(pattern) !== -1;
}
