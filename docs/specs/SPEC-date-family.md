# date family — date-input, time-input, date-picker

Read COMPONENT-GUIDE.md, components/{calendar,input}.ts and @ui-kit/date (packages/date/src).
The calendar component already exists: reuse it (import { calendar } from "./calendar") rather
than re-rendering a grid.

## Files
- packages/core/src/components/{date-input,time-input,date-picker}.ts
- packages/core/test/{date-input,time-input,date-picker}.test.ts
Files: only the ones listed. Never edit shared files (src/{signal,machine,render,component,index,platform}.ts, package.json, configs) or another package.

Each >= 14 tests.

## date-input
Props: value (CivilDate | undefined), defaultValue, min, max, disabled, readOnly, label,
locale ("en-US"), today (CivilDate — never read the clock), onValueChange (fn (date | undefined)),
onInvalid (fn (text: string)). Renders input[type=text][inputmode=numeric][aria-label] plus a
calendar button[aria-label="Choose date"] when pickable (default true) that only reports through
onOpenPicker (fn) — the panel belongs to date-picker. Parsing uses parseDate from @ui-kit/date;
typing keeps the raw text until blur/Enter, then normalises to formatISODate or reports onInvalid;
arrows step a day (Shift = a week); min/max clamp and mark aria-invalid when out of range.

## time-input
Props: value ({ hour, minute } | undefined), defaultValue, minuteStep (1 or 5 or 15), disabled,
readOnly, label, hour12 (false), onValueChange. Renders two spinbutton inputs (hour, minute) with
aria-valuemin/max/now and aria-label, or a single text input when `singleField` is true. ArrowUp/Down
step, wrapping at 24/60, typing clamps, and the value is reported only when both fields are valid.

## date-picker
Props: value (CivilDate | undefined), defaultValue, min, max, disabled, label, locale, weekStartsOn,
today, isDateDisabled (fn), onValueChange, open, defaultOpen, onOpenChange. Renders a text field
(reuse the date-input behaviour by composing: import { dateInput } is NOT allowed — instead render the
same input markup inline and share a small helper file components/date-field-parts.ts if needed,
listed as one of your files) plus an inline panel (div[role=dialog][aria-modal=false]) containing the
calendar, positioned inline below the field (no portal, no absolute positioning — document that a
popover-hosted variant arrives with the overlay layer). Keyboard: Enter/Space on the field opens,
Escape closes and returns focus, arrow keys inside the calendar come from the calendar component,
selecting a day closes the panel and reports the value. Month navigation: two buttons
(aria-label "Previous month"/"Next month") that change a `visibleMonth` signal.