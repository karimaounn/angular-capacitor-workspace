# Contributing

Thanks for helping. Bug reports, policy patches and fixes for upstream drift
are the most useful contributions. The generator's value is staying correct as
Angular, Storybook, Capacitor and the advisory database change around it.

## Setup

Node ≥ 24.8 and npm ≥ 11.6. 24.8 is the first Node whose bundled npm clears that
floor; on anything older, `allowScripts` and `--strict-allow-scripts` are
accepted and ignored.

```bash
npm ci --strict-allow-scripts
npm run build
npm test                # unit + schematic tests (builds first)
```

`--strict-allow-scripts` is how CI installs, and it fails on any install script
not in the root `allowScripts`. If a dependency you add needs one, add it there
in the same change and say why. `@parcel/watcher` is there as `false`: Sass
pulls it in for its file watcher, which ng-packagr's builds never use, and its
script only compiles a native binary that the prebuilt ones already cover.

To try a change in a real workspace, generate one from the checkout:

```bash
npm run create -- ../my-workspace    # same flags as npm create; asks when given none
```

It builds, packs the schematics package and the runtime packages
(`@angular-capacitor-workspace/api`, `/auth`, `/i18n`, `/playwright`, `/theming`) into
`.local/`, and points the workspace at those tarballs, so nothing needs
publishing. The workspace keeps
working only while its tarballs do: deleting `.local/` means regenerating.

The runtime packages are Angular libraries, built with ng-packagr from
`packages/<id>` and tested with `TestBed` in jsdom
(`npx vitest run --project angular`), except `playwright`, which is Node code
built with `tsc`. They are what a change to how translation,
theming, sign-in or API requests work edits; the plugin that installs one only writes the config
and the binding beside it.

## Before opening a pull request

```bash
npm run typecheck
npm run format:check    # npm run format to fix
npm test
npm run e2e:minimal     # generate, install, build and audit one real workspace
```

CI runs all four on every pull request. The full matrix (`npm run e2e`) takes
several minutes per row and runs nightly, so run it locally only when your change
affects a row other than `minimal`: mobile, marketing, the ui library or codegen.

Schematic changes need a test in
[`test/schematics.spec.ts`](packages/cli/test/schematics.spec.ts),
run against real `@schematics/angular` output rather than a hand-built tree.
If a patch cannot find what it expects, it should throw and name that thing,
not do nothing.

## Patching the dependency policy

Most policy changes are an edit to
[`src/policy/advisories.ts`](packages/cli/src/policy/advisories.ts)
and nothing else. When `audit` reports an unhandled advisory, it prints a
ready-to-paste entry at the tier it recommends. Start from that.

- Use the strongest tier that works: prune before override, override before
  floor, and accept only when nothing else applies.
- Scope overrides under the package that pulls in the bad version, never
  at the top level.
- Write the evidence in `reason`: the dependency path, what you ran and what
  `npm audit` reported afterwards. A reviewer should be able to check it
  without redoing the investigation.
- Tier 4 (accept) entries need a review date. The build fails once that date
  has passed.
- Dropping an override that has shipped in a release? Move it to `retired`,
  exactly as released, so `ng update` and `doctor --fix` can clear it from
  existing workspaces.

`npm run sweep` audits every matrix row against today's advisories, which is
the quickest way to check that a patch works everywhere it should.

## Answering a deprecation issue

The nightly matrix opens one when a package **this generator writes** into a
generated manifest turns out to be deprecated. Transitive deprecations never
appear there as work — nothing here can fix one — and no pull request is ever
gated on either kind.

There are exactly two correct answers, and the issue names both:

- **It is ours to remove.** Drop it from the schematic that writes it, and add a
  `POLICY.prune` entry so `ng update` and `doctor --fix` reach workspaces that
  already exist.
  A schematic change alone only fixes projects nobody has created yet. If the
  package could legitimately be in use, guard the prune — see the `animations`
  token, which reads the workspace's own source rather than its manifest.
- **npm puts it back as a required peer.** Add it to `EXPECTED` in
  [`e2e/deprecations.mjs`](e2e/deprecations.mjs) with the peer that forces it,
  why it cannot be removed, and what would let it be. An entry with no forcing
  peer belongs in `POLICY.prune` instead, and the tests check that each entry
  names one.

A waiver that stops appearing in any row is reported as stale so it can be
deleted. That check needs a complete run, so it only fires nightly — a waiver
missing from `--row minimal` means nothing, because that row carries no
library whose peers could force it. The list is empty today, which is the state
to keep; `node e2e/deprecation-issue.mjs <reports> --waivers <file>` shows what a
proposed entry would do to a night's reports before you add it.

## Versioning

The major version is the Angular major the package generates for: 22.x is
Angular 22. All seven packages are released together at the same version, and
[`test/release-line.spec.ts`](packages/cli/test/release-line.spec.ts)
fails if they drift apart. Policy patches for an older Angular major go to its
maintenance branch.

Because the major belongs to Angular, a change that breaks consumers within a
line lands as a minor — dropping a supported Node, say. Every release gets a
[`CHANGELOG.md`](CHANGELOG.md) entry; commit messages stay short and point
there.

## Releasing

A release is a tag. With the changelog's `## [Unreleased]` section written,
[`scripts/bump.mjs`](scripts/bump.mjs) makes the edits a release needs — the
version in the root manifest and in all seven packages, the exact
`@angular-capacitor-workspace/cli` pin in `@angular-capacitor-workspace/create`, and
the changelog heading with its compare links. When the release ships an
`ng update` migration, it also sets that migration's `version` to the release,
which is the only version `ng update` runs it at:

```bash
npm run bump -- minor        # or patch, or 22.2.0 in full
npm run bump -- minor --dry-run
```

It stops there. Check the diff, commit, then:

```bash
git tag v22.2.0
git push origin main v22.2.0
```

The major is not a bump it will make: it tracks the Angular line, so raising it
means retargeting `ANGULAR_LINE` and the pins it feeds first.

[`.github/workflows/release.yml`](.github/workflows/release.yml) does the rest.
It checks that the tag names the version the tree agrees on and that the
changelog has a section for it, runs the CI gate against the tag rather than
trusting that main was green, publishes the runtime packages, the generator and
then the `/create` shell with provenance, and opens the GitHub release from that changelog
section. A `v22.2.0-rc.1` tag publishes under `next` rather than `latest`.

The publish carries no npm token. All seven packages name this repository,
`release.yml` and the `npm` environment as a trusted publisher on npmjs.com, so
the workflow's own OIDC identity is what the registry checks — and what signs
the provenance attestation. Renaming the workflow file or the environment
breaks publishing until the same rename is made on all seven packages. Direct
publish is a permission of its own there, separate from staging, which is
always allowed: without it `npm publish` quietly stages the version instead,
and the workflow fails on the check that asks the registry what went live. It
is the one step here that cannot be undone, so add a required reviewer to the
`npm` environment to hold it for approval.

If a run dies between two publishes, re-run it from the tag rather than
moving the tag. Each step skips what the registry already has.

## Licence

Contributions are accepted under the project's [MIT licence](LICENSE). Each
package directory contains a copy of the root `LICENSE`, because npm only
publishes the one in the package's own directory. If you edit the licence,
update every copy; the release-line test checks that they match.
