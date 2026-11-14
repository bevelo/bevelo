# display batch — avatar, separator, progress, meter, rating, timeline

Read COMPONENT-GUIDE.md and packages/core/src/components/{button,slider}.ts. Build all
six; these are mostly declaration, so the tests matter more than the code.

## Files (only these)
packages/core/src/components/{avatar,separator,progress,meter,rating,timeline}.ts
packages/core/test/{avatar,separator,progress,meter,rating,timeline}.test.ts

Each >= 10 tests (rating >= 14, timeline >= 12).

## avatar
Props: src, alt, name (fallback initials), size (choice sm|md|lg), status
(choice loading|loaded|error, optional), loading (boolean, default lazy for images),
onStatusChange. Renders img with the alt/name fallback: initials derived from name,
present only when status is error or no src. The image's load/error events drive
status (attach listeners in mount, clean up), and once errored it does not retry.
aria-hidden on the decorative image when name is the label; data-state.

## separator
Props: orientation (horizontal|vertical), decorative (false), label (optional text for
a non-decorative separator). Renders div[role=separator] with aria-orientation, or
role=none + no aria when decorative; a labelled separator carries aria-label.

## progress
Props: value (number | undefined for indeterminate), min (0), max (100), label,
valueText, showValue (false). div[role=progressbar] with aria-valuemin/max/now (none
when indeterminate), aria-label/labelledby, data-value and data-percent for styling;
an indeterminate bar has no aria-valuenow and data-indeterminate. Clamps out-of-range
values.

## meter
Props: value, min, max, low, high, optimum, label, valueText. div[role=meter] with the
same numbers plus data-state (choice: optimal|suboptimal|critical) computed from
low/high/optimum per the HTML spec rules (optimum side vs current value); document the
rule in the code. aria-valuetext preferred over aria-valuenow when valueText given.

## rating
Props: value (number, 0 means unrated), max (5), readOnly, disabled, allowHalf (false),
label, onValueChange. Renders div[role=slider][aria-valuemin/max/now][aria-valuetext
like "3 of 5"] over a row of buttons (or spans when readOnly). Arrows step (half when
allowHalf), Home/End, digits 1..9 set directly, clicking a star sets it, Enter/Space set
the focused star, readOnly refuses changes but stays focusable, disabled leaves the tab
order. data-state per star (filled|empty|half).

## timeline
Props: items (list of { id, title, description?, time?, status? (choice complete|active|
pending|error), icon?: Child[] }), orientation (vertical|horizontal), label. Renders
ol[aria-label] with li per item carrying data-status, an icon slot, the title, the
description and a time element with dateTime when time is ISO. Purely presentational:
no keyboard interaction beyond the list semantics, but each item must be readable
(status in text or aria-label, not colour alone — assert that in a test).