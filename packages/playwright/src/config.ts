import { defineConfig, devices, type PlaywrightTestConfig } from '@playwright/test';

/** What differs between the suites of a workspace. */
export interface AngularAppE2eOptions {
  /** The Angular project name, as it appears in angular.json. */
  project: string;
  /** Dev-server port. Give each app its own so suites can run in parallel. */
  port: number;
  /** Test directory, relative to the app's config file. Default: './e2e'. */
  testDir?: string;
  /** The browsers and devices this suite runs on, instead of the workspace's. */
  projects?: PlaywrightTestConfig['projects'];
}

/** Anything Playwright's own config takes, for every suite in the workspace. */
export type WorkspaceE2eSettings = PlaywrightTestConfig;

/**
 * The configuration every suite in a workspace shares, as a function each app's
 * `playwright.config.ts` calls with what is its own.
 *
 * `settings` is the workspace's, from its `playwright.base.ts`, and wins over
 * the defaults here: `use` is merged key by key, `projects` replaces the
 * default browser, and a `webServer` is started beside the app's dev server,
 * for a mock API or the like. Everything else is Playwright's own merge.
 */
export function defineWorkspaceE2eConfig(
  settings: WorkspaceE2eSettings = {},
): (options: AngularAppE2eOptions) => PlaywrightTestConfig {
  const { projects: sharedProjects, ...shared } = settings;

  return ({ project, port, testDir = './e2e', projects }) => {
    const baseURL = `http://localhost:${port}`;
    const isCI = !!process.env['CI'];

    return defineConfig(
      {
        testDir,
        fullyParallel: true,

        // A `test.only` that reaches CI silently shrinks the suite to one test
        // and still reports green. Failing the run is the only honest response.
        forbidOnly: isCI,

        retries: isCI ? 2 : 0,
        workers: isCI ? 1 : undefined,
        reporter: isCI ? [['github'], ['html', { open: 'never' }]] : [['list']],

        use: {
          baseURL,
          trace: 'on-first-retry',
          screenshot: 'only-on-failure',
        },

        projects: projects ??
          sharedProjects ?? [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],

        webServer: {
          // Libraries are consumed from dist/, and `ng serve` does not build
          // them. The app's `pree2e` hook builds them first; this command
          // assumes it has.
          command: `npx ng serve ${project} --port ${port} --configuration development`,
          url: baseURL,
          // Locally, reuse a server the developer already has running. In CI
          // there is never one to reuse, and silently attaching to a stale
          // process is how a suite passes against last week's build.
          reuseExistingServer: !isCI,
          timeout: 180_000,
          stdout: 'pipe',
          stderr: 'pipe',
        },
      },
      shared,
    );
  };
}
