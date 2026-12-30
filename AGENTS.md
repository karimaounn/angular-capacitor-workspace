# AGENTS.md

Instructions for coding agents changing **this repository**, the generator.

> This is not the `AGENTS.md` that generated workspaces get. That one is
> `packages/cli/src/schematics/workspace/files/AGENTS.md.template`,
> plus the sections the `marketing` and `i18n` schematics append to it.

[README.md](README.md) and [CONTRIBUTING.md](CONTRIBUTING.md) explain why the
design is what it is, and the source comments explain each decision. This file
is the list of what a change has to touch so nothing is missed.

## The system

`@angular-capacitor-workspace/create` (argv, prompts) calls `generateWorkspace()`
in `packages/cli/src/api.ts`, which runs, in this order:

1. `ng new` (Angular owns the skeleton)
2. our schematics overlay Angular's output: the hosts (`src/schematics/*`)
   create the workspace and its projects, then the requested plugins
   (`src/plugins/*`) extend them, in the registry's order
3. the dependency policy patches `package.json` (`src/policy/`)
4. the audit gate resolves a lockfile and fails on anything the policy does not
   cover (`src/gate/`)
5. `npm install`

The generated workspace keeps `@angular-capacitor-workspace/cli` as a
devDependency, so `audit`, `doctor` (`src/cli/`) and
`ng generate @angular-capacitor-workspace/cli:<schematic>` keep running there for
years, against whatever version it has installed, and
`ng update @angular-capacitor-workspace/cli@22` runs our migrations there
(`src/migrations.json`). The package's major is the Angular major it targets
(`ANGULAR_LINE` in `src/policy/versions.ts`).

Every package publishes under the `@angular-capacitor-workspace` scope, from
the directory named after it: `packages/create`, `packages/cli` (the
generator), `packages/api`, `packages/auth`, `packages/i18n`, `packages/playwright` and
`packages/theming`. The generator's binary keeps the unscoped name `angular-capacitor-workspace`, because the generated npm
scripts call it (`CLI` in `src/utils/commands.ts`). The unscoped packages that
22.6.0 and earlier published as are deprecated: never publish to them.

A plugin whose code runs in the workspace's apps ships it as a **runtime
package** of its own, `packages/<id>` (`@angular-capacitor-workspace/auth`,
`/i18n`, `/theming`, and `/api` for `codegen`), which the plugin installs into the workspace at `^` the
generator's version. So does `e2e`, whose package (`/playwright`) runs beside
the apps, in Node. The generator copies no runtime code; it writes the
config, a binding file and the parts a workspace restyles.

Paths below are relative to `packages/cli/` unless they
start with `packages/`, with the package name, or name a root file.

### Hosts and plugins

- **Hosts** create projects: `workspace`, `app`, `marketing`, `ui-lib`,
  `mobile`. They never import a plugin. `app`, `marketing` and `ui-lib` end
  with `extendWithPlugins(name)`, which gives the new project the per-project
  half of every plugin the workspace already has.
- **Plugins** extend projects: `e2e`, `theming`, `codegen`, `i18n`, `auth`, `packages`. Each
  is a directory in `src/plugins/` with its schematic (`index.ts`, `schema.json`,
  `files/`) and its definition (`plugin.ts`, a `WorkspacePlugin` from
  `src/plugins/types.ts`): what a `create` request turns into, its feature
  tokens at generation and on disk, and `forProject` for a project generated
  later. `PLUGINS` in `src/plugins/registry.ts` lists them in the one order
  they run in, during `create` and at the end of every host.
- **Extension points** (`src/extend/`) are the only way a plugin edits a host's
  files: `shell.ts` for an app's or site's frame, `site.ts` for a prerendered
  site, `design-system.ts` for the library, `ci.ts` for a job in the workspace's
  CI workflow. Each anchors on structure the host
  templates keep (the `<header>`, the `providers` array, the `Routes` array,
  `provideHttpClient(`, `</head>`, a DI token), never on a line of a template.
  `environment.ts` is the one for an app's settings per build configuration:
  `addEnvironmentGroups` adds a plugin's group of settings, at its defaults
  and documented, to the plain `export const environment = { … }` in each
  `environment*.ts`, where it is missing. Those files are the workspace's, and
  the generator writes nothing beside them. A group is typed by what reads it
  (the auth binding's `AuthEnvironment`), or, where its values have a shape
  worth checking as they are typed, its default is a call to a function the
  design system exports (`auth: cognito({ … })`, the group's `import`), so a
  wrong field fails on its own line and the shape is never spelled out in the
  file. Plugins share a group rather than each keeping a copy that has to
  agree: codegen's client and auth both read `api.baseUrl` (`API_SETTINGS`).
  When a host template changes shape, the extension point changes with it and
  no plugin does.
- **Runtime packages** (`packages/api`, `packages/auth`, `packages/i18n`, `packages/theming`)
  are Angular libraries (`packages/playwright` is not; see below) built with ng-packagr and published from their
  `dist/`, in lockstep with the generator. Each has no dependency but `tslib`,
  peers `@angular/core` and `@angular/common` on the Angular line, and takes
  the workspace's settings through a provider function (`provideAuth`,
  `provideI18n`, `provideTheme`). `auth` also peers `@angular/router` and
  `rxjs`, for its guards and interceptor, and keeps each identity provider's
  backend in an entry point of its own (`auth/cognito`) whose SDK is an
  optional peer. The plugin installs it with `buildOn` (root dependency,
  library peer) and writes a **binding** into the design system
  (`lib/auth/auth.ts`, `lib/i18n/i18n.ts`, `lib/theme/theme.ts`):
  generator-owned, rewritten on every run, it passes the config to the
  provider, augments the package's `Register` interface where it has one so
  `Locale` and `PaletteId` are the config's unions, and re-exports the package
  under the names apps import from the design system.

- **`packages/api`** is the runtime package with no provider and no binding in
  the design system, since `codegen` works without one. The `codegen` command
  (`src/cli/codegen.ts`) writes its binding, `api-client.ts`, into each app's
  gitignored `src/api/generated/` on every run: it hands `environment.api` to
  `createApiClient`, and orval's services call the result. The plugin writes one
  file, the root `api.config.ts` (which app has which OpenAPI document), read
  through `src/utils/api-config.ts`. orval's configuration is the command's. An
  earlier 22.x workspace has an `orval.config.ts` and an `api-client.ts` per
  app: the command runs that config too, and nothing moves it off them.

- **`packages/playwright`** is the runtime package that is not an Angular
  library: CommonJS built with `tsc`, published from its own directory, a dev
  dependency of the workspace, with `@playwright/test` as its one peer (a second
  copy of it breaks the runner) and `axe-core` as its one dependency. The root
  `playwright.base.ts` is its binding, except that it is the workspace's: it
  holds the settings every suite shares, is written once, and is replaced only
  while it is a copy an earlier release wrote (`COPIED_BASES` in
  `plugins/e2e/index.ts`).

## The question every change must answer

**What happens to a workspace generated by an earlier 22.x?** Changing a
schematic only fixes workspaces nobody has created yet. Pick the route that
reaches the existing ones:

| Your change                                                                                           | Existing workspaces get it via                             | What to add                                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Stop writing a dependency                                                                             | `ng update` or `doctor --fix`                              | Remove it from the schematic **and** add a `POLICY.prune` rule. Guard it with `unlessUsing` if a workspace could legitimately use it (the `animations` rule).                              |
| Raise a dependency's minimum                                                                          | `ng update` or `doctor --fix`                              | A `POLICY.floors` entry. A `versions.ts` pin alone reaches only new workspaces (`@types/node` has both).                                                                                   |
| Pin a transitive dependency                                                                           | `ng update` or `doctor --fix`                              | A `POLICY.overrides` entry, scoped under its parent, with `onlyWhen`.                                                                                                                      |
| Stop writing an override that has shipped                                                             | `ng update` or `doctor --fix`                              | Move it to `POLICY.retired`, its spec exactly as released, `lastShipped` set. To narrow its scope, change `onlyWhen` instead: `doctor` removes overrides whose scope a workspace has left. |
| A package needs an install script                                                                     | `ng update` or `doctor --fix`                              | A `POLICY.allowScripts` entry.                                                                                                                                                             |
| A fix to a file the generator wrote (template output, `angular.json` or `tsconfig` patch, npm script) | an `ng update` migration                                   | A migration schematic ([below](#migration-schematics-ng-update)). If it cannot be applied safely, put the manual steps in the CHANGELOG instead. Ask the maintainer when unsure which.     |
| A new capability (schematic, option, catalog entry)                                                   | `ng generate @angular-capacitor-workspace/cli:<schematic>` | Make it idempotent and make it work on every shape a 22.x release produced. For example, Storybook ran on the webpack builders (`@storybook/angular:*`) before 22.5.0.                     |
| A new default for new workspaces only (starter content, docs)                                         | nothing                                                    | Say so in the CHANGELOG.                                                                                                                                                                   |
| `GenerateOptions`, package exports, CLI flags                                                         | callers                                                    | A CHANGELOG `### Changed` entry with before and after. A breaking change within a line ships as a **minor**.                                                                               |

A policy change needs nothing beyond the policy entry: the `dependency-policy`
migration applies the whole policy on every `ng update`, and `doctor --fix` on
an upgrade that skipped it.

Every CHANGELOG entry that changes generated output says which route it took:
"`ng update` or `doctor --fix` removes it", "existing workspaces are left as they are; run
`ng generate …` to adopt it", or the manual steps. `SECURITY.md` promises this
for every fix that changes generated files.

## Checklist

Before calling a change done:

1. A `## [Unreleased]` entry in `CHANGELOG.md` for anything any package
   ships (format under [Releases](#releases-and-versions)).
2. The existing-workspace route chosen and stated in that entry.
3. Tests in the right spec ([Testing](#testing)).
4. Every doc that repeats the thing you changed ([table](#docs-that-repeat-each-other)).
5. The [hidden couplings](#hidden-couplings) checked.
6. `npm run typecheck`, `npm run format:check`, `npm test`, `npm run e2e:minimal`,
   plus the matrix row that compiles any template you touched.
7. No version bumped by hand.
8. This file still true. If your change renames or moves something it names,
   adds a feature token, a coupling, a test file or a command, or changes how a
   kind of change is made, update the section that says so in the same change.
   The first migration, for example, removes the line in
   [that section](#migration-schematics-ng-update) saying the collection is
   empty.

## Recipes

### Dependency policy (advisories)

`src/policy/advisories.ts` holds data only. An advisory fix is usually an edit
there and nothing else.

- Start from the snippet that `npx @angular-capacitor-workspace/cli audit` or
  `npm run sweep` prints. It already names the tier.
- Use the strongest rung that works: prune, then override, then floor, then accept.
- Scope overrides under the parent (`{ parent: { child: range } }`), never at
  the top level. Two rules that pin the same path differently throw.
- Put the evidence in `reason`: the dependency path, what you ran, what
  `npm audit` reported afterwards, and the date. Update `reviewed` when you
  re-verify entries against the registry.
- Scope with `onlyWhen` or `unlessUsing` ([feature tokens](#feature-tokens-policy-guards)).
  An unscoped Tier 4 entry fails generation for everyone on its `until` date.
- Tier 4 needs `until`, about six months out, and `devOnly` when that is true.
- Never delete an override that has shipped. Move it to `retired`.
- Test it with a case under `describe('the shipped policy')` in
  `test/policy.spec.ts`, using the real `POLICY` with a context that should
  apply the entry and one that should not.
- Verify with `npm run sweep`, which audits every matrix row without installing.
  Keep the root README's remedy-ladder table and "What pruning cannot fix" true
  if they cite the entry.

### Version pins

- `src/policy/versions.ts` holds everything `ng new` does not choose. Angular's
  own packages are delegated (`latestVersions` from `@schematics/angular`), and
  so are the catalog's (`latestVersions.Angular`).
- A pin that is not "latest at sync time" needs a `constraint` saying why.
- These must move together:
  - `vitest` and `@vitest/browser-playwright`: one exact version (tested)
  - `@types/node`'s major and the `engines.node` floor (tested)
  - the Storybook packages
- `@angular-devkit/architect` (`^0.2201.8`) is hard-coded, not derived from
  `ANGULAR_LINE`.
- `npm run sync-versions` reports drift and rewrites nothing. Update
  `VERSIONS_SYNCED_AT` when you act on it.
- A changed pin reaches only new workspaces. Add a floor if existing ones need it.
- Any new or raised dependency goes through the gate before it ships.
  `npm run create -- ../try <flags> --dry-run` runs the gate on a scratch
  copy. Anything it reports goes through the policy, as above.

### Options and CLI flags

A user-facing option usually touches all of these:

- `src/schematics/<name>/schema.json` (`additionalProperties: false`) and the
  factory's options interface. Schema `default`s are filled in before the
  factory runs, so derive a default that depends on another option in the
  factory (see `prefix` in `ui-lib`).
- `GenerateOptions` in `src/api.ts`. A host's option goes into its step in
  `runOverlay()`, and into `featuresFor()` if a policy rule could care about
  it; a plugin's goes into `requested()` and `features()` in its `plugin.ts`.
- `packages/create/src/args.ts`: the flag, validation that
  fails before `ng new` starts, and `USAGE`.
- `packages/create/src/index.ts` `ask()`, if interactive
  runs should offer it.
- The create README's options block, which must match `USAGE` line for line
  (tested), and the package README.
- Tests in `packages/create/test/args.spec.ts` and
  `test/schematics.spec.ts`.

### A new plugin

A feature that extends the projects a workspace has, rather than creating one.

- `src/plugins/<id>/` with `index.ts`, `schema.json`, `files/` and `plugin.ts`,
  and an entry in `src/collection.json` whose name is the plugin's `id`
  (`test/plugins.spec.ts` checks it).
- Its place in `PLUGINS` (`src/plugins/registry.ts`). The order is the order its
  edits land in shared places — header controls, root providers, boot scripts —
  so say why in the comment there.
- `requested`, `features` and `detect` side by side in `plugin.ts`. `detect`
  reads a `WorkspaceView`, so the same function answers the schematics and
  `doctor`. Add the plugin to `EVERYTHING` in `test/plugins.spec.ts`, which
  checks the two agree.
- Settings in a `src/config/` file of the design system, read with
  `readConfigLiteral`, rather than in a generated file someone would have to
  edit. Files derived from them are rewritten on every run (see "How code is
  written here").
- `forProject` if a project generated later needs the per-project half. Return
  options for the plugin's own schematic; the registry runs it through
  `schematic()`. Make the schematic idempotent, because it re-runs for every
  project generated after it.
- Edit host files only through `src/extend/`. If no extension point fits, add
  one there, keep its anchor in the host templates, and assert the anchor in
  the host's "keeps the anchors the plugins extend it through" test in
  `test/schematics.spec.ts`.
- A flag in `create` (see [Options and CLI flags](#options-and-cli-flags)).
- Rows in the package README's schematic table and "Hosts and plugins", in the
  generated README's "Adding to this workspace" block
  (`schematics/workspace/files/README.md.template`) and in the root README's
  "Grow it".
- Its README section and its house rules from its own schematic, through
  `appendSection(tree, README_MD, …)` and `appendSection(tree, '/AGENTS.md', …)`.
- Its own spec, as `test/auth.spec.ts`, `test/codegen.spec.ts`, `test/e2e.spec.ts`, `test/i18n.spec.ts`
  and `test/theming.spec.ts` are: it
  reaches a project generated after it, it is idempotent, and it keeps edits to
  the files it handed over.
- Runtime code goes in a runtime package, never in its templates (see
  [A runtime package](#a-runtime-package)).

### A runtime package

Code that runs in a workspace's apps, owned by a plugin. To add one (for Node
code, copy `packages/playwright` instead: it has no ng-packagr files, its `tsc -b`
is in the root `typecheck`, its `test/` is in the `node` Vitest project, and it is
not in `ANGULAR_RUNTIME` in `test/release-line.spec.ts`):

- `packages/<id>/` with `package.json` (version in lockstep, `tslib` only,
  peers `@angular/core`/`@angular/common` `^<line>.0.0`, `sideEffects: false`,
  `build: ng-packagr …`), `ng-package.json`, `tsconfig.json` (Angular's
  settings, which Vitest also reads), `tsconfig.lib.json` (partial
  compilation), `src/public-api.ts`, `test/`, `README.md` (its npm page) and a
  copy of the root `LICENSE`.
- Its name in the five lists of runtime packages: `RUNTIME_PACKAGES` in
  `src/utils/own-package.ts` and in `scripts/pack-self.mjs`, `runtime` in
  `scripts/bump.mjs`, `RUNTIME` in `test/release-line.spec.ts`, and the
  publish loop in `.github/workflows/release.yml`, ahead of the generator. Its
  `tsc -p` in the root `typecheck` script, and its `test/` in the `angular`
  project's `include` in `vitest.config.mts`.
- On npmjs.com, a trusted publisher for it, the way the others have one: the
  first publish fails without.
- In the plugin: `buildOn(tree, design, RUNTIME_PACKAGES.<id>, runtimeSpec)`,
  a hidden `runtimeSpec` option fed from `packageSpecs` by `requested()`, and a
  binding template that augments `Register` and re-exports the package.

To change one:

- Its public API is semver: within a line, add, never rename or remove. A
  workspace's binding re-exports it by name, and an earlier binding has to
  keep compiling against a newer package. The one exception is `auth`'s
  backend contract (`packages/auth/src/backend.ts`): only the package's own
  entry points implement it, at the same version, so it can change in any
  minor. The services in front of it cannot.
- A name the binding should export is a change to the binding template, which
  reaches existing workspaces on their next `ng generate …:<plugin>`; an
  `ng update` migration can rewrite it safely, since it is generator-owned.
- Tests in `packages/<id>/test/`, through `TestBed` in jsdom (the `angular`
  Vitest project, `vitest.angular-setup.ts`). Only the `full` matrix row
  builds an app against it.

### An identity provider (`--auth`)

A provider is a backend in `@angular-capacitor-workspace/auth` and an entry in
the plugin's table. Nothing else in the plugin, and nothing an app imports,
changes.

- `packages/auth/<id>/`: an `ng-package.json` (a secondary entry point) and
  `src/public-api.ts` exporting `with<Provider>(config): AuthBackend`. It
  provides `SESSION_BACKEND` and the token of each method the provider offers
  (`PASSWORD_BACKEND`, `ACCOUNT_BACKEND`); a method it leaves out fails as
  `NotSupported`. Map the SDK's failures onto `AuthErrorCode`, and keep its
  types off the entry point's exports, and load the SDK with `import()` (see
  "An auth backend loads its SDK" under Hidden couplings). An app with no
  settings yet has to start signed out and fail sign-in as `NotConfigured`, as
  Cognito's does.
- Its SDK as an optional peer in `packages/auth/package.json`
  (`peerDependenciesMeta`), as a dev dependency at the root, and pinned in
  `src/policy/versions.ts`. Run the gate on it (`npm run create -- ../try
--ui-lib --app a --auth <id> --dry-run`).
- `packages/auth/<id>/src/**` in `tsconfig.json`'s and `tsconfig.lib.json`'s
  `include`, and a spec in `packages/auth/test/`.
- Its row in `AUTH_PROVIDERS` (`src/plugins/auth/plugin.ts`): the entry point,
  the backend's factory, its settings function (which the entry point exports,
  typed and documented, and the binding re-exports for the environments to
  call: `auth: cognito({ … })`), that function's argument before anything is
  set, as the plugin writes it into each environment, the SDK, and the methods
  its backend implements. The `provider` enum in `src/plugins/auth/schema.json`.
- `--auth`'s line in `USAGE` and the create README. `ask()` offers it by
  itself, along with its methods.

A sign-in method (`password` today) is the same list one level down: an entry
in `AUTH_METHODS`, the `methods` enum in `src/plugins/auth/schema.json`, and
the `methods` of each provider whose backend implements it. Add it only with
its backend contract, its screens and the schematic writing them for
workspaces whose `src/config/auth.ts` lists it: `create`, `--auth-methods` and
the config offer whatever is listed, and a method offered before it works
generates a workspace that cannot sign in by it.

### A new host schematic

- An entry in `src/collection.json`, plus `schema.json`, `index.ts` and `files/`.
- A step in `runOverlay()`. The hosts run first (workspace, ui-lib, app,
  marketing), then the plugins, and the comments there say why.
- End it with `extendWithPlugins(name)` if it creates a project.
- Keep the anchors in `src/extend/` that apply to it, or the plugins skip it.
- Rows in the package README's schematic table, in the generated README's
  "Adding to this workspace" block and in the root README's "Grow it".
- Per-project wiring has to reach the projects that existed before it: see
  `adoptExistingApps` and `hookPrerequisites` in `ui-lib`.
- A rule that compiles but quietly breaks the feature belongs in the generated
  AGENTS.md: `appendSection(tree, '/AGENTS.md', …)` from the schematic that owns
  the feature.

### A catalog package (`--with`)

Follow the steps in the header of `src/catalog.ts`. Also:

- `appSetup` needs a member in its type and a branch in `wire()` in
  `plugins/packages`. Per-app edits go through `src/extend/shell.ts`, as the
  service worker's provider does.
- Use `requires` when the package's peer names another entry at an exact version.
- The `summary` has to fit the 80-column `--help` (tested).
- Update the package README's "Curated packages" table and the create README's
  `--with` bullets.
- Consider adding it to the `full` row in `e2e/rows.mjs`, the only place a
  catalog range meets the real resolver.

### Feature tokens (policy guards)

Two sides produce them, and they must agree:

- At generation, from the options: `featuresFor()` in `src/api.ts` for the
  hosts, and each plugin's `features()`.
- From a workspace, for `doctor`, `audit` and `ng add`: `inferFeatures()` in
  `src/cli/doctor.ts` for the hosts, and each plugin's `detect()`.

A plugin's two are side by side in its `plugin.ts`, and `test/plugins.spec.ts`
checks them against a generated tree.

Tokens today:

- Hosts, from both: `app`, `marketing`, `ui-lib`, `storybook`, `mobile`,
  `mobile:<platform>`.
- Plugins, from both: `e2e:playwright`, `theming`, `codegen`, `i18n`, `auth`, `auth:<provider>`,
  `pkg:<id>`. `auth:<provider>` is read off the design system's
  `src/config/auth.ts`, never off the provider's SDK in `package.json`.
- From `inferFeatures()` only: `ssr:server`, `animations`. Generation never
  produces either.

Guards also glob the builders in `angular.json` (`@storybook/angular:*`).

Never infer a token from the dependency entry that the rule decides about.
The comments on `ssr:server` and `animations` explain why. When you change which
builders the generator writes, re-check every guard that globs builders. The
Storybook move to Vite is the precedent.

### Migration schematics (`ng update`)

`src/migrations.json` is the collection `ng update` runs, named by `ng-update`
in the package manifest. The
documented upgrade is `ng update @angular-capacitor-workspace/cli@22`. A plain
`npm install` runs no migrations; `npx @angular-capacitor-workspace/cli doctor --fix`
applies the policy then, and
`ng update @angular-capacitor-workspace/cli --migrate-only --from=<old>` runs the
rest.

`dependency-policy` (`src/migrations/dependency-policy/`) is not a one-off: it
applies the policy the release ships, through the same `diagnose` as `doctor`,
and `npm run bump` moves its `version` to every release so every `ng update`
runs it. `test/release-line.spec.ts` checks that it is the manifest's version.
The rules below are for every other migration.

A migration is:

- An entry in `src/migrations.json`, in Angular's format
  (`node_modules/@schematics/angular/migrations/migration-collection.json`):
  `version`, `factory` and `description`. `ng update` prints the description's
  first sentence as the title.
- A factory at `src/migrations/<slug>/index.ts`.
- Tests in `test/migrations.spec.ts` (which already resolves every factory in
  `dist/migrations.json`): one per shape a release wrote, one with the file
  edited (left alone, one warning), and a second run that changes nothing.
- A CHANGELOG entry naming it in backticks.

Every migration:

- Has a `version` above the release already out. `ng update` runs a migration
  only when `installed < version <= target`, so the version must be the release
  that ships it. `npm run bump` sets it, and `test/release-line.spec.ts` checks
  it against the CHANGELOG section that names the migration.
- Is idempotent: it detects that it has already been applied.
- Handles every shape that 22.0.0 onwards produced.
- Edits files only through `replaceGeneratedText` and `replaceGeneratedValue`
  (`src/migrations/edit.ts`). They change a file only where it holds exactly
  what a release wrote, and otherwise log the manual step as a warning and move
  on. A missing file returns `'absent'` without a warning; warn yourself if the
  workspace should have it.
- Never throws. `ng update` would report it as failed and skip every migration
  after it, Angular's own included when both are updated in one command, while
  the new versions stay installed.
- Leaves dependency blocks to `dependency-policy`, and never queues an install.
  `dependency-policy` is the one migration that queues one, when it changed
  `package.json`: `ng update` has already installed an unaudited tree by then,
  so holding it back would only leave `node_modules` behind the manifest.

### Deprecations

Never gate a pull request on one. If a package we write is deprecated, remove it
from the schematic and add a `POLICY.prune` rule. If npm forces it back as a
required peer, add it to `EXPECTED` in `e2e/deprecations.mjs`, naming the peer.
See CONTRIBUTING, "Answering a deprecation issue".

### The Node and npm floor

These move together:

- `engines` in all three manifests
- `NPM_FLOOR` in `src/gate/npm.ts`
- `node-version` in `.github/workflows/*.yml` and in
  `schematics/workspace/files/__dot__github/workflows/ci.yml.template`
- the `@types/node` pin
- the prose that names Node 24.8 / npm 11.6: the three READMEs, CONTRIBUTING
  and the gate's messages

Raising the floor is a breaking change, so it ships as a minor.

### A new Angular major

The new major ships as 23.0.0, and policy patches for the old line continue as
22.x from a maintenance branch. Change:

- `ANGULAR_LINE`
- the package major, the `@angular/core` peer and the `@angular-devkit/*` and
  `@schematics/angular` ranges (`test/release-line.spec.ts` checks them)
- the `@angular-devkit/architect` pin
- "Angular 22" throughout the docs

`npm run bump` refuses `major`, so name the version in full.

## Hidden couplings

None of these is caught by the compiler. The ones marked _tested_ fail
`npm test`. The rest fail only in a generated workspace, or never.

- **The create README's options block** is a hand copy of `USAGE` in
  `packages/create/src/args.ts`, catalog bullets included
  (_tested_).
- **Theme storage keys** are `themeStorageKeys()` in
  `packages/theming/src/config.ts`, and the generator writes them out in the
  inline script in `applyBeforePaint` (`plugins/theming/index.ts`), since that
  runs before any module loads (_tested_ in `theming.spec.ts`).
- **A runtime package's name** is spelled in the plugin's binding template, in
  its `declare module '<name>'` augmentation, and in the five lists under
  [A runtime package](#a-runtime-package). The augmentation fails silently:
  under another name it declares a new module, and `Locale` falls back to
  `string`.
- **A binding's exports** are the names the app and site templates import from
  the design system (`TranslationService`, `LOCALES`, `provideTheme`, …), and
  the auth screens' and environments' (`AuthSession`, `AUTH_CONFIG`,
  `provideAuthentication`, `cognito`, …). Only the matrix compiles those
  imports.
- **The generated API client** meets `@angular-capacitor-workspace/api` only in a
  generated workspace: `ApiRequest` has to accept what orval's Angular services
  pass, and `CLIENT_SOURCE` in `src/cli/codegen.ts` imports `createApiClient`
  by name and the environment by path. The `full` matrix row's `codegen` check
  copies `e2e/fixtures/api-client.spec.ts` into the app, and its `test` runs it.
- **The auth routes** are named three times: `routes` in the design system's
  `src/config/auth.ts` (where the guards send people), the paths in each app's
  `auth/auth.routes.ts`, and the `routerLink`s in the screens and the header's
  `account-link.ts`, which say `/auth/…`. The route the plugin adds to
  `app.routes.ts` mounts them at `auth`.
- **A provider's empty settings**, `emptySettings` in `AUTH_PROVIDERS`, are
  written into each environment as the argument of its settings function
  (`settings`, `cognito`), and must satisfy that function's parameter. Only
  the `full` matrix row compiles them.
- **An auth backend loads its SDK with `import()`**, never a static import
  (`loadCognitoSdk` in `packages/auth/cognito/src/sdk.ts`). The design
  system's binding imports the backend's entry point, so a static import would
  put the SDK in every bundle that imports the design system, and a dev server
  does not tree-shake it out. Cognito's SDK also needs Node's `global`, which
  the loader defines first; a page that loaded it any other way would throw
  before Angular starts. Only the `full` matrix row's e2e suite boots one.
- **More contrast** is the `more-contrast` mixin in the `ui-lib` template's
  `_semantic.scss`, which `check-contrast` (`src/cli/contrast.ts`) layers over
  `mode` and finds by name, checking the `more` level only where it exists;
  the selectors in its `theme` mixin, which read `data-contrast` as
  `ThemeService` and the before-paint script in `applyBeforePaint` write it;
  and the `more` level of each pairing in `src/config/contrast.ts`. Renaming
  the mixin makes the checker skip more contrast quietly (_tested_ in
  `cli.spec.ts` against the real template).
- **`playwright.base.ts` exports `defineAngularAppE2eConfig`**, which every
  project's `playwright.config.ts` calls, in workspaces from 22.0 on. Renaming it
  breaks the config of a project generated into an earlier workspace, whose
  base may be edited and so is never replaced.
- **The `e2e` plugin runs first**, since `theming`, `i18n` and `auth` write
  their own suites only where a project has a `playwright.config.ts` (_tested_
  in `plugins.spec.ts`).
- **The CI workflow's anchor** is `jobs` as its last top-level key and the
  `npm run audit:policy` step, by which `addCiJob` (`src/extend/ci.ts`) knows it
  for the generator's (_tested_ in `e2e.spec.ts`).
- **The locale key and negotiation** live in two places: `initialLocale()` in
  `packages/i18n/src/translation.ts`, reading the key the binding passes, and
  the no-FOUC script in `noFoucScript` (`plugins/i18n/index.ts`), which writes
  the same `<prefix>.locale`.
- **A design system's `src/config/` files** (`auth.ts`, `i18n.ts`,
  `palettes.ts`, `contrast.ts`) are read by `readConfigLiteral` (`src/utils/config-file.ts`),
  which evaluates the literal after `export const <NAME> =` and nothing else.
  Their templates must keep that shape and plain values, and say so at their
  top; `installedI18n` (`plugins/i18n/plugin.ts`), `installedAuth`
  (`plugins/auth/plugin.ts`) and `check-contrast` name `I18N`, `AUTH`,
  `PALETTES` and `CONTRAST`, and `readApiSpecs` names `API` in the root
  `api.config.ts`. A config that cannot be read fails with
  what it has to be (_tested_ in `i18n.spec.ts` and `cli.spec.ts`).
- **The anchors of the extension points** live in the host templates:
  `</header>` in each shell's `app.html`, `providers: [` in its `app.spec.ts`,
  `routes: Routes = [` in the app's `app.routes.ts`, `</head>` in
  `index.html`, the app starter page as `<section>`s at column 0
  ending in "Next", the `STARTER_COPY` token in its `pages/starter-copy.ts`,
  `PAGE_META_EXTENSIONS` in the site's `seo/page-meta.ts` and
  the `PageMetaStrategy` import beside it in `app.config.ts`, and `siteBuild()`
  as the site's `build`/`postbuild`. A plugin skips a header or starter page it
  cannot find, so a lost anchor is silent there. _Tested_ by the "keeps the
  anchors the plugins extend it through" tests in `schematics.spec.ts`.
- **The starter strings** are listed twice: the app starter page's fields in
  `STARTER_TEXT` (`schematics/app/files/shell/src/app/pages/starter-copy.ts.template`)
  and their `starter.*` keys in `plugins/i18n/starter-messages.ts`, beside every
  other string the catalogs start with, once per language it drafts. Every
  language there needs every key, or its catalog falls back to tagged English
  for the missing one. A field without a key fails the generated app's build in
  `i18n/starter-copy.ts` (_tested_ in `i18n.spec.ts`).
- **The order of `PLUGINS`** is the order of the controls in an app's header,
  the providers in its `app.config.ts` and the scripts in its `<head>`
  (_tested_ in `plugins.spec.ts`, against a workspace grown in another order).
- **`EXPECTED_PROVIDERS`** in `schematics/marketing/index.ts` must match
  `marketing/files/site/src/app/app.config.ts.template` and Angular's SSR output
  (_tested_).
- **The palettes are listed twice**: their colours in `$palettes` in the
  `ui-lib` template's `_ref.scss`, and their ids and labels in its
  `src/config/palettes.ts`, which Storybook's toolbar and the theme toggle read.
  `check:contrast` in a generated workspace fails while the two disagree
  (_tested_ in `theming.spec.ts`).
- **The `ngsw-config.json` content** in `plugins/packages/index.ts` must match
  Angular's own default (_tested_).
- **A migration's `version`** must be the release whose CHANGELOG section first
  names it in backticks, and `dependency-policy`'s the current version
  (_tested_). `npm run bump` sets both, the latter by its name (`EVERY_RELEASE`
  in `scripts/bump.mjs`).
- **The generated scripts name CLI commands by string**: `cli()`,
  `projectRunner()` and `PREPARE` in `src/utils/commands.ts` write them, and the switch in
  `src/cli/index.ts` dispatches them. Renaming a command, or changing its
  arguments, breaks every workspace generated before the change until it is
  regenerated; keep the old name working. The runner is _tested_ against
  stubbed `npm` and `ng` (`schematics.spec.ts`), with the projects' real
  `pre*` hooks run through `prepare`, and the rest in `cli.spec.ts`.
- **The generator's own name** is `OWN_PACKAGE` in `src/utils/own-package.ts`,
  which a generated workspace depends on, and its binary is `CLI` in
  `src/utils/commands.ts`, which the generated scripts call. Both match
  `packages/cli/package.json` (_tested_ in `release-line.spec.ts`).
- **The README markers** in `workspace/files/README.md.template`
  (`angular-capacitor-workspace:scripts`, `:mobile`) are matched by constants in
  `src/utils/workspace.ts`.
- **The e2e harness hard-codes names**: `projects/shop/web`, `site` and `dist/site` in
  `e2e/matrix.mjs`, and it reads `--i18n` from `ROWS.full`.
- **The generated README, AGENTS.md and CI template** describe the policy, the
  scripts and the upgrade path in prose. Change them when those change.

## How code is written here

- **Overlay, don't template.** Generate through
  `externalSchematic('@schematics/angular', …, { skipInstall: true })`, then patch
  the result. Never copy a file Angular emits.
- **Patches fail loudly** on Angular's output. Edit JSON through
  `JsonFile`/`updateJson` (`src/utils/json-file.ts`), with
  `mustGet(path, '<what you rely on>')` for anything Angular produced, and
  TypeScript through `src/utils/ts-edit.ts` (no `typescript` dependency). Throw a
  `SchematicsException` that names the missing anchor. User-owned docs are the
  exception: a missing marker in the README or AGENTS.md is skipped silently
  (`documentScripts`, `appendSection`).
- **Everything re-runs.** Users run `ng generate` again, and `app`,
  `marketing` and `ui-lib` re-apply i18n and the catalog. So:
  - key every insertion on a symbol, heading or marker
  - `addScripts` never overwrites a script that differs
  - files handed to the user (translation catalogs, `api.config.ts`,
    `ngsw-config.json`, a design system's `src/config/`) are written
    only when missing (`onlyNew`, or a `!tree.exists(path)` filter)
  - a shared file that gains an entry per project adds the missing entry and
    leaves the rest alone (`addSettings`, `appendToScript`), and so does
    an app's environment, which gains a group per plugin that needs settings,
    at its defaults (`addEnvironmentGroups`)
- **Plugins go through `src/extend/`.** A plugin never reads or rewrites a line
  of a host template it expects to be there, and a host never imports a plugin.
  See [Hosts and plugins](#hosts-and-plugins).
- **Install once, after the gate.** Never queue a `NodePackageInstallTask`, and
  never delegate to a schematic that calls `addDependency`; both install an
  unaudited tree. The `dependency-policy` migration is the one exception (see
  [Migration schematics](#migration-schematics-ng-update)).
- **`url()` resolves against the executing schematic.** Reuse another
  schematic's templates through `schematic('<name>', …)`, not by calling its
  rules (see `extendWithPlugins`).
- **Templates** are `files/**/*.template` (EJS). `__dot__` becomes `.`, and
  `__name__` path segments are template variables. They are excluded from `tsc`
  and from prettier (`requirePragma`), so only the e2e matrix ever compiles them.
- **Scripts** that belong to one app or site go in its own `package.json`, a
  workspace member, through `ensureProjectManifest` and `addProjectScripts`
  (`src/utils/project-scripts.ts`); a mobile shell's are in its
  `package.json.template`. Never write `<verb>:<project>` or a project name into
  the root: its `start`, `watch`, `build`, `test` and `e2e` are the project
  runner (`angular-capacitor-workspace run`, `src/cli/run.ts`), which takes the
  project as an argument and finds its manifest through `angular.json` and
  `workspaces`. Earlier 22.x workspaces have neither the runner nor project
  manifests, so anything that patches an existing project's scripts goes
  through `projectScripts()`, and anything that edits a root aggregate checks
  for the runner first (`addToBuild`, `addToE2e`, `claimDefaultStart`). Document each script
  with `documentScripts` or `documentProjectScripts`, and hook codegen and
  library builds with `hookPrerequisites` once the script exists. A project's
  `pre*` hook is `angular-capacitor-workspace prepare`, never
  `npm run build:libs`: the runner prepares once and sets `PREPARED_ENV`
  (`src/utils/commands.ts`) so the hooks under it skip, which is how
  `npm run build` builds the libraries once for every app and site (_tested_
  in the runner's tests in `schematics.spec.ts`).
- **Configuration is the workspace's; machinery is the generator's.** What a
  workspace configures — locales, palettes, contrast pairings — is a
  plain-value literal in its design system's `src/config/`, or at the root when
  the plugin needs no design system (`api.config.ts`), read with
  `readConfigLiteral`. Generated machinery reads the config and is never where
  a setting changes, so no one has a reason to edit it. A file derived from the
  config — an app's `catalog.loader.ts`, a boot script — is rewritten on every
  run, says so at its top, and never holds anything a person wrote.
- **Ship code, never copy it.** Code a workspace's apps run is a runtime
  package's (see [A runtime package](#a-runtime-package)), and what the
  generator writes beside it is config, a binding it rewrites, and what a
  workspace restyles.
- **Ship tools, never copy them.** A script a generated workspace runs is a
  command of this package's CLI (`src/cli/`), named in the npm script through
  `cli()` (`src/utils/commands.ts`). A script templated into the workspace is
  a copy no update can reach. What a workspace may tune goes in a config file
  it owns, which the command reads (the design system's `src/config/contrast.ts`).
  A command must not load the schematics engine: `src/cli/index.ts` requires
  each one when it runs, because `run` is behind every `npm start`.
- **No new runtime dependencies without a reason.** `/create` has exactly one,
  the schematics package. There is no prompt, colour or argv library: output
  goes through `src/style.ts` and `src/spinner.ts`. An install script this
  repo's own dependencies need goes in the root `allowScripts`, with the reason.
- **Prose**: comments explain why, in full sentences, at the density of the
  surrounding file. British spelling (colour, licence, behaviour). Error
  messages say what was expected and what to do next.

## Testing

`npm test` builds first. The schematic tests load the compiled
`dist/collection.json` and run against real `@schematics/angular` output
(`baseWorkspace()`), never a hand-built tree.

| Changed                                     | Test in                                                                                                                                                           |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| policy entries, `applyPolicy`, version pins | `test/policy.spec.ts`                                                                                                                                             |
| `doctor`, `inferFeatures`                   | `test/doctor.spec.ts`                                                                                                                                             |
| gate, acceptances in `audit`                | `test/gate.spec.ts`                                                                                                                                               |
| catalog                                     | `test/catalog.spec.ts`, plus `test/schematics.spec.ts` for the wiring                                                                                             |
| a host schematic, its extension anchors     | `test/schematics.spec.ts`                                                                                                                                         |
| a plugin                                    | its own spec: `test/auth.spec.ts`, `test/codegen.spec.ts`, `test/e2e.spec.ts`, `test/i18n.spec.ts`, `test/theming.spec.ts`; packages in `test/schematics.spec.ts` |
| the registry, `src/extend/`                 | `test/plugins.spec.ts`                                                                                                                                            |
| a workspace command in `src/cli/`           | `test/cli.spec.ts`; the runner in `test/schematics.spec.ts`                                                                                                       |
| a runtime package                           | `packages/<id>/test/`, the `angular` Vitest project (`node` for `playwright`)                                                                                     |
| manifest versions, licence copies           | `test/release-line.spec.ts`                                                                                                                                       |
| a migration, `src/migrations/edit.ts`       | `test/migrations.spec.ts`; its `version` in `test/release-line.spec.ts`                                                                                           |
| CLI args, prompts                           | `packages/create/test/`                                                                                                                                           |
| the deprecation rule and issue              | `e2e/test/*.spec.mjs`                                                                                                                                             |

Templates are compiled only by the matrix, which uses the live registry and
takes minutes per row:

| Row         | Compiles                                                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------------------------------------- |
| `minimal`   | one app (runs on every PR)                                                                                                |
| `full`      | mobile, marketing, ui-lib, theming, codegen, i18n (en, fr, ar), auth (cognito), `--with aria`, Storybook, every e2e suite |
| `multi-app` | two apps, two sites, ports, per-project scripts, a design system without theming                                          |
| `lib-only`  | the library on its own, with theming, which is what `ng add` produces                                                     |

Run `node e2e/matrix.mjs --row <row>` for the rows your change touches. To see a
change in a real workspace, run `npm run create -- ../ws <flags>`.

## Docs that repeat each other

| If you change                          | Also update                                                                                                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| a flag or a question                   | `USAGE`, `ask()`, the create README's options, examples in the root README                                                                                   |
| a schematic or its options             | the package README, the generated README's "Adding to this workspace", the root README's "Grow it"                                                           |
| the plugins or how they extend hosts   | the package README's "Hosts and plugins", the root README's "Grow it" and "Layout", the generated README's "Adding to this workspace"                        |
| the catalog                            | the package README's "Curated packages", the create README's `--with` bullets                                                                                |
| a policy entry the docs cite           | the root README's remedy ladder and "What pruning cannot fix"                                                                                                |
| the upgrade path                       | the root README's "Keep it audit-clean", the package README's `doctor`, the generated README's "Dependency policy", the generated AGENTS.md's "Dependencies" |
| matrix rows                            | the root README's "How this is tested", the comment in `e2e/rows.mjs`                                                                                        |
| the repo layout                        | the root README's "Layout"                                                                                                                                   |
| conventions generated code must follow | the generated `AGENTS.md.template`, or the section its schematic appends                                                                                     |

## Releases and versions

- Never bump a version in a change. At release time, `npm run bump -- minor` or
  `patch` makes every version edit, including each new migration's `version`,
  and a pushed `v*` tag publishes. The major is `ANGULAR_LINE` and is never
  bumped.
- Within a line, a breaking change is a minor and a fix is a patch.
- `CHANGELOG.md` follows Keep a Changelog: entries go under `## [Unreleased]`, in
  `### Added`, `### Changed`, `### Fixed` or `### Removed`. Each one opens with a
  bold sentence saying what changed for the user, then why, then what existing
  workspaces get. The bump refuses an empty section.
- Commit messages are a short subject and a line or two that point at the
  CHANGELOG.

## Commands

```bash
npm ci --strict-allow-scripts     # how CI installs
npm run build
npm test                          # build, then every unit and schematic test
npx vitest run --project angular  # the runtime packages' specs alone
npm run typecheck
npm run format:check              # npm run format fixes it
npm run e2e:minimal               # generate, install, build and audit one workspace
node e2e/matrix.mjs --row full    # or multi-app, lib-only; --keep leaves it on disk
npm run sweep                     # audit every row against today's advisories
npm run sync-versions             # pins the registry has moved past
npm run create -- ../ws --app shop --ui-lib   # a workspace from this checkout
```
