# specialised inputs — number-input, otp-input, password-input, file-input

Read COMPONENT-GUIDE.md and components/{input,button}.ts.

## Files
- packages/core/src/components/{number-input,otp-input,password-input,file-input}.ts
- packages/core/test/{number-input,otp-input,password-input,file-input}.test.ts
Files: only packages/core/src/{components/<name>.ts,x} and packages/core/test/{<name>.test.ts,<x>.test.ts} as listed. Never edit shared files (src/{signal,machine,render,component,index,platform}.ts, package.json, configs) or another package.

Each component >= 12 tests (number-input and otp-input >= 16).

## number-input
Props: value (number | undefined), defaultValue, min, max, step (1), precision, disabled, readOnly, label, onValueChange (fn (value: number | undefined)), format (optional fn (value: number) => string), parse (optional fn (text: string) => number | undefined). Renders a group: input[inputmode=decimal][role=spinbutton][aria-valuemin/max/now] + two buttons (aria-label "Increase"/"Decrease", disabled at bounds). ArrowUp/Down step (Shift = 10 steps), Home/End to bounds, PageUp/PageDown big steps; typing is parsed and clamped on blur and Enter; a non-numeric entry is reported as undefined and does not throw. Keep the text the user typed while focused (do not reformat mid-typing).

## otp-input
Props: value (list of digits or string), length (6), disabled, readOnly, label, type (choice numeric|alphanumeric), onComplete (fn (value: string)), onValueChange. Renders `length` input[maxlength=1][inputmode][aria-label="Digit N of M"] elements with roving focus: typing advances, Backspace on empty goes back, arrows move, Home/End to the ends, paste of a full code distributes the characters, Delete clears the current cell; when all cells are filled it calls onComplete once.

## password-input
Props: value, defaultValue, disabled, label, visible (boolean for the initial state), onValueChange. Renders a wrapper with input[type=password|text][aria-describedby] and a button[aria-label="Show password"/"Hide password"][aria-pressed] that toggles type and keeps the caret position and focus. api: reveal()/hide()/toggleReveal().

## file-input
Props: accept, multiple, disabled, label, maxSize (bytes), onFilesChange (fn (files: File[])), onReject (fn (file, reason)). Renders input[type=file][hidden][aria-hidden] plus a button[aria-label] that opens the picker, a list of chosen files with name and size and a remove button per file, and a drop zone (dragover/drop) when the host passes dropzone=true. Validates accept and maxSize, calling onReject with a reason; never throws.