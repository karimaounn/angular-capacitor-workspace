import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SchematicTestRunner, type UnitTestTree } from '@angular-devkit/schematics/testing';
import { latestVersions } from '@schematics/angular/utility/latest-versions';
import { beforeAll, describe, expect, it } from 'vitest';
import { VERSIONS } from '../src/policy/versions';

const collection = join(__dirname, '..', 'dist', 'collection.json');

if (!existsSync(collection)) {
  throw new Error(`${collection} does not exist. Run \`npm run build\` before the tests.`);
}

const PACKAGE = '@angular-capacitor-workspace/playwright';

/** What 22.6 to 22.13 wrote as `playwright.base.ts`: the whole configuration. */
const COPIED_BASE = readFileSync(join(__dirname, 'fixtures', 'playwright.base.22.13.ts.txt'));

/** Runs schematics in order on a new workspace, returning the tree and what was logged. */
async function grow(
  steps: ReadonlyArray<readonly [string, Record<string, unknown>]>,
  from?: UnitTestTree,
): Promise<{ tree: UnitTestTree; logs: string[] }> {
  const runner = new SchematicTestRunner('acw', collection);
  const logs: string[] = [];
  runner.logger.subscribe((entry) => logs.push(`${entry.level}: ${entry.message}`));
  let tree = from ?? (await emptyWorkspace());
  for (const [schematic, options] of steps) {
    tree = await runner.runSchematic(schematic, options, tree);
  }
  return { tree, logs };
}

function emptyWorkspace(): Promise<UnitTestTree> {
  return new SchematicTestRunner('acw', collection).runExternalSchematic(
    '@schematics/angular',
    'workspace',
    { name: 'test-ws', version: '22.0.0', newProjectRoot: 'projects' },
  );
}

const manifest = (tree: UnitTestTree, dir = '') =>
  JSON.parse(tree.readContent(`${dir}/package.json`));

const APP = '/projects/shop/web';
const SITE = '/projects/site/web';

describe('e2e', () => {
  let tree: UnitTestTree;

  beforeAll(async () => {
    // The order `create` runs them in: the plugin after the projects.
    ({ tree } = await grow([
      ['workspace', {}],
      ['app', { name: 'shop' }],
      ['marketing', { name: 'site' }],
      ['e2e', {}],
    ]));
  });

  it('installs the configuration as a package, for development only', () => {
    const own = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8')).version;
    expect(manifest(tree).devDependencies).toMatchObject({
      [PACKAGE]: `^${own}`,
      '@playwright/test': VERSIONS['@playwright/test'].range,
    });
    expect(manifest(tree).dependencies?.[PACKAGE]).toBeUndefined();
    expect(tree.readContent('/playwright.base.ts')).toContain(
      'export const defineAngularAppE2eConfig = defineWorkspaceE2eConfig({});',
    );
  });

  it('adds @types/node at our range and not Angular’s, where Angular added none', async () => {
    // The specs are type-checked with Node's types, and Angular only adds them
    // with a server target. Its range is the floor its own tooling supports,
    // below the Node a workspace declares and the one vitest 5 peers.
    const { tree: appOnly } = await grow([
      ['workspace', {}],
      ['app', { name: 'shop' }],
      ['e2e', {}],
    ]);
    const range = manifest(appOnly).devDependencies['@types/node'];
    expect(range).toBe(VERSIONS['@types/node'].range);
    expect(range).not.toBe(latestVersions['@types/node']);
  });

  it('gives an app and a site a suite each, with the specs for its kind', () => {
    const specs = (dir: string) =>
      tree.files.filter((file) => file.startsWith(`${dir}/e2e/`) && file.endsWith('.spec.ts'));
    expect(specs(APP).sort()).toEqual([`${APP}/e2e/a11y.spec.ts`, `${APP}/e2e/smoke.spec.ts`]);
    expect(specs(SITE).sort()).toEqual([`${SITE}/e2e/a11y.spec.ts`, `${SITE}/e2e/site.spec.ts`]);
    expect(manifest(tree, APP).scripts.e2e).toBe(
      'tsc -p e2e/tsconfig.json && playwright test --config playwright.config.ts',
    );
    expect(manifest(tree).scripts.e2e).toBe('angular-capacitor-workspace run e2e');
  });

  it('serves each project on the port angular.json gives it', () => {
    expect(tree.readContent(`${APP}/playwright.config.ts`)).toContain('port: 4200');
    expect(tree.readContent(`${SITE}/playwright.config.ts`)).toContain('port: 4201');
  });

  it('ignores Playwright’s output in every project’s directory', () => {
    // It lands beside the nearest package.json, which is the project's own.
    const ignored = tree.readContent('/.gitignore').split('\n');
    expect(ignored).toContain('test-results/');
    expect(ignored).toContain('playwright-report/');
  });

  it('adds a CI job that uploads the reports from where they are written', () => {
    const workflow = tree.readContent('/.github/workflows/ci.yml');
    expect(workflow).toMatch(/^ {2}e2e:\n {4}name: End-to-end$/m);
    expect(workflow).toContain('path: projects/**/playwright-report/');
  });

  it('documents itself at the root, in the house rules and beside the site', () => {
    expect(tree.readContent('/README.md')).toContain('## End-to-end tests');
    expect(tree.readContent('/README.md')).toContain('| `npm run e2e [<project>]` |');
    expect(tree.readContent('/AGENTS.md')).toContain('## End-to-end tests');
    expect(tree.readContent(`${SITE}/README.md`)).toContain('npm run e2e site');
  });

  it('gives a project generated after it the same suite', async () => {
    const { tree: grown } = await grow([
      ['workspace', {}],
      ['e2e', {}],
      ['app', { name: 'shop' }],
      ['marketing', { name: 'site' }],
    ]);
    const suite = (t: UnitTestTree) =>
      Object.fromEntries(
        t.files
          .filter((file) => /\/web\/(e2e\/|playwright\.config|package\.json)/.test(file))
          .map((file) => [file, t.readContent(file)]),
      );
    expect(suite(grown)).toEqual(suite(tree));
  });

  it('changes nothing on a second run', async () => {
    const before = Object.fromEntries(tree.files.map((file) => [file, tree.readContent(file)]));
    const { tree: again } = await grow([['e2e', {}]], tree);
    expect(Object.fromEntries(again.files.map((file) => [file, again.readContent(file)]))).toEqual(
      before,
    );
  });

  it('keeps edits to the specs and the settings', async () => {
    const { tree: edited } = await grow([
      ['workspace', {}],
      ['app', { name: 'shop' }],
      ['e2e', {}],
    ]);
    edited.overwrite(`${APP}/e2e/smoke.spec.ts`, '// ours\n');
    const settings = `import { defineWorkspaceE2eConfig } from '${PACKAGE}';\n// ours\n`;
    edited.overwrite('/playwright.base.ts', settings);
    const { tree: again, logs } = await grow([['e2e', {}]], edited);
    expect(again.readContent(`${APP}/e2e/smoke.spec.ts`)).toBe('// ours\n');
    expect(again.readContent('/playwright.base.ts')).toBe(settings);
    expect(logs.filter((line) => line.startsWith('warn'))).toEqual([]);
  });

  it('hooks the script it adds to the library build', async () => {
    const { tree: withLib } = await grow([
      ['workspace', { uiLib: 'ui' }],
      ['ui-lib', { name: 'ui' }],
      ['app', { name: 'shop' }],
      ['e2e', {}],
    ]);
    expect(manifest(withLib, APP).scripts.pree2e).toBe('angular-capacitor-workspace prepare');
  });

  it('refuses a library, and a project that is not there', async () => {
    const workspace: Array<[string, Record<string, unknown>]> = [
      ['workspace', { uiLib: 'ui' }],
      ['ui-lib', { name: 'ui' }],
    ];
    await expect(grow([...workspace, ['e2e', { projects: ['ui'] }]])).rejects.toThrow(
      /is a library/,
    );
    await expect(grow([...workspace, ['e2e', { projects: ['nope'] }]])).rejects.toThrow(
      /not in this workspace/,
    );
  });

  describe('in a workspace an earlier 22.x generated', () => {
    async function earlier(base: string | Buffer): Promise<UnitTestTree> {
      const { tree: old } = await grow([
        ['workspace', {}],
        ['app', { name: 'shop' }],
      ]);
      old.create('/playwright.base.ts', base);
      return old;
    }

    it('replaces the copied configuration with the package’s', async () => {
      const { tree: moved, logs } = await grow([['e2e', {}]], await earlier(COPIED_BASE));
      expect(moved.readContent('/playwright.base.ts')).toContain(PACKAGE);
      expect(logs.filter((line) => line.startsWith('warn'))).toEqual([]);
    });

    it('leaves one that was edited, and says how to move it', async () => {
      const edited = `${COPIED_BASE}// ours\n`;
      const { tree: kept, logs } = await grow([['e2e', {}]], await earlier(edited));
      expect(kept.readContent('/playwright.base.ts')).toBe(edited);
      expect(logs.filter((line) => line.startsWith('warn'))).toHaveLength(1);
      // The suites it adds import the package whatever the base does.
      expect(manifest(kept).devDependencies[PACKAGE]).toBeDefined();
    });
  });

  describe('in a workspace that is somebody’s own', () => {
    it('leaves a project with its own Playwright config alone', async () => {
      const { tree: own } = await grow([
        ['workspace', {}],
        ['app', { name: 'shop' }],
      ]);
      own.create(`${APP}/playwright.config.ts`, 'export default {};\n');
      const { tree: after } = await grow([['e2e', {}]], own);
      expect(after.readContent(`${APP}/playwright.config.ts`)).toBe('export default {};\n');
      expect(after.exists(`${APP}/e2e/smoke.spec.ts`)).toBe(false);
      expect(manifest(after, APP).scripts.e2e).toBeUndefined();
    });

    it('leaves a CI workflow it did not write alone', async () => {
      const existing = await emptyWorkspace();
      existing.create('/.github/workflows/ci.yml', 'name: ours\njobs:\n');
      const { tree: after } = await grow([['ng-add', { e2e: 'playwright' }]], existing);
      expect(after.readContent('/.github/workflows/ci.yml')).toBe('name: ours\njobs:\n');
      expect(after.exists('/playwright.base.ts')).toBe(true);
    });

    it('covers an app at the workspace root, whose scripts are the root’s', async () => {
      const existing = await new SchematicTestRunner('acw', collection).runExternalSchematic(
        '@schematics/angular',
        'application',
        { name: 'solo', projectRoot: '', skipInstall: true },
        await emptyWorkspace(),
      );
      const { tree: after } = await grow([['ng-add', { e2e: 'playwright' }]], existing);
      expect(after.readContent('/playwright.config.ts')).toContain("from './playwright.base'");
      expect(after.readContent('/e2e/smoke.spec.ts')).toContain('app-root');
      expect(after.readContent('/tsconfig.json')).toContain('"./e2e/tsconfig.json"');
      const { scripts } = manifest(after);
      expect(scripts['e2e:solo']).toContain('playwright test --config playwright.config.ts');
      // The runner finds suites in the projects' own manifests, and this has none.
      expect(scripts['e2e']).toBe('npm run e2e:solo');
    });
  });
});
