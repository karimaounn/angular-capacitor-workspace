import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  API_CONFIG,
  appSpecVariable,
  GENERATED_CLIENT,
  ORVAL_CONFIG,
  readApiSpecs,
} from '../utils/api-config';
import { DEFAULT_SPEC_ENV } from '../utils/commands';
import { ConfigError } from '../utils/config-file';
import { fail, workspaceRoot } from './command';

/**
 * `codegen [--optional] [--spec-env <NAME>]` — generates each app's API client
 * from its OpenAPI document, or explains why it did not.
 *
 * Two callers with different needs:
 *
 * - `npm run codegen` — you asked for it. Missing configuration is an error.
 * - `npm run codegen:optional`, from the `pre*` hooks — you asked to build.
 *   Missing configuration is a fact about the machine, not a mistake, and
 *   failing here would make `npm start` impossible on a fresh clone of a
 *   workspace whose API contract lives somewhere the clone cannot see.
 *
 * The second case is the one that matters. A `pre*` hook that fails is a
 * workspace where nothing runs, and "clone the repo, `npm start` fails" is a
 * worse first impression than a generated client that is briefly absent.
 *
 * What a workspace says is which app has which document, in `api.config.ts`.
 * How orval is told to generate from it is here, so an update of this package
 * changes it everywhere. A workspace from an earlier release may have an
 * `orval.config.ts` of its own, for some of its apps or all of them, and that
 * runs as it always did.
 */
export function codegen(args: readonly string[], cwd: string): number {
  const optional = args.includes('--optional');
  const flag = args.indexOf('--spec-env');
  const variable = flag === -1 ? DEFAULT_SPEC_ENV : args[flag + 1];
  if (!variable || variable.startsWith('--')) {
    fail('usage: angular-capacitor-workspace codegen [--optional] [--spec-env <NAME>]', 2);
  }

  const root = workspaceRoot(cwd);
  const run: Run = { root, optional, variable };
  const configured = existsSync(join(root, API_CONFIG));
  const own = existsSync(join(root, ORVAL_CONFIG));
  if (!configured && !own) {
    return missing(
      run,
      `there is no ${API_CONFIG}. \`ng generate @angular-capacitor-workspace/cli:codegen\` writes it.\n`,
    );
  }

  // Every client is attempted, so one API that is down does not hide what is
  // wrong with another.
  const codes = configured ? clients(run) : [];
  if (own) {
    codes.push(ownConfig(run));
  }
  return Math.max(0, ...codes);
}

interface Run {
  readonly root: string;
  readonly optional: boolean;
  readonly variable: string;
}

/** Nothing to generate from: a note under `--optional`, and otherwise an error. */
function missing({ optional }: Run, message: string): number {
  if (optional) {
    process.stdout.write(`codegen: skipped — ${message}`);
    return 0;
  }
  process.stderr.write(`codegen: ${message}`);
  return 1;
}

// ── api.config.ts ────────────────────────────────────────────────────────────

function clients(run: Run): number[] {
  const { root, variable } = run;
  let specs: Map<string, string>;
  try {
    specs = readApiSpecs(readFileSync(join(root, API_CONFIG), 'utf8'));
  } catch (error) {
    if (error instanceof ConfigError) {
      return [fail(`codegen: ${error.message}`)];
    }
    throw error;
  }

  const { projects = {} } = JSON.parse(readFileSync(join(root, 'angular.json'), 'utf8')) as {
    projects?: Record<string, { root?: string }>;
  };

  // For a document that is somewhere else on this machine, or in CI: one app's
  // own variable, then the one for every app, then the config.
  const found = [...specs].map(
    ([app, configured]) =>
      [
        app,
        process.env[appSpecVariable(variable, app)] || process.env[variable] || configured,
      ] as const,
  );
  if (!found.some(([, spec]) => spec)) {
    return [
      missing(
        run,
        `no app has an OpenAPI document to generate its API client from. Set an app's \`spec\` ` +
          `in ${API_CONFIG} to a path or a URL, or, for this machine alone, ${variable}.\n`,
      ),
    ];
  }

  return found.map(([app, spec]) => {
    const project = projects[app];
    if (!project) {
      process.stderr.write(
        `codegen: ${API_CONFIG} names "${app}", which is not in this workspace. ` +
          `Projects: ${Object.keys(projects).join(', ')}.\n`,
      );
      return 1;
    }
    if (!spec) {
      // Not every app talks to an API, and the schematic lists them all.
      process.stdout.write(`codegen: skipped ${app} — it has no \`spec\` in ${API_CONFIG}.\n`);
      return 0;
    }
    return client(run, app, join(root, project.root ?? ''), spec);
  });
}

function client(run: Run, app: string, appRoot: string, spec: string): number {
  const { root, optional } = run;
  const remote = isUrl(spec);
  if (!remote && !existsSync(resolve(root, spec))) {
    return absent(run, `${app}'s OpenAPI document`, spec);
  }

  const output = join(appRoot, GENERATED_CLIENT);
  const generated = existsSync(join(output, 'index.ts'));
  mkdirSync(output, { recursive: true });
  writeFileSync(join(output, `${CLIENT}.ts`), CLIENT_SOURCE);

  // Not in the workspace, where it would look like something to edit.
  const cache = join(root, 'node_modules', '.cache', 'angular-capacitor-workspace');
  mkdirSync(cache, { recursive: true });
  const config = join(cache, `orval-${app.replace(/[^\w-]+/g, '_')}.mjs`);
  writeFileSync(
    config,
    `export default ${JSON.stringify(
      { [app]: orvalProject(output, remote ? spec : resolve(root, spec)) },
      null,
      2,
    )};\n`,
  );

  const code = orval(root, config);
  if (code !== 0 && optional && remote && generated) {
    // orval reads the document before it touches the last client, so that one
    // is whole. Working offline is no reason for `npm start` to fail.
    process.stderr.write(
      `codegen: could not generate from ${spec}, so ${app} keeps the API client it has, ` +
        `which may be out of date. \`npm run codegen\` tries again.\n`,
    );
    return 0;
  }
  return code;
}

/** The module every generated service sends its requests through. */
const CLIENT = 'api-client';

const CLIENT_SOURCE = `// Written by \`angular-capacitor-workspace codegen\` on every run: do not edit it.
// Where the API is, and how long to wait for it, is \`api\` in the environment.
import { createApiClient } from '@angular-capacitor-workspace/api';

import { environment } from '../../environments/environment';

export const apiClient = createApiClient(environment.api);
`;

function orvalProject(output: string, spec: string): Record<string, unknown> {
  return {
    input: { target: spec },
    output: {
      mode: 'tags-split',
      target: join(output, 'index.ts'),
      schemas: join(output, 'model'),
      client: 'angular',
      // Everything the last run wrote, except the module just written, which
      // orval reads while it generates.
      clean: [`!${CLIENT}.ts`],
      override: { mutator: { path: join(output, `${CLIENT}.ts`), name: 'apiClient' } },
    },
  };
}

// ── orval.config.ts ──────────────────────────────────────────────────────────

/** The workspace's own orval config, which reads the document's place itself. */
function ownConfig(run: Run): number {
  const { root, variable } = run;
  const spec = process.env[variable];
  if (!spec) {
    return missing(
      run,
      `${variable} is not set, so there is no OpenAPI document to generate from.\n` +
        `\n` +
        `  ${variable}=../api/openapi.yaml npm run codegen\n` +
        `  ${variable}=https://api.example.com/openapi.json npm run codegen\n`,
    );
  }
  if (!isUrl(spec) && !existsSync(resolve(root, spec))) {
    return absent(run, variable, spec);
  }
  return orval(root, ORVAL_CONFIG);
}

function isUrl(spec: string): boolean {
  return /^https?:\/\//.test(spec);
}

/**
 * A path that does not exist is worth catching here rather than inside orval,
 * which reports it as a parse failure several frames down. Relative to the
 * workspace root, which is where `npm run codegen` runs.
 */
function absent({ optional }: Run, what: string, spec: string): number {
  process.stderr.write(`codegen: ${what} points at "${spec}", which does not exist.\n`);
  return optional ? 0 : 1;
}

function orval(root: string, config: string): number {
  const windows = process.platform === 'win32';
  const result = spawnSync('npx', ['orval', '--config', windows ? `"${config}"` : config], {
    cwd: root,
    stdio: 'inherit',
    shell: windows,
  });
  return result.status ?? 1;
}
