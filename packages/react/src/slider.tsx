/**
 * @stable
 */
import { Fragment, createElement, isValidElement, useRef } from "react";
import type { ReactElement, ReactNode } from "react";
import { slider } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";
import { useIsomorphicLayoutEffect } from "./use-component";
import { presentIn, readIn, usePart, usePrimitive } from "./primitive";
import type { PartHostProps, PrimitiveHandle, PrimitiveState } from "./primitive";

/**
 * `onChange` is the canonical schema name; the kit's older `onValueChange` still works as an alias.
 *
 * The schema names the event once (@ui-kit/core's ./event-names) and core folds
 * the alias onto it, so the wrapper needs no event map: a host writes either
 * name and gets one call per gesture.
 */
const WholeSlider = createReactComponent(slider);

/** Props for `Slider`, including the alias prop. */
export type SliderProps = PropsOfComponent<typeof WholeSlider>;

/**
 * The props a composed slider takes: the whole component's props, plus the parts
 * it places itself.
 *
 * The schema renders its own content (the track, the fill and the thumb), so the
 * generated wrapper has no children prop and the type above keeps it that way.
 * Parts are the additive case: passing children switches `Slider` to the
 * composition root, which places nothing of its own and lets the parts below it
 * own the elements.
 */
export interface ComposedSliderProps extends SliderProps {
  children?: ReactNode;
}

/** The name of the context a slider's parts read their handle from. */
const SLIDER = "slider";

/** Whether a node tree holds one of this family's parts. */
function hasSliderParts(node: ReactNode): boolean {
  if (Array.isArray(node)) {
    return node.some((child) => hasSliderParts(child as ReactNode));
  }
  if (!isValidElement(node)) {
    return false;
  }
  if (node.type === Fragment) {
    return hasSliderParts((node.props as { children?: ReactNode }).children);
  }
  return SLIDER_PARTS.has(node.type);
}

/**
 * The parts this family owns.
 *
 * Composition is switched on by a part in the children, not by children in
 * general: a component whose schema renders its own content has never taken
 * children, and a host that passed one anyway must not silently get a different
 * component. The set is compared by identity, so another family's part (or a
 * clashing import) cannot switch this one.
 */
const SLIDER_PARTS: ReadonlySet<unknown> = new Set<unknown>([
  SliderControl,
  SliderTrack,
  SliderIndicator,
  SliderFill,
  SliderThumb,
  SliderValue,
]);

/**
 * The props one slider part accepts.
 *
 * `className`, `style`, `children` and `render` are the host's channels; every
 * other prop (aria-*, data-*) is written on the element the part renders, and the
 * kit's own attributes and listeners are merged underneath.
 */
export type SliderPartProps = PartHostProps<PrimitiveState>;

/**
 * A slider, composed out of the parts the host places.
 *
 * Without children this is the generated whole component, unchanged: one element
 * with the kit's track, fill and thumb inside it. With children it is only the
 * composition root - it creates the instance, publishes it to the parts below,
 * and renders nothing of its own - so `<SliderControl>` decides where the
 * role=slider element goes and `<SliderTrack>`/`<SliderThumb>` decide what is
 * inside it. The two paths never overlap in one tree, so the switch is a branch
 * on the props, not conditional hooks.
 */
export function Slider(props: ComposedSliderProps): ReactElement {
  if (!hasSliderParts(props.children)) {
    // No part among the children: the whole component, unchanged. A children
    // value that is not a part is not a composition request either, and is left
    // alone exactly as it was before the parts existed.
    return createElement(WholeSlider, props as SliderProps);
  }
  return createElement(SliderComposition, props);
}

Slider.displayName = "Slider";

/**
 * The parts' root: an instance with no element of its own.
 *
 * `render` is accepted for prop compatibility with the whole component but has
 * nothing to replace here - the host owns every element through the parts - so it
 * is dropped rather than silently changing what the parts render.
 */
function SliderComposition(props: ComposedSliderProps): ReactElement {
  const { children, render: _render, ...options } = props;
  const handle = usePrimitive(slider, options as never);
  const Provider = presentIn(handle, SLIDER);
  return createElement(Provider, null, children);
}

/**
 * The handle a part reads, or a message that says how to give it one.
 *
 * A part outside its slider is a wiring mistake, not a state to render around;
 * the error names the part and the two ways to fix it.
 */
function useSliderHandle(part: string): PrimitiveHandle {
  const handle = readIn<PrimitiveHandle>(SLIDER, { optional: true, part });
  if (handle === null) {
    throw new Error(
      "<" +
        part +
        "> must be rendered inside <Slider> (the composition root that creates the instance), or be given the part's handle by a component that read it there.",
    );
  }
  return handle;
}

/**
 * Points the instance's element at the element the host rendered.
 *
 * A part is a takeover: the instance's own element is never inserted, so every
 * question core asks of "its" element - how wide is it, is the page RTL, where
 * does focus go, which node captures the pointer - would be answered by a
 * detached div. The root a host renders is the element on screen, and this is the
 * one place that fact is bridged: geometry, direction, focus and pointer capture
 * are forwarded to it for the lifetime of the part. Attributes and listeners are
 * not forwarded - they travel as props, which is what makes the host's element
 * carry the kit's ARIA and behaviour.
 */
function useBridgeInstanceElement(
  handle: PrimitiveHandle,
  node: { readonly current: HTMLElement | null },
): void {
  const instanceElement = handle.instance?.element;
  useIsomorphicLayoutEffect(() => {
    const host = node.current;
    if (host === null || instanceElement === undefined || host === instanceElement) {
      return;
    }
    const element = instanceElement;
    const own = {
      getBoundingClientRect: Object.prototype.hasOwnProperty.call(element, "getBoundingClientRect"),
      matches: Object.prototype.hasOwnProperty.call(element, "matches"),
      focus: Object.prototype.hasOwnProperty.call(element, "focus"),
      setPointerCapture: Object.prototype.hasOwnProperty.call(element, "setPointerCapture"),
      releasePointerCapture: Object.prototype.hasOwnProperty.call(element, "releasePointerCapture"),
    };
    const original = {
      getBoundingClientRect: element.getBoundingClientRect,
      matches: element.matches,
      focus: element.focus,
      setPointerCapture: element.setPointerCapture,
      releasePointerCapture: element.releasePointerCapture,
    };
    element.getBoundingClientRect = () => host.getBoundingClientRect();
    element.matches = (selector: string) =>
      selector === ":dir(rtl)" ? host.matches(selector) : original.matches.call(element, selector);
    element.focus = (options?: FocusOptions) => host.focus(options);
    element.setPointerCapture = (pointerId: number) => {
      // The host's node is the one on screen; a pointer that never touched the
      // detached element has no capture to give.
      try {
        host.setPointerCapture(pointerId);
      } catch {
        original.setPointerCapture.call(element, pointerId);
      }
    };
    element.releasePointerCapture = (pointerId: number) => {
      try {
        host.releasePointerCapture(pointerId);
      } catch {
        original.releasePointerCapture.call(element, pointerId);
      }
    };
    return () => {
      const restore = <Name extends keyof typeof original>(name: Name): void => {
        // An own property this module added is removed; one the element already
        // had is put back, so the element is left exactly as it was found.
        if (own[name]) {
          (element as unknown as Record<string, unknown>)[name] = original[name];
          return;
        }
        delete (element as unknown as Record<string, unknown>)[name];
      };
      restore("getBoundingClientRect");
      restore("matches");
      restore("focus");
      restore("setPointerCapture");
      restore("releasePointerCapture");
    };
  });
}

/**
 * The slider itself: the element the pointer and the keyboard act on.
 *
 * It is the root part, so it carries role=slider, aria-valuenow`, the tab stop
 * and the drag listeners; the track, the fill and the thumb are placed inside it
 * by the parts the host writes.
 */
export function SliderControl(props: SliderPartProps): ReactNode {
  const handle = useSliderHandle("SliderControl");
  const node = useRef<HTMLElement | null>(null);
  useBridgeInstanceElement(handle, node);
  return usePart("root", handle, { ...props, ref: node });
}

/** The rail the thumb moves along. */
export function SliderTrack(props: SliderPartProps): ReactNode {
  return usePart("track", useSliderHandle("SliderTrack"), props);
}

/**
 * The filled part of the track.
 *
 * "Indicator" is the reference's name for it and "fill" is the name the kit's own
 * `data-part` markers use; both resolve to the same element, so a host that comes
 * from either side keeps its import.
 */
export function SliderIndicator(props: SliderPartProps): ReactNode {
  return usePart("fill", useSliderHandle("SliderIndicator"), props);
}

/** The kit's own name for the filled part; see {@link SliderIndicator}. */
export function SliderFill(props: SliderPartProps): ReactNode {
  return usePart("fill", useSliderHandle("SliderFill"), props);
}

/**
 * The thumb.
 *
 * It carries no role: role=slider and the aria-value* attributes stay on the
 * control, and `aria-hidden` keeps a screen reader off the decorative box. The
 * position is `data-percent`, which the stylesheet turns into an offset, so a
 * host that replaces the element keeps the geometry without recomputing it.
 */
export function SliderThumb(props: SliderPartProps): ReactNode {
  return usePart("thumb", useSliderHandle("SliderThumb"), props);
}

/**
 * The value, as text.
 *
 * The kit has no `value` part on a slider (unlike progress and meter), so this
 * one is the host-side element: it subscribes through the root part's render
 * channel and writes the number the control currently reports, which keeps it in
 * step with a drag and a key alike.
 */
export function SliderValue(props: SliderPartProps): ReactNode {
  const handle = useSliderHandle("SliderValue");
  const { className, style } = props;
  return usePart("root", handle, undefined, (_partProps, state) =>
    createElement(
      "span",
      { className, style, "data-slot": "slider-value", "data-value": state.value },
      state.value,
    ),
  );
}