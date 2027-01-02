import type { Policy } from './types';
import { VERSIONS } from './versions';

/**
 * The dependency policy for generated workspaces.
 *
 * This is the file you patch. It holds data and no logic: adding a remedy for a
 * new advisory is an edit here plus a release, and nothing else in the package
 * changes. `doctor --fix` then carries the edit into workspaces that already
 * exist, which is the difference between patching future projects and patching
 * every project.
 *
 * Every entry below was verified against the live registry on `reviewed`, by
 * generating the affected matrix row, resolving a lockfile and running
 * `npm audit`. Entries carry the evidence rather than the anecdote, because an
 * unverified remedy is indistinguishable from a superstition six months later.
 */
export const POLICY: Policy = {
  reviewed: '2027-01-02',

  /**
   * Tier 1 — never installed.
   *
   * The strongest remedy is not installing the package. Each rule needs a
   * reason and a set of guards naming when the package is legitimate.
   */
  prune: [
    {
      packages: ['@angular-devkit/build-angular'],
      reason:
        'Angular 22 does not install it: `ng new` plus `ng generate ' +
        'application` yields only @angular/build, and every builder emitted by ' +
        'this generator is an @angular/build:* builder — Storybook included, ' +
        'since the design system moved to @storybook/angular-vite. It is ' +
        "Angular's deprecated webpack toolchain, and the root of the braces " +
        'chain accepted below. Verified 2026-10-03: the `lib-only` row with ' +
        'the Vite framework installs none of it and audits clean.',
      // The webpack framework, @storybook/angular, declares it a REQUIRED peer,
      // so npm reinstalls it there no matter what we delete. Workspaces
      // generated before the switch still run the webpack framework, and its
      // builders in angular.json are the witness — the `storybook` feature token
      // is not, because it is on for both frameworks.
      unlessUsing: ['@storybook/angular:*', '@angular-devkit/build-angular:*'],
    },
    {
      packages: ['@angular-devkit/architect', '@angular-devkit/core'],
      reason:
        'Angular 22 does not declare them: they arrive through @angular/cli ' +
        'and @angular/build, which depend on them at exact versions. ' +
        'Verified 2026-09-19: a ' +
        'generated workspace without Storybook audits clean with these absent.',
      // Required peers of both Storybook frameworks — npm puts them back
      // whatever we delete, so with Storybook on, pruning is not available.
      unlessUsing: ['storybook', '@angular-devkit/build-angular:*'],
    },
    {
      packages: ['express', '@types/express'],
      reason:
        'Only a Node SSR server entry point uses these. The marketing app is ' +
        'generated with outputMode "static" and no server.ts, so there is ' +
        'nothing for a server to serve.',
      unlessUsing: ['ssr:server'],
    },
    {
      packages: ['@angular/animations'],
      reason:
        'Angular 22 deprecates the package in favour of `animate.enter` and ' +
        '`animate.leave`, and nothing a generated workspace emits imports it. ' +
        'It was once declared as a Storybook peer pin alongside the devkit ' +
        'packages, but the webpack Storybook framework marks it OPTIONAL (as ' +
        'does @angular/platform-browser), so npm installed it only because we ' +
        'asked. Verified 2026-09-23: with the declaration gone the install ' +
        'still resolves with no ERESOLVE, `npm ls @angular/animations` is ' +
        'empty, and one deprecation warning disappears from every install. ' +
        'The Vite framework that replaced it peers the package as REQUIRED, so ' +
        'workspaces with Storybook install it again as of 2026-10-03 — but as ' +
        "Storybook's choice, not as a line in this manifest, which is the " +
        'part this rule controls.',
      // Not a security remedy — the ladder is the right shape for "a package we
      // should not be installing" whatever the reason, and this is the only rung
      // that reaches workspaces that already exist.
      //
      // The guard matters here in a way it does not for express: a workspace
      // that has been alive for a year may have grown a real `provideAnimations`
      // call, and `doctor --fix` must not delete the package out from under it.
      // The import is the independent witness, not the dependency entry.
      unlessUsing: ['animations'],
    },
    {
      packages: ['ng-packagr'],
      reason:
        'Deprecated since 22.3.0 (2026-12-10) in favour of the Angular CLI ' +
        "library builder, @angular/build:library, which Angular's library " +
        'schematic writes from @schematics/angular 22.3.1 on, and so the design ' +
        'system this generator creates. Only the old ng-packagr builders load it; ' +
        '@angular/build peers it as OPTIONAL. Not a security remedy: the ladder ' +
        'is the only rung that reaches workspaces that already exist, once ' +
        "Angular's `use-library-builder` migration has moved their libraries " +
        'off it (that migration removes it too, but only when it ran).',
      // The builders are the witness, as for build-angular: a workspace
      // generated before 22.11 builds its design system with ng-packagr until
      // someone migrates it, and `doctor --fix` must not pull the package out
      // from under that build.
      unlessUsing: ['@angular/build:ng-packagr', '@angular-devkit/build-angular:ng-packagr'],
    },
  ],

  /**
   * Tier 2 — a real dependency drags in a bad version; pin the transitive.
   *
   * Scoped, always. `{ sockjs: { uuid: ... } }` rewrites uuid only beneath
   * sockjs; a bare `{ uuid: ... }` would rewrite every uuid in the tree.
   */
  overrides: [
    {
      spec: { '@storybook/builder-webpack5': { 'webpack-dev-middleware': '^7.4.6' } },
      advisories: ['GHSA-g84c-rxfj-3j2c'],
      reason:
        '@storybook/angular -> @storybook/builder-webpack5 -> ' +
        'webpack-dev-middleware@6. A publicPath that does not end in a slash ' +
        'lets a request walk out of the served root, so the dev server hands ' +
        'back arbitrary files to anyone who can reach it. The advisory covers ' +
        '<7.4.5 and 8.0.0-8.2.x, which leaves the entire 6.x line vulnerable ' +
        'with nothing to upgrade to: the fix only exists across a major. ' +
        'builder-webpack5 still declares `^6.1.2` as of Storybook 10.6.1 ' +
        '(latest), so there is no upstream release to wait for. 7.4.6 needs ' +
        'node >= 18.12 and a generated workspace already requires >= 24.8. ' +
        'Verified 2026-09-30: the override takes the `full` and `lib-only` ' +
        'rows from 1 high advisory to 0, with no ERESOLVE. Generated ' +
        'workspaces have used the Vite framework since 2026-10-03, which has ' +
        'no builder-webpack5; this stays for the ones generated before, which ' +
        '`doctor --fix` reaches.',
      // The webpack framework's builders, not the `storybook` token, which is
      // on for the Vite framework too and would write an override for a
      // package the tree does not have.
      onlyWhen: ['@storybook/angular:*'],
    },
    {
      spec: { xcode: { uuid: '^11.1.1' } },
      advisories: ['GHSA-w5hq-g745-h8pq'],
      reason:
        '@capacitor/cli -> xcode@3 -> uuid@7.0.3. xcode is a dependency of the ' +
        'CLI itself, not of @capacitor/ios, so the chain exists on any mobile ' +
        'target including android-only. npm offers only `audit fix --force`, ' +
        'which downgrades @capacitor/cli to 8.4.3 — a breaking change to fix a ' +
        'dev-time uuid call. xcode uses uuid to mint pbxproj object ids. ' +
        'Verified 2026-09-19: the override takes the mobile row from 3 ' +
        'moderate advisories to 0.',
      onlyWhen: ['mobile'],
    },
    {
      spec: { '@angular/build': { vite: '^8.3.7' } },
      advisories: [
        'GHSA-p4f5-76q4-ffq7',
        'GHSA-rq7h-c2jc-7f22',
        'GHSA-vfpm-58rq-9qcg',
        'GHSA-9jrq-w75r-8gcw',
        'GHSA-698v-4r3x-3vcv',
        'GHSA-r825-w8mm-5pxw',
        'GHSA-587h-7wmj-h5pm',
      ],
      reason:
        '@angular/build -> vite. Angular pins vite at an exact version, not a ' +
        'range, so npm cannot move it: 8.3.0 on 22.2.0-22.2.4, 8.3.5 on ' +
        '22.2.5-22.2.8 and 8.3.8 from 22.3.0. Six advisories landed against ' +
        '8.3.0-8.3.2, fixed in 8.3.3 (2026-10-06), and this override was ' +
        'written at `^8.3.3` from 22.10.0: files outside `server.fs.allow` served ' +
        'when a project path matches a system path (GHSA-rq7h-c2jc-7f22), the ' +
        'first bytes of files outside `server.fs` exposed through ' +
        '`?vite-wasm-instance` (GHSA-vfpm-58rq-9qcg), cross-origin script ' +
        'execution through custom middleware (GHSA-9jrq-w75r-8gcw), and three ' +
        'in the bundled launch-editor on Windows (GHSA-698v-4r3x-3vcv, ' +
        'GHSA-r825-w8mm-5pxw, GHSA-587h-7wmj-h5pm). Then GHSA-p4f5-76q4-ffq7, ' +
        'critical, against 8.3.0-8.3.6: a dev server exposed to the network ' +
        'permits remote code execution. Fixed in 8.3.7 (2026-11-09). `^8.3.3` ' +
        'lets a lockfile keep the 8.3.5 that Angular 22.2.5-22.2.8 pins, so the ' +
        'floor of the range is what moved. All of it is the dev server: ' +
        'nothing reaches production output. Verified 2026-12-17: a lockfile of ' +
        '@angular/build 22.2.8 with vite locked at 8.3.5 keeps 8.3.5 under ' +
        '`^8.3.3` and resolves 8.4.4 under `^8.3.7`, which is what a fresh ' +
        'resolve already gives the shared copy vitest and Storybook use, and ' +
        'every row audits clean. The policy rewrites the `^8.3.3` shape where ' +
        'it finds it, so no retired entry lists it. Once the 22.2 line is old ' +
        'enough not to matter, move this to `retired`.',
      // Where @angular/build runs, which is every workspace this generator has
      // written; the guard is what keeps it from being written somewhere it
      // has no parent.
      onlyWhen: ['@angular/build:*'],
    },
    {
      spec: {
        '@angular/build': { semver: '^7.8.6' },
        '@angular/cli': { semver: '^7.8.6' },
      },
      advisories: ['GHSA-rfgr-cjwv-66j6'],
      reason:
        '@angular/build -> semver and @angular/cli -> semver. A ReDoS in range ' +
        'parsing, moderate, against semver 7.0.0-7.8.5 and fixed in 7.8.6. ' +
        'Both packages pin semver at an exact version: 7.8.5 on the 22.2 line, ' +
        '7.8.6 from 22.3.0. So a workspace whose lockfile holds Angular 22.2 ' +
        'keeps a nested 7.8.5 under each of them, beside a hoisted 7.8.6 the ' +
        'rest of the tree resolves. Both are dev-time tools that parse ranges ' +
        'from manifests, never from a request. Verified 2026-12-17: a lockfile ' +
        'of both at 22.2.8 reports the advisory three times, and with this ' +
        'entry the nested copies are gone and the audit is clean. Retire it ' +
        'with the vite pin above, once the 22.2 line is old enough not to ' +
        'matter.',
      // As for vite: @angular/build runs in every workspace this generator has
      // written, and @angular/cli is in every one of them too.
      onlyWhen: ['@angular/build:*'],
    },
    {
      spec: { '@angular-devkit/build-angular': { semver: '^7.8.6' } },
      advisories: ['GHSA-rfgr-cjwv-66j6'],
      reason:
        '@angular-devkit/build-angular -> semver, the same advisory and the ' +
        'same exact pins as the rule above (7.8.5 on 22.2, 7.8.6 from 22.3). ' +
        'build-angular is in a tree only where the webpack Storybook framework ' +
        'forces it as a peer (see the prune rule), in workspaces generated ' +
        'before 2026-10-03.',
      // Where the prune rule keeps build-angular: the webpack framework's
      // builders, and build-angular's own.
      onlyWhen: ['@storybook/angular:*', '@angular-devkit/build-angular:*'],
    },
    {
      spec: { '@scalar/json-magic': { undici: '^7.30.1' } },
      advisories: ['GHSA-xjj6-f33q-929c', 'GHSA-4qv8-2p9j-2685', 'GHSA-f72v-6w45-q472'],
      reason:
        'orval -> @scalar/json-magic -> undici. Three advisories landed against ' +
        'undici 7.x on 2026-10-23, one high (a denial of service through an ' +
        'unhandled error on excessive content-encodings) and two moderate ' +
        '(unbounded memory in the EventSource parser, and a Subresource ' +
        'Integrity bypass through non-lowercase algorithm tokens), all fixed in ' +
        '7.30.1. orval 8.44.0 and below depend on @scalar/json-magic ^0.15.6 ' +
        'themselves, beside the copy @scalar/openapi-parser pins, and 0.15.7 ' +
        'pins undici at exactly 7.29.1, which `npm update undici` cannot move. ' +
        'So the override 22.10.0 retired is back: every codegen workspace that ' +
        'release generated has the three. Verified 2026-10-25: a lockfile of ' +
        'orval 8.44.0 reports all of them, and the `full` row has failed the ' +
        'sweep on them since 2026-10-24; with this entry both copies of ' +
        'json-magic in that tree (0.15.7 and 0.17.0) resolve undici 7.30.1 and ' +
        'the audit is clean. That holds 0.17.0 below the 8.12.3 it pins itself, ' +
        'which is harmless: both versions import only `Agent` and `fetch` from ' +
        'undici, which 7.30.1 has, and orval generates a client under it. orval ' +
        '8.45.0 (2026-10-25) moves its own json-magic to ^0.16.1, which pins ' +
        '7.30.1, so a fresh resolve is clean without this entry; it stays for ' +
        'the lockfiles that hold 8.44.0 and below, which `doctor --fix` reaches, ' +
        'and it rewrites the ^7.29.0 and ^7.29.1 shapes earlier releases wrote, ' +
        'which is why the two retired entries 22.10.0 listed for them are gone: ' +
        'doctor skips a retired entry wherever a live rule owns the parent. ' +
        'Retire it again only once json-magic below 0.16.1 is old enough not to ' +
        'matter, one retired entry per shape it has had, as 22.10.0 did.',
      // Where orval is. It never reaches a workspace without codegen, and the
      // guard is what keeps the pin from being written where it has no parent.
      onlyWhen: ['codegen'],
    },
    {
      spec: { orval: { 'js-yaml': '^4.3.3' } },
      advisories: ['GHSA-2xrw-5p2q-h55j'],
      reason:
        'orval -> js-yaml. A YAML document whose mapping keys repeat an alias ' +
        'exhausts the heap and kills the process, high, against js-yaml 3.x ' +
        'below 3.15.3 and 4.x below 4.3.3 (published 2026-12-30). orval pins ' +
        'js-yaml at exactly 4.3.2, its latest release (8.57.0) included, so ' +
        '`npm update` cannot move it and there is no upstream release to take. ' +
        "orval parses the workspace's own OpenAPI document with it at " +
        'development time; nothing reaches production output. Verified ' +
        '2027-01-02: lockfiles of orval 8.34.0, 8.45.0 and 8.57.0 each report ' +
        'the advisory, and with this entry each resolves js-yaml 4.4.1 and ' +
        'audits clean, a lockfile that already held 4.3.2 included. orval ' +
        '8.57.0 generates an Angular client from a YAML document under it. ' +
        'Retire it once orval versions that pin js-yaml below 4.3.3 are old ' +
        'enough not to matter.',
      // Where orval is, as for undici above.
      onlyWhen: ['codegen'],
    },
  ],

  /**
   * Tier 3 — the direct range permits a bad version; raise the minimum.
   *
   * A caret range is not a floor. npm resolves the highest version that
   * satisfies every constraint in the tree, and a peer elsewhere can drag a
   * caret range down onto a vulnerable release.
   */
  floors: [
    {
      package: '@types/node',
      min: '24.0.0',
      range: VERSIONS['@types/node'].range,
      reason:
        'Angular writes @types/node itself whenever a project has a server ' +
        "target — `^20.17.19` on the 22.1 line, its own tooling's floor — and it " +
        'does so on its own, so the pin the e2e plugin adds, which keeps a range ' +
        'that is already there, is not the last word. A generated workspace ' +
        'declares `node >= 24.8.0`, ' +
        'so those are types for a Node it refuses to run, and vitest 5 peers ' +
        '`@types/node: ^22.0.0 || >=24.0.0`, which `^20` cannot satisfy: the ' +
        'install failed ERESOLVE and nothing was written. The policy runs after ' +
        'the whole overlay, which is what makes this the rung that holds — and ' +
        'the one that reaches workspaces already generated with `^20`.',
    },
    {
      package: 'vitest',
      min: '4.1.11',
      range: '^4.1.11',
      advisories: ['GHSA-82fw-gwwq-j7x9'],
      reason:
        'Path traversal / arbitrary file read via the @vitest/mocker redirect ' +
        'mock, affecting vitest <= 4.1.10. Verified 2026-09-19: under Storybook, ' +
        'npm backtracks the `^4.0.8` Angular used to emit onto 4.1.10 ' +
        '(vulnerable) to satisfy the rest of the tree, so the caret alone does ' +
        'not hold. The floor does. Generated workspaces now pin the 5.x line ' +
        '(see policy/versions.ts), which is unaffected and sits above this ' +
        'floor; the floor stays for workspaces still on 4.x.',
    },
  ],

  /**
   * Tier 4 — knowingly shipped, with an expiry.
   *
   * `until` is enforced, not advisory: an expired entry fails generation and
   * `doctor` wherever its `onlyWhen` holds, and fails this repo's own tests
   * everywhere. Empty is the correct state; an entry here is a debt with a date.
   */
  accepted: [
    {
      id: 'GHSA-vfj7-8cjw-p6xm',
      packages: ['braces'],
      reason:
        '@angular-devkit/build-angular -> [webpack-dev-server ->] ' +
        'http-proxy-middleware -> micromatch -> braces. A deeply nested brace ' +
        'pattern overflows the stack in braces <= 3.0.3, and 3.0.3 is the latest ' +
        'release: there is no fixed version to pin, and no override reaches ' +
        'one — micromatch 4.0.8 (latest) needs braces ^3.0.3 and ' +
        'http-proxy-middleware 4.2.0 (latest) still uses micromatch. The chain ' +
        'exists only where the webpack Storybook framework forces the devkit ' +
        'peer (see the prune rule above), and it lives in the dev server proxy, ' +
        "which matches patterns from the developer's own proxy config, never " +
        'from a request. Nothing here reaches production output. Since ' +
        '2026-10-03 no generated workspace has the chain — the design system ' +
        'uses @storybook/angular-vite — so this entry covers only workspaces ' +
        'generated before, whose `audit:policy` would otherwise fail on it. ' +
        'Revisit when braces publishes a fix. At `until`, remove it along with ' +
        'the webpack-dev-middleware override and the `@storybook/angular:*` ' +
        'guard on the build-angular prune: by then a workspace still on the ' +
        'webpack framework has had six months to move.',
      until: '2027-04-03',
      // The webpack framework's builders, as on the override and the prune.
      // Unscoped, its expiry would fail generation of Vite workspaces too,
      // which have no braces to accept.
      onlyWhen: ['@storybook/angular:*'],
      devOnly: true,
    },
  ],

  /**
   * Overrides a release wrote and the policy no longer does.
   *
   * When an override leaves the list above and has shipped, it moves here, so
   * `doctor --fix` can take it out of the workspaces that have it. It does so
   * only where it can show the pin does nothing: an exact match to what was
   * released, and its parent package absent from the lockfile. A parent still
   * in the tree keeps its pin, because there the pin may still be holding.
   * Live overrides whose `onlyWhen` no longer holds are removed on the same
   * terms, and need no entry here.
   */
  retired: [
    {
      spec: { sockjs: { uuid: '^11.1.1' } },
      lastShipped: '22.4.0',
      reason:
        'GHSA-w5hq-g745-h8pq via @angular-devkit/build-angular -> ' +
        'webpack-dev-server 5 -> sockjs -> uuid@8, written into every Storybook ' +
        'workspace from 22.0.0. build-angular 22.2 moved to webpack-dev-server ' +
        '6, which dropped sockjs, so a lockfile past 22.1 has nothing for it to ' +
        'pin. One still on 22.1 has sockjs, and keeps the override.',
    },
  ],

  /**
   * The npm >= 11.6 lifecycle-script allowlist, emitted as `allowScripts`.
   *
   * An allowlist, not a denylist. The default posture for a generated project
   * is that a transitive dependency cannot run code at install time; the
   * entries below are the packages that genuinely need a native postinstall,
   * and a fifth requires a deliberate edit here.
   *
   * This is the one rung that is preventative rather than reactive — it bounds
   * the blast radius of an advisory that does not exist yet, which is the only
   * kind worth defending against in advance.
   *
   * Generated CI runs `npm ci --strict-allow-scripts`, which turns an
   * uncovered install script into a hard error rather than a warning.
   */
  allowScripts: {
    '@parcel/watcher': true,
    esbuild: true,
    lmdb: true,
    'msgpackr-extract': true,
  },
};
