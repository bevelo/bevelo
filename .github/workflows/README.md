# CI

`ci.yml` runs the repository's gates on every push and pull request; `nightly.yml`
reruns them once a day. There is no CI-only harness: each job is a command you can
run at a terminal, and this file says what the workflow means when it goes red.

## The three CI jobs

They run in parallel and independently. Each builds the apps it tests, so a red
docs build does not delay a red e2e run, and a flaky browser test does not hide a
typecheck error.

| job | command | what it proves |
| --- | --- | --- |
| `verify` | `pnpm verify` | The full gate chain a developer runs locally; see [CONTRIBUTING.md](../../CONTRIBUTING.md#the-verify-chain) for each gate. |
| `e2e` | `pnpm test:e2e` | Builds `apps/playground` and `apps/docs`, then runs the Playwright suite against the built output (see [e2e/README.md](../../e2e/README.md)): the docs and playground smoke projects, the `engines` project, which drives drag and drop, the virtualizer, presence and the components on them with real input in every adapter, and the per-component conformance project. Traces and failure screenshots are uploaded as an artefact when it fails. |
| `docs` | `pnpm --filter @bevelo/docs build` | The docs app builds and writes deployable output (`dist/server/server.js` and `dist/client`, checked by the last step). A docs-only break is one named red job. |

The docs app is built in each job: inside `verify`'s `pnpm build`, in `e2e`'s
`build:apps`, and in `docs`. The build takes seconds, so three independent signals
cost less than a shared build cache would.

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
pnpm verify                           # the verify job
pnpm test:e2e                         # the e2e job (builds the apps first)
pnpm --filter @bevelo/docs build      # the docs job
pnpm run ci                           # verify, then e2e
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
- **Flakes are red.** `e2e/playwright.config.ts` sets `retries: 0`, `workers: 1` and
  `forbidOnly` when `CI` is set, so one timing-sensitive assertion fails the
  workflow.
- **No docs deployment or external visual baselines.** Docs build checks prove output files exist without deploying; performance checks beyond `size-budget.json` and `coverage.json` live in `nightly.yml`.
- **Publishing runs in [`release.yml`](./release.yml).** Tag pushes (`v*`) verify lockstep package versions, run `pnpm verify` and `pnpm run release:check`, publish the 18 public `@bevelo/*` packages via npm Trusted Publishing OIDC (with optional `secrets.NPM_TOKEN` fallback for initial package creation) using `--provenance`, and create a GitHub Release. Manual `workflow_dispatch` runs support `dry_run`, `canary`/`alpha`/`next` dist-tags, and version bumps. See [RELEASE.md](../../RELEASE.md).
- **The workflow checks nothing about itself.** There is no actionlint step.
- **Actions are pinned to major tags, not commit SHAs.** `actions/checkout@v7`,
  `pnpm/action-setup@v6`, `actions/setup-node@v7` and `actions/upload-artifact@v7`
  are mutable tags. There is no Dependabot or Renovate config.
