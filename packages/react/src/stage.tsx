// <Stage>: one component for every animated element.
//
// The tag is a prop (`as`), not sixty components. A generated wrapper exists to
// own a tag, and a tag is the one thing a host can write itself; what a host cannot
// write is the engine's lifetime, the style ownership rule, and the server's
// present() style. So one component chooses its element with `as`, and there is no
// per-tag surface to keep in step with the engine. Rejected alternative: a proxy
// per tag (MotionDiv, MotionSpan, ...), which multiplies the public surface by the
// HTML spec and says nothing a prop cannot say.
//
// What it renders:
//
// - on a server render, and on the first pass of hydration, the intent as an inline
//   style: there is no DOM there, so no stage exists and the intent *is* the markup;
// - on the client, the host's own props on the element the engine writes to.
//
// The style rule: the engine owns the properties named in `intent`, the host owns
// everything else. On the client React never writes an animated property — present
// is left out of the style prop once the stage exists — so a host's static style
// and the engine's frame cannot overwrite each other. Rejected alternative: keep
// present in the style prop always, which makes every intent change a React style
// write that lands on the animated value and shows up as a one-frame jump.
//
// @stable — follows semver.

import { createElement, useMemo } from "react";
import type {
  ComponentPropsWithRef,
  CSSProperties,
  JSX,
  ReactElement,
  ReactNode,
  Ref,
} from "react";
import type { Policy } from "@bevelo/motion";
import type { FrameLoop } from "@bevelo/runtime";
import { mergeRefs } from "./primitive";
import { useIsClient } from "./primitive";
import { useStage } from "./stage-hooks";
import type { StageEngineOptions, StageHandle, StageIntent } from "./stage-hooks";

// The hooks live next to the component and are exported through it, so a host
// never has to know which file a name lives in.
export { MOTION_PATH_PROGRESS, presentStyle, stageKeyframeTiming, stagePropertyRole, useReducedMotion, useStage, useTrack } from "./stage-hooks";
export type { StageEngineOptions, StageHandle, StageIntent, StagePath, StagePathDefinition } from "./stage-hooks";

/** A tag a Stage can render: the intrinsic elements, not components. */
export type StageTag = keyof JSX.IntrinsicElements;

/** The props every Stage takes, whatever tag it renders. */
export interface StageSharedProps {
  /**
   * Property name to target value: transform channels (x, y, scale, rotate, ...) or
   * CSS properties (opacity).
   *
   * A key that disappears from the intent keeps its last value. The stage cannot
   * unregister a track (a contract gap, reported rather than papered over) and
   * reading a missing key as 0 would teleport the element.
   */
  readonly intent: StageIntent;
  /**
   * How every track travels. Defaults per property role: a translate on a spring,
   * opacity on a tween. Read when the stage is created; changing it is a remount.
   */
  readonly policy?: Policy;
  /**
   * The loop decisions are taken on. Defaults to the runtime's process loop; only a
   * test or a custom scheduler names one.
   */
  readonly frame?: FrameLoop;
  /**
   * The motion preference. Defaults to the runtime environment, which reads
   * matchMedia once for the process.
   */
  readonly reducedMotion?: () => boolean;
  readonly style?: CSSProperties;
  readonly children?: ReactNode;
}

/**
 * A Stage's props: the element's own props, plus the engine's.
 *
 * The tag is inferred from `as`, so a Section's props are a section's props and
 * the ref is that element's ref type. React 19 passes `ref` as a normal prop to a
 * function component, which is why it is declared here rather than forwarded.
 */
export type StageProps<Tag extends StageTag = "div"> = Omit<
  ComponentPropsWithRef<Tag>,
  "style" | "children" | "ref"
> &
  StageSharedProps & {
    /** The element to render. Defaults to "div". */
    readonly as?: Tag;
    readonly ref?: ComponentPropsWithRef<Tag>["ref"] | undefined;
  };

/** The engine options this render names, without explicit undefined values. */
function engineOptions(
  policy: Policy | undefined,
  frame: FrameLoop | undefined,
  reducedMotion: (() => boolean) | undefined,
  tag: StageTag,
): StageEngineOptions {
  return {
    ...(policy === undefined ? {} : { policy }),
    ...(frame === undefined ? {} : { frame }),
    ...(reducedMotion === undefined ? {} : { reducedMotion }),
    // The tag names the stage in diagnostics and test failures, which is the one
    // label a host has already given the element.
    name: tag,
  };
}

/**
 * A Stage: the element, the engine, and the props in between.
 *
 * The returned element is the host's element; nothing is wrapped. A host's
 * className, data-* attributes, event handlers and children reach it unchanged,
 * and its ref is merged with the engine's.
 */
export function Stage<Tag extends StageTag = "div">(props: StageProps<Tag>): ReactElement {
  const {
    as,
    intent,
    policy,
    frame,
    reducedMotion,
    style,
    children,
    ref: hostRef,
    ...rest
  } = props;
  const tag: StageTag = as ?? "div";
  const isClient = useIsClient();
  const handle: StageHandle = useStage(intent, engineOptions(policy, frame, reducedMotion, tag));
  // The element is the tag the host named, so the element's ref type and the
  // engine's Element ref describe the same node; the cast only tells the compiler
  // what the tag already promises the DOM will deliver.
  const mergedRef = useMemo(
    () => mergeRefs<Element>(handle.ref, hostRef as Ref<Element> | undefined),
    [handle.ref, hostRef],
  );
  // Server and hydration's first pass: no stage exists, so the intent is the style.
  // After that the engine owns the animated properties and React must not rewrite
  // them from present — that is the rule stated at the top of this file.
  const mergedStyle: CSSProperties | undefined = isClient
    ? style
    : { ...style, ...handle.present };
  return createElement(tag, { ...rest, ref: mergedRef, style: mergedStyle, children });
}
