import { useEffect, useState, type JSX } from "react";
import { motion } from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// Keyframes.tsx from the motion repo, reproduced line-for-line: two debounced
// inputs resize a box through plain style props, and `layout` carries the FLIP.
//
// Only these differ from the source, and only because they must:
//   - `delay` from "motion" is a standalone cancellable timer; compat does not
//     export it, so the debounce keeps a six-line local copy with the same
//     seconds-in/cancel-out contract.
//   - `motion/react-client` -> `@bevelo/react-compat/motion`.
//   - var(--hue-6) -> #00e5a0 (motion's "mint" accent; the token's exact value
//     lives in their private stylesheet), var(--layer)/var(--border) -> the
//     gallery's dark surface tokens so the panel reads on the dark stage.
// Class names, structure, CSS and behaviour are the source's own.

/** motion's `delay`: run the callback after `seconds`, return the cancel. */
function delay(callback: () => void, seconds: number): () => void {
  const id = setTimeout(callback, seconds * 1000);
  return () => clearTimeout(id);
}

function useDebouncedState<T>(value: T, duration = 0.2): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);
  useEffect(() => delay(() => setDebouncedValue(value), duration), [value, duration]);
  return debouncedValue;
}

function Demo(): JSX.Element {
  const [aspectRatio, setAspectRatio] = useState(1);
  const [width, setWidth] = useState(100);

  const debouncedAspectRatio = useDebouncedState(aspectRatio);
  const debouncedWidth = useDebouncedState(width);

  return (
    <div data-example="compat-keyframes" id="example">
      <div className="container">
        <motion.div
          layout
          className="box"
          style={{
            aspectRatio: debouncedAspectRatio,
            width: debouncedWidth,
            borderRadius: 20,
          }}
        />
      </div>
      <div className="inputContainer">
        <div>
          <Input
            value={aspectRatio}
            set={setAspectRatio}
            min={0.1}
            max={5}
            step={0.1}
          >
            Aspect ratio
          </Input>
          <Input
            value={width}
            set={setWidth}
            min={10}
            max={1000}
            step={5}
          >
            Width
          </Input>
        </div>
      </div>
      <StyleSheet />
    </div>
  );
}

interface InputProps {
  children: string;
  value: number;
  set: (newValue: number) => void;
  min?: number;
  max?: number;
  step?: number;
}

function Input({ value, children, set, min = 0, max = 100, step }: InputProps): JSX.Element {
  return (
    <label>
      <code>{children}</code>
      <input
        value={value}
        type="range"
        min={min}
        max={max}
        step={step}
        onChange={(e) => set(parseFloat(e.target.value))}
      />
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        onChange={(e) => set(parseFloat(e.target.value) || 0)}
      />
    </label>
  );
}

function StyleSheet(): JSX.Element {
  return (
    <style>{`
      #example .container {
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        width: 300px;
        height: 300px;
        gap: 20px;
      }

      #example .box {
        background-color: #00e5a0;
        position: relative;
        z-index: 1;
      }

      #example .inputContainer {
        display: flex;
        flex-direction: row;
        gap: 20px;
        background-color: var(--panel-2, #1b1b1e);
        padding: 20px 40px;
        border-radius: 10px;
        position: relative;
        z-index: 2;
      }

      #example {
        display: flex;
        align-items: center;
        flex-direction: column;
      }

      #example input {
        accent-color: #00e5a0;
        font-family: "Geist Mono", monospace;
        font-size: 12px;
      }

      #example .inputs {
        display: flex;
        flex-direction: column;
        padding-left: 50px;
      }

      #example label {
        display: flex;
        align-items: center;
        margin: 10px 0;
        font-size: 12px;
        color: var(--muted, #9a9aa3);
      }

      #example label code {
        width: 100px;
      }

      #example input[type="number"] {
        border: 0;
        border-bottom: 1px dotted #00e5a0;
        color: #00e5a0;
        margin-left: 10px;
        background: transparent;
      }

      #example input[type="number"]:focus {
        outline: none;
        border-bottom: 2px solid #00e5a0;
      }

      #example input[type="number"]::-webkit-inner-spin-button {
        -webkit-appearance: none;
      }

      #example input[type='range']::-webkit-slider-runnable-track {
        height: 10px;
        -webkit-appearance: none;
        background: var(--panel-2, #1b1b1e);
        border: 1px solid var(--line, #2a2a2f);
        border-radius: 10px;
        margin-top: -1px;
      }

      #example input[type='range']::-webkit-slider-thumb {
        -webkit-appearance: none;
        height: 20px;
        width: 20px;
        border-radius: 50%;
        background: #00e5a0;
        top: -4px;
        position: relative;
      }
    `}</style>
  );
}

export const experiment: Experiment = {
  id: "compat-keyframes",
  group: "compat",
  title: "Layout keyframes",
  blurb:
    "The motion repo's Keyframes example, reproduced as-is: debounced sliders resize a box through style props and `layout` carries the FLIP, so a style change animates like a keyframe change (Keyframes).",
  tryThis: [
    "Drag the Aspect ratio slider: the box morphs height while width holds — layout animates the style change",
    "Drag Width: the box grows sideways and the FLIP keeps it smooth, not a snap",
    "Type into the number inputs: the debounce batches bursts into one flip per pause",
  ],
  uses: [
    "layout (single-element FLIP)",
    "style aspectRatio/width/borderRadius passthrough",
    "local delay() debounce",
    "range + number inputs",
  ],
  Component: Demo,
};
