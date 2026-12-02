# @bevelo/date-fns

A thin bridge from `@bevelo/date` to date-fns for token patterns (`"dd.MM.yyyy"`):
format, parse, ranges and relative labels over the same `CivilDate` values. The civil
arithmetic, grids and ranges stay in `@bevelo/date`.

date-fns is an optional peer. It is imported lazily on first use, so this package loads
where date-fns is not installed, and the adapter's methods are asynchronous.

## Install

```sh
pnpm add @bevelo/date-fns date-fns
```

## Usage

```ts
import { dateFnsAdapter } from "@bevelo/date-fns";

const dates = dateFnsAdapter();

const label = await dates.format({ year: 2026, month: 3, day: 5 }, "dd.MM.yyyy"); // "05.03.2026"
const parsed = await dates.parse("05.03.2026", "dd.MM.yyyy"); // { year: 2026, month: 3, day: 5 }
```

Call `await dates.load()` once to get a synchronous formatter. A test can pass
`dateFnsAdapter({ load })` with a stand-in port instead of the real package.

## Stability

The package is `@experimental` and may change in any minor release.

## Docs

See the [date page](https://github.com/bevelo/bevelo/blob/main/apps/docs/src/content/docs/core/date.mdx)
in the Bevelo docs.
