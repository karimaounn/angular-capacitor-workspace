import { strings } from '@angular-devkit/core';
import {
  apply,
  applyTemplates,
  chain,
  filter,
  MergeStrategy,
  mergeWith,
  move,
  url,
  SchematicsException,
  type Rule,
  type SchematicContext,
  type Tree,
} from '@angular-devkit/schematics';
import { addEnvironmentGroups, API_SETTINGS } from '../../extend/environment';
import { pins } from '../../policy/versions';
import { API_CONFIG, readApiSpecs } from '../../utils/api-config';
import { cli, DEFAULT_SPEC_ENV } from '../../utils/commands';
import { closingBracket, ConfigError } from '../../utils/config-file';
import { JsonFile } from '../../utils/json-file';
import { RUNTIME_PACKAGES, runtimeRange } from '../../utils/own-package';
import { hookPrerequisites, syncRootHooks } from '../../utils/project-scripts';
import {
  addDependencies,
  addGitignoreSection,
  addScripts,
  appendSection,
  documentScripts,
  readProject,
  readProjects,
  README_MD,
} from '../../utils/workspace';

export interface CodegenOptions {
  apps?: string[];
  specEnvVar?: string;
  /** What to install `@angular-capacitor-workspace/api` from, for a build not yet published. */
  runtimeSpec?: string;
}

/**
 * OpenAPI client generation with orval.
 *
 * What this writes is one settings file, `api.config.ts`: which app has which
 * OpenAPI document. The rest is installed. The `codegen` command configures
 * orval, and what the generated services send their requests through is
 * @angular-capacitor-workspace/api.
 *
 * Opt-in, and off by default. A workspace with no API contract should not carry
 * a codegen step, because a `pre*` hook that fails is a workspace where nothing
 * runs — and "clone the repo, `npm start` fails" is a worse first impression
 * than "add codegen when you need it".
 */
export function codegen(options: CodegenOptions = {}): Rule {
  return (tree: Tree) => {
    const apps = (options.apps?.length ? options.apps : applicationNames(tree)).map((name) =>
      strings.dasherize(name),
    );
    if (apps.length === 0) {
      throw new SchematicsException(
        'Codegen needs at least one application to generate a client into, and ' +
          'this workspace has none. Generate an app first.',
      );
    }

    for (const app of apps) {
      if (!readProject(tree, app).root) {
        throw new SchematicsException(`Project "${app}" has no root in angular.json.`);
      }
    }
    const specEnvVar = specVariable(tree, options.specEnvVar);

    return chain([
      settings(apps, specEnvVar),
      ...apps.map((app) => environment(app)),
      scripts(apps, specEnvVar),
      (host: Tree) => {
        addDependencies(host, pins(['orval']));
        addDependencies(
          host,
          { [RUNTIME_PACKAGES.api]: options.runtimeSpec ?? runtimeRange() },
          'dependencies',
        );
        documentation(host, specEnvVar);
        addGitignoreSection(host, 'orval output', ['**/src/api/generated/']);
      },
    ]);
  };
}

function applicationNames(tree: Tree): string[] {
  return Object.entries(readProjects(tree))
    .filter(([, project]) => project.projectType !== 'library')
    .map(([name]) => name);
}

/**
 * The variable that overrides the config: the one asked for, or the one the
 * workspace was set up with, which its scripts name when it is not the default.
 */
function specVariable(tree: Tree, asked: string | undefined): string {
  const script = new JsonFile(tree, '/package.json').get<string>(['scripts', 'codegen']) ?? '';
  if (script.startsWith(cli('codegen'))) {
    return /--spec-env (\w+)/.exec(script)?.[1] ?? DEFAULT_SPEC_ENV;
  }
  return asked ?? DEFAULT_SPEC_ENV;
}

// ── Settings ─────────────────────────────────────────────────────────────────

/** `api.config.ts`, written once, and each app's entry in it, added once. */
function settings(apps: string[], specEnvVar: string): Rule {
  return (tree: Tree) =>
    chain([
      mergeWith(
        apply(url('./files/root'), [
          applyTemplates({ specEnvVar }),
          move('/'),
          filter((path) => !tree.exists(path)),
        ]),
        MergeStrategy.Overwrite,
      ),
      (host: Tree) => addSettings(host, apps),
    ]);
}

/**
 * Gives each app an entry in `api.config.ts`, unless it has one.
 *
 * The first run and every later one go through this: the template declares an
 * empty `API`. New entries go at the top of it, where they are valid whatever
 * follows: an entry without a comma, or a comment.
 */
function addSettings(tree: Tree, apps: string[]): void {
  const source = tree.read(`/${API_CONFIG}`)!.toString('utf8');
  let configured: ReadonlyMap<string, string>;
  try {
    configured = readApiSpecs(source);
  } catch (error) {
    if (error instanceof ConfigError) {
      throw new SchematicsException(error.message);
    }
    throw error;
  }

  const entries = apps
    .filter((app) => !configured.has(app))
    .map((app) => `\n  ${/^[A-Za-z_$][\w$]*$/.test(app) ? app : `'${app}'`}: { spec: '' },`);
  if (entries.length === 0) {
    return;
  }
  // `readApiSpecs` read the literal, so it is there and it closes.
  const open = source.indexOf('{', /export const API\b[^=]*=/.exec(source)!.index);
  const empty = source.slice(open + 1, closingBracket(source, open)).trim() === '';
  const rest = source.slice(empty ? closingBracket(source, open) : open + 1);
  tree.overwrite(
    `/${API_CONFIG}`,
    `${source.slice(0, open + 1)}${entries.join('')}${/^\s*\n/.test(rest) ? '' : '\n'}${rest}`,
  );
}

/** Where the app's API is, in its environments: what the generated client is given. */
function environment(app: string): Rule {
  return (tree: Tree, context: SchematicContext) => {
    const manual = addEnvironmentGroups(tree, app, [API_SETTINGS]);
    if (manual) {
      context.logger.warn(manual);
    }
  };
}

// ── Scripts ──────────────────────────────────────────────────────────────────

/**
 * Wires codegen into every entry point that compiles the app.
 *
 * Generated output is gitignored, so on a fresh clone it does not exist. Every
 * command that would compile against it has to be able to produce it first —
 * otherwise the failure mode is an import error in a file the developer cannot
 * find, because it was never written.
 */
function scripts(apps: string[], specEnvVar: string): Rule {
  return (tree: Tree) => {
    // Named only when it is not the default, so the common case reads as the
    // plain command.
    const env = specEnvVar === DEFAULT_SPEC_ENV ? '' : ` --spec-env ${specEnvVar}`;
    addScripts(tree, {
      codegen: cli(`codegen${env}`),
      // The hooks use the optional form, which skips with a message when no
      // spec is configured. See src/cli/codegen.ts for why the two differ.
      'codegen:optional': cli(`codegen --optional${env}`),
    });
    documentScripts(tree, {
      codegen:
        `generates each app's API client from the OpenAPI document \`${API_CONFIG}\` names; ` +
        'build, serve and test run it first, and skip an app that has none',
    });

    // Each app's own entry points too, since npm hooks each under its own
    // `pre` name — and only the ones the app has.
    for (const app of apps) {
      hookPrerequisites(tree, app);
    }

    // And the root `npm start`, `npm run build` and `npm test`, while they run
    // anything that does not run it itself. See syncRootHooks.
    syncRootHooks(tree);
  };
}

// ── Documentation ────────────────────────────────────────────────────────────

function documentation(tree: Tree, specEnvVar: string): void {
  appendSection(
    tree,
    README_MD,
    'API client',
    `Each app gets a typed Angular client, generated from its API's OpenAPI
document. Say where that is in \`${API_CONFIG}\`, as a path or a URL:

\`\`\`ts
export const API = {
  shop: { spec: '../api/openapi.yaml' },
};
\`\`\`

\`npm start\`, \`npm run build\`, \`npm test\` and \`npm run e2e\` then keep the client
current, and \`npm run codegen\` does it on its own. It is in the app's
\`src/api/generated/\`, which git ignores: one injectable service per tag of the
document, with a method per operation. Where the document is somewhere else on
one machine, or in CI, set \`${specEnvVar}\`, or \`${specEnvVar}_<APP>\` for one app.

Requests go to \`api.baseUrl\` in the app's \`src/environments/\`, through
\`${RUNTIME_PACKAGES.api}\`. Reads are tried again when the API is briefly
unreachable, a request with no response within a minute is given up on, and
every failure is an \`ApiError\`, whose \`code\` says what went wrong:

\`\`\`ts
import { ApiError } from '${RUNTIME_PACKAGES.api}';

if (error instanceof ApiError && error.code === 'NotFound') { … }
\`\`\`

\`timeout\` and \`retries\` beside \`baseUrl\` change those two.`,
  );
  appendSection(
    tree,
    '/AGENTS.md',
    'API client',
    `
- **Call the API through the generated services** in the app's
  \`src/api/generated/\`, never with \`HttpClient\` and a URL of your own. An
  operation that is missing is missing from the OpenAPI document, or the client
  is out of date: run \`npm run codegen\`.
- **Never edit \`src/api/generated/\`.** It is rewritten before every build and
  not committed. Where the document is goes in \`${API_CONFIG}\`, where the API is
  in \`api\` in \`src/environments/\`, and a header on every request in an HTTP
  interceptor.
- **Handle failures by \`ApiError.code\`**, from
  \`${RUNTIME_PACKAGES.api}\`, and do not wrap calls in retries or timeouts:
  the client has both.
`,
  );
}
