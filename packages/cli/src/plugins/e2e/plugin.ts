import type { GenerateOptions } from '../../api';
import { RUNTIME_PACKAGES, runtimeSpec } from '../../utils/own-package';
import type { WorkspaceView } from '../../utils/workspace-view';
import type { WorkspacePlugin } from '../types';

/** The workspace's Playwright settings, which every project's config calls. */
export const PLAYWRIGHT_BASE = 'playwright.base.ts';

function installed(workspace: WorkspaceView): boolean {
  return workspace.exists(PLAYWRIGHT_BASE);
}

/**
 * End-to-end tests with Playwright: a suite in every app and site.
 *
 * The configuration they share, the AXE crawl and the browser-error check are
 * @angular-capacitor-workspace/playwright; what this writes is the workspace's
 * settings, a config per project, and the specs, which are the project's.
 *
 * Needs no design system, unlike the plugins whose code runs in the apps.
 */
export const e2ePlugin: WorkspacePlugin = {
  id: 'e2e',
  requested: (options: GenerateOptions) =>
    options.e2e ? { ...runtimeSpec(options, RUNTIME_PACKAGES.playwright) } : undefined,
  features: (options) => (options.e2e ? [`e2e:${options.e2e}`] : []),
  // The dependency is safe evidence here: no policy rule scoped to this token
  // decides whether Playwright stays. It also counts a Playwright someone set
  // up by hand, which `forProject` leaves to them.
  detect: (workspace) => ('@playwright/test' in workspace.dependencies ? ['e2e:playwright'] : []),
  forProject(workspace, project) {
    if (!installed(workspace) || workspace.projects[project]?.projectType !== 'application') {
      return undefined;
    }
    return { projects: [project] };
  },
};
