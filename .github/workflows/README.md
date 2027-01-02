# CI

`ci.yml` runs the repository's gates: on a pull request the ones its change can
affect, on a push to main all of them unless its pull request already passed on the
same content. `nightly.yml` reruns them once a day.
There is no CI-only harness: each job is a command you can run at a terminal, and
this file says what the workflow means when it goes red.

## The CI jobs

They run in parallel and independently once `plan` has picked them. Each browser
job builds the app it tests, so a red docs build does not delay a red e2e run, and a
flaky browser test does not hide a typecheck error.

| job | command | what it proves |
| --- | --- | --- |
| `plan` | `node scripts/ci-plan.mjs` | Nothing by itself: it picks the jobs below, and the packages they cover. |
| `source` | `pnpm check:static`, then `typecheck` | The gates that read the repository; see [CONTRIBUTING.md](../../CONTRIBUTING.md#the-verify-chain) for each one. Runs on every pull request; the typecheck covers the affected workspaces. |
| `packages` | `pnpm verify:packages` | The affected packages build, and the types they ship compile for a consumer. |
| `playground` | `pnpm verify:playground` | The experiment gallery, agent parity and the cost of a keyed reorder, in Chrome. |
| `tests <packages>` | `pnpm coverage --only <packages>` | Each affected package's unit suite under its coverage gate. React, Solid, and Svelte with Vue have a runner each; `others` has the rest and the examples suite, which has no coverage gate. |
| `docs` | `pnpm verify:docs` | The docs app builds, writes deployable output (`dist/server/server.js` and `dist/client`) and lays out correctly in Chrome. |
| `e2e engines N/2` | playground build, then Playwright `--project=playground --project=engines --shard=N/2` | The playground smoke project and the interaction engines (drag and drop, virtualizer, presence, trigger sessions and the components on them) under real input in every adapter. |
| `e2e conformance N/6` | playground build, then Playwright `--project=conformance --shard=N/6` | One sixth of the per-component conformance project. |
| `e2e docs` | `pnpm build:apps`, then Playwright `--project=docs --project=docs-app` | The docs site's smoke and route/handler tests against built output. |
| `e2e` | `node scripts/ci-plan.mjs --verdict` | Every selected e2e job passed. |
| `ci` | `node scripts/ci-plan.mjs --verdict --complete` | Every selected job passed. Require this one in branch protection. |

The browser jobs duplicate install and build work instead of sharing artifacts.
That costs runner minutes, but keeps each signal independent and shortens wall
clock time. Traces and failure screenshots are uploaded as artefacts when an
e2e job fails.

## What a pull request runs

`scripts/ci-plan.mjs` maps the changed files to workspaces and adds every workspace
that uses them, directly or not. It reads the graph from the `package.json` files and
from the sources, because some uses are in no manifest: Solid's tests import the
examples, for one. The rules are in `scripts/lib/affected.mjs`, and
`pnpm check:ci-plan` tests them.

| change | what runs |
| --- | --- |
| `packages/canvas` | `source`, `packages`, `playground` without agent parity, and the canvas and examples suites |
| `packages/core` | every job; the suites of the packages that use core |
| a docs page or `CHANGELOG.md` | `source`, `docs`, `e2e docs` |
| other Markdown at the root, `docs/`, licences | `source` without the typecheck |
| the lockfile, root config, `scripts/`, `.github/`, or a path no workspace owns | everything |

`examples/experiments`, the experiment gallery, counts as a workspace of its own. It is
the only example code that uses canvas and ink, and only `check:examples` opens it, so a
change to those packages skips the suites that drive the example fixtures. An import
of canvas from any other example ends that by itself.

A skipped job is not a pass on its own: `e2e` and `ci` compare each result with the
plan, and fail when a selected job was skipped, cancelled or failed, or when `plan`
failed.

To see what a branch would run, commit it and use:

```sh
pnpm ci:plan                          # against origin/main; --base <ref> for another base
pnpm ci:plan --all                    # every job
```

## What a push to main runs

A pull request run tests the merge of the branch into main. When it passes, `ci`
uploads an artifact named after two git trees: main's before the change, and the merged
one. `plan` looks for that artifact on a push to main, and selects no job when all of
this holds:

- both trees are the same, so the push merges exactly what the run tested;
- the run is a passed `ci.yml` run of a branch in this repository. A fork's run does
  not count, because a fork can upload an artifact of any name;
- main passed before the change. Commits that change only package versions are read
  past: `release.yml` pushes them, and they start no run.

Otherwise, or when GitHub cannot be asked, everything runs. That is the case after a
merge into a main that moved since the pull request's run, a merge before that run
ended, a direct push, a rebase merge of several commits, and a pull request from a fork.
`plan` prints the reason. The rules are in `scripts/lib/reuse.mjs`.

No secrets, no services, no deployments: `permissions` is `contents: read`, plus
`actions: read` for `plan` to find passed runs, and no step writes outside the checkout.

## The nightly job

`nightly.yml` answers a different question from `ci.yml`: is the repository still
green when nobody is touching it. One job runs, in order:

| step | what it runs | timeout |
| --- | --- | --- |
| Gates | `pnpm run ci` (verify, then e2e) | 65 min |
| Docs build | `pnpm --filter @bevelo/docs build`, then `dist/server/server.js` and `dist/client` must exist | 25 min |
| Perf gate | `pnpm check:perf` (bench/perf against `bench/perf/baseline.json`), even when the gates failed | 15 min |
| Upload the perf report | `bench/perf/results/check.*` and `baseline-candidate.json`, on every run | none |
| Upload the Playwright report | `e2e/playwright-report` and `e2e/test-results`, on every run | none |
| Summary of durations | each phase's wall clock and outcome in the run's step summary | none |

It runs at 03:00 UTC (`cron: "0 3 * * *"`; GitHub may start it late) and by hand
through `workflow_dispatch`. Scheduled runs use the default branch; a manual
dispatch uses the branch you select:

```sh
gh workflow run nightly.yml --ref main
gh run watch "$(gh run list --workflow nightly.yml --limit 1 --json databaseId --jq '.[0].databaseId')"
```

The report is uploaded on every run, and the summary is written even when a phase
failed, so a red night still says how far it got.

## Reproducing it locally

```sh
pnpm verify                           # every job but the e2e ones
pnpm --filter @bevelo/playground build
E2E_SKIP_DOCS=1 pnpm exec playwright test -c e2e/playwright.config.ts --project=playground --project=engines --shard=1/2
E2E_SKIP_DOCS=1 pnpm exec playwright test -c e2e/playwright.config.ts --project=conformance --shard=1/6
pnpm build:apps && pnpm exec playwright test -c e2e/playwright.config.ts --project=docs --project=docs-app
pnpm verify:docs                      # the docs job
pnpm test:e2e                         # the unsharded local suite (builds the apps first)
pnpm run ci                           # verify, then the unsharded local suite
```

**Use `pnpm run ci`, not `pnpm ci`.** pnpm has a built-in `ci` command (a clean
install with a frozen lockfile) that wins over the root script of the same name.

The e2e suite starts two servers on its own ports (5420 and 5422) and launches the
Chrome already on the machine (`channel: "chrome"` in `e2e/playwright.config.ts`,
the same engine `scripts/check-browser.mjs` drives). On the Linux runner that is the
image's Google Chrome; the e2e jobs install it if the image lacks it.

Do not run the suite while another docs build is in flight: the docs generators
rewrite the `src/generated` tree the suite's server is serving.

## Caching

One cache, keyed on `pnpm-lock.yaml`: the pnpm store through `actions/setup-node`'s
`cache: pnpm`. It saves the download; the install still links the workspace on every
run. The Playwright browser download is not cached, because `--with-deps` also
installs the system libraries Chrome needs on Linux.

## What CI does not check

- **Only Linux.** No macOS or Windows runners. `scripts/check-browser.mjs` and
  `scripts/check-reorder.mjs` look for Chrome in the macOS and Linux install paths,
  or at `CHROME_PATH`.
- **Flakes are red.** `e2e/playwright.config.ts` sets `retries: 0`, four workers
  and `forbidOnly` when `CI` is set, so one timing-sensitive assertion fails the
  workflow.
- **No docs deployment or external visual baselines.** Docs build checks prove output files exist without deploying; performance checks beyond `coverage.json` live in `nightly.yml`; bundle sizes are measured by hand with `pnpm check:size`.
- **Publishing runs in [`release.yml`](./release.yml), by manual dispatch only.** It takes the packages to release and an optional version bump, waits for the commit's `ci.yml` run and stops unless it passed, builds the packages, packs and inspects the chosen tarballs, publishes every chosen package whose version is not on npm yet via npm Trusted Publishing OIDC (`secrets.NPM_TOKEN` covers a package's first publish) with `--provenance`, commits the bumped versions to main, and tags each release as `@bevelo/<name>@<version>` with a GitHub Release. See [RELEASE.md](../../RELEASE.md).
- **The workflow checks nothing about itself.** There is no actionlint step.
- **Actions are pinned to major tags, not commit SHAs.** `actions/checkout@v7`,
  `pnpm/action-setup@v6`, `actions/setup-node@v7` and `actions/upload-artifact@v7`
  are mutable tags. There is no Dependabot or Renovate config.
