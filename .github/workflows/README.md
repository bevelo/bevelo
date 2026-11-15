# CI

`.github/workflows/ci.yml` runs the repository's own gates on every push and every pull request;
`.github/workflows/nightly.yml` reruns the same gates once a day (see [The nightly job](#the-nightly-job)).
There is no CI-only harness: each job is a command you can run at a terminal, and this file is what
the workflow means when it goes red.

## The three jobs

All three run at once and independently. None needs another's output because each builds the apps it
tests, so a red docs build does not delay a red e2e run, and a flaky browser test does not hide a
typecheck error.

| job | command | what it proves |
| --- | --- | --- |
| `verify` | `pnpm verify` | The repo's own chain: typecheck every project, run all 2,775 unit tests, validate the capability registry (including that every export a capability names exists), check public exports, size budgets, the stylesheet, the generated `llms.txt`, server-render every example with no DOM, run the a11y invariants over every example, build every package and app, drive the built docs in real Chrome, and enforce the per-package coverage thresholds. |
| `e2e` | `pnpm test:e2e` | Builds `apps/docs`, `apps/playground` and `apps/docs-next` (`build:apps`), then runs the Playwright suite against the built output: prerendered pages readable with JavaScript disabled, live framework tabs mounting real Vue/Solid/Svelte components, theme persistence, search, the sink's filters, and true Fast Refresh on a Vite dev server. Traces and failure screenshots are uploaded as an artefact when it fails. |
| `docs` | `pnpm --filter @ui-kit/docs-next build` | The Next.js + fumadocs docs app builds and writes deployable output (`.next/BUILD_ID`, checked by the last step). Its own job so a docs-only break is one named red job instead of the tail of `verify`. |

The Next app is built up to three times per workflow: once inside `verify`'s `pnpm build`, once in
`e2e`'s `build:apps`, and once in `docs`. That duplication buys three independent, fast-failing
signals, and the shared Next cache below makes the repeats cheap.

No secrets, no services, no deployments: `permissions` is `contents: read`, and no step writes
outside the checkout.

## The nightly job

`.github/workflows/nightly.yml` is a fourth job that is not part of `ci.yml` because it answers a
different question: not "did this push break something" but "is the repository still green when nobody
is touching it". It runs the same two commands the `verify` and `e2e` jobs run, through the one
developer-facing script, and then the docs app's own build:

```sh
pnpm run ci                                # verify, then e2e - the same chain as the two CI jobs
pnpm --filter @ui-kit/docs-next build      # the deployable Next output, timed on its own
```

It triggers on a schedule and by hand:

```yaml
on:
  schedule:
    - cron: "0 3 * * *"   # every day at 03:00 UTC
  workflow_dispatch:      # the Actions tab's "Run workflow" button
```

**Dispatching it by hand.** In the repository's Actions tab, pick **nightly** in the left list, press
**Run workflow**, choose a branch (the default branch is preselected) and confirm. From a terminal the
same thing is one command, and `gh run watch` follows it until the summary is written:

```sh
gh workflow run nightly.yml --ref main
gh run watch "$(gh run list --workflow nightly.yml --limit 1 --json databaseId --jq '.[0].databaseId')"
```

Scheduled runs always use the default branch's copy of the workflow; a manual dispatch can run any
branch you select, which is how a workflow change is tried before it merges. GitHub may start a
scheduled run late under load, so 03:00 UTC is when it is due, not when it is guaranteed to start.

**Shape.** One job, `nightly`, with the phases ordered so the summary can report each duration:

| step | what it runs | timeout |
| --- | --- | --- |
| Gates | `pnpm run ci` (verify + e2e) | 65 min |
| Docs build | `pnpm --filter @ui-kit/docs-next build`, then `.next/BUILD_ID` must exist | 25 min |
| Upload the Playwright report | `e2e/playwright-report` and `e2e/test-results`, on every run | — |
| Summary of durations | a table of each phase's wall clock and outcome in the run's step summary | — |

Caching is identical to `ci.yml` - the pnpm store through `actions/setup-node`'s `cache: pnpm`, and
`apps/docs-next/.next/cache` through `actions/cache` with the same key - so a nightly warms the cache a
daytime push run reuses. The Playwright browser is not cached, exactly as in `ci.yml`; the nightly pays
that minute like every other run.

The report is uploaded **always**, not only on failure: a green night still leaves the HTML report of
what ran, and on a red night the same artefact carries the traces and screenshots. The summary is
written even when a phase failed or never ran, so a broken night still says how far it got.

Locally, the nightly is those two commands back to back:

```sh
pnpm run ci
pnpm --filter @ui-kit/docs-next build
```

## Durations

Measured on the development machine (M1 Pro, 8 cores, 16 GB, warm pnpm store) on 2026-11-15:

| job | command | local wall clock | workflow timeout |
| --- | --- | --- | --- |
| `verify` | `pnpm verify` | 2m25s | 40 min job, 35 min step |
| `e2e` | `pnpm test:e2e` | 1m08s | 40 min job, 30 min step |
| `docs` | `pnpm --filter @ui-kit/docs-next build` | 1m33s | 30 min job, 25 min step |
| all of it | `pnpm run ci` | 3m33s (2m25s + 1m08s) | — |

These are observations, not estimates for the runner: the workflow has never executed on GitHub from
this machine. A GitHub-hosted `ubuntu-latest` runner has 4 vCPUs and no warm caches, so expect the
same jobs to take longer there — the cost is the cold pnpm install, the Playwright browser plus its
apt dependencies, and the Next build, which a first run pays in full. The timeouts are budgets, not
expectations; read the first real run and tighten them.

The numbers are upper bounds in one more way: they were taken while other builds and test runs were
also using this machine. The `docs` row is the standalone build; inside `verify` and `e2e` the same
build reuses the cache those jobs wrote earlier in the run. `pnpm run ci` is the two green halves run
back to back, so it is their sum plus the gap between them.

The nightly has no row of its own because it is those commands twice over: its Gates step is
`pnpm run ci` and its Docs build step is the `docs` row. Its budgets are the sum plus the install and
Chrome setup: 65 minutes for the gates step, 25 for the docs build and 100 for the job, which leaves
room for the colder runner without making a stuck night wait two hours. The summary it writes is the
place to read the real numbers after the first scheduled run.

## Reproducing it locally

The same three commands, in the order a single developer would run them:

```sh
pnpm verify                                   # the verify job
pnpm test:e2e                                 # the e2e job (builds the three apps first)
pnpm --filter @ui-kit/docs-next build         # the docs job
pnpm run ci                                   # verify, then e2e - the whole thing
```

**Use `pnpm run ci`, not `pnpm ci`.** pnpm 12 has a built-in `ci` command (a clean install with a
frozen lockfile) and it wins over the root script of the same name, so `pnpm ci` installs instead of
running the gates. The `ci` script exists so the reproduce-everything entry point has an obvious
name in `pnpm run`'s list; if you type `pnpm ci` you get the first half of the workflow (the
install) and none of the gates.

The e2e suite starts four servers on its own ports (5420-5423) and needs the Chrome already on the
machine: `e2e/playwright.config.ts` pins `channel: "chrome"`, the same engine `scripts/check-browser.mjs`
drives. On a Linux runner that is the image's Google Chrome; see the Chrome step in `ci.yml`.

The Fast Refresh test edits `apps/docs/src/pages/Sink.tsx` and restores it in a `finally` block, so
running the suite leaves your working tree as it found it, but do not run it while another docs-next
build is in flight: Next refuses two concurrent builds in one directory (the e2e README covers this).

## Caching

Two caches. Both are keyed on `pnpm-lock.yaml`, so only a dependency change invalidates the store,
and only a dependency or docs-app source change invalidates the Next cache:

- **pnpm store** — `actions/setup-node`'s `cache: pnpm`. It saves the download, not the install; the
  install still links the workspace on every run.
- **`apps/docs-next/.next/cache`** — `actions/cache`, keyed on the lockfile plus the docs app's
  sources (`apps/docs-next/**.[jt]s` and its `*.mdx`). Editing `packages/*` therefore keeps the Next
  cache warm, which is where most of the Next build time goes. All three jobs use the same key.

The Playwright browser download is not cached: it is a fixed minute, and `--with-deps` also installs
the system libraries Chrome needs on Linux, so it is not wasted even though the suite launches the
image's Chrome rather than that Chromium.

## What CI cannot check

Honest limits of this workflow, in the order they are likely to bite:

- **The nightly has never run on GitHub either.** Its schedule, its cache keys, its Chrome setup
  and its summary are the same parts `ci.yml` uses, but a cron trigger is the one thing no local run
  can rehearse: the first 03:00 UTC run is the real test, and `workflow_dispatch` is how to try it
  without waiting a day. Scheduled runs use the default branch only; a manual dispatch uses whichever
  branch is selected.
- **It has never run on a GitHub runner.** The runner facts it relies on come from the
  `actions/runner-images` Ubuntu 24.04 manifest (Node.js 22.23.4 and Google Chrome preinstalled) and
  from `pnpm-lock.yaml` carrying the Linux optional dependencies, not from an observed run. The first
  push is the real test. If the image ever stops shipping Google Chrome, the `e2e` job installs it
  explicitly instead of silently testing a different browser.
- **No macOS or Windows.** The suites have only been observed on this Mac. `scripts/check-browser.mjs`
  finds Chrome through macOS paths first and falls back to `/usr/bin/google-chrome`; on Linux that
  fallback is assumed, not observed.
- **Flakes are red.** `e2e/playwright.config.ts` sets `retries: 0`, `workers: 1` and `forbidOnly` when
  `CI` is set. That is intentional (a retry hides the flakiness), but it means one bad server start or
  one timing-sensitive assertion fails the workflow; there is no retry budget and no sharding.
- **Nothing is deployed or published.** No registry credentials, no `npm publish`, no docs
  deployment, no visual-regression baselines, no performance measurement beyond the byte budgets in
  `size-budget.json`.
- **`pnpm check:mdx` is not run.** The script exists in `package.json` but is not part of
  `pnpm verify`, so no job calls it. Adding it means deciding whether it belongs in `verify` (which
  changes what `verify` means locally) or as its own step in `docs`; neither was in scope here.
- **The workflow checks nothing about itself.** There is no actionlint or workflow-lint step. The
  YAML was parsed with the workspace's transitive `yaml` package, every script and `pnpm --filter`
  target it names was checked against `package.json`, and each action's major tag was checked against
  the GitHub API; see the validation note below.
- **Actions are pinned to major tags, not commit SHAs.** `actions/checkout@v7`,
  `pnpm/action-setup@v6`, `actions/setup-node@v7`, `actions/cache@v6` and
  `actions/upload-artifact@v7` are the current majors, but a major tag is mutable. If supply-chain
  pinning is a requirement, replace them with full SHAs; there is no Dependabot or Renovate config to
  keep either form fresh.

## How the workflow itself was validated

```sh
# 1. It parses as YAML (the repo already has yaml 2.9.1 transitively, so no new dependency).
node -e "const fs=require('fs'),p=require('path');
const d=fs.readdirSync('node_modules/.pnpm').find(x=>x.startsWith('yaml@'));
const YAML=require(p.join(process.cwd(),'node_modules/.pnpm',d,'node_modules','yaml'));
const doc=YAML.parseDocument(fs.readFileSync('.github/workflows/ci.yml','utf8'),{uniqueKeys:true});
if(doc.errors.length){console.error(doc.errors);process.exit(1)}
console.log('jobs:',Object.keys(doc.toJS().jobs).join(', '))"

# 2. Every script it calls exists (pnpm install/exec are pnpm built-ins, not scripts).
node -e "const r=require('./package.json').scripts;
for (const s of ['verify','test:e2e']) if(!r[s]) { console.error('missing script',s); process.exit(1) }
console.log('scripts ok')"
```

Result: `jobs: verify, e2e, docs`; `verify` and `test:e2e` exist; `@ui-kit/docs-next` has a `build`
script. The action tags were resolved through the GitHub API (`actions/checkout` v7, `actions/setup-node`
v7, `actions/cache` v6, `actions/upload-artifact` v7, `pnpm/action-setup` v6 all exist).

### nightly.yml

`nightly.yml` was validated the same way, plus two checks of its own. Bash syntax matters here
more than in `ci.yml` because three of its steps are multi-line scripts with arithmetic:

```sh
# 1. It parses as YAML, with unique keys.
node -e "const fs=require('fs'),p=require('path');
const d=fs.readdirSync('node_modules/.pnpm').find(x=>x.startsWith('yaml@'));
const YAML=require(p.join(process.cwd(),'node_modules/.pnpm',d,'node_modules','yaml'));
const doc=YAML.parseDocument(fs.readFileSync('.github/workflows/nightly.yml','utf8'),{uniqueKeys:true});
if(doc.errors.length){console.error(doc.errors);process.exit(1)}
const j=doc.toJS();console.log('jobs:',Object.keys(j.jobs).join(', '));console.log('on:',Object.keys(j.on).join(', '))"

# 2. Every run block is valid bash: GitHub expressions are plain strings to bash -n.
#    The check writes each step's run block to /tmp and runs bash -n on it.

# 3. The summary step was executed locally with sample durations, both for a green
#    phase and for one that never ran.
START_EPOCH=$(( $(date +%s) - 245 )) GATES_SECONDS=145 GATES_OUTCOME=success \
  DOCS_SECONDS=93 DOCS_OUTCOME=success GITHUB_STEP_SUMMARY=/tmp/summary.md \
  bash /tmp/nightly-summary.sh
```

Result: `jobs: nightly`; triggers `schedule, workflow_dispatch` with cron `0 3 * * *`; all seven
run blocks pass `bash -n`; the summary rendered `2m25s | success`, `1m33s | success` and
`4m05s` for the whole job, and `not run | failure` for a phase that failed before writing an
output. Every script it names exists: the root `ci` script, and `build` on `@ui-kit/docs-next`.
Its actions are the same five majors `ci.yml` uses (`actions/checkout@v7`,
`pnpm/action-setup@v6`, `actions/setup-node@v7`, `actions/cache@v6`,
`actions/upload-artifact@v7`).

