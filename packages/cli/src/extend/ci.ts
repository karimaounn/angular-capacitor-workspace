import type { Tree } from '@angular-devkit/schematics';

/** The workflow the `workspace` host writes. */
const WORKFLOW = '/.github/workflows/ci.yml';

/** A step every release's workflow has, and no other one would. */
const OURS = 'npm run audit:policy';

/**
 * Adds a job to the workspace's CI workflow, once.
 *
 * At the end of the file, which is where `jobs` is: the last top-level key in
 * the workflow the `workspace` host writes. `id` is the job's key and the
 * idempotency key; `yaml` is its body, indented as it will stand in the file.
 *
 * Only in that workflow. One a project brought to `ng add`, or has since
 * rearranged so that `jobs` is not last, is left alone and `false` returned,
 * for the plugin to say what to add by hand.
 */
export function addCiJob(tree: Tree, id: string, yaml: string): boolean {
  const source = tree.read(WORKFLOW)?.toString('utf8');
  if (source === undefined || !source.includes(OURS)) {
    return false;
  }
  if (new RegExp(`^  ${id}:`, 'm').test(source)) {
    return true;
  }
  const lastKey = [...source.matchAll(/^([\w-]+):/gm)].at(-1)?.[1];
  if (lastKey !== 'jobs') {
    return false;
  }
  tree.overwrite(WORKFLOW, `${source.trimEnd()}\n\n  ${id}:\n${yaml.trimEnd()}\n`);
  return true;
}
