# calendar — specification

Read first: /Users/milo/work/ui-next/CONVENTIONS.md, packages/core/src/{signal,machine,render,component}.ts,
packages/core/src/components/{button,slider}.ts, and @ui-kit/date (packages/date/src).

## What it is
A month calendar: a grid of days. It consumes @ui-kit/date for every date decision
(grid generation, weekday names, today) and does no date maths itself.

## Files (only these)
- packages/core/src/components/calendar.ts
- packages/core/test/calendar.test.ts

Do NOT edit packages/core/src/index.ts, any other component, package.json, or any
other package. The barrel export is added by the integrator.

## Contract
Use defineComponent / prop from ../component and Description from ../render.
Props (each with a default):
- month: CivilDate (default comes from a `today` prop, never Date.now())
- today: CivilDate (default: a fixed date the host passes; the component never reads the clock)
- weekStartsOn: 0..6, default 0
- showOutsideDays: boolean, default true
- selected: CivilDate | undefined
- isDateDisabled: fn (date) => boolean, optional
- locale: string, default "en-US"
- label: string
- onSelect: fn (date) => void

Selection is a prop, not internal state: the calendar reports, the host owns the choice.
So is the month. Use signals only where the component owns something (the roving
focus index).

## Rendering
Root div[role=grid] with aria-label from label. Inside: a header row of weekday
names (role=columnheader) from weekdayNames(locale, weekStartsOn), then one
role=row per week, each cell div[role=gridcell] carrying data-date (ISO),
data-outside when the day belongs to another month, data-today, data-selected,
data-disabled, aria-selected on the selected cell, and aria-disabled on disabled
ones.

Keyboard (roving tabindex: exactly one cell has tabindex=0): arrows move the
focused day by a day or a week, Home/End to the week's first/last day,
PageUp/PageDown by a month. Focus follows with a ref + focus(). Enter/Space
selects the focused day through onSelect.

## Tests (>= 18 tests)
Grid shapes for several months x weekStartsOn 0/1; outside days on/off; today and
selected markers; disabled callback; weekday header order; keyboard movement (day,
week, month, Home, End, clamping at month edges); exactly one tabindex=0; aria
attributes; onSelect fires once per press and per Enter; a disabled day cannot be
selected.