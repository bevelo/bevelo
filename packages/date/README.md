# @bevelo/date

Calendar dates as plain `{ year, month, day }` values. Arithmetic, month grids, ISO weeks,
inclusive ranges, `Intl` formatting with an ISO fallback, locale field order for date
inputs, and IANA time-zone conversions read from the runtime's own `Intl` data. No
dependencies, no DOM, and no reads of the host clock: a calendar passes `now` in.

## Install

```sh
pnpm add @bevelo/date
```

## Usage

```ts
import { addDays, formatDate, generateMonthGrid, type CivilDate } from "@bevelo/date";

const today: CivilDate = { year: 2026, month: 3, day: 5 };

formatDate(addDays(today, 30), { locale: "en-GB", style: "long" }); // "4 April 2026"

const weeks = generateMonthGrid({ month: today, weekStartsOn: 1 });
for (const week of weeks) {
  console.log(week.map((cell) => (cell.inMonth ? cell.date.day : "·")).join(" "));
}
```

`readDateWords` finds the day, time and repeat inside a sentence, in English and Chinese:

```ts
import { readDateWords } from "@bevelo/date/words";

readDateWords("Send the draft tomorrow at 3pm", { today }).spans.map((span) => span.text);
// ["tomorrow", "at 3pm"]
```

## Stability

Every module is `@stable` and follows semver.

## Docs

See the [date page](https://github.com/bevelo/bevelo/blob/main/apps/docs/src/content/docs/core/date.mdx)
in the Bevelo docs.
