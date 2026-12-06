# Releasing Bevelo to npm

Bevelo publishes **18 public packages** under the `@bevelo/*` scope from `packages/*` (`apps/*`, `bench/*`, and `examples` are private).

## Versioning Policy

1. **Lockstep versioning in `0.x`**: all 18 packages share one identical version number (`0.1.0` -> `0.1.1` -> `0.2.0`). Internal dependencies use `"workspace:*"`, which `pnpm publish` resolves to exact published versions so consumers never mix incompatible packages across adapters, kernel, and engines.
2. **Dist-tags mapped from SemVer**:
   - Stable / `0.x.y` (no `-` suffix): `latest`
   - Canary snapshots (`-canary.YYYYMMDD.<sha>`): `canary`
   - Alpha / beta / RC (`-alpha.N`, `-beta.N`, `-rc.N`): `next`
3. **Stability guarantees (`1.0.0` and beyond)**:
   - `@stable` modules (core kernel, engines, framework adapters, runtime, date, icons, styles, testing) follow strict SemVer once promoted to `1.0.0+`.
   - `@experimental` modules (`@bevelo/canvas`, `@bevelo/shortcuts`, `createSheetSizeIndex`, `<component>/parts`) may iterate in minor versions until promoted to `@stable`.

## One-Time npm Setup

1. Create the `@bevelo` organization on npmjs.com (public scoped packages are free).
2. Configure **npm Trusted Publishing (OIDC)** for each package against this GitHub repository and `.github/workflows/release.yml` (`.github/workflows/release.yml` already requests `id-token: write` and passes `--provenance`).
   - For the very first `0.1.0` publish before packages exist on npm, configure a temporary granular `NPM_TOKEN` repository secret with read/write scope on `@bevelo/*`, publish once, bind Trusted Publishing on npmjs.com, and then remove `NPM_TOKEN`.

## Local Dry-Run & Verification

```sh
# 1. Inspect or bump the lockstep version across all 18 packages
pnpm run release:version 0.1.0          # explicit SemVer, or: patch | minor | major | alpha | canary

# 2. Build and run all repository gates + consumer packed-types checks
pnpm verify

# 3. Pack all 18 tarballs and verify:
#    - zero unresolved workspace:* dependencies
#    - zero leaked "dev" source export conditions
#    - all dist entrypoints and declarations present
pnpm run release:check

# 4. Run pnpm recursive publish in dry-run mode (restores package.json automatically)
pnpm run release:publish -- --dry-run
```

## Cutting a Release

### Automated Tag Release (Recommended)

```sh
pnpm run release:version 0.1.0
pnpm verify && pnpm run release:check
git add packages/*/package.json && git commit -m "chore(release): v0.1.0"
git tag v0.1.0
git push origin main --tags
```

Pushing `v*` triggers `.github/workflows/release.yml`, verifies tag/version parity, runs `pnpm verify` + `pnpm run release:check`, publishes all 18 packages with `--provenance`, and opens a GitHub Release.

### Canary / Prerelease Dispatch

Trigger the `release` workflow manually in GitHub Actions (`workflow_dispatch`) with `version: canary` (or `alpha`) and `dry_run: false` to publish integration builds under the `canary` / `next` npm dist-tag without touching `latest`.
