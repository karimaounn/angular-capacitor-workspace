import type { PlaywrightTestConfig } from '@playwright/test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineWorkspaceE2eConfig } from '../src/config';

const SHOP = { project: 'shop', port: 4201 };

/** Playwright's merge always leaves an array. */
const servers = (config: PlaywrightTestConfig) =>
  [config.webServer].flat() as Array<{ command: string; reuseExistingServer?: boolean }>;

describe('defineWorkspaceE2eConfig', () => {
  beforeEach(() => vi.stubEnv('CI', ''));
  afterEach(() => vi.unstubAllEnvs());

  it('serves the project on its port, and points the tests at it', () => {
    const config = defineWorkspaceE2eConfig()(SHOP);
    expect(servers(config)).toHaveLength(1);
    expect(servers(config)[0]!.command).toBe(
      'npx ng serve shop --port 4201 --configuration development',
    );
    expect(config.use?.baseURL).toBe('http://localhost:4201');
    expect(config.testDir).toBe('./e2e');
    expect(config.projects?.map(({ name }) => name)).toEqual(['chromium']);
  });

  it('never reuses a server in CI, nor lets a test.only through', () => {
    expect(servers(defineWorkspaceE2eConfig()(SHOP))[0]!.reuseExistingServer).toBe(true);
    vi.stubEnv('CI', 'true');
    const config = defineWorkspaceE2eConfig()(SHOP);
    expect(servers(config)[0]!.reuseExistingServer).toBe(false);
    expect(config.forbidOnly).toBe(true);
    expect(config.retries).toBe(2);
  });

  it('lets the workspace’s settings win, keeping the rest', () => {
    const config = defineWorkspaceE2eConfig({
      retries: 5,
      use: { locale: 'fr-FR' },
      webServer: { command: 'npm run mock-api', url: 'http://localhost:9000' },
    })(SHOP);
    expect(config.retries).toBe(5);
    expect(config.use).toMatchObject({ locale: 'fr-FR', baseURL: 'http://localhost:4201' });
    expect(servers(config).map(({ command }) => command)).toEqual([
      expect.stringContaining('ng serve shop'),
      'npm run mock-api',
    ]);
  });

  it('replaces the default browser with the workspace’s, and that with the project’s', () => {
    const define = defineWorkspaceE2eConfig({ projects: [{ name: 'firefox' }] });
    expect(define(SHOP).projects).toEqual([{ name: 'firefox' }]);
    expect(define({ ...SHOP, projects: [{ name: 'phone' }] }).projects).toEqual([
      { name: 'phone' },
    ]);
  });
});
