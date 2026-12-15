# Releasing Bevelo to npm

Bevelo publishes the public packages under the `@bevelo/*` scope from `packages/*` (`apps/*`, `bench/*`, and `examples` are private). Any one of them can be released on its own, from CI or from a local checkout.

## Versioning Policy

1. **One version per package.** Each package's `version` in its `package.json` moves on its own. Internal dependencies use `"workspace:^"`, which `pnpm pack` turns into a caret range on the dependency's version at publish time (`"@bevelo/runtime": "^0.1.6"`), so a patch to one package reaches consumers without republishing the packages that depend on it.
2. **The repo is the source of truth.** A version in `packages/*/package.json` that is not on npm yet is what gets published; `publish` skips every package whose version npm already has.
3. **Dist-tags mapped from SemVer**:
   - Stable / `0.x.y` (no `-` suffix): `latest`
   - Canary snapshots (`-canary.YYYYMMDD.<sha>`): `canary`
   - Alpha / beta / RC (`-alpha.N`, `-beta.N`, `-rc.N`): `next`
4. **Ranges in `0.x`.** A caret range on `0.y.z` stops at the next minor, so a minor bump (`0.1.x` → `0.2.0`) of a package is only picked up by packages that depend on it once they are released too. `release:version` prints a note naming each such dependent.
5. **Stability guarantees (`1.0.0` and beyond)**:
   - `@stable` modules (core kernel, engines, framework adapters, runtime, date, icons, styles, testing) follow strict SemVer once promoted to `1.0.0+`.
   - `@experimental` modules (`@bevelo/canvas`, `@bevelo/shortcuts`, `createSheetSizeIndex`, `<component>/parts`) may iterate in minor versions until promoted to `@stable`.

## Commands

`--packages` takes short names (`ink`, `ink,canvas`) or full names; without it a command covers every public package.

```sh
pnpm release:status  --packages ink           # version in the repo and whether npm has it
pnpm release:version patch --packages ink     # or minor | major | alpha | canary | X.Y.Z
pnpm release:check   --packages ink           # pack and inspect the built tarballs
pnpm release:publish --packages ink --build   # build, then publish what npm does not have
```

`release:publish` builds the chosen packages and the internal packages they depend on when given `--build`, refuses to publish a package whose internal dependency is neither on npm at its current version nor published in the same run, and accepts `--dry-run`, `--tag <dist-tag>` and `--otp <code>`.

## Release From CI

Run the `release` workflow from the Actions tab:

| Input | Meaning |
|---|---|
| `packages` | `ink`, `ink,canvas`, or empty for every package |
| `bump` | `none` publishes committed versions npm does not have; `patch`, `minor`, `major`, `alpha`, `canary` or `X.Y.Z` bumps the chosen packages first |
| `tag` | `auto` picks the dist-tag from each version |
| `dry_run` | on by default; turn it off to upload |

The workflow waits for the `ci` run of the commit it releases and stops unless that run passed. It then builds the packages, packs and inspects the chosen tarballs, and publishes with `--provenance` through npm Trusted Publishing. A real run with a bump commits the new versions to main (canary versions stay out of the repo); every real run tags each published package as `@bevelo/<name>@<version>` and opens a GitHub Release for it.

## Release Locally

```sh
npm login
pnpm release:version patch --packages ink
pnpm release:publish --packages ink --build --dry-run
pnpm release:publish --packages ink --build
git commit -am "chore(release): @bevelo/ink@0.1.7" && git push
```

A local publish uses the npm account you are logged in as and carries no provenance. Commit the bumped version so the repo and npm agree.

## One-Time npm Setup

1. Create the `@bevelo` organization on npmjs.com (public scoped packages are free).
2. Configure **npm Trusted Publishing (OIDC)** for each package against this GitHub repository and `.github/workflows/release.yml`.
3. A package that is not on npm yet cannot have a trusted publisher. Publish its first version locally (above), or set a granular `NPM_TOKEN` repository secret with write access to `@bevelo/*`, run the workflow once, bind Trusted Publishing on npmjs.com, and remove the secret.
