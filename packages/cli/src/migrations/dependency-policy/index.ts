import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Rule } from '@angular-devkit/schematics';
import { NodePackageInstallTask } from '@angular-devkit/schematics/tasks';
import { diagnose, fixedManifestText } from '../../cli/doctor';
import type { Manifest } from '../../policy/apply';

export interface DependencyPolicyOptions {
  /**
   * The workspace root on disk, which the policy reads its feature set and
   * lockfile from. Found from the current directory when omitted; the tests
   * name one.
   */
  cwd?: string;
}

const FALLBACK =
  'Run `npx angular-capacitor-workspace doctor --fix`, then `npm install`, to apply it.';

/**
 * Brings `package.json` in line with the dependency policy this release ships:
 * what `doctor --fix` does, run by `ng update`.
 *
 * Unlike every other migration it is not a one-off. `npm run bump` gives it
 * each release's version, so every `ng update` to a new release runs it, and
 * the policy that release ships reaches the workspace without a second
 * command. A workspace that already matches is left untouched.
 *
 * It queues an install when it changes the manifest, which no other migration
 * does. `ng update` has already installed the new release's tree by the time
 * this runs, so holding the install back would audit nothing; it would only
 * leave `node_modules` and the lockfile behind `package.json`. The policy only
 * removes and pins, so the tree it installs is never worse than the one
 * already there, and the log sends the reader to `audit:policy` for the rest.
 *
 * It never throws, like every migration (see `../edit.ts`): a workspace it
 * cannot read is told to run `doctor --fix` and the update carries on.
 */
export function dependencyPolicy(options: DependencyPolicyOptions = {}): Rule {
  return (tree, context) => {
    const { logger } = context;
    const text = tree.read('/package.json')?.toString('utf8');
    if (text === undefined) {
      logger.warn(`No package.json at the workspace root. ${FALLBACK}`);
      return;
    }

    try {
      const manifest = JSON.parse(text) as Manifest;
      const cwd = options.cwd ?? workspaceRoot(process.cwd());
      const diagnosis = diagnose(cwd, undefined, manifest);

      if (diagnosis.drifts.length === 0) {
        logger.info('package.json already matches the dependency policy.');
        return;
      }

      for (const drift of diagnosis.drifts) {
        logger.info(`${drift.description} ${drift.actual} → ${drift.expected}`);
      }
      tree.overwrite('/package.json', fixedManifestText(manifest, diagnosis));

      // Scripts as the workspace's `allowScripts` allows them, as `ng update`'s
      // own install runs them: the task's default, `--ignore-scripts`, would
      // skip the ones the policy allowlisted.
      context.addTask(new NodePackageInstallTask({ allowScripts: true }));
      logger.info(
        'Applied the dependency policy to package.json and queued `npm install`. ' +
          'Run `npm run audit:policy` afterwards for anything the policy does not cover yet.',
      );
    } catch (error) {
      logger.warn(
        `Could not apply the dependency policy: ${(error as Error).message}. ${FALLBACK}`,
      );
    }
  };
}

/**
 * The nearest directory holding `angular.json`. `ng update` runs from anywhere
 * inside the workspace, and its tree is rooted there, not at the current
 * directory.
 */
function workspaceRoot(from: string): string {
  for (let dir = from; ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'angular.json'))) return dir;
    if (dirname(dir) === dir) return from;
  }
}
