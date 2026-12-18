# CI

`ci.yml` runs the repository's gates on every pull request and every push to main; `nightly.yml`
reruns them once a day. There is no CI-only harness: each job is a command you can
run at a terminal, and this file says what the workflow means when it goes red.

## The CI jobs

They run in parallel and independently. Each browser job builds the app it tests,
so a red docs build does not delay a red e2e run, and a flaky browser test does
not hide a typecheck error.

| job | command | what it proves |
| --- | --- | --- |
| `gates` | `pnpm verify:source && pnpm verify:build` | Every gate of `pnpm verify` except the unit suites; see [CONTRIBUTING.md](../../CONTRIBUTING.md#the-verify-chain) for each gate. |
| `tests` | `pnpm verify:tests` | Every package's unit suite under its coverage gate, plus the examples suite, which has no coverage gate. `pnpm verify` also runs the suites once without coverage, for an early failure. |
| `e2e engines` | playground build, then Playwright `--project=playground --project=engines` | The playground smoke project and the interaction engines (drag and drop, virtualizer, presence, trigger sessions and the components on them) under real input in every adapter. |
| `e2e conformance N/4` | playground build, then Playwright `--project=conformance --shard=N/4` | One quarter of the per-component conformance project. Four shards run in parallel because the unsharded project no longer fits in the job's 30-minute step budget. |
| `e2e docs` | `pnpm build:apps`, then Playwright `--project=docs --project=docs-app` | The docs site's smoke and route/handler tests against built output. |
| `e2e` | no browser command | A stable aggregate check for branch protection and the PR checks list; it fails when any parallel e2e job fails. |
| `docs` | `pnpm --filter @bevelo/docs build` | The docs app builds and writes deployable output (`dist/server/server.js` and `dist/client`, checked by the last step). A docs-only break is one named red job. |

The browser jobs duplicate install and build work instead of sharing artifacts.
That costs runner minutes, but keeps each signal independent and shortens wall
clock time. Traces and failure screenshots are uploaded as artefacts when a
browser job fails.

No secrets, no services, no deployments: `permissions` is `contents: read`, and no
step writes outside the checkout.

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
pnpm verify                           # the gates and tests jobs
pnpm --filter @bevelo/playground build
E2E_SKIP_DOCS=1 pnpm exec playwright test -c e2e/playwright.config.ts --project=playground --project=engines
E2E_SKIP_DOCS=1 pnpm exec playwright test -c e2e/playwright.config.ts --project=conformance --shard=1/4
pnpm build:apps && pnpm exec playwright test -c e2e/playwright.config.ts --project=docs --project=docs-app
pnpm --filter @bevelo/docs build      # the docs job
pnpm test:e2e                         # the unsharded local suite (builds the apps first)
pnpm run ci                           # verify, then the unsharded local suite
```

**Use `pnpm run ci`, not `pnpm ci`.** pnpm has a built-in `ci` command (a clean
install with a frozen lockfile) that wins over the root script of the same name.

The e2e suite starts two servers on its own ports (5420 and 5422) and launches the
Chrome already on the machine (`channel: "chrome"` in `e2e/playwright.config.ts`,
the same engine `scripts/check-browser.mjs` drives). On the Linux runner that is the
image's Google Chrome; the `e2e` job installs it if the image lacks it.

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
