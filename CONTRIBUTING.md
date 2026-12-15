# Contributing to Bevelo

Thanks for helping. This file covers setup, the checks a change must pass, and how
to send it. [CONVENTIONS.md](./CONVENTIONS.md) holds the rules every package
follows and the steps for adding a component.

## Setup

You need Node 22 and pnpm. The repo pins its pnpm version in `package.json`
(`packageManager`), so Corepack picks the right one:

```sh
corepack enable
pnpm install
```

The browser gates (`check:browser`, `check:reorder`, `check:examples`, `check:agent-parity`, the e2e
suite) drive the Chrome installed on your machine. Set `CHROME_PATH` if it is not in
a standard location.

## Running the apps

```sh
pnpm run docs        # the docs site, http://localhost:5322
pnpm playground      # the fixture playground, http://localhost:5320
```

Use `pnpm run docs`, not `pnpm docs`: `pnpm docs` is a pnpm built-in. The docs
site is `apps/docs`; its README explains how pages and generated data are built.

## The verify chain

`pnpm verify` runs every gate CI runs in the `gates` and `tests` jobs. Run it before you open a
pull request. Each gate is also a script you can run alone:

| script | catches |
| --- | --- |
| `typecheck` | type errors in every package, app and the examples |
| `check:hygiene` | comments and docs that narrate history instead of describing the code |
| `test` | failing unit, integration and DOM tests in every package |
| `check:deps` | a package depending on a package in its own or a higher tier |
| `check:purity` | DOM or upward imports in modules that must stay pure |
| `check:svelte-part-names` | a Svelte part lookup that names a slot the primitive does not declare |
| `check:payload-fallbacks` | a fresh `?? []` or `?? {}` in adapter options, which re-renders forever |
| `check:stability` | a public module with no `@stable` or `@experimental` tag |
| `check:parts` | a parts layer that is stale or projects the wrong parts |
| `check:parity` | a component missing its React wrapper or its example |
| `check:capabilities` | a prop, part or controller React adds beyond the core schema that Vue, Svelte, Solid or `@bevelo/web` lacks or never tests; see below |
| `check:exports` | a published module the package root does not re-export |
| `check:framework-exports` | a component missing from Vue, Svelte or `@bevelo/web` |
| `check:size` | a bundle in `size-budget.json` pulling in another framework adapter or an unrelated domain, or an engine fixture no smaller than the library it replaces; see below |
| `check:css` | stylesheets that do not parse or bundle |
| `check:ssr` | an example that touches the DOM while server-rendering |
| `check:a11y` | broken ARIA references and controls with no accessible name in any example |
| `build`, `build:packages` | a package or app that does not build |
| `check:packed-types` | declarations that break once packed, as a consumer installs them |
| `build:apps` | the playground or docs app failing to build |
| `check:examples` | playground experiments that do not respond to real pointer input in Chrome |
| `check:agent-parity` | a playground fixture whose agent-registered components or actions differ from React's in another framework |
| `check:browser` | layout, pointer and focus behaviour in the built docs in Chrome |
| `check:reorder` | a keyed reorder that moves more DOM nodes than it needs |
| `coverage` | a package below its threshold in `coverage.json`; each threshold sits two points under the measured number, rounded down, and never under 60 |

### Size checks

`check:size` (`scripts/check-size.mjs`) builds every entry in `size-budget.json`
the way an app ships it: one Vite production build, minified by esbuild
(whitespace, syntax and identifiers), every export of the entry kept, framework
runtimes external, gzipped at level 9. The script fails when a second minify pass
still shrinks a bundle by 10%, so a build that keeps whitespace cannot pass
unnoticed.

An entry is a package `subpath` or an app-shaped `fixture` file. An entry with
`beats` must also come out smaller than the named `comparisons` fixture: the
library it replaces (dnd-kit, `@tanstack/react-virtual`, `motion/react`), built
the same way from the private `bench/size` package. Sizes are reported, not
capped: no byte limit is written down, so code that grows never needs a budget
edited. Run `node scripts/check-size.mjs --verbose --only <label>` to print the
measurements for the matching entries.

### Capability parity

`check:capabilities` (`scripts/check-capability-parity.mjs`) reads each React
wrapper's props type and exported parts, and removes what the core primitive's
options already declare. Every name left must be listed in
`scripts/capability-parity/<component>.json`, either under a capability's `react`
list or under `reactOnly` with the reason it is React ergonomics only. Each
capability marks every adapter (`vue`, `svelte`, `solid`, `web`) `true` or gives a
waiver reason. For `true`, a test in that adapter's `test/` directory must carry
the tag `capability(<component>.<capability>)` in its title. When you add a prop
or part to a React wrapper, classify it in the manifest and add the tagged test
to each adapter. `--only tree,select` checks some components alone.

The end-to-end suite runs separately: `pnpm test:e2e` builds the apps and runs
Playwright against them, and `pnpm run ci` runs `verify` then `test:e2e`. See
[e2e/README.md](./e2e/README.md) and [.github/workflows/README.md](./.github/workflows/README.md).

jsdom has no layout, so a change to drag and drop, the virtualizer, presence, or a
component built on them (Sortable, the sortable board, tree reorder, VirtualList,
overlay exits) needs a browser test as well as a unit test. The `engines` Playwright
project drives scenario pages under `apps/playground/src/e2e` with real pointer and
keyboard input in every adapter that has the feature. Run only that project with
`pnpm exec playwright test -c e2e/playwright.config.ts --project=engines` after
`pnpm --filter @bevelo/playground build`. Each new test must fail when you break the
behaviour it covers; check that once before you commit.

### Runtime performance

`bench/perf` measures the dnd, virtual and presence engines in headless Chrome
against the libraries they replace (dnd-kit, `@tanstack/react-virtual`,
`motion/react`), plus Node micro-benchmarks of the drag reducer and the Fenwick
size index. [bench/perf/README.md](./bench/perf/README.md) lists the scenarios,
the method and what limits each number.

```sh
pnpm bench:perf                 # every scenario, both sides; writes bench/perf/results/report.{json,md}
pnpm bench:perf --only virtual  # scenarios whose id contains "virtual"
pnpm check:perf                 # the regression gate; writes bench/perf/results/check.{json,md}
```

`check:perf` is not in `verify`. The nightly workflow runs it. It runs the micro
cases and a short Bevelo-only browser subset, and fails when a median is more than
1.15x (micro; 2x for the memory-bound Fenwick ops) or 1.25x (browser) its entry in `bench/perf/baseline.json`, or when
any run ends in the wrong state. Times are divided by a calibration workload
measured in the same run, so a busy machine moves both sides of the ratio.

The baseline is per platform (`darwin-arm64`, `linux-x64`, ...). A platform with
no entry is reported, not gated, and the run writes
`bench/perf/results/baseline-candidate.json`. To update the baseline after an
intended change, run on a quiet machine (no other builds, load average under half
the core count), check the run's `check.md`, then:

```sh
pnpm check:perf --update        # rewrites this platform's entry in bench/perf/baseline.json
```

For the nightly runner's platform, copy the entry from the `baseline-candidate.json`
in the nightly's `perf-nightly-...` artefact into `baseline.json`. Commit the
baseline change with the change that moved it, and say why in the commit message.

## Adding a component

A component ships in core and all five adapters (React, Vue, Solid, Svelte, web
components) with examples and a docs page per framework. Follow
[CONVENTIONS.md, section 8](./CONVENTIONS.md#8-adding-a-component); the gates above
fail on a partial one.

## Stability tags

Every public module says how settled it is:

- **`@stable`**: changes only with a `CHANGELOG.md` entry. While Bevelo is 0.x,
  breaking changes to stable APIs land in minor releases, never in patches.
- **`@experimental`**: may change in any release.

`pnpm check:stability` fails on a module with neither tag.

## Comments

Comments and docs describe the code as it is now. Keep plan ids, design-document
references, "used to" or "no longer" notes, and how a file came to be out of the
tree; that belongs in commit messages. `pnpm check:hygiene` enforces the common
markers.

## Commits and pull requests

Commit messages follow Conventional Commits: `type(scope): summary`, for example
`fix(core): close the navigation menu on an empty openId`. Common types are
`feat`, `fix`, `refactor`, `docs`, `test` and `chore`; the scope is a package or
area. Mark a breaking change with `!` (`refactor!: ...`) and describe it in
`CHANGELOG.md`.

Keep a pull request to one change. Say what changed for users of the library, and
list the commands you ran. A change to behaviour comes with a test that fails
without it.

## Reporting bugs and security issues

Open an issue with the bug report template. Report security issues privately; see
[SECURITY.md](./SECURITY.md). Everyone taking part follows the
[Code of Conduct](./CODE_OF_CONDUCT.md).
