// The composed colour picker's shared pieces: the context its root sets for the
// `ColorPicker*` part components, the props one part takes, and the api the
// root exposes.
//
// @stable — follows semver.

import { getContext, setContext } from "svelte";
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import { hexToRgb, parseColor, rgbToHsv } from "@bevelo/core";
import type { PrimitiveColorPickerApi } from "@bevelo/core";
import type { PrimitiveHandle } from "./headless.svelte.js";

/** The picker's imperative api: the primitive's, plus a colour by text and focus. */
export type ColorPickerApi = PrimitiveColorPickerApi & {
  /** Commits a colour written in any format `parseColor` reads; an unreadable one is ignored. */
  setValue(value: string): void;
  /** Moves focus into the picker: the trigger, or the first focusable part when composed. */
  focus(): void;
};

/** The props one colour picker part takes: the element's attributes and its content. */
export interface ColorPickerPartProps extends Omit<HTMLAttributes<HTMLElement>, "children"> {
  children?: Snippet | undefined;
}

interface ColorPickerScope {
  readonly handle: PrimitiveHandle<PrimitiveColorPickerApi>;
  readonly presets: () => readonly string[];
}

const SCOPE = Symbol("color-picker-composition");

/** What `focus()` lands on, in document order inside the picker's root. */
const FOCUSABLE =
  '[data-part="trigger"], [tabindex="0"], input:not([disabled]), button:not([disabled])';

export function buildColorPickerApi(
  api: PrimitiveColorPickerApi,
  root: () => HTMLElement | null,
): ColorPickerApi {
  return {
    ...api,
    setValue: (next: string) => {
      const parsed = parseColor(next);
      if (parsed !== undefined) {
        api.commit(rgbToHsv(hexToRgb(parsed)));
      }
    },
    focus: () => {
      root()?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    },
  };
}

export function setColorPickerScope(scope: ColorPickerScope): void {
  setContext(SCOPE, scope);
}

/** The scope a part reads, or an error naming the root it needs. */
export function colorPickerScope(component: string): ColorPickerScope {
  const scope = getContext<ColorPickerScope | undefined>(SCOPE);
  if (scope === undefined) {
    throw new Error(
      "<" +
        component +
        "> must be rendered inside <ColorPicker parts> (the composition root that creates the instance).",
    );
  }
  return scope;
}
