import { describe, expect, it } from 'vitest';
import { crawl, pagePaths, type CrawlLimits } from '../src/crawl';

const ORIGIN = 'http://localhost:4200';

/** Crawls a site given as each page's links and problems. Returns what it visited and found. */
async function visit(
  site: Record<string, { links?: string[]; problems?: string[] }>,
  limits: Partial<CrawlLimits> = {},
) {
  const visited: string[] = [];
  const problems = await crawl(
    async (path) => {
      visited.push(path);
      const { links = [], problems = [] } = site[path] ?? {};
      return { problems, links: links.map((link) => `${ORIGIN}${link}`), url: ORIGIN + path };
    },
    { from: ['/'], exclude: [], maxPages: 200, ...limits },
  );
  return { visited, problems };
}

describe('crawl', () => {
  it('visits every reachable page once, and reports only those with problems', async () => {
    const { visited, problems } = await visit({
      '/': { links: ['/a', '/b', '/'] },
      '/a': { links: ['/b?sort=asc', '/c#top'] },
      '/b': { links: ['/a'], problems: ['image-alt: img'] },
      '/c': {},
    });
    expect(visited).toEqual(['/', '/a', '/b', '/c']);
    expect(problems).toEqual({ '/b': ['image-alt: img'] });
  });

  it('starts from each entry point, for pages nothing links to', async () => {
    const { visited } = await visit({}, { from: ['/', '/404', '/'] });
    expect(visited).toEqual(['/', '/404']);
  });

  it('leaves out what it is told to, by path or by pattern', async () => {
    const { visited } = await visit(
      { '/': { links: ['/account', '/admin/a', '/admin/b', '/about'] } },
      { exclude: ['/account', /^\/admin\//g] },
    );
    expect(visited).toEqual(['/', '/about']);
  });

  it('fails when there are more pages than the limit, and allows exactly that many', async () => {
    const site = { '/': { links: ['/1', '/2'] } };
    await expect(visit(site, { maxPages: 2 })).rejects.toThrow(/raise `maxPages`/);
    expect((await visit(site, { maxPages: 3 })).visited).toHaveLength(3);
  });
});

describe('pagePaths', () => {
  it('keeps pages of the same origin, not files, other sites or other schemes', () => {
    expect(
      pagePaths(
        [
          `${ORIGIN}/docs/`,
          `${ORIGIN}/brochure.pdf`,
          'https://example.com/docs',
          'mailto:someone@example.com',
          '',
        ],
        `${ORIGIN}/`,
      ),
    ).toEqual(['/docs/']);
  });
});
