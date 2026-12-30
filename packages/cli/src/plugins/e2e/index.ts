import { createHash } from 'node:crypto';
import { strings } from '@angular-devkit/core';
import {
  apply,
  applyTemplates,
  chain,
  filter,
  MergeStrategy,
  mergeWith,
  move,
  noop,
  url,
  SchematicsException,
  type Rule,
  type Tree,
} from '@angular-devkit/schematics';
import { addCiJob } from '../../extend/ci';
import { pins } from '../../policy/versions';
import { RUNTIME_PACKAGES, runtimeRange } from '../../utils/own-package';
import {
  addProjectScripts,
  addToE2e,
  documentProjectScripts,
  ensureProjectManifest,
  hookPrerequisites,
  projectScripts,
} from '../../utils/project-scripts';
import {
  addDependencies,
  addGitignoreSection,
  addTsconfigReference,
  appendSection,
  devServerPort,
  readProject,
  readProjects,
  README_MD,
} from '../../utils/workspace';
import { isPrerendered } from '../../utils/workspace-view';
import { PLAYWRIGHT_BASE } from './plugin';

export interface E2eOptions {
  projects?: string[];
  /** What to install `@angular-capacitor-workspace/playwright` from, for a build not yet published. */
  runtimeSpec?: string;
}

/**
 * End-to-end tests with Playwright: a config and a first suite in every app and
 * site, over settings the workspace shares.
 *
 *     ng generate @angular-capacitor-workspace/cli:e2e
 *
 * First in the registry, because the plugins after it look for a project's
 * `playwright.config.ts` to decide whether to write their own suites.
 */
export function e2e(options: E2eOptions = {}): Rule {
  return (tree: Tree) =>
    chain([
      base(options),
      root(options.runtimeSpec),
      ...targets(tree, options.projects).map((name) => suite(name)),
      ci(),
      documentation(),
    ]);
}

/** The apps and sites that get a suite: every one, or the ones named. */
function targets(tree: Tree, requested: string[] | undefined): string[] {
  const projects = readProjects(tree);
  if (!requested?.length) {
    return Object.entries(projects)
      .filter(([, project]) => project.projectType === 'application')
      .map(([name]) => name);
  }
  return requested.map((raw) => {
    const name = strings.dasherize(raw);
    const project = projects[name];
    if (!project) {
      throw new SchematicsException(`Project "${name}" is not in this workspace.`);
    }
    if (project.projectType !== 'application') {
      throw new SchematicsException(
        `Project "${name}" is a library. A library has no page to open; its components ` +
          `are tested in a browser by \`npm test ${name}\`.`,
      );
    }
    return name;
  });
}

// ── The workspace half ───────────────────────────────────────────────────────

/**
 * The `playwright.base.ts` files released before the configuration moved into
 * the package, by the SHA-256 of their text: 22.0–22.3, 22.4–22.5 and
 * 22.6–22.13. Each held the whole configuration, so none of them ever got a fix.
 */
const COPIED_BASES = new Set([
  '6cf3e8263a761b0d402ee15380559dead9ad40d328e36843c5caeeaedfb45717',
  'a8426e487693b3f7581a69eba8ce0c392bb262138e06d4f34d384c5e3e4cd7e5',
  '4c4cee680dcd57336b91d35ca5c03aae2177943483da882bd339a14cbdab7db0',
]);

/**
 * The workspace's Playwright settings: written when missing, and in place of an
 * unedited copy of the configuration an earlier release wrote. One that has
 * been edited is somebody's, and still works: every project's config calls the
 * same function either way.
 */
function base(options: E2eOptions): Rule {
  return (tree, context) => {
    const current = tree.read(`/${PLAYWRIGHT_BASE}`);
    if (current !== null) {
      const copied = COPIED_BASES.has(createHash('sha256').update(current).digest('hex'));
      if (!copied) {
        // Said when asked for by hand, not each time an app is generated.
        if (!options.projects?.length && !current.includes(RUNTIME_PACKAGES.playwright)) {
          context.logger.warn(
            `Left ${PLAYWRIGHT_BASE} as it is: it has been edited. It keeps working, but ` +
              `its configuration is a copy no update reaches. To use the package's, replace ` +
              `defineAngularAppE2eConfig in it with ` +
              `\`export const defineAngularAppE2eConfig = defineWorkspaceE2eConfig({ … })\`, ` +
              `from '${RUNTIME_PACKAGES.playwright}', with your changes as the settings.`,
          );
        }
        return noop();
      }
    }
    return mergeWith(
      apply(url('./files/workspace'), [applyTemplates({}), move('/')]),
      MergeStrategy.Overwrite,
    );
  };
}

function root(runtimeSpec: string | undefined): Rule {
  return (tree: Tree) => {
    addDependencies(tree, {
      // Its config and specs run in Node, never in an app, so it is a dev
      // dependency, unlike the packages the other plugins install.
      [RUNTIME_PACKAGES.playwright]: runtimeSpec ?? runtimeRange(),
      // `@types/node` for the specs, which each project's `e2e` script
      // type-checks with Node's types. Angular only adds it alongside a server
      // target, at its own tooling's floor; the range here is ours. See
      // policy/versions.ts, and the floor in policy/advisories.ts that holds
      // when Angular's came first.
      ...pins(['@playwright/test', '@types/node']),
    });
    // Wherever the suite ran: Playwright writes these beside the nearest
    // `package.json`, which is each project's own.
    addGitignoreSection(tree, 'Playwright', [
      'test-results/',
      'playwright-report/',
      'blob-report/',
      'playwright/.cache/',
    ]);
  };
}

// ── The project half ─────────────────────────────────────────────────────────

/** A marketing site this generator wrote, whose pages the site suite knows. */
function isOurSite(tree: Tree, name: string): boolean {
  const project = readProject(tree, name);
  return isPrerendered(project) && tree.exists(`/${project.root}/src/app/seo/page-meta.ts`);
}

function suite(name: string): Rule {
  return (tree, context) => {
    const project = readProject(tree, name);
    const dir = project.root ?? '';
    const config = tree.read(`/${dir}/playwright.config.ts`)?.toString('utf8');
    if (config !== undefined && !config.includes('playwright.base')) {
      context.logger.info(`Left ${name} as it is: it has a Playwright config of its own.`);
      return noop();
    }

    const site = isOurSite(tree, name);
    const variables = {
      name,
      port: devServerPort(tree, name),
      prefix: project.prefix ?? 'app',
      // From the project's directory to the workspace root, where the base is.
      pathToRoot: '../'.repeat(dir.split('/').filter(Boolean).length) || './',
    };
    const files = (from: string) =>
      mergeWith(
        apply(url(from), [
          applyTemplates(variables),
          move(`/${dir}`),
          // The specs are the project's once written, and this runs again.
          filter((path) => !tree.exists(path)),
        ]),
        MergeStrategy.Overwrite,
      );

    return chain([
      files('./files/project'),
      files(site ? './files/site' : './files/app'),
      (host: Tree) => {
        scripts(host, name, dir);
        if (site) documentSite(host, name, dir);
      },
    ]);
  };
}

/**
 * The project's `e2e` script, which type-checks the specs before running them.
 *
 * Playwright strips types without checking them, and the specs sit outside
 * every application tsconfig, so without the `tsc` step nothing ever checks
 * them: a renamed helper surfaces as a confusing runtime failure, or not at
 * all.
 */
function scripts(tree: Tree, name: string, dir: string): void {
  const own = ensureProjectManifest(tree, name);
  addProjectScripts(tree, own, {
    e2e:
      `tsc -p ${own.projectPath('e2e/tsconfig.json')} && ` +
      `playwright test --config ${own.projectPath('playwright.config.ts')}`,
  });
  addToE2e(tree, name);
  addTsconfigReference(tree, `./${dir ? `${dir}/` : ''}e2e/tsconfig.json`);
  // Read again: the first suite's root `e2e` is what makes the command to type
  // `npm run e2e <project>`.
  documentProjectScripts(tree, projectScripts(tree, name), {
    e2e: `Playwright tests for \`${name}\`, against its own dev server`,
  });
  // The host hooked the scripts the project had before this one.
  hookPrerequisites(tree, name);
}

// ── CI and documentation ─────────────────────────────────────────────────────

function ci(): Rule {
  return (tree, context) => {
    const added = addCiJob(
      tree,
      'e2e',
      `    name: End-to-end
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
      - uses: actions/setup-node@v6
        with:
          node-version: 24
          cache: npm

      - run: npm ci --strict-allow-scripts
      - run: npx playwright install --with-deps chromium
      - run: npm run e2e

      # Each project's report is in its own directory.
      - if: failure()
        uses: actions/upload-artifact@v6
        with:
          name: playwright-report
          path: projects/**/playwright-report/
          retention-days: 7`,
    );
    if (!added) {
      context.logger.info(
        'Added no CI job: .github/workflows/ci.yml is not the one this generator writes. ' +
          'To run the suites there, run `npx playwright install --with-deps chromium`, then ' +
          '`npm run e2e`.',
      );
    }
  };
}

function documentSite(tree: Tree, name: string, dir: string): void {
  appendSection(
    tree,
    `/${dir}/README.md`,
    'End-to-end tests',
    `\`\`\`bash
${projectScripts(tree, name).command('e2e')}
\`\`\`

Checks hydration, the 404 page, the head tags on client-side navigation and the
skip link, and runs AXE on every page the home page leads to, in both colour
schemes.`,
  );
}

function documentation(): Rule {
  return (tree: Tree) => {
    appendSection(
      tree,
      README_MD,
      'End-to-end tests',
      `Every app and site has a Playwright suite in its own \`e2e/\` directory, run
against its own dev server:

\`\`\`bash
npx playwright install chromium   # once per machine, and after Playwright updates
npm run e2e                       # every suite; name a project to run one
\`\`\`

Each starts with a check that the project boots without a browser error, and an
AXE audit of every page reachable by following links from the home page, in both
colour schemes. The specs are yours to edit.

\`${PLAYWRIGHT_BASE}\` holds the settings every suite shares, such as the browsers
and devices to run on. The defaults behind it, and the audit, come from
\`${RUNTIME_PACKAGES.playwright}\`, so updating that package updates them.

An app or site generated later gets a suite too. To give one to a project that
predates this:

\`\`\`bash
ng generate @angular-capacitor-workspace/cli:e2e --projects <project>
\`\`\``,
    );
    appendSection(
      tree,
      '/AGENTS.md',
      'End-to-end tests',
      `
- End-to-end tests are Playwright, in each project's \`e2e/\`. Every
  \`playwright.config.ts\` delegates to \`${PLAYWRIGHT_BASE}\`: a setting for every
  suite goes there, and only a project's name and port in its own.
- The dev server, retries, reporters and the AXE audit come from
  \`${RUNTIME_PACKAGES.playwright}\`. Pass settings to
  \`defineWorkspaceE2eConfig\` rather than writing a config that replaces it.
- \`a11y.spec.ts\` finds pages by following links. Add a page nothing links to
  to its \`from\`. Fix a violation it reports rather than disabling the rule.
`,
    );
  };
}
