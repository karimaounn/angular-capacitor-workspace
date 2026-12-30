import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SchematicTestRunner, type UnitTestTree } from '@angular-devkit/schematics/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { readApiSpecs } from '../src/utils/api-config';

const collection = join(__dirname, '..', 'dist', 'collection.json');

if (!existsSync(collection)) {
  throw new Error(`${collection} does not exist. Run \`npm run build\` before the tests.`);
}

const PACKAGE = '@angular-capacitor-workspace/api';
const PREPARE = 'angular-capacitor-workspace prepare';

type Steps = ReadonlyArray<readonly [string, Record<string, unknown>]>;

/** Runs schematics in order, on a new workspace or `from`, returning what was logged too. */
async function grow(
  steps: Steps,
  from?: UnitTestTree,
): Promise<{ tree: UnitTestTree; logs: string[] }> {
  const runner = new SchematicTestRunner('acw', collection);
  const logs: string[] = [];
  runner.logger.subscribe((entry) => logs.push(`${entry.level}: ${entry.message}`));
  let tree =
    from ??
    (await runner.runExternalSchematic('@schematics/angular', 'workspace', {
      name: 'test-ws',
      version: '22.0.0',
      newProjectRoot: 'projects',
    }));
  for (const [schematic, options] of steps) {
    tree = await runner.runSchematic(schematic, options, tree);
  }
  return { tree, logs };
}

const SHOP: Steps = [
  ['workspace', {}],
  ['app', { name: 'shop' }],
];

const manifest = (tree: UnitTestTree, dir = '') =>
  JSON.parse(tree.readContent(`${dir}/package.json`));

const specs = (tree: UnitTestTree) =>
  Object.fromEntries(readApiSpecs(tree.readContent('/api.config.ts')));

const environment = (app: string) => `/projects/${app}/web/src/environments/environment.ts`;

/** `tree` with one string in one file replaced, failing if it was not there. */
function edit(tree: UnitTestTree, path: string, from: string, to: string): string {
  const before = tree.readContent(path);
  expect(before, `${path} has no "${from}"`).toContain(from);
  const after = before.replace(from, to);
  tree.overwrite(path, after);
  return after;
}

describe('codegen', () => {
  let tree: UnitTestTree;

  beforeAll(async () => {
    ({ tree } = await grow([...SHOP, ['codegen', { apps: ['shop'] }]]));
  });

  it('writes one settings file, and none of the code behind it', async () => {
    const { tree: before } = await grow(SHOP);
    const added = tree.files.filter((file) => !before.files.includes(file));
    expect(added.sort()).toEqual([
      '/api.config.ts',
      environment('shop').replace('.ts', '.development.ts'),
      environment('shop'),
    ]);
    expect(specs(tree)).toEqual({ shop: '' });
  });

  it('installs what the client runs on, for the app, and orval, for development', () => {
    const own = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8')).version;
    expect(manifest(tree).dependencies[PACKAGE]).toBe(`^${own}`);
    expect(manifest(tree).devDependencies['orval']).toBeDefined();
  });

  it('installs a build of the package that is not published yet when told to', async () => {
    const spec = 'file:/tmp/api.tgz';
    const { tree: local } = await grow([...SHOP, ['codegen', { runtimeSpec: spec }]]);
    expect(manifest(local).dependencies[PACKAGE]).toBe(spec);
  });

  it("gives the app's environments the address the client is given", () => {
    expect(tree.readContent(environment('shop'))).toContain("  api: { baseUrl: '/api' },");
  });

  it('regenerates before every entry point that compiles the app', () => {
    // Not from the root: the runner runs it before a project-less `npm test`,
    // and `npm start` and `npm run build` go through the app's own hooks.
    const { scripts } = manifest(tree);
    expect(scripts['codegen']).toBe('angular-capacitor-workspace codegen');
    expect(scripts['codegen:optional']).toBe('angular-capacitor-workspace codegen --optional');
    for (const hook of ['prebuild', 'prestart', 'pretest']) {
      expect(scripts[hook]).toBeUndefined();
    }
    // The app's own entry points, which npm hooks under their own names — and
    // only the ones it has.
    const own = manifest(tree, '/projects/shop/web').scripts;
    for (const hook of ['prebuild', 'prestart', 'prewatch', 'pretest']) {
      expect(own[hook]).toBe(PREPARE);
    }
    expect(own['pree2e']).toBeUndefined();
  });

  it('shares one hook with the library build, whichever came first', async () => {
    // `prepare` runs codegen before the library build in either case, which
    // two hooks prepended in the order the schematics ran did not.
    const steps: Steps = [
      ['ui-lib', { name: 'ui' }],
      ['codegen', { apps: ['shop'] }],
    ];
    for (const order of [steps, [...steps].reverse()]) {
      const { tree: grown } = await grow([...SHOP, ...order]);
      expect(manifest(grown, '/projects/shop/web').scripts.prebuild).toBe(PREPARE);
    }
  });

  it('documents the settings, and the rules for using the client', () => {
    const readme = tree.readContent('/README.md');
    expect(readme).toMatch(/\| `npm run codegen` \| .*`api\.config\.ts`/);
    expect(readme).toContain('## API client');
    expect(tree.readContent('/AGENTS.md')).toContain('## API client');
  });

  it('gitignores the generated client', () => {
    expect(tree.readContent('/.gitignore')).toContain('**/src/api/generated/');
  });

  it('refuses to run with no application to generate into', async () => {
    await expect(
      grow([
        ['workspace', {}],
        ['codegen', {}],
      ]),
    ).rejects.toThrow(/needs at least one application/);
  });
});

describe('codegen, run again', () => {
  it('changes nothing, and keeps what has been set', async () => {
    const { tree } = await grow([...SHOP, ['codegen', {}]]);
    edit(tree, '/api.config.ts', "spec: ''", "spec: '../api/openapi.yaml'");
    edit(tree, environment('shop'), "baseUrl: '/api'", "baseUrl: 'https://api.acme.example'");
    const before = new Map(tree.files.map((file) => [file, tree.readContent(file)]));

    const { tree: again, logs } = await grow([['codegen', {}]], tree);
    expect(new Map(again.files.map((file) => [file, again.readContent(file)]))).toEqual(before);
    expect(logs).toEqual([]);
  });

  it.each([
    ['as it was written', "{\n  shop: { spec: '../a.yaml' },\n}"],
    ['on one line', "{ shop: { spec: '../a.yaml' } }"],
    ['with no comma, and a comment after the entry', "{\n  shop: { spec: '../a.yaml' } // }\n}"],
  ])('adds an app to a config %s, keeping what is there', async (_, literal) => {
    const { tree } = await grow([...SHOP, ['codegen', {}], ['app', { name: 'back-office' }]]);
    tree.overwrite('/api.config.ts', `export const API = ${literal};\n`);
    const { tree: again } = await grow([['codegen', { apps: ['back-office'] }]], tree);
    expect(specs(again)).toEqual({ shop: '../a.yaml', 'back-office': '' });
    expect(again.readContent('/api.config.ts')).toContain(literal.slice(1));
    expect(again.readContent(environment('back-office'))).toContain('api: { baseUrl');
  });

  it('keeps the variable the first run chose', async () => {
    const { tree } = await grow([...SHOP, ['codegen', { specEnvVar: 'API_SPEC' }]]);
    expect(tree.readContent('/api.config.ts')).toContain('`API_SPEC_<APP>`');
    const { tree: again } = await grow([['codegen', {}]], tree);
    expect(manifest(again).scripts['codegen']).toBe(
      'angular-capacitor-workspace codegen --spec-env API_SPEC',
    );
    expect(manifest(again).scripts['codegen:optional']).toBe(
      'angular-capacitor-workspace codegen --optional --spec-env API_SPEC',
    );
  });

  it('says what is wrong with a config it cannot read', async () => {
    const { tree } = await grow([...SHOP, ['codegen', {}]]);
    tree.overwrite('/api.config.ts', 'export const API = { shop: { spec: SPEC } };\n');
    await expect(grow([['codegen', {}]], tree)).rejects.toThrow(
      /API in api\.config\.ts has to be plain values/,
    );
  });

  it('replaces the hooks 22.6 and 22.7 wrote', async () => {
    const { tree: from } = await grow([...SHOP, ['codegen', {}]]);
    const path = '/projects/shop/web/package.json';
    const own = JSON.parse(from.readContent(path));
    own.scripts.prebuild = 'npm run codegen:optional --prefix ../../.. && echo kept';
    from.overwrite(path, JSON.stringify(own, null, 2));
    const { tree } = await grow([['codegen', {}]], from);
    expect(manifest(tree, '/projects/shop/web').scripts.prebuild).toBe(`${PREPARE} && echo kept`);
  });
});
