# Changelog

Every package in this repository is released together at the same version. The
major is the Angular major they generate for — 22.x is Angular 22 — so a
breaking change within a line lands as a minor. See [Versioning](CONTRIBUTING.md#versioning).

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [22.15.1] — 2027-01-02

### Fixed

- **`js-yaml` is overridden to `^4.3.3` beneath `orval`, in workspaces with
  `--codegen`.** A high advisory landed against js-yaml below 4.3.3 on
  2026-12-30: a crafted YAML document exhausts the heap and kills the process
  (GHSA-2xrw-5p2q-h55j). orval pins `4.3.2` exactly, in its latest release too,
  so `npm update` cannot move it, and generating a workspace with `--codegen`
  failed the audit. orval reads only the workspace's own OpenAPI document with
  it, at development time. `ng update` or `doctor --fix` writes the override
  into existing workspaces.

## [22.15.0] — 2026-12-30

### Added

- **`@angular-capacitor-workspace/api`, a package with the code behind the
  generated API client.** Each app used to get an `api-client.ts` to maintain,
  which sent the request and nothing more, so every app wrote the rest itself.
  The package sends requests to `api.baseUrl` in the app's environment, tries a
  read again twice when the API is briefly unreachable, gives up on one with no
  response within 60 seconds (`timeout` and `retries` beside `baseUrl` change
  both), and fails with an `ApiError`: an `HttpErrorResponse` with a `code` to
  branch on, and the API's own explanation in `detail`. A request that changes
  something is never sent twice, and uploads and binary downloads have no time
  limit.

- **Each app can have its own OpenAPI document.** `OPENAPI_SPEC` held one for
  the whole workspace, so two apps with different APIs meant editing orval's
  configuration by hand. It is `spec` in `api.config.ts` now, per app.
  `OPENAPI_SPEC` still overrides it, for every app, and `OPENAPI_SPEC_<APP>` for
  one.

### Changed

- **The `codegen` schematic writes one settings file, `api.config.ts`, in place
  of `orval.config.ts` and an `api-client.ts` in every app.** It says where each
  app's OpenAPI document is, and is committed, so a fresh clone generates its
  client without setting a variable first. The installed `codegen` command
  configures orval, so an update of the package reaches it. When a document at
  a URL cannot be fetched, a build now goes on with the client it generated
  last, and says so.

  Existing workspaces are left as they are, and keep working. To adopt all of
  this, delete `orval.config.ts` and each app's `src/api/api-client.ts`, run
  `ng generate @angular-capacitor-workspace/cli:codegen`, then `npm install`,
  and set each `spec` in `api.config.ts`. A base URL set in `api-client.ts` goes
  in the app's environment, and headers in an HTTP interceptor. A workspace from
  22.5 or earlier also removes its `codegen` and `codegen:optional` scripts
  first, so the schematic writes the new ones. The generated services and their
  imports do not change, and code that handles an `HttpErrorResponse` goes on
  working.

## [22.14.0] — 2026-12-30

### Added

- **`ng generate @angular-capacitor-workspace/cli:e2e` adds Playwright suites to
  a workspace that has none.** `--e2e playwright` was only an option of the
  schematics that create projects, so there was no way to add end-to-end tests
  to an app that existed, and an app generated later had none unless the option
  was passed again. In a workspace created without it, passing it wrote a config
  that imported a `playwright.base.ts` that was not there. It is a plugin now:
  it covers every app and site in the workspace, or the ones in `--projects`,
  and every one generated afterwards. `ng add … --e2e playwright` gives the
  existing apps suites too, where it used to write only the base config. A
  project with a Playwright config of its own is left alone.
- **`@angular-capacitor-workspace/playwright`, a package with what each
  workspace used to get a copy of.** `defineWorkspaceE2eConfig` is the shared
  configuration, `auditReachablePages` and `auditPage` are the AXE audit, and
  `collectBrowserErrors` catches uncaught exceptions and `console.error`. A
  workspace's `playwright.base.ts` now holds only its own settings, so a fix to
  the rest arrives with an update of the package.

  Existing workspaces are left as they are, and keep working. To adopt both,
  run `ng generate @angular-capacitor-workspace/cli:e2e`, then `npm install`. It
  replaces a `playwright.base.ts` nobody has edited, and for an edited one
  prints how to move the changes over. It writes the specs a project is
  missing, and leaves the ones it has.

- **Apps get an accessibility suite, as sites have.** `e2e/a11y.spec.ts` runs
  AXE on every page reachable from the home page, in light and dark, and the
  smoke test also fails on a browser error. New suites only; the command above
  adds `a11y.spec.ts` to an existing one.

### Changed

- **The `app` and `marketing` schematics no longer take `--e2e`.** A project
  generated into a workspace with the plugin gets a suite without it. Before:
  `ng generate @angular-capacitor-workspace/cli:app admin --e2e playwright`.
  After: `ng generate @angular-capacitor-workspace/cli:app admin`, preceded once
  by `ng generate @angular-capacitor-workspace/cli:e2e` where the workspace has
  no suites. `create --e2e playwright` and `GenerateOptions.e2e` are unchanged.

### Fixed

- **Playwright's reports are ignored by git, and uploaded by CI.** Since 22.6
  each project has its own `package.json`, and Playwright writes
  `test-results/` and `playwright-report/` beside the nearest one, while
  `.gitignore` and the generated workflow still named the workspace root. A
  failed run left untracked files, and the CI job uploaded nothing. In an
  existing workspace, `ng generate @angular-capacitor-workspace/cli:e2e` adds the
  `.gitignore` entries; in the `e2e` job of `.github/workflows/ci.yml`, change
  the upload's `path` to `projects/**/playwright-report/` by hand.
- **Two generated e2e tests no longer fail now and then.** The theme suite's
  palette test read the picker's options without waiting for the app to render,
  and the site suite's skip-link test could press Enter before Angular had
  hydrated the page, when the link still navigates to the home page. Each failed
  about one run in twenty on a busy machine. New suites only. In an existing
  one, replace the two lines that read `options` in `e2e/theme.spec.ts` with
  `const other = await page.getByLabel('Palette').locator('option').nth(1).getAttribute('value');`,
  and in the skip-link test of a site's `e2e/site.spec.ts` add
  `await expect(page.locator('[ngh]')).toHaveCount(0);` after the `goto`.

## [22.13.0] — 2026-12-29

### Added

- **Theming gains a third dimension, contrast: `system`, `standard` or
  `more`.** `system` follows the device's `prefers-contrast: more`, as the
  colour scheme follows `prefers-color-scheme`, and the other two override it.
  `ThemeService` in `@angular-capacitor-workspace/theming` has a `contrast`
  signal and `resolvedContrast`, writes `data-contrast` on `<html>` and
  remembers the choice under `<prefix>.theme-contrast`; `themeStorageKeys()`
  returns that key as `contrast`, and the package exports `ThemeContrast`. The
  design system's `_semantic.scss` declares more contrast in every palette and
  mode (`$more-contrast-tokens` and the `more-contrast` mixin), each pairing in
  `src/config/contrast.ts` has a `more` level (7:1 for text, 4.5:1 for
  boundaries), the theme toggle has a Contrast picker, and Storybook a contrast
  toolbar. `check:contrast` checks the `more` level wherever the stylesheet
  has the `more-contrast` mixin, and says it checked standard contrast only
  where it does not. Many users turn on the OS's "increase contrast" setting,
  and the design system ignored it. A prerendered site follows it too, in
  CSS.

  Existing workspaces get the service and the checker with the new version.
  `ng generate @angular-capacitor-workspace/cli:theming` rewrites the binding
  (`lib/theme/theme.ts`, which now exports `THEME_CONTRAST_KEY` and
  `ThemeContrast`) and the script in each app's `index.html` that applies the
  stored contrast before the first paint. The rest is the workspace's and is
  left as it is. To adopt more contrast, copy from a newly generated design
  system: `$more-contrast-tokens`, the `more-contrast` mixin and the
  `data-contrast` selectors at the end of the `theme` mixin in
  `src/styles/_semantic.scss`; the `more` levels in `src/config/contrast.ts`;
  the Contrast picker in `src/lib/theme/theme-toggle.*`; and the `contrast`
  toolbar and decorator lines in `.storybook/preview.ts`. Then run
  `npm run check:contrast`.

### Changed

- **The marketing site is called `marketing` by default when `create` asks for
  its name.** It was `site`, which said nothing about which project it was in a
  workspace that has apps too. Only the interactive question changes:
  `--marketing <name>` still takes the name it is given, and existing
  workspaces are left as they are.

## [22.12.0] — 2026-12-17

### Changed

- **`ng update @angular-capacitor-workspace/cli@22` applies the dependency
  policy, so the upgrade is one command.** The new `dependency-policy`
  migration does what `doctor --fix` did after it: it brings `package.json` in
  line with the policy the release ships and, if anything changed, queues
  `npm install`. It runs on every update to a new release, and leaves a
  workspace that already matches as it is. `doctor --fix` stays for an upgrade
  that did not go through `ng update`, such as `npm install` or a bot's version
  bump. Existing workspaces get it on their next `ng update`; the generated
  README, AGENTS.md and CI comment describing the upgrade change for new
  workspaces only.

### Fixed

- **The vite override beneath `@angular/build` moves from `^8.3.3` to
  `^8.3.7`.** GHSA-p4f5-76q4-ffq7 (critical, 2026-11) lets anyone who can
  reach a dev server exposed to the network run code on it, in vite
  8.3.0–8.3.6; 8.3.7 fixes it. Angular 22.2.5–22.2.8 pin vite at exactly
  8.3.5, and `^8.3.3` let a lockfile keep that copy. Angular 22.3 pins 8.3.8,
  so a fresh resolve was already clean; this reaches the lockfiles that still
  hold 22.2. `ng update` or `doctor --fix` rewrites the `^8.3.3` override.
- **semver is pinned to `^7.8.6` beneath `@angular/build`, `@angular/cli`
  and, where the webpack Storybook framework still installs it,
  `@angular-devkit/build-angular`.** GHSA-rfgr-cjwv-66j6 (moderate) is a ReDoS
  in range parsing in semver 7.0.0–7.8.5. All three pin semver at exactly
  7.8.5 on the 22.2 line and 7.8.6 from 22.3, so a workspace whose lockfile
  holds Angular 22.2 kept a nested vulnerable copy under each. The generator's
  own semver range moves from `^7.6.3` to `^7.8.6` for the same reason.
  `ng update` or `doctor --fix` adds the overrides; the generator's range
  arrives with the new version.

## [22.11.0] — 2026-12-12

### Changed

- **The design system builds with `@angular/build:library` instead of
  ng-packagr, and the generator needs `@schematics/angular` 22.3.1.** Its
  dependencies on `@angular-devkit/core`, `@angular-devkit/schematics` and
  `@schematics/angular` move from `^22.1.8` to `^22.3.1`. Angular's library
  schematic switched builders in 22.3.1 (2026-12-09), and ng-packagr was
  deprecated the day after. The SCSS sources that apps `@use '<lib>/styles'`
  are now mapped into `dist/<lib>/styles` by the `assets` of the library's
  `build` target in `angular.json`, where `ng-package.json` used to hold them.
  `ng generate @angular-capacitor-workspace/cli:ui-lib` in a workspace whose
  `@angular/build` range allows anything below 22.3.0, which has no `library`
  builder, raises it to Angular's range.

  Existing workspaces are left as they are: their design system keeps building
  with ng-packagr, which still works. To move it, with Angular at 22.3 or
  later, run `ng update @angular/cli --name use-library-builder`, Angular's own
  optional migration. It carries `ng-package.json`'s settings, the asset
  mapping included, into `angular.json`, deletes the file and removes
  `ng-packagr`; on a design system a 22.10 release generated it builds the same
  `dist/<lib>`, styles and all. `doctor --fix` removes `ng-packagr` too,
  wherever no `ng-packagr` builder is left (a new `POLICY.prune` rule).

### Fixed

- **A workspace with a design system generates again.** Since
  `@schematics/angular` 22.3.1 was published on 2026-12-09, every
  `npm create @angular-capacitor-workspace` with `--ui-lib`, or with a plugin
  that needs one, failed with "Expected /projects/ui/ng-package.json to exist":
  a fresh install resolves the new library schematic, which writes no
  `ng-package.json`. See the change above. A workspace that never got generated
  has nothing to update; run `create` again.
- **The Capacitor packages are pinned at `^8.7.1`, the first 8.x whose CLI
  uses tar 8.** From 2026-12-02, twenty-two advisories (twenty-one high) landed
  against the tar 7 line, most of them symlinks escaping the extraction
  directory, all fixed by 8.0.2, and `@capacitor/cli` 8.7.0 and below depend
  on `tar ^7.5.3`. The CLI extracts only its own bundled templates with it.
  8.7.1 (2026-12-11) changes nothing else. A fresh resolve already picks it, so
  the pin only makes that explicit.

  Existing workspaces with a mobile app keep 8.7.0 or below in their lockfile
  until it moves: run `npm update @capacitor/cli`, which brings tar 8.1.7 with
  it. `npm install` alone does not, and `doctor` cannot, since the Capacitor
  packages live in each mobile shell's own manifest.

- **`audit` no longer says no version escapes an advisory that names its
  fix.** Where npm's report gave a transitive package no parent, as it did for
  tar beneath `@capacitor/cli`, the proposed remedy fell through to accepting
  the advisory, with "No published version of tar escapes `<=8.0.1`", while
  8.1.7 was on the registry. It now proposes the override and says to find the
  parent with `npm ls`.

## [22.10.1] — 2026-10-25

### Fixed

- **The `undici` override beneath `@scalar/json-magic` is written again, at
  `^7.30.1`, in workspaces with `--codegen`.** Three advisories landed against
  undici 7.x on 2026-10-23 (GHSA-xjj6-f33q-929c, high; GHSA-4qv8-2p9j-2685
  and GHSA-f72v-6w45-q472, moderate), all fixed in 7.30.1. orval 8.44.0 and
  below bring their own `@scalar/json-magic` at `^0.15.6`, beside the one
  `@scalar/openapi-parser` pins, and 0.15.7 pins undici at exactly 7.29.1,
  which `npm update undici` cannot move. So the override 22.10.0 retired is
  back, three days later: every codegen workspace that release generated
  reports the three, and the `full` row has failed the sweep on them since
  2026-10-24. orval 8.45.0, published 2026-10-25, moves its own json-magic to
  `^0.16.1`, which pins 7.30.1, so a fresh resolve is clean without the
  override; it stays for the lockfiles that hold 8.44.0 and below. The one
  thing it changes beside the fix is `@scalar/json-magic` 0.17.0's undici,
  8.12.3 upstream, held at 7.30.1: both versions import only `Agent` and
  `fetch` from it, and orval generates a client under it.

  `doctor --fix` adds it, and rewrites the `^7.29.0` and `^7.29.1` shapes
  earlier releases wrote. The two entries 22.10.0 put in `POLICY.retired` for
  those shapes are gone: the live rule reaches every workspace they covered,
  and `doctor` skips a retired entry wherever a live rule owns the parent.

## [22.10.0] — 2026-10-22

### Added

- **Sign-in, as a plugin: `--auth cognito`, or
  `ng generate @angular-capacitor-workspace/cli:auth`.** Every app gets sign-in
  screens under `/auth` (sign in, create an account, reset a password, the
  account page), an account link in its header, `authGuard` and `guestGuard`
  for its routes, and `authInterceptor` on its `HttpClient`, which sends the
  token to the app's API and nowhere else. Prerendered sites are left out. Like
  translation and theming, it needs a design system, and it reaches every app
  generated after it.

  The code is a new runtime package, `@angular-capacitor-workspace/auth`,
  released with the others at the same version. Its main entry point works the
  same with any identity provider; the provider is a backend from another entry
  point, and Amazon Cognito (`@angular-capacitor-workspace/auth/cognito`, over
  SRP, through `amazon-cognito-identity-js`) is the first. The SDK is an
  optional peer, installed only where a workspace signs in with Cognito. What
  the workspace keeps is the design system's `src/config/auth.ts` (the
  provider, the ways to sign in, the routes, the token the API gets, the
  password policy), each app's environments (the user pool, empty until filled
  in, and the API that gets the token; below), the binding
  `src/lib/auth/auth.ts`, and the screens.

  `create` asks whether to add it when there is a design system and an app,
  then which provider and which ways to sign in. Each question is asked even
  while it has one answer, and offers only what is implemented: Cognito, and
  email and password. `--auth-methods password` is the flag for the second.
  The programmatic API takes `auth: 'cognito'` and `authMethods: ['password']`
  in `GenerateOptions`, and the package exports `AUTH_PROVIDER_CHOICES`,
  `isAuthProvider`, `isAuthMethod` and the `AuthProvider`, `AuthMethod` and
  `AuthProviderChoice` types. Policy rules can be scoped with the new `auth` and
  `auth:cognito` feature tokens. Apps gain three extension points for plugins:
  a route in `app.routes.ts`, an interceptor on the app's one
  `provideHttpClient`, and settings per environment (below).

  Existing workspaces are left as they are; run
  `ng generate @angular-capacitor-workspace/cli:auth` to adopt it. It works on
  a design system from any 22.x release.

### Changed

- **An app's settings per environment are in `src/environments/`, and its API
  address is one of them.** A plugin that needs a setting that differs between
  `ng serve` and a production build creates the app's environments, the way
  `ng generate environments` does: `environment.ts` and
  `environment.development.ts`, swapped by `fileReplacements`, each a plain
  `export const environment = { … }`, and yours. The plugin adds its group of
  settings to each, at its defaults and with what it means, and a plugin added
  later adds its own the same way, to every environment a build configuration
  swaps in; nothing already there is changed, and the generator writes nothing
  beside them. A group with a shape worth checking is a call to a function the
  design system exports, imported at the top of the file: sign-in's is
  `auth: cognito({ userPoolId: '', userPoolClientId: '' })`, so a field that is
  missing or misspelt fails the build on that line, with the field's meaning
  on hover, and nothing else about the shape is there to know. `api` is a
  plain literal, typed by what reads it.

  The API client codegen writes (`src/api/api-client.ts`) used to hold its own
  `BASE_URL`. It now sends its requests to `environment.api.baseUrl`, which
  sign-in reads too, to send the session's token only to requests under it.
  With two copies, an app with both would send its API requests without the
  token whenever the two disagreed, and nothing said so. It starts as `/api`,
  as `BASE_URL` did.

  Existing workspaces are left as they are: `api-client.ts` is yours, so its
  `BASE_URL` stays, and an environment that is not a plain object literal, or
  that spreads another, is left alone, with what to add printed. To have one
  setting for both in an app with codegen that adopts sign-in, replace
  `BASE_URL` in `api-client.ts` with
  `import { environment } from '../environments/environment';` and
  `environment.api.baseUrl`.

### Fixed

- **Every workspace failed the audit gate on vite 8.3.0.** `@angular/build`
  22.2 pins vite at exactly `8.3.0`, and six advisories landed against
  8.3.0–8.3.2 (GHSA-rq7h-c2jc-7f22, GHSA-vfpm-58rq-9qcg, GHSA-9jrq-w75r-8gcw
  and three in the bundled launch-editor), all in the dev server and all fixed
  in 8.3.3. The gate suggested accepting them, because no version satisfies
  both the pin and the fix; the policy overrides vite to `^8.3.3` beneath
  `@angular/build` instead, the stronger rung, and every row audits clean
  again. `doctor --fix` writes the override into existing workspaces.

- **`vitest` and `@vitest/browser-playwright` are pinned at 5.0.5.** 5.0.1,
  the pin since 22.9.0, carries GHSA-p458-7748-mcp3, GHSA-qxg6-89mg-rqv8 and
  GHSA-xp26-3454-mjgp in the dev server, all fixed in 5.0.5. Existing
  workspaces are left as they are: a floor judges by a range's minimum, so one
  at 5.0.5 would also move a 4.x workspace across a major that Angular 22.1's
  unit-test builder does not peer, and the override the sweep proposes, on
  `@vitest/browser` beneath `@vitest/browser-playwright`, cannot resolve under
  a 5.0.1 pin, because 5.0.5 of it peers vitest at exactly 5.0.5. In a
  workspace on 5.0.1, `npx @angular-capacitor-workspace/cli audit` reports the
  three; set both pins to `5.0.5`, which is the one edit that resolves.

### Removed

- **The `undici` override beneath `@scalar/json-magic` is no longer written.**
  orval reaches undici through `@scalar/openapi-parser` and
  `@scalar/json-magic`, which pinned it at an exact version with advisories
  open against it, and the override floated the tree past them: `^7.29.0` from
  22.0.0, `^7.29.1` from 22.5.0. Since 2026-10-02 `@scalar/json-magic` pins
  7.29.1 or later itself (orval 8.44.0 resolves 0.15.7 and 0.16.1, at undici
  7.29.1 and 7.30.1), so a fresh workspace audits clean without it, and an
  override kept past its need would hold undici on the 7.x line once upstream
  moves to 8. Both shapes are in `POLICY.retired`.

  Existing workspaces are left as they are: `doctor --fix` removes the override
  only where `@scalar/json-magic` has left the lockfile, and keeps it while
  orval still brings it, where it pins nothing above what upstream chooses. A
  workspace whose lockfile still holds undici below 7.29.1, one generated
  before 22.5.0 and not run through `doctor --fix` since, is reported by
  `npx @angular-capacitor-workspace/cli audit`; `npm update undici` moves it.

## [22.9.1] — 2026-10-10

### Fixed

- **The theme toggle's Storybook story renders again.** Since 22.6.0 it failed
  with "ThemeService has no palettes. Call provideTheme() in the application's
  providers.": `ThemeService` moved into `@angular-capacitor-workspace/theming`,
  which takes its palettes from `provideTheme()`, and the story rendered the
  toggle without it. The story now provides it through `applicationConfig`.

  `ng update @angular-capacitor-workspace/cli@22` fixes existing workspaces
  with the `theme-story-providers` migration. Where the story has been edited,
  it is left alone and the migration prints the two imports and the
  `decorators` line to add.

## [22.9.0] — 2026-10-09

### Changed

- **The interactive locale question is a checklist.** `create` used to ask for
  locales as one comma-separated line of BCP-47 tags. It now lists the common
  languages by name (`Français (fr)`, `العربية (ar)`), with this machine's
  language first and ticked, and an "Other" row for any other tag. When more
  than one language is picked, it asks which is the source locale rather than
  taking whichever was typed first. The `--i18n` and `--default-locale` flags
  are unchanged.

  This only changes the questions `create` asks, so existing workspaces are
  unaffected.

### Fixed

- **The language picker visibly translates a new workspace.** Every catalog but
  the source one used to be the source's strings tagged `[fr]`, and most of the
  starter page was hard-coded English, so switching language seemed to do
  nothing. The starter strings now come translated into the 12 languages
  `create` lists (English, Spanish, French, German, Italian, Portuguese, Arabic,
  Hebrew, Hindi, Japanese, Korean and Chinese), each plural in that language's
  own CLDR categories. These are a machine draft, to be read before release. The
  app's starter page takes its text from a new `STARTER_COPY` token in
  `pages/starter-copy.ts`, which the i18n plugin provides from the catalogs, so
  the whole page switches. Any other language is still a tagged copy. A language
  added to the config later gets the draft for every starter string still as
  the generator wrote it.

  This is starter content, so existing workspaces are left as they are. Their
  catalogs and starter pages are theirs, and an app whose page has no
  `STARTER_COPY` keeps its English page.

### Added

- **`KNOWN_LOCALES` is exported from `@angular-capacitor-workspace/cli`**, so
  the `create` prompt names languages from the generator's own list.

## [22.8.0] — 2026-10-09

### Fixed

- **`npm run build` and `npm run e2e` build the libraries once, not once per
  app and site.** The project runner runs every project's own `build` or
  `e2e`, and each of those ran `codegen:optional` and `build:libs` again from
  its `pre*` hook, so a workspace with an app and a site built its design
  system twice. A project's hooks are now `angular-capacitor-workspace prepare`,
  a new command that runs both in order and does nothing under the runner,
  which runs them once itself. `npm run build -w <package>` and
  `npm start <app>` still build the libraries first. The two hooks also no
  longer run in the order their schematics did: codegen always comes first.

  Existing workspaces from 22.6.0 and 22.7.0 get it from
  `ng update @angular-capacitor-workspace/cli@22`, whose `prepare-once`
  migration rewrites each app's and site's hooks where they are still the
  ones the generator wrote; a hook you have edited is left alone, with the
  change to make printed. Workspaces from earlier releases, whose project
  scripts live in the root `package.json`, are left as they are.

## [22.7.0] — 2026-10-09

### Changed

- **Every package is now published under the `@angular-capacitor-workspace`
  scope.** The generator `angular-capacitor-workspace` is now
  `@angular-capacitor-workspace/cli`, and `create-angular-capacitor-workspace`
  is now `@angular-capacitor-workspace/create`, beside the `/i18n` and
  `/theming` runtime packages, so one npm organisation owns and publishes all
  four. The commands change with them:

  | Before                                           | After                                                 |
  | ------------------------------------------------ | ----------------------------------------------------- |
  | `npm create angular-capacitor-workspace@latest`  | `npm create @angular-capacitor-workspace@latest`      |
  | `ng add angular-capacitor-workspace`             | `ng add @angular-capacitor-workspace/cli`             |
  | `ng generate angular-capacitor-workspace:<name>` | `ng generate @angular-capacitor-workspace/cli:<name>` |
  | `ng update angular-capacitor-workspace@22`       | `ng update @angular-capacitor-workspace/cli@22`       |
  | `npx angular-capacitor-workspace doctor`         | `npx @angular-capacitor-workspace/cli doctor`         |
  | `import … from 'angular-capacitor-workspace'`    | `import … from '@angular-capacitor-workspace/cli'`    |

  The binary keeps its name, `angular-capacitor-workspace`, so the npm scripts
  a workspace runs are unchanged. The unscoped packages are deprecated at
  22.6.0 and receive no further releases. Existing workspaces are left as they
  are; to move one, replace `angular-capacitor-workspace` in its
  `devDependencies` with `@angular-capacitor-workspace/cli` at the same
  version and run `npm install`.

## [22.6.0] — 2026-10-08

### Added

- **Theme switching is optional: `--no-theming` leaves it out.** The theme
  toggle, `ThemeService` and the script that applies a stored theme before the
  first paint are now the `theming` schematic, which `create` adds with the
  design system unless you pass `--no-theming` (or `theming: false` to
  `generateWorkspace()`), and the interactive run asks. Without it the design
  system still declares every palette in light and dark, keyed off
  `data-theme` and `data-palette` on `<html>`, and the apps follow the system
  colour scheme. `ng generate angular-capacitor-workspace:theming` adds it
  later, and `ng add` adds it with `--ui-lib` unless `--theming=false`.
  Existing workspaces are left as they are: their theme files work as before,
  and an app generated into one still gets the toggle.

- **`ng update angular-capacitor-workspace@22` is now the upgrade within the
  line**, followed by `npx angular-capacitor-workspace doctor --fix` as before.
  The package now declares an `ng update` migrations collection, so a fix to a
  file an earlier release generated (template output, an `angular.json` or
  `tsconfig` patch, an npm script) can reach workspaces that already exist
  instead of only new ones. The collection is empty until a fix needs it. A
  migration edits a file only where it still holds exactly what a release wrote;
  anywhere else it prints the change to make by hand and carries on, since a
  migration that fails stops every migration after it.
  `npm install -D angular-capacitor-workspace@22` still brings in the newer
  policy but runs no migrations;
  `ng update angular-capacitor-workspace --migrate-only --from=<old version>`
  runs them afterwards.

  New workspaces' README and AGENTS.md give the new command. Existing workspaces
  keep the old wording, and the command works in them from whichever 22.x they
  are on.

### Changed

- **Translation and theme switching are installed packages, not copied code.**
  `TranslationService`, the `t` pipe, `ThemeService` and what drives them are
  now `@angular-capacitor-workspace/i18n` and
  `@angular-capacitor-workspace/theming`, released with the generator at the
  same version, and the `i18n` and `theming` schematics add them to a
  workspace's dependencies and as peers of its design system. What the
  schematics write beside them is the config, a binding in the design system
  (`lib/i18n/i18n.ts`, `lib/theme/theme.ts`) that hands the config to the
  package and re-exports it under the names apps already import, and the
  picker, the toggle and the showcases. Before, the services were generated
  into every workspace, and a fix to them reached only the workspaces generated
  after it; now `npm update` delivers it. Apps import from the design system as
  before. Each app's `app.config.ts` gains `provideTheme()`, and a shell spec
  whose header has a language control provides `provideTranslations(() => ({}))`
  rather than a bare `TRANSLATION_LOADER`.

  `Locale` and `PaletteId` stay the config's unions: each binding augments its
  package's `Register` interface with the config's type.

  Existing workspaces are left as they are, with their generated services. To
  move one over, run `ng generate angular-capacitor-workspace:i18n` and
  `:theming` after writing `src/config/` as above, then delete the files under
  `lib/i18n/` and `lib/theme/` that a new workspace no longer has.

- **What a design system is configured with is in its `src/config/`, and
  nothing generated needs editing to change it.** The locales are
  `src/config/i18n.ts` (the default, and each language's label and direction),
  the palettes `src/config/palettes.ts` (ids and labels; the colours stay in
  `_ref.scss`), and the contrast pairings `src/config/contrast.ts`. The
  translation and theme machinery, the Storybook toolbar and
  `check:contrast` all read them. Before, adding a language meant editing
  `LOCALES` and two maps in `i18n.tokens.ts`, then each app's loader, each
  `index.html` and each site's builds by hand, and a palette was listed three
  times. Now a language is an entry in the config and a run of
  `ng generate angular-capacitor-workspace:i18n`, which copies the source
  catalog into a tagged catalog for it in every app and site and rewrites
  everything derived from the config. That schematic refuses `--locales` once
  a workspace is translated, pointing at the config instead.

  Existing workspaces are left as they are. An earlier 22.x workspace keeps its
  locale table in `i18n.tokens.ts`, which `ng generate` no longer reads: to
  move it, write `src/config/i18n.ts` from the template's shape, make
  `i18n.tokens.ts` derive from it as the template's does, and do the same for
  `PALETTES`.

- **Generated workspaces no longer get a `scripts/` directory: the scripts
  their npm scripts ran are commands of the installed package.** The project
  runner, a site's sitemap and prerender checks, `clean-dist`, codegen, the
  contrast check and the mobile preflight are now
  `angular-capacitor-workspace run`, `sitemap`, `verify-prerender`,
  `clean-dist`, `codegen`, `check-contrast` and `preflight`. A copied script
  could not be updated once someone had touched it, and every fix to one
  reached only new workspaces; now an update of the package updates them all.
  What a workspace tunes moves to a file it owns: the design system's contrast
  pairings are `projects/<lib>/src/config/contrast.ts`, which
  `check-contrast` reads. The preflight is no longer a bash script, so it runs
  on Windows too.

  Existing workspaces are left as they are, and their copies keep working. To
  switch one over, replace each command in its manifests —
  `node scripts/project.mjs <verb>` with `angular-capacitor-workspace run <verb>`,
  `node ../../../scripts/generate-sitemap.mjs <site>` with
  `angular-capacitor-workspace sitemap <site>`, and the same for the others —
  move the `PAIRINGS` table out of `check-contrast.mjs` into
  `src/config/contrast.ts` as `export const CONTRAST = { pairings: [...] }`,
  and delete `scripts/`.

- **Theming, translation, codegen and the curated packages are plugins.** Each
  extends every project already in the workspace and every project generated
  after it, through extension points the app and site templates declare,
  instead of finding and replacing lines of those templates. A workspace grown
  one `ng generate` at a time now comes out the same as one generated in a
  single run, and a shell without a `<header>` gets no controls dropped into
  it. What changes in a new workspace:

  - The `ui-lib` schematic no longer writes `src/lib/theme/`; the `theming`
    schematic does (see Added). `ng generate …:ui-lib` alone gives a design
    system without the toggle.
  - A marketing site's `PageMetaStrategy` takes extensions through a new
    `PAGE_META_EXTENSIONS` token, and its spec covers one. A translated site
    registers `LocalizedPageMeta` (`src/app/i18n/localized-page-meta.ts`) there
    instead of having `page-meta.ts`, `site.ts`, `page-meta.spec.ts` and
    `site.spec.ts` rewritten. `localePath` and `localeUrl` move from `site.ts`
    to `src/app/i18n/locale-url.ts`, and `LocaleAlternates` is folded into
    `LocalizedPageMeta`.
  - The site's e2e suite checks that the home page's canonical ends at a root
    (`/` or `/en/`) rather than that it is `/`, so translation no longer edits
    it.
  - A plugin's section on the app's starter page lands above "Next" rather
    than after it, and the starter page's theme readout is the theming
    plugin's `ThemeShowcase`.

  Existing workspaces are left as they are. `ng generate i18n` over a site
  translated by an earlier 22.x stops with the change to make by hand, since
  its `page-meta.ts` has no extension point to register with.

  `GenerateOptions` gains `theming?: boolean`, and `create` gains
  `--no-theming`. Nothing else in the package's exports or `create`'s flags
  changes.

- **The root `package.json` no longer names any project, and nothing is the
  default app.** `npm start shop` serves `shop`, and `npm start` without a name
  lists the apps instead of serving whichever was generated first. `watch`,
  `build`, `test` and `e2e` take a name the same way (`npm run build site`), and
  without one `build`, `test` and `e2e` run every project as before. All five
  are `scripts/project.mjs`, which finds each project's scripts from
  `angular.json`, so `ng generate app` no longer edits the root scripts.

  Each app, site and mobile shell now keeps its own scripts in its own
  `package.json`, which is what lets the root stay that way: a new app gets
  `projects/<app>/web/package.json` (`@<workspace>/<app>`), registered as an
  npm workspace member beside the mobile shell, holding its `start`, `watch`,
  `build`, `test` and `e2e` and the `pre*` hooks that build the libraries and
  run codegen first. `watch` is hooked too, which it was not at the root. A site's `postbuild` moves there too. The shell's `sync`,
  `sync:<platform>` and `run:<platform>` now build the web app first
  themselves, and `preflight` moves into it, so
  `npm run run:shop:android` becomes `npm run run:android -w @acme/shop-mobile`.
  A library's tests are `npm test ui` rather than `npm run test:ui`.
  Dependencies stay in the root manifest. The root `prestart`, `prebuild` and
  `pretest` hooks are no longer written, since the runner builds the libraries
  and runs codegen itself where a project's own hooks do not; with both,
  `npm run build` built the libraries once for the root and again per project.

  `ng add` replaces the root `start`, `watch`, `build` and `test` only where
  they are still the commands `ng new` wrote, so after it `npm start` needs
  the app's name too.

  Existing workspaces are left as they are. `ng generate` in one of them adds
  new projects with their own `package.json` and chains them into the same root
  `build` and `e2e`; `ui-lib`, `codegen` and `i18n` still patch the root
  `<verb>:<project>` scripts of the projects already there. To adopt the new
  shape by hand, copy `scripts/project.mjs` from a newly generated workspace,
  point the root `start`, `watch`, `build`, `test` and `e2e` at
  `node scripts/project.mjs <verb>`, move each project's `<verb>:<project>`
  scripts, hooks included, into a `package.json` in its directory under the
  bare verb, with paths relative to it, add that directory to `workspaces`, and
  delete the root `pre*` hooks. A newly generated app's `package.json` shows
  the shape.

### Fixed

- **Running the `codegen` schematic again no longer undoes the first run.** It
  rewrote everything it had written, which is what a second run is for: giving
  an app generated later its client. Three things were lost:
  - each app's `api-client.ts`, whose header promises that regeneration never
    touches the base URL, auth headers and error mapping configured there
  - with `--apps admin`, every other app's entry in `orval.config.ts`, so their
    clients stopped being generated
  - a spec variable chosen with `--spec-env-var`, which reverted to
    `OPENAPI_SPEC` in both `orval.config.ts` and `scripts/codegen.mjs`

  Those files are now written only when missing, and a later run adds an entry
  per new app to `orval.config.ts`, leaving the existing ones and any edits
  alone. A config edited past recognition fails with the entry to paste. This
  takes effect in existing workspaces once they install this release, since
  `ng generate` runs the installed schematic.

- **`doctor` recognises a translated workspace.** Generation sets an `i18n`
  feature from `--i18n`, but `doctor` and `audit` never inferred one, so a
  policy rule guarded on it would have applied at generation and been ignored
  in every existing workspace. It is now read from the design system's
  `i18n.tokens.ts`, the same file the i18n schematic reads back. No rule uses
  it yet; `doctor`'s feature list now includes it.

- The create package's README showed `-h, --help` with no description, unlike
  `--help` itself. A test now holds the README's options block to `--help`
  line for line.

## [22.5.0] — 2026-10-04

### Added

- **`--with aria` adds [Angular Aria](https://angular.dev/guide/aria/overview)**,
  the WAI-ARIA patterns as headless directives — listbox, combobox, select,
  multiselect, autocomplete, menu, menubar, toolbar, accordion, tabs, tree,
  grid — at a range resolved against the Angular line, declared as a peer of
  every library in the workspace, with a README section on it.

  It is the catalog's natural second entry: this generator's reason to exist is
  a design-system library with a Storybook and a contrast checker in front of
  it, and Aria is the accessibility half of that library without a single
  opinion about how it looks.

  `--with aria` brings `cdk` with it. `@angular/aria` peers `@angular/cdk` at an
  _exact_ version, so the two have to come out of one resolution rather than
  from npm's peer auto-install, which writes a range nobody chose. Catalog
  entries can now declare `requires`, and every consumer — the manifest, the
  library peers, the generated README, the `pkg:` feature tokens — sees the
  expanded set rather than the part that was typed.

- **`--with service-worker` adds `@angular/service-worker`**, wired per
  application rather than per default project: an `ngsw-config.json` in each
  project root, `serviceWorker` on the production build configuration only, and
  `provideServiceWorker` in each `app.config.ts`.

  Prerendered sites are skipped, recognised by the `outputMode: 'static'` that
  `inferFeatures` already reads. Not a limitation — it works there — but a
  marketing site's value is being current and being crawlable, and a worker helps
  with neither: crawlers do not run one, and a returning visitor keeps getting the
  previous deploy until the worker has fetched the new version and they navigate
  again. It also only half works, since the default asset group does not include
  the per-route HTML a prerender writes. A docs site is the case where it pays, so
  the generated README says how to add it to one.

  The registration is guarded with `enabled: !isDevMode() && !inNativeShell`.
  The mobile sibling is not a second build — `sync:<app>` runs `build:<app>` and
  copies `dist/<app>/browser` into the native projects — so an unguarded worker
  would ship on device, where the assets are already local files and the only
  thing it can do is serve the shell it cached before the last native update.

  `inNativeShell` asks `globalThis.Capacitor?.isNativePlatform()`, not whether
  the global exists: `@capacitor/core` assigns it from its module initialiser on
  every platform, so a plugin with a web implementation in shared code would make
  a presence check true in the browser and silently stop registering the worker on
  the web. It reads the global rather than importing `@capacitor/core` because
  that package is declared by the `mobile/` sibling, and a web-only app does not
  have it at all.

  Done by hand rather than by delegating to
  `@schematics/angular:service-worker`, which adds its dependency through
  `addDependency` and so queues a `NodePackageInstallTask` — an install fired
  from inside the workflow runs before the gate has resolved and audited a
  lockfile, and its schema has no `skipInstall`. The `ngsw-config.json` content
  is Angular's own default, with a test that diffs the two.

  Catalog entries can now carry `appSetup`, naming per-application wiring that is
  neither a dependency nor a stylesheet.

### Changed

- **The design system's Storybook runs on Vite, via `@storybook/angular-vite`.**
  The webpack `@storybook/angular` required `@angular-devkit/build-angular` as a
  peer, and with it webpack-dev-server, a `braces` advisory with no fixed release
  — accepted in the policy, but reported by plain `npm audit` as 7 high, once per
  package on the path — and three deprecation warnings. The Vite framework builds
  on `@angular/build`, which the workspace already has.

  It also reads component docs from source, so Compodoc and its
  `docs:compodoc` step are gone, and the tokens load into Storybook through the
  builder's `styles` option like an application's, so `styles:tokens` and
  `preview-head.html` are gone too. Measured on the `lib-only` row: 986 installed
  packages down to 433, `npm audit` from 7 high to 0, `test:storybook` from 22s
  to 8s. Every story and docs page renders, light and dark, in every palette.

  The framework is marked preview in Storybook 10.6, with stable planned for 11.
  Two known gaps: code snippets do not follow the controls, and an input typed
  `T | undefined` gets no control. `@analogjs/vite-plugin-angular` is pinned at
  `^2.8.0`, past the 2.7.2 that breaks `build-storybook` on Angular 22.2.

  Existing workspaces are left on the webpack framework. The policy now keys
  the `build-angular` prune rule, the `webpack-dev-middleware` override and the
  accepted `braces` advisory on the webpack framework's builders in
  `angular.json` rather than on Storybook being present, so `doctor` changes
  nothing there. Once a workspace moves to the Vite builders, `doctor --fix`
  removes `build-angular`, and the `webpack-dev-middleware` override too once
  `builder-webpack5` has left the lockfile.

  Tier 4 entries take `onlyWhen`, as overrides and floors do, and the `braces`
  acceptance uses it. An expired acceptance fails every run, so unscoped it would
  have stopped the generator producing Vite workspaces on its expiry date, though
  none of them has braces to accept.

  `EXPECTED` in `e2e/deprecations.mjs` is empty: both entries were required peers
  of the webpack framework. `deprecation-issue.mjs` takes `--waivers <file>` to
  judge against a list other than `EXPECTED`.

  The colour-scheme toolbar now themes Storybook itself, not just the story: a
  new `manager.ts` switches the sidebar and panels, and a docs container switches
  docs pages, which were light whatever was chosen. The toolbar gains `System`
  and defaults to it, as `ThemeService` does.

- **CI actions move to their Node 24 majors** — `checkout@v6`, `setup-node@v6`,
  `upload-artifact@v6`, `download-artifact@v7`, `github-script@v8` — ours and the
  workflow generated workspaces get. GitHub runs Node 20 actions on Node 24 since
  June 2026 and removes Node 20 this autumn.

- **`--help` bullets the `--with` catalog.** One unmarked row indented under the
  option's description read as the description continuing; two of them would
  have read as prose. The summaries still line up with every other description
  in the help, with the bullet hanging into the gutter to their left.

### Fixed

- **`doctor` crashed on any workspace whose override the policy had raised.**
  The policy's pins were merged into the workspace's own overrides as if they
  were one more rule, so `undici ^7.29.0` on disk against `^7.29.1` in the
  policy threw "Two policy rules disagree" — every 22.x workspace with
  `--codegen`, today. Rules are now merged among themselves, where a conflict
  is still an error, and then written over what is on disk, which is what
  `doctor --fix` reports and applies as a stale override.

- **`doctor` removes overrides a release wrote and the policy has dropped.** It
  used to see only what the policy wants now, so `sockjs > uuid`, written into
  every Storybook workspace up to 22.4.0, stayed for good. A new `retired` list
  in the policy names it, and `doctor --fix` takes it out — and any live
  override whose `onlyWhen` the workspace has left — only on an exact match and
  only when the parent package is absent from the lockfile. Overrides you wrote
  are never touched.

- **`doctor` did not recognise a generated mobile app.** It looked for the
  Capacitor shell inside the web project's root rather than beside it, so a
  workspace whose Capacitor packages live in the shell's own manifest — every
  generated one — was not `mobile`, and the `xcode > uuid` override could not
  be restored if lost.

- **`audit` enforces an accepted advisory's date and scope.** Only
  `applyPolicy` checked them, and `audit` never applies the policy, so
  `npm run audit:policy` would have kept accepting `braces` past its review date
  — and accepted it in workspaces its `onlyWhen` excludes. The gate now fails on
  an expired acceptance in scope and excuses nothing outside it. `runGate` takes
  an optional `context`, inferred from the workspace when omitted.

- **`ng add` no longer overwrites the project's README, AGENTS.md or CI
  workflow.** The workspace overlay takes `keepExisting`, which `ng add` sets.

- **Generating a project into a translated workspace no longer undoes edits.**
  It re-runs the i18n schematic, which rewrote the design system's i18n files —
  a corrected endonym went back to its TODO — and a second explicit run rewrote
  every app's catalogs, translations included. Files already there are now left
  alone, and a run asking for a different set of locales than the library has
  is refused with what to edit instead.

- **Every mobile app gets its `preflight:<app>`**, which the README tells you
  to run. Only the first did. Each checks only its own platforms, so an
  Android-only app on a Mac without Xcode passes. The Capacitor `.gitignore`
  entries are written by the `mobile` schematic, so a target added later gets
  them too.

- **`doctor --fix` removes the unused `allowScripts` entries it reports.** It
  said it had applied them and the next run reported them again. It now judges
  by the lockfile, nested copies included, and only flags entries the policy
  does not write itself.

- **Focus rings and field errors meet contrast in dark mode.** The ring used
  `--accent` (as low as 1.7:1 against a dark card; 3:1 is needed) and error text
  used `--danger` (as low as 2.3:1; 4.5:1 is needed). Both now use their
  `-strong` step, and `check:contrast` checks error text.

- The app's translation e2e spec switches to whichever locale is not active,
  rather than the last one — with `--i18n fr,en` it "switched" to the language
  already showing — and skips the switching tests when one locale ships.
- A localized site's language links follow client-side navigation; they kept
  pointing at the page the visitor arrived on.
- The language picker preloads every catalog when it is opened. It preloaded
  the active one, which was already loaded.
- A workspace's own override on a package the policy pins beneath is kept, as
  npm's `"."` entry, rather than replaced.
- Codegen hooks each app's `test:` and `e2e:` scripts too.
- The interactive prompts check locale tags and the selector prefix as they
  are typed, as the flags already did.
- The docs said `npm start:site` (it is `npm run start:site`) and the i18n error
  named a collection called `acw`.

## [22.4.0] — 2026-09-24

### Added

- **More than one marketing site per workspace.** `--marketing` is now
  repeatable, the way `--app` is, and `--marketing-origin` binds to the
  `--marketing` before it rather than to the workspace — so
  `--marketing site --marketing-origin https://acme.example --marketing docs
--marketing-origin https://docs.acme.example` gives each site its own set of
  canonical URLs. The interactive run asks "Add another marketing site?" after
  the first, like it already did for applications.

  The `marketing` schematic already supported being run twice; what did not was
  everything upstream of it. A product site and a docs site are two sets of
  pages sharing a design system, and a flag that took one answer sent the
  second one to a second repository. Each site gets its own project, dev-server
  port, `start:`/`build:`/`test:` scripts and entry in `npm run build`, while
  sharing the `scripts/` postbuild checks and the AGENTS.md section.

### Fixed

- **Every per-project script now builds the libraries first.** The root
  `prestart`, `pretest` and `prebuild` hooks cover `npm start`, `npm test` and
  `npm run build` — and nothing else. Each project adds four entry points of
  its own, and in a workspace that imports libraries from `dist/` all four fail
  on a fresh clone: `start:<app>`, `test:<app>` and `e2e:<app>` on an import
  that resolves to a directory nothing has created, `build:<app>` in Sass on
  the same path. Only `prebuild:<app>` was hooked.

  npm hooks each entry point under its own `pre` name, which is the only place
  a fix can go, so the app, marketing and mobile schematics now write all four
  — and only the ones a project actually has, and only once `build:libs`
  exists. The library schematic retrofits the same hooks onto every app already
  in the workspace, which is every app when `ng add` brings a design system
  into one that was generated without it.

### Changed

- **`GenerateOptions.marketing` is a list.** It was `marketing?: string` with a
  separate `marketingOrigin?: string`; it is now
  `marketing?: { name: string; origin?: string }[]`, mirroring `apps`, and
  `marketingOrigin` is gone — an origin belongs to a site, not to a workspace.
  Callers of the programmatic API pass `marketing: [{ name: "site" }]`. The
  `marketing` schematic's own options are unchanged.

- **A mobile app writes its setup into the root README.** Adding a platform
  used to be a sentence in the scripts table pointing at `npx cap add`, with
  the order that works left implicit — `cap add` ends by syncing the web build
  into the project it just created, so it fails outright until that build
  exists. The `mobile` schematic now appends a numbered block per app under a
  `## Mobile` heading: preflight, then the web build, then `cap add` per
  platform, then the one command that builds, syncs and runs. The section
  markers ship in the workspace template unconditionally, so a workspace with
  no mobile app renders nothing between them and one that gains an app later
  still has an anchor to write into.

- **The generated README rewritten.** It states the Node and npm floor before
  `npm install` — below the npm floor the `allowScripts` allowlist is accepted
  and silently ignored, so the workspace looks gated and is not, and both
  numbers are read from the same `engines` block the workspace declares. The
  layout tree names what each directory is, the theming section points at real
  paths under the design system rather than paths relative to nothing, the
  scripts table moves last, and a new "Adding to this workspace" section lists
  the schematics that extend it.

## [22.3.2] — 2026-09-24

### Fixed

- **Generation no longer dies in the audit gate on an unsatisfiable vitest
  peer.** `@angular/cli` 22.2 moved the range `ng new` emits from
  `vitest: ^4.0.8` to `^5.0.0`, and the library schematic deferred to whatever
  the CLI had written. `@vitest/browser-playwright` peers vitest at an exact
  version, not a range, so the tree asked for vitest 5.0.1 and for the provider
  that peers 4.1.11 — npm refused it, the gate could not resolve a lockfile, and
  nothing was installed.

  Both are now pinned to 5.0.1, exact, and the schematic writes its pin over the
  emitted range rather than around it. The pair is one decision in two places,
  so any CLI release is free to move vitest without taking generation with it. A
  test asserts the two pins name the same exact version, and another asserts the
  generated manifest carries the pin and not the range Angular emitted.

  The Tier 3 floor at `vitest ^4.1.11` (GHSA-82fw-gwwq-j7x9) stays for
  workspaces still on the 4.x line. The 5.x line is unaffected and sits above
  it, and `@angular/build:unit-test` peers `^4.0.8 || ^5.0.0`, so `doctor` has
  nothing to raise in a workspace generated from here on.

- **`@types/node` now types the Node the workspace actually requires.** It was
  delegated to Angular's `latestVersions`, on the reasoning that applies to
  everything Angular has an opinion about. But Angular's opinion here is the
  floor its own tooling supports — `^20.17.19` on the 22.1 line — while a
  generated workspace declares `engines.node >= 24.8.0`. Every workspace with an
  e2e suite or a server target was being type-checked against a Node it refuses
  to run.

  vitest 5 turned that from wrong into fatal: it peers
  `@types/node: ^22.0.0 || >=24.0.0`, which `^20` cannot satisfy, so the audit
  gate could not resolve a lockfile for any workspace with a marketing app or
  Playwright. The range is now pinned at `^24.13.6`, and a test ties its major to
  the `engines.node` floor rather than to a literal.

  The pin alone is not enough, because Angular's `server` schematic writes
  `@types/node` after the overlay has run. A Tier 3 floor does the rest: the
  policy is applied after the whole overlay, and it is the only rung that also
  repairs workspaces already generated with `^20` — `npx angular-capacitor-workspace doctor --fix`
  raises it in place.

## [22.3.1] — 2026-09-24

### Changed

- **An answered question in `create-angular-capacitor-workspace` now reads as an
  answer.** The mark turns from a cyan `?` to a green `✓`, the answer moves up
  beside the question in cyan, and the `(default)` hint is dropped — whatever it
  offered has by then been decided. The list prompts already left their answer
  behind this way; the typed ones left a column of question marks standing next
  to hints, with the answers underneath in whatever colour the terminal echoed
  them, so a finished run scrolled back as a list of things that looked unasked.

  Pressing Return now shows the default as the answer rather than nothing at
  all. A transcript that leaves the accepted defaults blank cannot be told apart
  from one nobody answered, which is the transcript people paste into an issue.
  `confirm` shows `Yes` or `No` rather than the bare `y` that was typed, for the
  same reason the list prompts show labels and not values.

  The redraw walks back over exactly the rows the question occupied, counting
  the wrapping the terminal did, so a long question or a long answer on a narrow
  terminal collapses as cleanly as a short one.

- **A rejected answer no longer gets a green check.** `text` takes an optional
  `validate`, and the production URL question passes its origin parsing into it.
  The reason is shown against the question itself, after the hint, and the
  question is then asked again in the same two rows. It used to be answered,
  checked afterwards, and then asked again below the complaint about it, which
  left the screen carrying two copies of the question with only the lower one
  live. A required question left empty re-asks in place for the same reason.

### Fixed

- **The `›` cursor no longer vanishes as soon as anything is typed.** It was
  written before handing the line to `readline`, which repaints the line it owns
  from the first column on every keystroke and so wiped it — the answer ended up
  in a column nothing had accounted for. It is now passed to `rl.question()`, so
  readline repaints it along with the rest.

- **Piped runs echo the answer they took.** Off a terminal nothing echoes stdin,
  so every question in a CI log ended on a bare `› ` and the log recorded which
  questions were asked but not how they were answered — including which defaults
  a scripted run had silently accepted.

## [22.3.0] — 2026-09-23

### Added

- **Generated apps open on their own design system instead of the Angular
  welcome page.** The app schematic now replaces `app.html`, `app.scss`,
  `app.ts`, `app.spec.ts` and `app.routes.ts` with a shell — skip link,
  landmarks, a lazy starter route — and, when the workspace has a `ui-lib`, a
  starter page that renders the library's components, its semantic tokens and a
  theme toggle. Angular's splash is meant to be deleted; shipping it unchanged
  left the two most visible things this generator adds invisible until somebody
  opened a library they had no reason to open yet. Without a `ui-lib` the same
  shell is emitted in system colours, with nothing to demonstrate and nothing to
  switch — a starter page that silently drops half its content is worse than one
  that never claimed to have it.

- **Three palettes, switchable at runtime, and light/dark as a real choice.**
  `_ref.scss` carries `default`, `sand` and `indigo`; `index.scss` emits each
  under `:root[data-palette='…']`, and each of those blocks carries both colour
  schemes. `ThemeService` and `<ui-theme-toggle>` in the library own two
  attributes on `<html>` — `data-theme` and `data-palette` — so a switch is an
  attribute write: nothing re-renders, and no component has to know a theme
  exists.

  `system` is the default mode and is expressed by _removing_ `data-theme`
  rather than by writing the resolved value, which is the difference between a
  preference and a decision: with the attribute absent, a visitor who changes
  their OS theme with the page open sees the page follow.

  Each app's `index.html` gained a small inline script that applies the stored
  preference before the first paint. There is no way to do this from Angular —
  by the time any framework code runs the first frame is on screen — so without
  it every load starts in the system scheme and flips a moment later, for
  exactly the users who asked it not to.

- **`--accent`, a brand colour that is not `--info`.** The primary button and
  the focus ring used `--info`, which meant a palette swap changed the neutrals
  and left the main action identical in every theme. They are now separate
  ramps: `--accent` travels with the palette, `--info` keeps meaning
  "informational". `--accent` fills a control and carries `--on-accent`;
  `--accent-strong` is the step that contrasts with the page and is what
  accent-coloured text uses, including links — which previously used `--info`
  and were never in the contrast table.

  `check:contrast` checks the new pairings across every palette in both modes,
  and now also fails when `PALETTES` in `theme.ts` and `$palettes` in
  `_ref.scss` disagree. Two sources of truth with nothing in the type system
  between them: a palette in the picker with no block behind it is a toggle that
  does nothing, and a palette in the styles the picker never offers is a theme
  nobody can reach.

### Fixed

- **Applications never loaded the design system's stylesheet.** The include path
  was wired into `angular.json` and the tokens were built and published, but
  nothing ever wrote the `@use` — so every `var(--surface)` in the library
  resolved to nothing and the components rendered unstyled in every generated
  workspace. The `app` and `marketing` schematics now write the import, and
  `ui-lib` retrofits it onto apps that predate it. `prebuild` joins `prestart`
  and `pretest` in running `build:libs`, since a build from a fresh clone would
  otherwise fail in Sass.

- **A forced colour scheme left form controls and scrollbars in the other one.**
  `color-scheme: light dark` hands those to the OS preference, which is no
  longer the answer once a toggle has overridden it. `html[data-theme]` now
  pins it.

### Changed

- **`--with cdk` now wires the CDK's overlay stylesheet into every application**,
  at the front of `styles` in `angular.json`, instead of telling you to do it in
  the README. The CDK ships `overlay-prebuilt.css` unloaded, and nothing
  anywhere reports its absence: a dialog, menu, tooltip or autocomplete opens
  unpositioned and with no backdrop, which reads as a broken component rather
  than a missing stylesheet. That is 703 bytes gzipped against a failure mode
  that costs an afternoon to trace, and it is not a trade worth leaving to the
  reader. `a11y-prebuilt.css` stays opt-in — only `cdkVisuallyHidden` needs it —
  and the README says how to add it.

  The front of the array, not the end, because `styles` is concatenated in the
  order it is written: appended last, the vendor sheet would beat every
  `.cdk-overlay-*` rule the app wrote to override it, at equal specificity and
  with no warning from anyone.

  This is `ng add`'s setup half without its install half, and the split is
  deliberate. `ng add` installs before it configures, which is the opposite of
  the ordering here — the gate resolves a lockfile and audits it _before_
  anything reaches disk. It also resolves against the default project, and a
  workspace bootstrapped with `--no-create-application` and then filled with
  several apps and a marketing site has no default worth guessing at, so the new
  `appStyles` field applies to every `projectType: application` by name.
  Recorded for the next entry: `@angular/cdk`'s own `ng-add` is a single
  `addDependency` call on a package the manifest already carries, so running it
  would add nothing.

  A project generated _after_ a catalog package was added gets its per-project
  half too. `packages` is a one-shot over the projects that exist when it runs,
  so an app created later would otherwise come up without the stylesheet every
  other app has, and a library created later without a peer it needs before it
  can publish — neither of which reports anything. The `app`, `marketing` and
  `ui-lib` schematics now end by asking what the manifest already carries and
  re-running it, which is the reasoning behind `addStyleIncludePath` applied to
  the other direction: a cheap unconditional pass is what stops the order
  someone generated their projects in from mattering. `doctor` and the
  schematics now share one definition of which catalog packages a workspace
  carries.

  Libraries get no global stylesheet — ng-packagr's build target has no
  `styles` to prepend to — and Storybook does not pick the sheet up — its
  builder runs with no `styles` option on purpose, since `@storybook/angular`
  routes a global sheet into the component-style pipeline where it never reaches
  css-loader. A library component built on an overlay will look unpositioned
  there while working in the app; the generated README carries the `staticDirs`
  and `preview-head.html` snippet that fixes it.

## [22.2.1] — 2026-09-23

### Fixed

- **A release whose publish had worked could still fail the run, and the error
  blamed the wrong thing.** The publish step confirmed each version by asking
  `npm view --prefer-online` for it five times across twelve seconds. npm's
  write path and its read path are separate systems: the read side is
  CDN-fronted, and on the runner it is answered through the npm cache
  `setup-node` restores, so `--prefer-online` revalidates against an edge that
  can still be serving the previous packument. Twelve seconds is not a
  meaningful head start on that. The version the check called missing is on the
  registry carrying a provenance attestation, which only the OIDC publish job
  can mint — the publish was never the part that went wrong.

  The check now asks the registry for the version document directly,
  `https://registry.npmjs.org/<name>/<version>` — 404 until it lands, and no
  local cache stands in front of it — and waits up to three minutes instead of
  twelve seconds. Three minutes costs a passing run nothing. The same check
  replaces the `npm view` behind the "already on the registry — skipping" test
  that makes a re-run idempotent, where a stale packument could have sent the
  job on to republish a version that was already out.

  Its failure message no longer asserts that the registry staged the version.
  Staging is chosen by the client, not imposed on it — `npm publish` sends
  `stage: false` and only `npm stage publish` does otherwise — so that
  diagnosis sent the reader to trusted publisher permissions that were never
  involved. It now says to check the package page first, because the likeliest
  explanation is that the release is fine and the check simply ran out of
  patience.

## [22.2.0] — 2026-09-23

### Removed

- **`@angular/animations` is no longer written into generated workspaces.** It
  was declared alongside the devkit packages on the same "stop npm backtracking"
  reasoning, but it is an _optional_ peer of both `@storybook/angular` and
  `@angular/platform-browser`, so nothing in the tree ever required it and npm
  installed it only because we asked. Angular 22 deprecates the package in
  favour of `animate.enter` / `animate.leave`, so the pin bought one deprecation
  warning on every install and nothing else. Verified against the registry: the
  install still resolves with no ERESOLVE and `npm ls @angular/animations` comes
  back empty.

  Existing workspaces are covered by a `POLICY.prune` entry, so
  `npx angular-capacitor-workspace doctor --fix` removes it. The rule is guarded
  on a new `animations` feature token, inferred from whether the workspace's own
  source imports the package — a workspace that grew a real `provideAnimations`
  call keeps it.

### Changed

- **The steps that take a while now spin while they run.** Generation spends
  nearly all of its wall clock inside four child processes — the Angular
  bootstrap, the lockfile resolve, `npm audit`, and `npm install` — and each of
  them printed one line and then went quiet for anything up to several minutes,
  which on a slow network is indistinguishable from a hang. Each now animates
  beside its label and, when it finishes, leaves the same quiet line behind with
  how long it took.

  The frames are drawn from a worker thread, which is the unusual part and worth
  recording: every one of those steps is a synchronous child process, so a timer
  on the main thread paints one frame and then freezes on it for the whole
  install — an animation that stops exactly when it is needed. A worker has its
  own event loop, and `fs.writeSync(1, …)` reaches the terminal without going
  through the main thread. That also keeps `runGate` synchronous, so no
  published signature moved. No dependency, for the same reason the prompts
  have none.

  Off a terminal — a pipe, `CI`, `TERM=dumb` — nothing is animated and the
  step's line is printed before its work starts, exactly as it always was, so a
  build log still says what is running while it runs and a redirected run is
  byte-for-byte what it was.

- **The interactive questions with a list of options are now answered with the
  arrow keys**, the way `ng new` and every other scaffolder does it: `↑↓` moves,
  `Space` toggles a platform, `Enter` confirms, and a number still jumps
  straight to an option. Picking Android and iOS meant typing `android,ios` —
  asking someone to spell out an option that is already on screen, and to know
  that the answer is comma-separated. Still no prompt dependency: it is raw mode
  and the same handful of escape codes the log already uses.

  Off a terminal — a pipe, a CI job — the questions fall back to being answered
  by number or by name on one line, as before. That path also stopped losing
  piped answers: readline drops the lines that arrive while no question is
  pending, so `printf 'shop\nios\n' | npm create …` used to hang on the second
  question. Lines are now queued as they arrive, and a question with no default
  that runs out of input fails with the question it was stuck on rather than
  asking itself forever.

### Added

- **`--with cdk` adds the Angular CDK**, and a small curated catalog behind it
  that the flag, the interactive list and the help text all render themselves
  from. There is also a schematic, so a workspace that did not ask at generation
  can ask later:

  ```bash
  npm create angular-capacitor-workspace@latest acme -- --app shop --with cdk
  ng generate angular-capacitor-workspace:packages cdk
  ```

  `npm install @angular/cdk` is one command and needs no generator, so what the
  entry adds is the rest of it: the range Angular's own schematics write for the
  framework, since the CDK ships in lockstep with it and pinning a second number
  by hand is one more thing to remember at every release; a peer declaration on
  every library in the workspace, without which a component built on the CDK
  publishes a package that resolves only by accident of hoisting; a `pkg:cdk`
  feature token, so a future advisory remedy can be scoped to the workspaces
  that carry it the way the undici override is scoped to the ones that have
  orval; and a README section naming the prebuilt overlay stylesheet, which is
  not loaded for you and whose absence looks like a broken dialog rather than a
  missing import.

  The catalog is deliberately short. Everything in it has been resolved against
  the Angular line and run through the audit gate — the `full` matrix row now
  carries `--with cdk` for exactly that — and anything else belongs on the end
  of an `npm install`. Unknown ids fail on the first line of output, naming the
  ones that exist, rather than minutes later inside a schematic.

- `doctor` infers an `animations` feature by scanning the workspace's own
  TypeScript, so a guard can distinguish a dependency someone uses from one the
  generator left behind. The dependency entry cannot be that evidence, for the
  same reason `ssr:server` is not inferred from express being installed.
- Generation collects the deprecation warnings npm prints during the install and
  returns them on `GenerateResult.deprecations`. npm emits these only while it
  unpacks a tree, so this is the one moment the information exists; it used to be
  read only when the install failed.
- The nightly matrix fails on a deprecation in a package the generator itself
  writes, unless `e2e/deprecations.mjs` waives it with the required peer that
  forces it. Findings are merged across rows into a single tracking issue.

  Deliberately nightly and not per-PR: a deprecation is published on the
  registry's clock, so gating a pull request on one turns somebody else's
  release into a red build on a morning this repo changed nothing. Transitive
  deprecations are reported as context and gate nothing — there is no move
  available three levels down inside someone else's dependency.

## [22.1.0] — 2026-09-23

### Fixed

- The advisory sweep failed with `Cannot read properties of null (reading
'edgesOut')`, an arborist crash inside `npm install --package-lock-only`
  reported as a generation error pointing at the Angular line. The cause was
  the npm running it: CI pinned `node-version: 22`, which bundles npm 10.9.8,
  and that npm dies walking vitest 4.x's optional `@vitest/browser-*` peers.
  Any vitest 4.x triggers it, including the `^4.0.8` Angular itself emits, so
  neither the policy's vitest floor nor the packed self-spec was implicated.
- npm below 11.6 accepts `--strict-allow-scripts` and silently ignores it, so
  the install-script allowlist — the whole Tier 1 `allowScripts` remedy — was
  never enforced in CI, ours or the one generated workspaces ship.

### Changed

- **`engines.node` is now `>=24.8.0`**, up from `>=22.12.0`. 24.8 is the first
  Node whose bundled npm clears the existing `npm >= 11.6` floor; `>=24.0.0`
  ships npm 11.3.0 and would have been the same trap. Node 22 with a manually
  upgraded `npm@^11.6` satisfied the old pair, and no longer qualifies —
  nothing here needs a Node 24 API, so that configuration is dropped rather
  than broken.
- Every CI workflow moves to Node 24, ours and the generated template's.
- `@types/node` tracks the floor at `^24`, so the types describe the oldest
  supported runtime rather than the newest available one.
- Generation, `doctor`, `audit` and the interactive prompts now print in
  sections — `Workspace`, `Dependency policy`, `Audit gate`, `Install` — with
  progress dimmed, outcomes marked `✓` or `✗`, and commands the reader is meant
  to type in colour. The wording is unchanged; only the hierarchy is new. A
  generation log that was one undifferentiated wall now says at a glance which
  phase failed.
- `angular-capacitor-workspace audit` writes its progress lines to stdout
  rather than stderr, so they stay in order with the report they introduce.
  `--json` still suppresses them entirely, leaving stdout machine-readable.

### Added

- `style`, exported from the `angular-capacitor-workspace` root: the sixteen
  escape codes both CLIs print with, written out rather than imported, on the
  same argument as the prompt layer. It degrades to the identity function off a
  terminal, and honours `NO_COLOR` and `FORCE_COLOR` ahead of the TTY check —
  so a redirected run, or a CI log, gets byte-for-byte the plain text these
  tools printed before.
- The audit gate refuses to run on npm below `11.6.0`, before the lockfile
  resolve, naming the Node release that carries the floor. Without it this
  surfaces as an arborist stack trace misattributed to the Angular pins.
- Generated workspaces declare the same `engines` floor, read from this
  package's own manifest so the two cannot drift.

`engines` alone does not stop this at install time — npm 10 crashes before it
evaluates the field, `--engine-strict` included. The gate's check is what gives
that user a usable message.

## [22.0.0] — 2026-09-21

Initial release.

[unreleased]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.15.1...HEAD
[22.15.1]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.15.0...v22.15.1
[22.15.0]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.14.0...v22.15.0
[22.14.0]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.13.0...v22.14.0
[22.13.0]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.12.0...v22.13.0
[22.12.0]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.11.0...v22.12.0
[22.11.0]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.10.1...v22.11.0
[22.10.1]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.10.0...v22.10.1
[22.10.0]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.9.1...v22.10.0
[22.9.1]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.9.0...v22.9.1
[22.9.0]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.8.0...v22.9.0
[22.8.0]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.7.0...v22.8.0
[22.7.0]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.6.0...v22.7.0
[22.6.0]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.5.0...v22.6.0
[22.5.0]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.4.0...v22.5.0
[22.4.0]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.3.2...v22.4.0
[22.3.2]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.3.1...v22.3.2
[22.3.1]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.3.0...v22.3.1
[22.3.0]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.2.1...v22.3.0
[22.2.1]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.2.0...v22.2.1
[22.2.0]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.1.0...v22.2.0
[22.1.0]: https://github.com/karimaounn/angular-capacitor-workspace/compare/v22.0.0...v22.1.0
[22.0.0]: https://github.com/karimaounn/angular-capacitor-workspace/releases/tag/v22.0.0
