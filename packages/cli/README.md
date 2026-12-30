# @angular-capacitor-workspace/cli

Schematics, a dependency policy and an audit gate for an Angular 22 workspace
that ships as a web app, a Capacitor mobile app, a prerendered marketing site
and shared libraries.

To create a new workspace, use the companion package:

```bash
npm create @angular-capacitor-workspace@latest my-workspace
```

This package is what that one installs, and what stays in the generated
workspace afterwards. It requires Node ≥ 24.8 and npm ≥ 11.6. 24.8 is the first Node whose bundled
npm clears that floor; on anything older, `allowScripts` and
`--strict-allow-scripts` are accepted and ignored.

Upgrade it with `ng update`, which applies the policy the new version ships:

```bash
ng update @angular-capacitor-workspace/cli@22
```

`ng update` runs this package's migrations. `dependency-policy` runs on every
update: it brings `package.json` in line with the new policy, as `doctor --fix`
does, and installs if anything changed. The others fix files an earlier
release generated. A file you have edited is left as it is, and the change to
make by hand is printed instead. A plain `npm install`, or a bot's version
bump, runs no migrations: run `npx @angular-capacitor-workspace/cli doctor --fix`
to apply the policy, and
`ng update @angular-capacitor-workspace/cli --migrate-only --from=<old version>` for
the rest.

Its major version is the Angular major it targets: 22.x is for Angular 22
workspaces. When moving to a new Angular major, update the two together:

```bash
ng update @angular/core@23 @angular/cli@23 @angular-capacitor-workspace/cli@23
```

## In an existing workspace

```bash
ng add @angular-capacitor-workspace/cli
```

Applies the root overlay and the dependency policy to a workspace that already
exists. Features are inferred from the tree rather than asked for: a Storybook
someone added by hand still forces the peer that makes pruning impossible,
whether or not this invocation knows about it.

### Generating

```bash
ng generate @angular-capacitor-workspace/cli:app shop --mobile android
ng generate @angular-capacitor-workspace/cli:marketing site --origin https://example.org
ng generate @angular-capacitor-workspace/cli:ui-lib ui --prefix acme
ng generate @angular-capacitor-workspace/cli:e2e
ng generate @angular-capacitor-workspace/cli:theming
ng generate @angular-capacitor-workspace/cli:mobile shop --platforms ios
ng generate @angular-capacitor-workspace/cli:codegen
ng generate @angular-capacitor-workspace/cli:i18n --locales en,fr,ar
ng generate @angular-capacitor-workspace/cli:auth
ng generate @angular-capacitor-workspace/cli:packages cdk
```

| Schematic   | Emits                                                                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `workspace` | tsconfig paths, house rules, README, CI workflow                                                                                           |
| `app`       | a client-rendered app at `projects/<name>/web`, a starter shell, room for a `mobile/` sibling                                              |
| `marketing` | a prerendered static site with per-page SEO tags, a 404 page and postbuild checks                                                          |
| `ui-lib`    | `@angular/build:library`, Storybook (Vite), browser-mode Vitest, SCSS layering, palettes in light and dark, more contrast, contrast checks |
| `e2e`       | a Playwright suite in every app and site: a boot check and an AXE audit of every reachable page, on settings the workspace shares          |
| `theming`   | `ThemeService`, a colour-scheme, contrast and palette toggle in every app's header, applied before the first paint                         |
| `mobile`    | a Capacitor sibling registered as its own npm workspace member                                                                             |
| `codegen`   | an API client per app from its OpenAPI document, kept current by every build entry point                                                   |
| `i18n`      | runtime translation in the design system, catalogs per app, one prerendered build per locale per site                                      |
| `auth`      | sign-in screens, a session, route guards and an HTTP interceptor in every app, with Amazon Cognito                                         |
| `packages`  | curated packages — the CDK, Angular Aria, a service worker — at ranges resolved against the Angular line                                   |

`ng generate @angular-capacitor-workspace/cli:<schematic> --help` lists every
option, including ones not shown above: `--prefix` and `--port` on `app` and
`marketing`, `--app-id` and `--app-name` on `mobile`, `--storybook=false` on
`ui-lib`.

Each schematic adds a row to the scripts table in the workspace README for
every script it creates, so that table lists what the workspace can run.

### Hosts and plugins

`app`, `marketing` and `ui-lib` are hosts: they create projects. `e2e`, `theming`,
`codegen`, `i18n`, `auth` and `packages` are plugins: they extend the projects that
exist, and every project generated after them. Add translation to a workspace
with three apps and all three are translated; generate a fourth afterwards and
it comes up translated too, the same as if it had been there first.

A plugin edits a host's files only through the extension points the host
declares — a control at the end of the shell's `<header>`, a provider in
`app.config.ts`, an HTTP interceptor, a route, a script before the first paint,
a section on the starter page, an extension of a site's `PageMetaStrategy` —
and never by finding a line
of a template it expects to be there. A shell you have rewritten without a
`<header>` gets no controls dropped into it.

Translation, theme switching, sign-in and the API client run in your apps, and
that code is a package, not a copy: [`@angular-capacitor-workspace/i18n`](../i18n/README.md),
[`@angular-capacitor-workspace/theming`](../theming/README.md) and
[`@angular-capacitor-workspace/auth`](../auth/README.md), released with this one
at the same version. The plugin installs it and writes the three kinds of file
a workspace keeps:

- **config** in the design system's `src/config/` — the locales, the palettes,
  how sign-in behaves — which is yours to edit;
- a **binding** in the design system (`lib/i18n/i18n.ts`, `lib/theme/theme.ts`,
  `lib/auth/auth.ts`) that hands the config to the package and re-exports it,
  so apps import from the design system as they always have. It is the
  generator's, rewritten on every run;
- what you restyle — the language picker, the theme toggle, the showcases, the
  sign-in screens — which is yours.

`codegen` needs neither a design system nor a binding: its config is
`api.config.ts` at the root, and what the generated client sends its requests
through is [`@angular-capacitor-workspace/api`](../api/README.md).

The `e2e` plugin works the same way, for code that runs beside your apps rather
than in them: [`@angular-capacitor-workspace/playwright`](../playwright/README.md)
is a dev dependency, `playwright.base.ts` at the root holds your settings, and
the specs are yours.

So `npm update` changes how translation, theming, sign-in and API requests work in every
workspace that has them, and nothing generated needs editing to configure them.

### End-to-end tests

`--e2e playwright`, or `ng generate @angular-capacitor-workspace/cli:e2e`, gives
every app and site a Playwright suite in its own `e2e/` directory. Each has a
check that the project boots without a browser error, and an AXE audit of every
page reachable by following links from the home page, in light and dark. The
`theming`, `i18n` and `auth` plugins add a suite of their own to a project that
has Playwright, and a site has more of its own (see
[Marketing site](#marketing-site)).

```bash
npx playwright install chromium   # once per machine
npm run e2e                       # every suite, or name a project
```

A suite runs against its project's dev server. What every suite shares goes in
`playwright.base.ts`, which takes anything Playwright's own config does, over
defaults from
[`@angular-capacitor-workspace/playwright`](../playwright/README.md).

Added to a workspace that already has theming, translation or sign-in, it writes
none of those plugins' suites, since they test the starter page an app has
usually replaced by then. Run the plugin again to have its suite:
`ng generate @angular-capacitor-workspace/cli:theming --apps shop`.

### Theming

A workspace with a `ui-lib` gets light, dark, more contrast and three palettes,
and every app generated after it opens on a starter screen that demonstrates
them.

The mechanism is three attributes on `<html>` — `data-theme` (`light`, `dark`,
or absent for "follow the OS"), `data-contrast` (`standard`, `more`, or absent
for "follow `prefers-contrast`") and `data-palette`. Every combination is
declared in the stylesheet up front, so switching any of them is an attribute
write: no re-render, and no component that has to know a theme exists.
Storybook's toolbar drives them for the stories.

The palettes are the design system's `src/config/palettes.ts` — an id and a
label each, with their colours in `_ref.scss` — and the Storybook toolbar is
built from it. The `theming` plugin lets visitors choose, and `create` adds it
with the library unless you pass `--no-theming`. `ThemeService`, from
`@angular-capacitor-workspace/theming`, owns the three attributes and the stored
preference, and each app's `app.config.ts` has `provideTheme()` for it;
`<ui-theme-toggle>` is the control, in every app's header; and each app's
`index.html` carries a small inline script that applies the stored value before
the first paint. Without it, apps follow the system
colour scheme and nothing is stored.

The colour that travels with a palette is `--accent`, which is deliberately not
`--info`: a theme should change the brand, not restyle informational messages.
`npm run check:contrast` compiles the real Sass and checks every declared
pairing in every palette in both modes, at both contrast levels — `min` (AA)
with the standard steps and `more` (AAA for text) with the more-contrast ones —
so adding a palette that fails WCAG fails the build rather than shipping.

A marketing site imports the tokens but carries no toggle and no script. A
prerendered page is written once and served to everyone, so light, dark and
more contrast are left to `prefers-color-scheme` and `prefers-contrast` in CSS — the only mechanism that survives being
cached at the edge.

Without `--ui-lib`, an app gets the same shell in system colours and nothing to
switch.

### Translation

`--i18n en,fr,ar` wires runtime translation into the design system and every
app, and builds each prerendered site once per locale (see below).

**Runtime, not `@angular/localize`, and that is the whole decision.** Compile-time
i18n emits one bundle per locale; a Capacitor `webDir` is a single directory with
a single `index.html`, so there is nowhere for a second locale to live. One
binary per language is the alternative, and it is not one. Here every locale is
in one build and switches without a reload.

**The mechanism is a package, the messages go in each app.**
`TranslationService` and the `| t` pipe come from
`@angular-capacitor-workspace/i18n`, which the design system binds to its
locales and exports along with `<ui-language-picker>`; the design system
carries no strings of its own — components take their copy as inputs. A design
system that carries its own copy can only serve apps that want that copy, and
one that takes strings as inputs serves every locale its consumers ship without
an extraction step.

<!-- prettier-ignore -->
```html
{{ 'home.heading' | t }}
{{ 'home.greeting' | t: { name: person() } }}
{{ 'home.items' | t: { count: items().length } }}
```

The starter strings come translated into English, Spanish, French, German,
Italian, Portuguese, Arabic, Hebrew, Hindi, Japanese, Korean and Chinese, so the
language picker visibly works on a new workspace. They are a machine draft, to be
read before anything ships. That includes the starter page's own text, which an
app takes from its `STARTER_COPY` token and the plugin provides from the
catalogs. A catalog in any other language starts as a copy of the source with
each value tagged `[sv]`, so the app runs before a translator has seen it and so
that what is still untranslated is impossible to miss on screen. Drop the tag as
you translate.

Each app gets `src/app/i18n/<locale>.ts` — one catalog per locale, plus a
`catalog.loader.ts` whose literal `import()` per locale is what actually gives
each one its own chunk. The source locale's catalog is the type the others are
checked against: a translated catalog is `Record<keyof typeof en, string>`, so a
key added to the source breaks every locale that has not covered it, at build
time rather than in front of a user.

The locales are the design system's `src/config/i18n.ts` — the default, and
each language's label and direction — and `LOCALES`, `LOCALE_DIRECTION` and
`LOCALE_LABELS` are derived from it, as exhaustive `Record<Locale, …>` maps.
Adding a language is an entry there and one command:

```bash
ng generate @angular-capacitor-workspace/cli:i18n
```

It gives every app and site a catalog for it, copied from the source catalog
as it stands with every value tagged (apart from starter strings it has a draft
of), and rewrites what is derived from the
config: each app's `catalog.loader.ts`, the script that sets `<html lang dir>`
before the first paint, and each site's per-language builds. Labels are
endonyms — العربية, not "Arabic" — because a visitor looking for their language
cannot necessarily read the active one.

Plurals come from `Intl.PluralRules`, not from a `count === 1` test: Arabic has
six categories and a hand-rolled ternary is simply wrong there. Numbers and dates
go through `TranslationService.formatNumber` / `formatDate`, because Angular's
`DecimalPipe` and `DatePipe` read the build-time `LOCALE_ID`, which cannot follow
a runtime switch.

An RTL locale mirrors the layout from `<html dir>` alone, which every app's
`index.html` sets before the first paint — a theme can afford a flash, a mirrored
layout cannot. That works because the generated stylesheets use CSS logical
properties throughout; the rule for new code is `margin-inline-start`, never
`margin-left`. The two things logical properties cannot do — mirroring a
direction-encoding icon, and pinning a URL or a phone number against the bidi
algorithm — have a class each in `styles/_direction.scss`.

**A prerendered site is translated differently, because it has to be.** The
prerender runs in Node, where there is no `navigator` and no `localStorage`, and
what it writes is what every visitor and every crawler is served. Negotiating a
language there would mean shipping one language's HTML to everyone and swapping
the text after hydration — a flash for the visitor, and only ever one language
indexed.

So a site is built once per language instead, into its own directory and its own
URL:

```bash
npm run build site   # ng build site --configuration locale-en && … locale-fr
```

Each `locale-*` configuration sets a `baseHref` of `/<locale>/`, an `outputPath`
of `dist/<site>/<locale>`, and a `define` that replaces `BUILD_LOCALE` in the
bundle — which is what makes the prerender itself render in that language.
`provideTranslations(loadCatalog, { locale: SITE_LOCALE })` pins it, so nothing
renegotiates in the browser.

`/en/about` and `/fr/about` are then separate documents with their own
`<html lang>`, their own canonical, and hreflang alternates naming each other
plus `x-default`. Each route's `data.seo` holds message keys rather than
literals, so the `<title>` and description a crawler reads are in that page's
language too — the most visible thing a search result can get wrong. All of
that reaches the head through `PAGE_META_EXTENSIONS`, the extension point the
marketing template's `PageMetaStrategy` reads, so the strategy, `siteUrl` and
their specs stay the files a site in one language has. The header's language links are real `<a href>`s for the same
reason: a crawler follows them, and a visitor can share the page in the language
they read it in. One `sitemap.xml` at the output root covers every language,
each URL carrying `xhtml:link` alternates.

`verify-prerender` grew with it. It now fails the build when a language
rendered in the wrong one — the tell is `<html lang>` disagreeing with the
directory — when a page is missing an hreflang alternate, or when one language
skipped a route another rendered. Titles and descriptions are checked for
duplicates within a language, not across: two languages saying the same thing is
a translation, not a duplicate.

`npm start site` serves the source locale. `ng serve` applies no `define`, and
`build-locale.ts` falls back to `DEFAULT_LOCALE`.

Deploy `dist/<site>` as the web root. Every page lives under a language, so the
build puts nothing at `/` — the bare domain is a 404 until the host redirects
it, and that cannot be a file, because the destination depends on the visitor.
It is a 302 on `Accept-Language` falling back to the source locale, which is
what each page's `x-default` already advertises. `verify-prerender` warns on
every build until one exists.

### The translation showcase

Every app generated with `--i18n` opens on a starter screen that demonstrates
the whole layer: a plain key, a `{placeholder}`, a plural you can step through
zero, one and many, numbers, currency, dates and relative time, and a live
readout of the writing direction. The language picker sits at the end of the
header, after the theme toggle when there is one. The prerendered site carries
the same section, with its language links in place of the picker.

Both are in `src/app/i18n/i18n-showcase.*`, and both are there to be deleted —
together with everything under `showcase.` in the catalogs.

With `--e2e playwright`, each also gets a `translation.spec.ts`. They cover the
parts unit tests cannot reach: the inline script that sets `lang` and `dir`
before Angular boots — checked by blocking the application bundle, so whatever
is on `<html>` came from that script alone — the lazily split catalog chunks,
and that a switch actually repaints under zoneless change detection.

`--i18n` needs a design system, since that is where the mechanism goes. The
source locale is the first tag unless `--default-locale` names another, and it
has to be one of the tags being generated: it is what every untranslated key
falls back to.

### Sign-in

`--auth cognito`, or `ng generate @angular-capacitor-workspace/cli:auth`, gives
every app sign-in screens under `/auth` — sign in, create an account, reset a
password, the account page — and an account link at the end of its header.
Behind them is [`@angular-capacitor-workspace/auth`](../auth/README.md): a
session, `authGuard` and `guestGuard`, and `authInterceptor`, which sends the
token to the app's API and nowhere else. Prerendered sites are left out: their
pages are served to everyone.

The package is the same whichever identity provider a workspace uses; the
provider is a backend from one of its entry points, and Amazon Cognito is the
first. Its SDK, `amazon-cognito-identity-js`, is installed only where the
workspace signs in with Cognito, and loaded only by the apps that sign in.

What each part is:

- `src/config/auth.ts` in the design system — the provider, the ways to sign
  in (`methods`: email and password is the only one so far), the routes the
  guards send people to, the token the API gets, the password policy the forms
  check. Yours. Change the provider there and run the schematic again.
- `src/environments/environment.ts` and `environment.development.ts` in each
  app — the user pool (`auth: cognito({ … })`) and the API (`api.baseUrl`),
  for a production build and for `ng serve`. Yours, and the pool is empty until
  you set it: the app runs signed out meanwhile, and signing in says what is
  missing. The token goes to requests under `api.baseUrl` and to no others, and
  the API client sends its requests there, so the two cannot disagree. See
  [Environments](#environments).
- `src/lib/auth/auth.ts` in the design system — the binding, which exports
  `provideAuthentication(environment)`. The generator's.
- `src/app/auth/` in each app — the screens and their routes. Yours.

`--auth` needs a design system, since that is where its settings go.

### Environments

A setting that differs between `ng serve` and a production build — where the
API is, which user pool to sign in against — is in the app's
`src/environments/`, which a plugin creates the first time it needs one:

```ts
// environment.ts (production), and environment.development.ts for ng serve
import { cognito } from "ui";

export const environment = {
  api: { baseUrl: "https://api.example.com" },
  auth: cognito({ userPoolId: "us-east-1_…", userPoolClientId: "…" }),
};
```

They are yours, Angular's own pair, swapped through `fileReplacements` in
`angular.json` as `ng generate environments` sets it up. A plugin that needs a
setting adds its group to each, at its defaults and with what it means, when
it is missing, and changes nothing else; so does every environment another
build configuration swaps in. Set the values, and keep settings of your own
beside them. A group with a shape to get right is a call to a function the
design system exports, `cognito(…)` here, which returns what it is given and
types it: a field that is missing or misspelt fails the build on that line,
with what the field means on hover. The rest is typed by what reads it.

Everything in an environment is bundled into the app, so none of it may be a
secret. An environment that is not `export const environment = { … }`, or that
spreads another, is left as it is, and the generator prints what to add.

### Mobile

An app generated with `--mobile`, or given one later with the `mobile`
schematic, gets a Capacitor shell at `projects/<app>/mobile`, beside `web/`.
That directory is its own npm workspace member, so the Capacitor CLI and
plugins resolve from there.

The native `android/` and `ios/` projects are not generated. Add each platform
once, after a web build — `cap add` ends by copying that build into the
project it creates, and fails if there is none:

```bash
npm run build shop
npm run cap -w @acme/shop-mobile -- add android
```

The workspace README carries these steps for each mobile app, with its
platforms filled in.

From then on, run the shell's own scripts from the workspace root:

```bash
npm run sync:android -w @acme/shop-mobile   # build, then copy the bundle into android/
npm run open:android -w @acme/shop-mobile   # open the project in Android Studio
npm run run:android -w @acme/shop-mobile    # build, sync and run on a device or emulator
```

Use the shell's `sync` scripts rather than `npx cap sync`. They build first, and
a bare `cap sync` copies whatever is left in `dist/` from last time.

Native builds need a JDK 17 or newer and the Android SDK (`ANDROID_HOME`) for
Android, and macOS with Xcode for iOS. `npm run preflight -w @acme/shop-mobile` checks for the
ones its own platforms need before a build fails halfway through.

### Marketing site

The `marketing` schematic starts from Angular's SSR application and converts
it to `outputMode: "static"`. Every route is rendered to its own HTML file at
build time. There is no Node server, `server.ts` is deleted, and the policy
prunes `express`.

The rest of what it generates exists because the site needs to be found by
search engines:

- **Head tags per page.** Each route declares `data.seo` (a title and a
  description). `PageMetaStrategy`, a `TitleStrategy`, turns that into the
  title, description, canonical, robots, Open Graph and JSON-LD tags. Because
  it also runs during prerender, the tags are in the static HTML.
- **Its own origin.** `--origin` sets `SITE_ORIGIN` in `src/app/site.ts`, which
  canonical URLs, the sitemap and the JSON-LD are all built from, and the
  `Sitemap:` line in `public/robots.txt`. Without `--origin` it is
  `https://example.com`, and every build warns until it is changed.
- **A prerendered 404.** `/404` is `noindex`. Configure the host to serve it
  with a 404 status for unknown paths, not to rewrite them to `index.html`.
- **Postbuild checks.** The site's `build` writes `sitemap.xml` from the
  prerendered pages. It then fails when a page has no `<h1>` (the prerender
  fell back to an empty shell), shares a title or description with another
  page, has a wrong canonical, or pins `data-theme` on `<html>`. Without these
  checks, a prerender that fails still looks like a successful build.
- **Page budgets.** The initial bundle warns at 380 kB and fails at 450 kB,
  instead of Angular's app-sized 500 kB and 1 MB.
- **E2E suite.** With `--e2e playwright`: hydration without console errors,
  the 404 page, head tags on client-side navigation, the skip link, and AXE on
  every page reachable from the home page, in light and dark mode.

Run it more than once for more than one site. A product site and a docs site
are two sets of pages sharing a design system, not two repositories: each site
gets its own project, dev-server port, scripts and origin, and both run the
same postbuild checks, `angular-capacitor-workspace sitemap` and
`verify-prerender`, from the installed package.

The generated `projects/<site>/web/README.md` covers hosting: real 404s,
upload order and caching.

### API client

```bash
ng generate @angular-capacitor-workspace/cli:codegen   # every application, or --apps shop
```

It writes one file, `api.config.ts` at the workspace root. Say there where each
app's OpenAPI document is, as a path or a URL:

```ts
export const API = {
  shop: { spec: "../api/openapi.yaml" },
  admin: { spec: "https://api.example.com/openapi.json" },
};
```

Build, serve and test then generate a typed Angular client from it first, and
`npm run codegen` does so on its own. The client goes to
`projects/<app>/web/src/api/generated/`, which is gitignored. How orval is
configured is the `codegen` command's business, so an update of this package
updates it.

Requests go through [`@angular-capacitor-workspace/api`](../api/README.md),
installed rather than copied: to `api.baseUrl` in the app's environments (it
starts as `/api`; see [Environments](#environments)), which sign-in reads too,
with retries for reads, a time limit, and one `ApiError` for every failure.

For a document that is somewhere else on one machine, or in CI, `OPENAPI_SPEC`
(renamed with `--spec-env-var`) takes the place of every `spec`, and
`OPENAPI_SPEC_<APP>` of one app's: `OPENAPI_SPEC_BACK_OFFICE` for `back-office`.

An app with no document yet is skipped with a message rather than failing the
build. When a document at a URL cannot be fetched, a build goes on with the
client the last run generated, and says so.

To give an app generated later its own client, run the schematic again with
`--apps <app>`.

Workspaces from 22.14 and earlier have an `orval.config.ts` and an
`api-client.ts` per app instead, and those keep working. To switch, delete them
and run the schematic.

### Curated packages

```bash
ng generate @angular-capacitor-workspace/cli:packages cdk aria    # or --with at generation
```

| Id               | Package                   | Adds                                                                     |
| ---------------- | ------------------------- | ------------------------------------------------------------------------ |
| `cdk`            | `@angular/cdk`            | overlays, a11y, drag & drop, virtual scrolling — behaviour, no styling   |
| `aria`           | `@angular/aria`           | listbox, combobox, menu, tabs, tree, grid — WAI-ARIA patterns, no markup |
| `service-worker` | `@angular/service-worker` | an `ngsw-config.json`, the production build option and the registration  |

`aria` brings `cdk` with it: `@angular/aria` peers `@angular/cdk` at an exact
version, so the two have to come from one resolution rather than from npm's
auto-install.

`service-worker` wires every application except a prerendered site, and
registers nothing inside the Capacitor shell. A marketing site wants to be
current and crawlable, which a worker helps with neither; on device the mobile
sibling ships whatever the web build emitted, so a worker there serves the shell
it cached before the last native update. The generated README section explains
both, and how to opt a docs site in.

`npm install @angular/cdk` is one command and needs no generator. What the
schematic adds is the rest of it: a range taken from the Angular line rather
than `latest`, the peer declaration every library in the workspace needs before
it can publish a component built on the package, a feature token (`pkg:cdk`)
that scopes a future policy remedy to the workspaces carrying it, the global
stylesheet the package ships unloaded — wired into every application's `styles`,
ahead of the app's own so your rules still win — and a README section on what
the package is for and what bites people.

That last part is `ng add`'s setup half without its install half. `ng add`
installs before it configures, and here the gate audits a resolved lockfile
before anything reaches disk; it also resolves against the default project, and
a workspace carrying several apps plus a marketing site has no default worth
guessing at.

The list is short on purpose. Everything in it has been resolved against the
Angular line and run through the audit gate; anything else belongs on the end of
an `npm install`. Proposals go in
[`src/catalog.ts`](src/catalog.ts).

## Commands

```bash
npx @angular-capacitor-workspace/cli audit    # resolve a lockfile, audit it, fail on anything new
npx @angular-capacitor-workspace/cli doctor   # diff this workspace against the installed policy
npx @angular-capacitor-workspace/cli doctor --fix
npx @angular-capacitor-workspace/cli policy   # print the policy this version ships
```

### Workspace scripts

A generated workspace's npm scripts run these rather than scripts copied into
it, so an update of the package updates them, and nothing in the workspace is a
copy someone has to keep in step:

| Command                                  | Run by                                                      |
| ---------------------------------------- | ----------------------------------------------------------- |
| `run <verb> [<project>]`                 | the root `start`, `watch`, `build`, `test` and `e2e`        |
| `prepare`                                | each app's and site's `pre*` hooks; skipped under `run`     |
| `clean-dist <site>`                      | a translated site's `build`, before its per-language builds |
| `sitemap <site> [--locales en,fr]`       | a site's `postbuild`                                        |
| `verify-prerender <site> [--locales …]`  | a site's `postbuild`, after the sitemap                     |
| `codegen [--optional] [--spec-env NAME]` | `codegen`, and `codegen:optional` through `prepare`         |
| `check-contrast <library>`               | `check:contrast`, against the library's own `src/config/`   |
| `preflight [android] [ios]`              | a mobile shell's `preflight`                                |

What a workspace tunes is in files it owns: the pairings and palettes the
contrast check holds to WCAG are the design system's `src/config/contrast.ts`
and `palettes.ts`, and each app's OpenAPI document is named in `api.config.ts`.

### `audit`

Runs `npm install --package-lock-only --ignore-scripts` and then `npm audit`.
Lockfile-only is what makes it affordable — seconds rather than minutes — and it
produces exactly the tree `npm audit` reads.

Anything the policy did not account for is reported with the advisory id, the
full dependency path, the tier that would fix it, and a ready-to-paste policy
entry:

```
HIGH  GHSA-vmh5-mc38-953g  undici vulnerable to TLS certificate validation bypass…
  package: undici  vulnerable: >=7.23.0 <7.28.0
  path: @scalar/openapi-parser → @scalar/json-magic → undici
  remedy: tier override — undici is transitive under @scalar/json-magic, and the
          advisory is fixed in 7.28.0. Scope the override to @scalar/json-magic
          so the rest of the tree keeps its own resolution.

    {
      spec: { '@scalar/json-magic': { undici: '^7.28.0' } },
      advisories: ['GHSA-vmh5-mc38-953g'],
      reason: '…',
    }
```

The snippet matters more than it looks. A gate that fails with "7 moderate
vulnerabilities" sends you to a browser; a gate that fails with the object to
paste keeps the remedy ladder cheap enough that people actually climb it.

### `doctor`

The upgrade path. Patching the policy should fix **existing** workspaces, not
just future ones — so `doctor` reads the installed policy, diffs it against this
workspace, and reports the delta:

```
! 3 difference(s) from the installed policy

  [floor/stale] vitest sits below the policy floor.
      now  vitest@^4.0.8
      want vitest@^4.1.11
  [override/unnecessary] sockjs is not in the lockfile, so the override this generator wrote under it pins nothing.
      now  overrides.sockjs = {"uuid":"^11.1.1"}
      want (removed)
  [allowScripts/missing] lmdb needs an install script and is not yet allowlisted.
      now  (absent)
      want true
```

`ng update @angular-capacitor-workspace/cli@22` is how a two-year-old project gets
this quarter's patches: its `dependency-policy` migration makes the same diff
and applies it. `doctor --fix` is for an upgrade that did not go through
`ng update`, and `doctor` alone for CI, which reports a policy newer than the
workspace. Both also take out what nothing needs any more: an
override a release wrote whose parent has left the lockfile, and an
`allowScripts` entry the workspace added for a package no longer in it — an
exemption for a package that is not there is attack surface for nothing.

## Programmatic API

```ts
import { generateWorkspace, runGate, applyPolicy, POLICY } from "@angular-capacitor-workspace/cli";

await generateWorkspace({
  directory: "./my-workspace",
  apps: [{ name: "shop", mobile: ["android"] }],
  marketing: [{ name: "site", origin: "https://acme.example" }],
  uiLib: "ui",
  uiLibPrefix: "acme",
  e2e: "playwright",
  i18n: ["en", "fr", "ar"],
  auditLevel: "moderate",
});
```

`runGate` and `applyPolicy` are exported separately for anyone who wants the
dependency machinery without the schematics.

## The policy

One data-only module, `src/policy/advisories.ts`, holding four tiers — prune,
override, floor, accept — plus the npm `allowScripts` allowlist. Every entry
carries the reason and the evidence, because an unverified remedy is
indistinguishable from a superstition six months later.

See the [repository README](https://github.com/karimaounn/angular-capacitor-workspace)
for the ladder and for why pruning is not always available.

## Licence

[MIT](https://github.com/karimaounn/angular-capacitor-workspace/blob/main/LICENSE).
Source, issues and contributions:
[github.com/karimaounn/angular-capacitor-workspace](https://github.com/karimaounn/angular-capacitor-workspace).
