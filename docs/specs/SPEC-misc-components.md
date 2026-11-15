Read /Users/milo/work/ui-next/COMPONENT-GUIDE.md, then the components named below as
references, then src/platform.ts and src/engines/positioning.ts.
Write ONLY the listed files. Never edit shared files (src/index.ts, package.json, tsconfig,
src/{signal,machine,render,component,platform}.ts) or another package. No new deps, no network,
no console/process debug. Verify with:
  cd /Users/milo/work/ui-next/packages/core && ../../node_modules/.bin/vp test run <files> --testTimeout=8000
  pnpm --filter @ui-kit/core typecheck   (only your files must be clean)
A hanging test is your bug. Report files, test counts, decisions and deviations.
# color-picker, image-cropper, token-input

References: components/{popover,slider,input}.ts, @ui-kit/dnd, @ui-kit/motion.

## Files: components/{color-picker,image-cropper,token-input}.ts + matching tests

## color-picker (>= 18 tests)
Props: value (string hex), defaultValue, format (choice hex|rgb|hsl), disabled, label, presets (list of
hex strings), onValueChange. Renders a trigger button[aria-haspopup=dialog][aria-expanded] showing a
swatch and the formatted value, and a panel div[role=dialog][aria-label] (portal, positioned inline
under the trigger using engines/positioning) containing: a saturation/value square (div[role=slider]
[aria-label=…][aria-valuetext]), a hue slider (role=slider, aria-valuemin 0 max 360), an alpha or hex
text input, a presets row of buttons, and a live preview. Keyboard: arrows adjust by 1 (Shift 10) on
whichever slider has focus; the square uses Left/Right for saturation and Up/Down for value. Keep colour
maths in an exported pure module section (`hexToHsv`, `hsvToHex`, `formatColor`, `parseColor`) and unit
test it.

## image-cropper (>= 14 tests)
Props: src, aspect (number | undefined), minZoom (1), maxZoom (4), zoom (number), offsetX/offsetY,
disabled, label, onCropChange (fn ({ zoom, offsetX, offsetY, crop: { x, y, width, height } })).
Renders a viewport div[role=img][aria-label] with overflow hidden, an img positioned by transform, a
draggable crop rectangle div[role=slider][aria-valuemin/max/now] handled through @ui-kit/dnd sensors
(pointer drag of the image; wheel and +/- buttons zoom), and a zoom slider. Compute the crop rectangle
with an exported pure helper and unit test it; clamp offsets so the image always covers the viewport.

## token-input (>= 16 tests)
Props: tokens (list of { id, label }), inputValue, disabled, label, placeholder, suggestions (list of
strings), onTokensChange, onInputValueChange, onQueryChange. Renders a div[role=group][aria-label]
containing a list of token chips (span[data-token] with a remove button[aria-label="Remove <label>"])
and a text input inside the group (role=combobox when suggestions exist, with a listbox panel).
Keys: Enter/comma adds the typed text as a token, Backspace on an empty input removes the last token,
Left/Right move between chips (roving tabindex), Delete/Backspace on a focused chip removes it.
Duplicate tokens are ignored; empty input does nothing.