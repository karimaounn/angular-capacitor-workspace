import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as semver from 'semver';
import { describe, expect, it } from 'vitest';
import { ANGULAR_LINE } from '../src/policy/versions';
import { CLI } from '../src/utils/commands';
import { OWN_PACKAGE } from '../src/utils/own-package';

interface PackageManifest {
  name: string;
  version: string;
  bin?: Record<string, string>;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

function readManifest(...segments: string[]): PackageManifest {
  return JSON.parse(readFileSync(join(__dirname, '..', ...segments), 'utf8')) as PackageManifest;
}

const manifest = readManifest('package.json');
const createManifest = readManifest('..', 'create', 'package.json');

/** The runtime packages the plugins install, by directory. */
const RUNTIME = ['api', 'auth', 'i18n', 'playwright', 'theming'] as const;

/** The ones that are Angular libraries. The rest run in Node, beside an app. */
const ANGULAR_RUNTIME = ['api', 'auth', 'i18n', 'theming'] as const;

/**
 * The package's major is the Angular major it generates for: 22.x generates
 * Angular 22 workspaces, 23.0.0 ships with Angular 23. Minor and patch are
 * ours. Each of these is one line to forget when cutting a new major, and each
 * failure mode is silent — a 23.x release that still runs Angular 22's
 * skeletons, or installs into a workspace it cannot serve.
 */
describe('release line', () => {
  it('majors with the Angular line it generates for', () => {
    expect(String(semver.major(manifest.version))).toBe(ANGULAR_LINE);
  });

  it('peers the same Angular major, so npm and ng update refuse a mismatch', () => {
    expect(manifest.peerDependencies?.['@angular/core']).toBe(`^${ANGULAR_LINE}.0.0`);
  });

  it("runs the same Angular major's schematics", () => {
    for (const name of [
      '@angular-devkit/core',
      '@angular-devkit/schematics',
      '@schematics/angular',
    ]) {
      const range = manifest.dependencies?.[name];
      expect(range, name).toBeDefined();
      expect(String(semver.minVersion(range!)?.major), name).toBe(ANGULAR_LINE);
    }
  });

  // A workspace depends on the generator by `OWN_PACKAGE` and its scripts call
  // `CLI`, so either one drifting from the manifest generates a workspace that
  // cannot install, or scripts naming a binary that is not there.
  it('names itself and its binary as the generated workspace does', () => {
    expect(manifest.name).toBe(OWN_PACKAGE);
    expect(Object.keys(manifest.bin ?? {})).toEqual([CLI]);
  });

  it('versions the /create shell in lockstep', () => {
    expect(createManifest.version).toBe(manifest.version);
    expect(createManifest.dependencies?.['@angular-capacitor-workspace/cli']).toBe(
      manifest.version,
    );
  });

  // A generated workspace depends on `^` the generator's version of each, so a
  // runtime package that fell out of step would resolve to a release that
  // does not exist, or one older than its generator expects.
  it.each(RUNTIME)('versions @angular-capacitor-workspace/%s in lockstep', (dir) => {
    expect(readManifest('..', dir, 'package.json').version).toBe(manifest.version);
  });

  it.each(ANGULAR_RUNTIME)(
    'peers the same Angular major from @angular-capacitor-workspace/%s',
    (dir) => {
      const runtime = readManifest('..', dir, 'package.json');
      expect(runtime.peerDependencies?.['@angular/core']).toBe(`^${ANGULAR_LINE}.0.0`);
      expect(runtime.peerDependencies?.['@angular/common']).toBe(`^${ANGULAR_LINE}.0.0`);
    },
  );
});

/**
 * `ng update` runs a migration only when the installed version is below its
 * `version` and the target is at or above it. So a migration carries the
 * version of the release that ships it: lower, and workspaces already on that
 * version never run it; higher, and the release ships it without running it.
 *
 * Which release ships it is read from the CHANGELOG, where every migration is
 * named. Until the release is cut it sits under `## [Unreleased]` and only has
 * to be above the version already out, because `npm run bump` sets it exactly.
 * `dependency-policy` is always the current version: bump moves it every time.
 */
describe('migrations', () => {
  const { schematics } = JSON.parse(
    readFileSync(join(__dirname, '..', 'src', 'migrations.json'), 'utf8'),
  ) as { schematics: Record<string, { version?: string }> };

  // Newest first. `version` is undefined for `## [Unreleased]`.
  const sections = readFileSync(join(__dirname, '..', '..', '..', 'CHANGELOG.md'), 'utf8')
    .split(/^## /m)
    .slice(1)
    .map((body) => ({ version: /^\[(\d+\.\d+\.\d+[^\]]*)\]/.exec(body)?.[1], body }));

  it('versions every migration as the release that ships it', () => {
    for (const [name, { version }] of Object.entries(schematics)) {
      // Runs on every update, so `npm run bump` moves it to every release.
      if (name === 'dependency-policy') {
        expect(version, name).toBe(manifest.version);
        continue;
      }
      // The oldest mention is the release that introduced it; later entries may refer back.
      const shipped = sections.findLast((section) => section.body.includes(`\`${name}\``));
      expect(shipped, `${name} is not named in CHANGELOG.md`).toBeDefined();
      expect(semver.valid(version), `${name}: version`).not.toBeNull();

      if (shipped!.version === undefined) {
        expect(String(semver.major(version!)), name).toBe(ANGULAR_LINE);
        expect(
          semver.gt(version!, manifest.version),
          `${name} must be above ${manifest.version}`,
        ).toBe(true);
      } else {
        expect(version, name).toBe(shipped!.version);
      }
    }
  });
});

/**
 * npm packs a LICENSE only from the package's own directory, and MIT requires
 * the notice to travel with the code. So each package carries a copy of the
 * root file, and a copy that drifts from it is a licence nobody chose.
 */
describe('licence', () => {
  const root = readFileSync(join(__dirname, '..', '..', '..', 'LICENSE'), 'utf8');

  it.each(['cli', 'create', ...RUNTIME])('ships the root LICENSE with %s', (name) => {
    expect(readFileSync(join(__dirname, '..', '..', name, 'LICENSE'), 'utf8')).toBe(root);
  });
});
