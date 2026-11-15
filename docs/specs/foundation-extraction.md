# Foundation modules: take the maths out of the components

The reference kit keeps 21 foundation modules (colour, number, text, image, gauge, storage,
preferences, …) and the components only render. In this repo the maths grew inside the
components that first needed it: colour space conversion in color-picker, spin arithmetic in
number-input, initials in avatar, crop geometry in image-cropper, gauge maths in progress/meter.
That is the wrong home: it is not a component's job, it cannot be reused by a host, and it cannot
be tested on its own terms.

## Files (new modules; the components then import them — those edits are yours too)
- packages/core/src/foundation/color.ts
- packages/core/src/foundation/number.ts
- packages/core/src/foundation/text.ts
- packages/core/src/foundation/image.ts
- packages/core/src/foundation/gauge.ts
- packages/core/src/foundation/storage.ts
- packages/core/test/foundation-{color,number,text,image,gauge,storage}.test.ts

Then edit these components to import from the foundation and re-export nothing new (the barrel
stays the lead's job; keep the component's own public exports intact by re-exporting the moved
helpers from the component file where they were already public):
components/{color-picker,number-input,avatar,image-cropper,progress,meter,rating}.ts
and their tests.

## What moves
- **color**: `hexToRgb`, `rgbToHex`, `parseColor` (hex 3/4/6/8, rgb(), hsl()), `formatColor`,
  `rgbToHsv`, `hsvToRgb`, `contrastRatio`, `relativeLuminance`, `mix` — the pure maths currently
  in color-picker (keep the component's point-to-value helpers where they are; they are input
  geometry, not colour). Add the WCAG functions: the reference kit has them and a contrast check
  is the reason a colour module exists at all.
- **number**: `clampNumber`, `roundNumber`, `decimalsOf`, `stepNumber(value, step, direction, min,
  max)`, `parseNumber(text, options)`, `formatNumber(value, options)` (Intl), `percentOf(value,
  min, max)` — from number-input, rating, slider and the gauge components.
- **text**: `initials(name, max)`, `truncate(text, chars, ellipsis)`, `formatBytes(size)`,
  `pluralise(count, singular, plural)`, `formatList(items, style)` (Intl.ListFormat) — from
  avatar, file-input and the examples.
- **image**: `fitContain(source, frame)`, `scaleBy(factor, base)`, `clampZoom`, `maxOffset`,
  `clampOffset`, `computeCrop`, `aspectRatio(width, height)`, `dataUrlBytes(dataUrl)` — from
  image-cropper plus the file-input size checks.
- **gauge**: `gaugePercent(value, min, max)`, `gaugeState({ value, min, max, low, high, optimum })`
  (the HTML meter algorithm), `indeterminateValue(nowMs, durationMs)` — from meter and progress.
- **storage**: `createPreferences<T>(options: { key: string; area?: Storage; schema?: (value:
  unknown) => T | undefined; default: T })` with get/set/subscribe/clear, JSON-safe, tolerant of
  corrupt or absent storage (the reference kit's preferences module); `memoryStorage()` for tests.

## Rules
- Every module is pure except `storage` (which takes a Storage) — no DOM reads, no clocks unless
  passed in, no randomness.
- Tests: each function's boundaries and the reason it exists (e.g. contrastRatio 4.5 vs 3, the meter
  optimum rules, the crop clamp at each edge, storage coping with invalid JSON and quota errors).
- Components keep behaving exactly the same: their existing tests must pass unchanged, which is the
  proof the extraction is behaviour-preserving.

Write ONLY the files listed. Never edit another package's files, root configs, core src/index.ts,
or capabilities.json. No new dependencies. A hanging test is your bug. No console/process output.
Report: files, tests, decisions, deviations, and the exact export names the lead must add to the barrel.