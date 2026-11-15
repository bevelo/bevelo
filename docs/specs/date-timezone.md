# date.timezone — IANA zone offsets without shipping a database

docs/LIBRARY-PARITY.md lists date.timezone as absent: "a tz database is a data problem: adapt
Temporal or a tz package behind date.civil rather than shipping a copy".

Decision: own it narrowly. `Intl.DateTimeFormat` already carries the tz database in every
JavaScript runtime, so the contract can be satisfied without shipping data and without adding a
dependency. The tests pin the DST edges that make this hard.

## Files
- packages/date/src/timezone.ts
- packages/date/test/timezone.test.ts  (>= 18 tests)

Read src/{civil,arithmetic}.ts and test/conformance.ts first; use the existing CivilDate type.

## API
- `offsetAt(instant: number, zone: string): number` — the UTC offset in minutes for a zone at an
  instant (epoch ms), computed through Intl's timeZoneName/formatToParts, not a table.
- `zonedParts(instant: number, zone: string): { year, month, day, hour, minute, second }` — the
  wall-clock fields in a zone.
- `civilInZone(instant: number, zone: string): CivilDate` — the civil date in a zone.
- `instantFor(civil: CivilDate, zone: string, time?: { hour, minute }): number` — the UTC instant
  for a wall time; when the time does not exist (spring-forward gap) return the instant the clock
  jumped to, and when it is ambiguous (fall-back) return the earlier one. Both choices documented.
- `startOfDay(instant: number, zone: string): number`, `dayLength(instant: number, zone: string):
  number` (23, 24 or 25 hours on DST days), `formatInZone(instant, zone, options)` delegating to
  Intl.DateTimeFormat, and `zoneIds(): readonly string[]` from Intl.supportedValuesOf when
  available, else an empty list (documented).

## Tests
offsetAt for a fixed-offset zone (+05:30), a DST zone in winter and summer, half-hour and
45-minute zones; zonedParts/civilInZone across a date line; instantFor: normal time, the
spring-forward gap behaviour, the fall-back ambiguity behaviour, midnight; startOfDay in a zone;
dayLength 23/24/25; formatInZone delegating (assert an Intl-formatted string for a fixed date and
zone, not the host default); zoneIds returns something plausible when supportedValuesOf exists;
invalid zone throws a clear error; an instant at a month/year boundary.

Write ONLY the files listed. Never edit package.json, root configs, another package's index.ts,
capabilities.json, or another agent's files. No new dependencies (offline; Intl is built in).
A hanging test is your bug. No console/process debug output in committed code.
Report: files, tests, decisions, deviations, what you could not do and why.