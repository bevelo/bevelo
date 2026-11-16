// The compatibility sugar: the two surfaces a host migrating from framer-motion or
// dnd-kit already writes, translated onto the engine.
//
// Sugar means every behaviour below is produced by the engine module named in the
// mapping, never by a second implementation in this file. The rule the file is built
// to keep: a bridge with holes, never a bridge that lies. Three answers, chosen per
// prop rather than by taste:
//
//   supported   mapped onto an engine mechanism (the two tables below)
//   refused     throws a TypeError at the call that asked for it, naming the gap
//   documented  a GAPS entry, when the difference cannot be detected at runtime
//
// A prop that would silently behave differently is refused. A prop whose absence is
// simply a smaller surface is documented. Nothing is silently approximated.
//
// ===========================================================================
// Mapping: framer-motion -> engine
// ===========================================================================
//
//   motion.div/span/li/ul/button/section   one component per tag, rendered through
//                                         useStage: the engine's element binding and
//                                         its single style writer
//   initial                                a second intent. The tracks are registered
//                                         at the values the intent names while the
//                                         mount is not entered (a track starts where
//                                         its intent is: mounting is not an
//                                         animation), then the layout effect flips the
//                                         latch, so the first segment travels
//                                         initial -> animate
//   animate                                an intent: an object whose properties are
//                                         getters over live state, sampled once per
//                                         frame by the engine
//   transition={type: tween, duration,     Policy: tween({ durationMs: s * 1000, ease })
//               ease}
//   transition={type: spring, stiffness,   Policy: spring({ stiffness, damping, mass,
//               damping, mass, velocity,      velocity, restDistance: restDelta,
//               restDelta, restSpeed}         restVelocity: restSpeed })
//   variants + animate="name"               the bag is resolved to a target; a string
//                                         selects one entry, so a variant stays data
//                                         the intent reads rather than a second prop
//   whileHover / whileTap                  GestureState: hover and press as state. The
//                                         intent reads the snapshot live, so a hover
//                                         re-segments a track with no React render
//   onAnimationStart / onAnimationComplete  a frame job reads the stage's settled flag
//                                         at the engine's commit beat
//   AnimatePresence + exit                 createPresenceList: a key stays listed until
//                                         its own stage reports settled; exit is a
//                                         third intent selected by a presence scope
//   useMotionValue / useTransform /        facades (GAPS.1): values with synchronous
//   useMotionTemplate                      listeners, not cells the engine samples
//   useReducedMotion                       re-exported from stage-hooks, not copied
//
// ===========================================================================
// Mapping: dnd-kit -> engine
// ===========================================================================
//
//   DndContext                one createDragSpace + one createDragController
//   collisionDetection        an engine Strategy, or one of the three strategy names
//                             the dnd package exports (pointerWithin needs a point)
//   modifiers                 the engine's Modifier chain, applied once per move
//   activation (our addition) the pointer tracker's ActivationOptions
//   onDragStart/Move/Over/End the controller's DragLifecycleEvent stream, mapped 1:1
//   useDraggable              space.registerDraggable + controller.attach; transform
//                             is the controller snapshot's delta for the active id
//   useDroppable              space.registerDroppable; isOver is snapshot.overId
//   useSortable               a row is both roles on one element; transform is the
//                             controller plan() offset, transition is the house tween
//                             as CSS because the host applies the transform itself
//   SortableContext           a passthrough (GAPS.19): the plan already covers every
//                             registered draggable
//   DragOverlay               a portalled element at rect + delta (GAPS.20)
//
// ===========================================================================
// GAPS: every one of these is a real difference from the reference surface
// ===========================================================================
//
//  0. FRAME. Without a frame prop the compat surface owns ONE loop (compatFrame),
//     because the engine's process loop is private to @ui-kit/motion's barrel and this
//     file may not reach it. A page that mixes compat components with native
//     <Stage>/useStage and passes no frame runs two requestAnimationFrame chains, so
//     the read-before-write guarantee stops being one guarantee. Pass the same frame
//     to both, or use one surface. This is the only gap that changes a correctness
//     invariant rather than a feature.
//
//  1. NO VALUE GRAPH. useMotionValue/useTransform/useMotionTemplate are facades: a
//     value and a listener set. set() notifies synchronously and nothing animates. The
//     design puts state first and tracks are outputs, so a MotionValue cannot drive a
//     track; pretending otherwise would be the glitch graph this project exists
//     without. useTrack (re-exported here) is the real per-frame escape hatch.
//
//  2. transition IS FIXED AT MOUNT. The engine resolves a policy once per track
//     (track.ts: resolved once, at registration) and useStage creates the stage once.
//     Changing transition later does not re-policy live tracks; remount (key=) to
//     change it.
//
//  3. TRANSITION FIELDS THAT DO NOT EXIST HERE: repeat, repeatType, repeatDelay,
//     delay, when, staggerChildren, delayChildren, times, elasticity,
//     bounceStiffness, bounceDamping. All throw. The engine's policy is one closed
//     form with no repeat and no delay (repeat is phase 2 of the design), and mapping
//     repeat: 2 to something that plays once is the lie this file refuses.
//
//  4. EASE NAMES are the engine's own closed forms, a four-number bezier or a
//     function. circIn/circOut/backIn/backOut/anticipate/spring are refused by name:
//     there is no exact closed form here and a near neighbour would change the curve
//     silently.
//
//  5. TARGETS ARE NUMBERS. x: "100%", color: "#fff", rotate: "45deg" throw. A track
//     is a numeric lane; the engine parses strings for keyframes, not for a live
//     intent, and a percentage needs a stride the stage does not have.
//
//  6. VARIANT-LEVEL transition AND DYNAMIC (function) VARIANTS throw. The engine
//     resolves one policy per stage; a per-variant policy is the resolver the design
//     deliberately does not have (gesture.ts refuses while* props for the same
//     reason).
//
//  7. VARIANT PROPAGATION IS NOT IMPLEMENTED. motion.ul animate="visible" does not
//     select "visible" on its descendants; pass the variant down. Undetectable at
//     runtime, hence documented.
//
//  8. initial IS ONE TARGET, NOT PER-KEY HISTORY. It fires on mount only; a later
//     animate change re-segments from continuity, never from a per-key from-value.
//
//  9. LAYOUT/DRAG/VIEWPORT PROPS ARE REFUSED at runtime: layout, layoutId,
//     layoutDependency, layoutScroll, drag, dragConstraints, dragElastic,
//     dragMomentum, dragListener, dragSnapToOrigin, dragControls, whileDrag,
//     whileFocus, whileInView, viewport, onViewportEnter, onViewportLeave,
//     onDragStart, onDrag, onDragEnd, custom, inherit, transformTemplate,
//     transitionEnd, onUpdate. A layout animation is the scene, and this file will
//     not pretend a translate is one.
//
// 10. ANIMATEPRESENCE: mode="popLayout" throws (the engine's keep/sync/wait are its
//     three ordering policies; popLayout is the absolute-positioning hack that the
//     engine's keep mode replaces). No initial={false} prop. onExitComplete takes no
//     arguments and fires when the last exiting child settles, because the engine
//     reports one settle per key.
//
// 11. AN UNKEYED CHILD IS KEYED BY POSITION, so swapping it for a different child is
//     not an exit. React requires keys for lists; one child is the case the fallback
//     exists for.
//
// 12. EXITING CHILDREN KEEP THE ELEMENT THE HOST LAST GAVE THEM: their props are frozen
//     for the exit, and a host that changes shared state mid-exit sees the frozen
//     props until it settles.
//
// 13. usePresence/useIsPresent ARE NOT EXPORTED: presence is reached through
//     AnimatePresence and the motion components, which is where the engine's presence
//     list attaches a key to a stage.
//
// 14. DND sensors THROWS when non-empty. The engine has exactly one input (one pointer
//     pipeline per document); pass activation={distance, delayMs, tolerance} instead of
//     a sensor class.
//
// 15. collisionDetection/modifiers MUST BE THE ENGINE'S OWN (@ui-kit/dnd), not
//     dnd-kit's: a foreign strategy would be called with a different argument shape
//     and answer nonsense. Three strategy names are accepted and resolved here;
//     pointerWithin is refused by name because the engine's is a factory that needs the
//     pointer, which the controller does not hand a strategy.
//
// 16. listeners AND attributes ARE EMPTY BY DESIGN. The controller installs its own
//     pointerdown listener inside setNodeRef, so spreading listeners is a correct
//     no-op; attributes is empty because the controller has no keyboard path, and
//     role="button" plus aria-roledescription="draggable" would advertise a keyboard
//     drag that does not exist. Announcing a control that cannot be operated is the
//     lie this file refuses.
//
// 17. useSortable().transform IS null FOR THE ACTIVE ROW: the plan never contains the
//     active item (it follows the pointer; a plan entry would make two writers own one
//     transform). Use useDraggable().transform on the same id, or DragOverlay.
//
// 18. useSortable().transition IS CSS, NOT THE ENGINE. The host applies the plan, so
//     the smoothing is a CSS transition on the house tween; a host that wants the
//     engine's spring applies the plan through a stage (core's sortable-engine.ts is
//     the worked example). Nothing here animates per frame.
//
// 19. SortableContext IS A PASSTHROUGH. items and strategy are accepted (items is
//     validated as string[]) but not consulted: the controller plans every measured
//     draggable in its space, so several SortableContexts inside one DndContext are
//     planned as one list, and a dnd-kit sorting strategy has no seam here.
//
// 20. DragOverlay IS A PORTAL, NOT A CLONE. The host supplies the children (dnd-kit
//     requires the same), and dropAnimation accepts only null: a drop animation is a
//     settle that needs a stage, and this component owns none. The overlay disappears
//     on release, not after an animation.
//
// 21. DNDCONTEXT READS ITS OPTIONS WHEN THE CONTROLLER IS CREATED (collision,
//     modifiers, activation, frame): changing them later needs a remount (key=). Hooks
//     re-render on every controller event, i.e. once per move: that is what dnd-kit
//     does too, and it is the one place this surface is not render-free.
//
// 22. EVENT SHAPE: {active: {id, data}, over: {id, data} | null, delta}. dnd-kit's
//     activatorEvent, collisions, rect/transform payloads and DragEvent aliases are
//     not reproduced.
//
// 23. RECT SHAPE: the engine's Rect is {x, y, width, height}; dnd-kit's is
//     {width, height, top, left}. useDroppable().rect reads the space's cached table
//     (invalidated by the runtime cache on scroll and resize) through a getter, so it
//     is a cached read when the host reads it during render: still a read outside the
//     frame's read beat, which the engine otherwise never does.
//
// 24. KEYBOARD DRAGGING, announcements, autoscroll and multiple sensors are not wired
//     here: the controller is pointer-only, and the announcer belongs to a component
//     that owns a live region.
//
// 25. THE DRAG SETTLES AS SOON AS IT ENDS. The engine's controller stays in its settling
//     phase until the host says its drop animation finished (controller.settle()). This
//     bridge owns no drop animation, so it calls settle() right after onDragEnd: the
//     hooks clear isDragging and the transform on the same event instead of freezing the
//     last delta. A host that wants a drop animation has to own the stage that animates
//     it, which is exactly the code this file will not write for it.
//
//
// @stable — follows semver.
import {
  Children,
  Fragment,
  createContext,
  createElement,
  isValidElement,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type {
  ComponentPropsWithRef,
  CSSProperties,
  Key,
  ReactElement,
  ReactNode,
  Ref,
} from "react";
import { createPortal } from "react-dom";
import { createFrameLoop } from "@ui-kit/runtime";
import type { ActivationOptions, FrameLoop, Rect } from "@ui-kit/runtime";
import { DEFAULT_TWEEN_MS, createGestureState, createPresenceList } from "@ui-kit/motion";
import type {
  Ease,
  EaseName,
  GestureSnapshot,
  GestureState,
  Policy,
  PresenceEntryPhase,
  PresenceList,
  PresenceMode,
  Stage,
  StageIntent,
} from "@ui-kit/motion";
import {
  closestCenter,
  closestCorners,
  createDragController,
  createDragSpace,
  rectIntersection,
} from "@ui-kit/dnd";
import type {
  DragController,
  DragLifecycleEvent,
  DragSnapshot,
  DragSpace,
  DraggableNode,
  Modifier,
  Plan,
  PlanEntry,
  Strategy,
} from "@ui-kit/dnd";
import { mergeRefs } from "./primitive";
import { useStage } from "./stage-hooks";
import type { StageEngineOptions } from "./stage-hooks";
import type { StageTag } from "./stage";
import { useIsClient, useIsomorphicLayoutEffect } from "./use-component";

// The reference's answer to "what is the user's motion preference", re-exported rather
// than reimplemented: two matchMedia listeners would be two answers. useTrack is
// re-exported beside it because it is the honest escape hatch GAPS.1 points at.
export { useReducedMotion, useTrack } from "./stage-hooks";
export type { StageTag } from "./stage";

const NOOP = (): void => { };

function refuse(message: string): never {
  throw new TypeError("motion compat: " + message);
}

// ---------------------------------------------------------------------------
// The compat frame
// ---------------------------------------------------------------------------

/**
 * One loop for the whole compat surface, created on first use.
 *
 * The engine's own process loop is not exported from @ui-kit/motion (it is private to
 * live/frame.ts), so a component cannot fall back to it. One owned loop is still better
 * than one per component: it is the same "one frame per document" shape, just a second
 * document-wide chain when the app also uses native stages without a frame (GAPS.0).
 * Lazily, so importing this module on a server builds no loop.
 */
let ownedFrame: FrameLoop | null = null;

function compatFrame(frame: FrameLoop | undefined): FrameLoop {
  if (frame !== undefined) return frame;
  ownedFrame ??= createFrameLoop();
  return ownedFrame;
}

// ---------------------------------------------------------------------------
// Targets, variants and transitions
// ---------------------------------------------------------------------------

/** A framer-motion target: property name to value. Strings are admitted so they reach the loud refusal in resolveTarget. */
export type MotionTarget = Readonly<Record<string, number | string>>;

/** A resolved target: the engine's own intent shape, numbers only. */
export type MotionResolvedTarget = Readonly<Record<string, number>>;

/** A named bag of intents: the framer-motion variants prop. */
export type MotionVariants = Readonly<Record<string, MotionTarget>>;

/**
 * A transition, as far as this bridge maps it.
 *
 * The known fields are typed; the runtime check walks Object.keys, because a JavaScript
 * host (or a spread object) can carry repeat past the compiler, and a silently ignored
 * repeat is the class of lie this file refuses.
 */
export interface MotionTransition {
  readonly type?: "spring" | "tween";
  /** Seconds, the reference's unit. */
  readonly duration?: number;
  /** The engine's named closed forms, a bezier tuple, or an easing function. */
  readonly ease?: Ease | string;
  readonly stiffness?: number;
  readonly damping?: number;
  readonly mass?: number;
  /** Initial velocity, units per second. */
  readonly velocity?: number;
  /** The reference's name for the engine's restDistance. */
  readonly restDelta?: number;
  /** The reference's name for the engine's restVelocity. */
  readonly restSpeed?: number;
}

/** The transition keys a tween policy can carry. */
const TWEEN_KEYS: ReadonlySet<string> = new Set(["type", "duration", "ease"]);

/** The transition keys a spring policy can carry. */
const SPRING_KEYS: ReadonlySet<string> = new Set([
  "type",
  "stiffness",
  "damping",
  "mass",
  "velocity",
  "restDelta",
  "restSpeed",
]);

/**
 * The easings this engine has a closed form for.
 *
 * Deliberately the engine's list, not the reference's: circOut and backOut have no exact
 * counterpart here, and a near neighbour would change the curve without saying so
 * (GAPS.4).
 */
const EASE_NAMES: ReadonlySet<EaseName> = new Set<EaseName>([
  "linear",
  "easeIn",
  "easeOut",
  "easeInOut",
  "easeOutCubic",
  "easeInOutCubic",
  "easeOutQuint",
  "easeOutExpo",
  "easeOutBack",
]);

/** The engine easing a transition's ease names, or undefined for the policy default. */
function resolveEase(ease: Ease | string | undefined): Ease | undefined {
  if (ease === undefined) return undefined;
  if (typeof ease === "string") {
    if (!EASE_NAMES.has(ease as EaseName)) {
      refuse(
        'transition.ease "' +
          ease +
          '" has no closed form in this engine; use one of ' +
          [...EASE_NAMES].join(", ") +
          " (GAPS.4)",
      );
    }
    return ease as EaseName;
  }
  if (typeof ease === "function") return ease;
  // A four-number array is a bezier; anything else (a keyframe easing list) is not a
  // tween's ease and would be read as a cubic-bezier with the wrong arity.
  if (Array.isArray(ease) && ease.length === 4 && ease.every((part) => typeof part === "number")) {
    return ease as unknown as readonly [number, number, number, number];
  }
  return refuse("transition.ease must be a named easing, a four-number bezier or a function");
}

/** Refuses every key of a transition that the chosen policy kind cannot carry. */
function assertTransitionKeys(
  transition: MotionTransition,
  allowed: ReadonlySet<string>,
  kind: string,
): void {
  for (const key of Object.keys(transition)) {
    if (allowed.has(key)) continue;
    refuse(
      "transition." +
        key +
        " is not expressible on a " +
        kind +
        " here: the engine policy is one closed form with no " +
        key +
        " (GAPS.3)",
    );
  }
}

/**
 * A transition as an engine policy, or undefined to inherit the stage's role default.
 *
 * The kind is chosen the reference's way only where the answer is unambiguous: an
 * explicit type wins; a duration alone means a tween; spring fields without a duration
 * mean a spring; a bag with neither means "inherit". A bag that mixes the two is
 * refused through the key check rather than half-applied.
 */
function policyFromTransition(transition: MotionTransition | undefined): Policy | undefined {
  if (transition === undefined) return undefined;
  const duration = transition.duration;
  const springField =
    transition.stiffness !== undefined ||
    transition.damping !== undefined ||
    transition.mass !== undefined ||
    transition.velocity !== undefined ||
    transition.restDelta !== undefined ||
    transition.restSpeed !== undefined;
  const kind =
    transition.type ?? (duration !== undefined ? "tween" : springField ? "spring" : undefined);

  if (kind === "tween") {
    assertTransitionKeys(transition, TWEEN_KEYS, "tween");
    if (duration !== undefined && (!Number.isFinite(duration) || duration < 0)) {
      refuse("transition.duration must be a finite, non-negative number of seconds");
    }
    const ease = resolveEase(transition.ease);
    return {
      type: "tween",
      // Seconds in, milliseconds out: the engine's unit is the one a frame carries.
      ...(duration === undefined ? {} : { durationMs: duration * 1000 }),
      ...(ease === undefined ? {} : { ease }),
    };
  }

  if (kind === "spring") {
    assertTransitionKeys(transition, SPRING_KEYS, "spring");
    return {
      type: "spring",
      ...(transition.stiffness === undefined ? {} : { stiffness: transition.stiffness }),
      ...(transition.damping === undefined ? {} : { damping: transition.damping }),
      ...(transition.mass === undefined ? {} : { mass: transition.mass }),
      ...(transition.velocity === undefined ? {} : { velocity: transition.velocity }),
      ...(transition.restDelta === undefined ? {} : { restDistance: transition.restDelta }),
      ...(transition.restSpeed === undefined ? {} : { restVelocity: transition.restSpeed }),
    };
  }

  // No kind and no field that names one: every key is unsupported, and the tween check
  // reports them with the gap name.
  assertTransitionKeys(transition, TWEEN_KEYS, "transition without a type or duration");
  return undefined;
}

/** A target as numbers, refusing every value a track cannot carry. */
function resolveTargetMap(
  value: Readonly<Record<string, unknown>>,
  variantName: string | undefined,
): MotionResolvedTarget {
  const resolved: Record<string, number> = {};
  for (const [property, entry] of Object.entries(value)) {
    if (typeof entry !== "number") {
      const where = variantName === undefined ? "the target" : 'variant "' + variantName + '"';
      // A nested transition is the common case and gets its own sentence: it is the one
      // variant field a host is most likely to write and least likely to expect refused.
      const because =
        entry !== null && typeof entry === "object"
          ? "a per-variant transition or a dynamic variant is not expressible (GAPS.6)"
          : "a track is a numeric lane (GAPS.5)";
      refuse(where + " names " + property + " as " + JSON.stringify(entry) + "; " + because);
    }
    if (!Number.isFinite(entry)) refuse("the target names " + property + " as a non-finite number");
    resolved[property] = entry;
  }
  return resolved;
}

/** A variant bag, validated once per render: a function (a dynamic variant) is refused. */
function resolveVariants(variants: MotionVariants | undefined): MotionVariants | undefined {
  if (variants === undefined) return undefined;
  for (const [name, target] of Object.entries(variants)) {
    if (target === null || typeof target !== "object" || Array.isArray(target)) {
      refuse(
        'variant "' +
          name +
          '" is not a target object; a dynamic variant (a function of custom) is not expressible (GAPS.6)',
      );
    }
  }
  return variants;
}

/**
 * One reference-shaped target as the engine's numeric intent.
 *
 * A string names a variant; an object is the target; false and undefined mean "no
 * statement". An unknown variant name is refused: a typo'd name silently doing nothing is
 * exactly the failure mode this bridge exists to remove.
 */
function resolveTarget(
  value: MotionTarget | string | false | undefined,
  variants: MotionVariants | undefined,
  label: string,
): MotionResolvedTarget | undefined {
  if (value === undefined || value === false) return undefined;
  if (Array.isArray(value)) {
    refuse(label + " as an array of variants is not expressible; pass one target or one name (GAPS.8)");
  }
  if (typeof value === "string") {
    const variant = variants?.[value];
    if (variant === undefined) {
      refuse(
        label +
          ' names variant "' +
          value +
          '" but the variants bag does not define it' +
          (variants === undefined ? " (the variants prop is missing)" : ""),
      );
    }
    return resolveTargetMap(variant, value);
  }
  return resolveTargetMap(value, undefined);
}

/**
 * The neutral value of a channel a host names only inside a state variant.
 *
 * A whileHover={{ scale: 1.05 }} with no animate statement for scale must rest at 1, not
 * at 0: an element scaled to zero is invisible, and the engine would happily write it.
 * Rejected alternative: leaving the key out of the intent entirely, which makes the
 * hover statement dead - the second way this could lie.
 */
const ONE_BY_DEFAULT: ReadonlySet<string> = new Set(["scale", "scaleX", "scaleY", "opacity"]);

function neutralValue(property: string): number {
  return ONE_BY_DEFAULT.has(property) ? 1 : 0;
}
// ---------------------------------------------------------------------------
// motion.*: one engine stage, one intent with live getters
// ---------------------------------------------------------------------------

/** The props every motion component shares. */
export interface MotionSharedProps {
  /** Where the element starts on mount. false means "start at animate". */
  readonly initial?: MotionTarget | string | false;
  readonly animate?: MotionTarget | string;
  /** The target while AnimatePresence lists this key as exiting. */
  readonly exit?: MotionTarget | string;
  readonly variants?: MotionVariants;
  readonly transition?: MotionTransition;
  readonly whileHover?: MotionTarget | string;
  readonly whileTap?: MotionTarget | string;
  /** Called on the first frame of a target change, before the value moves. */
  readonly onAnimationStart?: (target: MotionResolvedTarget) => void;
  /** Called on the frame the last track settles, with the target it settled on. */
  readonly onAnimationComplete?: (target: MotionResolvedTarget) => void;
  /** The loop to run this element on. See GAPS.0. */
  readonly frame?: FrameLoop;
  readonly reducedMotion?: () => boolean;
  readonly style?: CSSProperties;
  readonly children?: ReactNode;
}

/** A motion component's props: the element's own props plus the motion surface. */
export type MotionProps<Tag extends StageTag = "div"> = Omit<
  ComponentPropsWithRef<Tag>,
  "style" | "children" | "ref"
> &
  MotionSharedProps & {
    readonly ref?: ComponentPropsWithRef<Tag>["ref"] | undefined;
  };

/**
 * The framer-motion-only props this bridge refuses outright.
 *
 * They are checked at runtime because the type is the compiler's business and the DOM
 * is not: a host's layout prop would otherwise reach the element as an attribute and
 * animate nothing, which is a rendering bug with a silent cause (GAPS.9).
 */
const UNSUPPORTED_MOTION_PROPS: readonly string[] = [
  "layout",
  "layoutId",
  "layoutDependency",
  "layoutScroll",
  "drag",
  "dragConstraints",
  "dragElastic",
  "dragMomentum",
  "dragListener",
  "dragSnapToOrigin",
  "dragControls",
  "whileDrag",
  "whileFocus",
  "whileInView",
  "viewport",
  "onViewportEnter",
  "onViewportLeave",
  "onDragStart",
  "onDrag",
  "onDragEnd",
  "custom",
  "inherit",
  "transformTemplate",
  "transitionEnd",
  "onUpdate",
];

/** The presence scope a motion component sits in, when AnimatePresence is its parent. */
interface PresenceScope {
  readonly presence: PresenceList<Key>;
  readonly key: Key;
  readonly phase: PresenceEntryPhase;
}

/**
 * The presence scope's context: one context for the tree, not one per child.
 *
 * Null means "not inside AnimatePresence", which is a normal state (a motion element the
 * host renders on its own), so the default is not an error.
 */
const MotionPresenceContext = createContext<PresenceScope | null>(null);

/** The presence scope this component sits in, if any. */
function useContextMotionPresence(): PresenceScope | null {
  return useContext(MotionPresenceContext);
}

/** The live state an intent getter reads, refreshed on every render. */
interface MotionLive {
  rest: MotionResolvedTarget;
  start: MotionResolvedTarget | undefined;
  leave: MotionResolvedTarget | undefined;
  hover: MotionResolvedTarget | undefined;
  tap: MotionResolvedTarget | undefined;
  readonly gesture: GestureState;
  keys: readonly string[];
  phase: PresenceEntryPhase | "detached";
  entered: boolean;
  /** What the last commit believed the target was, so a change can be detected. */
  previous: MotionResolvedTarget;
}

/** The value a key should have right now: state first, then rest, then the channel's neutral. */
function valueFor(live: MotionLive, property: string): number {
  const gesture: GestureSnapshot = live.gesture.state;
  if (live.phase === "exiting" && live.leave !== undefined) {
    const leaving = live.leave[property];
    if (leaving !== undefined) return leaving;
  }
  if (gesture.pressed && live.tap !== undefined) {
    const pressed = live.tap[property];
    if (pressed !== undefined) return pressed;
  }
  if (gesture.hovered && live.hover !== undefined) {
    const hovered = live.hover[property];
    if (hovered !== undefined) return hovered;
  }
  if (!live.entered && live.start !== undefined) {
    const starting = live.start[property];
    if (starting !== undefined) return starting;
  }
  const resting = live.rest[property];
  if (resting !== undefined) return resting;
  return neutralValue(property);
}

/** The whole effective target, for the callbacks' argument. */
function effectiveTarget(live: MotionLive): MotionResolvedTarget {
  const target: Record<string, number> = {};
  for (const property of live.keys) target[property] = valueFor(live, property);
  return target;
}

/** Whether two targets say the same thing. */
function sameTarget(a: MotionResolvedTarget, b: MotionResolvedTarget): boolean {
  const aNames = Object.keys(a);
  if (aNames.length !== Object.keys(b).length) return false;
  for (const name of aNames) if (a[name] !== b[name]) return false;
  return true;
}

/** The union of the keys every target names, in the order they first appear. */
function targetKeys(targets: readonly (MotionResolvedTarget | undefined)[]): readonly string[] {
  const seen = new Set<string>();
  for (const target of targets) {
    if (target === undefined) continue;
    for (const name of Object.keys(target)) seen.add(name);
  }
  return [...seen];
}

/**
 * The intent, as an object whose properties are getters over live state.
 *
 * This is the decision that makes the whole file work without React state: the engine
 * samples an intent as a function, so the values can come from mutable refs. The keys are
 * frozen at commit (a key that appears needs a track registered on a commit), and every
 * value is read live at sample time. Rejected alternative: an intent object rebuilt from
 * useState on every gesture change, which re-renders the host's component for a hover the
 * engine already reads.
 */
function createIntent(live: MotionLive): StageIntent {
  const map: Record<string, number> = {};
  for (const property of live.keys) {
    Object.defineProperty(map, property, {
      enumerable: true,
      configurable: false,
      get: () => valueFor(live, property),
    });
  }
  return map;
}

/** What one motion element passes back to its tag's factory. */
interface MotionRender<Tag extends StageTag> {
  readonly domProps: Omit<ComponentPropsWithRef<Tag>, "style" | "children" | "ref">;
  readonly ref: Ref<Element>;
  readonly style: CSSProperties | undefined;
  readonly children: ReactNode;
}

/** A pending start/complete pair: the target a change is travelling to. */
interface PendingAnimation {
  readonly target: MotionResolvedTarget;
  started: boolean;
}

/**
 * The engine half of every motion component: one stage, one intent, one gesture state,
 * and one frame job that turns the stage's settle into the two callbacks.
 *
 * It does not render the element, so each tag's factory calls createElement with a
 * concrete Tag and keeps that element's own prop types - the pattern stage.tsx uses.
 */
function useCompatMotion<Tag extends StageTag>(
  tag: Tag,
  props: MotionProps<Tag>,
): MotionRender<Tag> {
  // Refuse the props that would silently do nothing, before any of them can reach the
  // DOM as an attribute.
  const record = props as unknown as Readonly<Record<string, unknown>>;
  for (const name of UNSUPPORTED_MOTION_PROPS) {
    if (record[name] !== undefined) {
      refuse(
        "prop " +
          name +
          " is not implemented by this bridge; the engine's layout animation is the scene and its drag is the dnd surface (GAPS.9)",
      );
    }
  }

  const {
    initial,
    animate,
    exit,
    variants,
    transition,
    whileHover,
    whileTap,
    onAnimationStart,
    onAnimationComplete,
    frame,
    reducedMotion,
    style,
    children,
    ref: hostRef,
    ...domProps
  } = props;

  const presence = useContextMotionPresence();
  const loop = compatFrame(frame);
  const isClient = useIsClient();

  const resolvedVariants = resolveVariants(variants);
  const rest = resolveTarget(animate, resolvedVariants, "animate") ?? {};
  const start = resolveTarget(initial, resolvedVariants, "initial");
  const leave = resolveTarget(exit, resolvedVariants, "exit");
  const hover = resolveTarget(whileHover, resolvedVariants, "whileHover");
  const tap = resolveTarget(whileTap, resolvedVariants, "whileTap");
  const keys = targetKeys([rest, start, leave, hover, tap]);

  // One gesture state per element, created lazily: createGestureState installs nothing
  // until attach(), so a server render costs nothing.
  const gestureRef = useRef<GestureState | null>(null);
  const created = gestureRef.current;
  const gesture = created ?? (gestureRef.current = createGestureState());

  const liveRef = useRef<MotionLive | null>(null);
  const live: MotionLive = liveRef.current ?? {
    rest,
    start,
    leave,
    hover,
    tap,
    gesture,
    keys,
    phase: "detached",
    entered: false,
    previous: start ?? rest,
  };
  // Refreshed every render: the getters read the newest props without re-registering a
  // track, exactly as stage-hooks' bindTrack does with its intent ref.
  liveRef.current = live;
  live.rest = rest;
  live.start = start;
  live.leave = leave;
  live.hover = hover;
  live.tap = tap;
  live.keys = keys;
  live.phase = presence === null ? "detached" : presence.phase;

  // The intent's identity has to change when the key set changes (a new track is
  // registered from the object's own keys at commit), and only then: a new object per
  // render would make useStage's present() cache miss for no reason.
  const keySignature = keys.join("|");
  const intent = useMemo(() => createIntent(live), [keySignature]);

  const policy = policyFromTransition(transition);
  const engineOptions: StageEngineOptions = {
    frame: loop,
    ...(policy === undefined ? {} : { policy }),
    ...(reducedMotion === undefined ? {} : { reducedMotion }),
    name: "compat:" + tag,
  };
  const handle = useStage(intent, engineOptions);

  // The stage exists only after useStage's layout effect, so the ref is filled there;
  // reading it during render would give undefined on the mount pass and make the
  // callbacks' job believe there is no engine.
  const stageRef = useRef<Stage | undefined>(undefined);
  const pendingRef = useRef<PendingAnimation | null>(null);
  const callbacksRef = useRef({ start: onAnimationStart, complete: onAnimationComplete });
  callbacksRef.current = { start: onAnimationStart, complete: onAnimationComplete };

  // The element the engine owns, plus the gesture state's attachment. Both are ref
  // callbacks, so a tag change (a different element) re-attaches instead of leaking.
  const gestureDetach = useRef<(() => void) | null>(null);
  const attachGesture = useCallback((node: Element | null): void => {
    gestureDetach.current?.();
    gestureDetach.current = null;
    if (node === null) return;
    gestureDetach.current = gesture.attach(node);
  }, [gesture]);
  const mergedRef = useMemo(
    () => mergeRefs<Element>(handle.ref, attachGesture, hostRef as Ref<Element> | undefined),
    [handle.ref, attachGesture, hostRef],
  );

  // A gesture change re-segments a track and owes the loop one frame. No React render:
  // the intent getters already read the new snapshot, and request() is the engine's own
  // "something an intent reads changed". The gesture state is not disposed here: the
  // ref callback's detach removes its element listeners, and disposing from an effect
  // cleanup would kill it for good under StrictMode's double mount.
  useIsomorphicLayoutEffect(() => {
    const stop = gesture.onChange(() => {
      const stage = stageRef.current;
      const current = liveRef.current;
      if (stage === undefined || current === null) return;
      pendingRef.current = { target: effectiveTarget(current), started: false };
      stage.request();
    });
    return stop;
  }, [gesture]);

  // Every commit: take the stage, flip the initial latch, notice a changed target, and
  // keep the presence machine pointed at this child's stage. No dependency list on
  // purpose: a key that appeared needs its track, and the loop needs one request per
  // host change (registering a job is not standing demand).
  useIsomorphicLayoutEffect(() => {
    stageRef.current = handle.stage;
    const current = liveRef.current;
    const stage = stageRef.current;
    if (current === null || stage === undefined) return;

    // AnimatePresence needs this child's stage before it can decide when the exit is
    // over; attaching on every commit is a Map.set, and it survives a stage being swapped
    // (a tag change) without a detach API the presence machine does not have.
    if (presence !== null) presence.presence.attach(presence.key, stage);

    if (!current.entered) {
      // The whole initial story: the tracks were registered at the values the intent
      // named while !entered, so flipping the latch and asking for a frame is what makes
      // the first segment travel initial -> animate instead of teleporting.
      current.entered = true;
      stage.request();
    }
    const target = effectiveTarget(current);
    if (!sameTarget(current.previous, target)) {
      current.previous = target;
      pendingRef.current = { target, started: false };
    }
  });

  // The callbacks' observer: one job, registered once per element. It reads nothing but
  // settled, at the engine's commit beat - after every stage sampled, the same slot
  // presence uses, for the same reason.
  useIsomorphicLayoutEffect(() => {
    const stop = loop.job({
      kind: "compute",
      beat: "commit",
      name: "compat:callbacks:" + tag,
      run: (): void => {
        const pending = pendingRef.current;
        if (pending === null) return;
        const stage = stageRef.current;
        if (stage === undefined) return;
        if (!pending.started) {
          if (stage.settled) {
            // A change that needs no travel (the value is already there) completes
            // without a start: there was never an animation to start.
            pendingRef.current = null;
            callbacksRef.current.complete?.(pending.target);
            return;
          }
          pending.started = true;
          callbacksRef.current.start?.(pending.target);
          return;
        }
        if (!stage.settled) return;
        pendingRef.current = null;
        callbacksRef.current.complete?.(pending.target);
      },
    });
    return stop;
  }, [loop, tag]);

  // The stage-hooks rule, kept here because AnimatePresence needs the stage handle that
  // <Stage> does not expose: on the client the engine owns the properties the intent
  // names, so present() is left out of the style; on a server there is no engine and the
  // intent IS the markup.
  const mergedStyle: CSSProperties | undefined = isClient ? style : { ...style, ...handle.present };

  return {
    domProps: domProps as Omit<ComponentPropsWithRef<Tag>, "style" | "children" | "ref">,
    ref: mergedRef,
    style: mergedStyle,
    children,
  };
}

/** A component for one tag. One per tag the bridge publishes, not one per HTML element. */
export type MotionComponent<Tag extends StageTag> = (props: MotionProps<Tag>) => ReactElement;

function makeMotion<Tag extends StageTag>(tag: Tag): MotionComponent<Tag> {
  const Component = (props: MotionProps<Tag>): ReactElement => {
    const render = useCompatMotion(tag, props);
    return createElement(tag, {
      ...render.domProps,
      ref: render.ref,
      style: render.style,
      children: render.children,
    });
  };
  Component.displayName = "motion." + tag;
  return Component;
}

/**
 * The motion namespace: six tags, each one stage.
 *
 * Six rather than sixty: a tag is the one thing a host can write itself, and every extra
 * proxy multiplies the surface that must stay in step with the engine (stage.tsx makes
 * the same argument for <Stage as>). The six are the tags a compat host's entrances and
 * exits actually use; anything else is a <Stage as="tag"> away.
 */
export const motion: {
  readonly div: MotionComponent<"div">;
  readonly span: MotionComponent<"span">;
  readonly li: MotionComponent<"li">;
  readonly ul: MotionComponent<"ul">;
  readonly button: MotionComponent<"button">;
  readonly section: MotionComponent<"section">;
} = {
  div: makeMotion("div"),
  span: makeMotion("span"),
  li: makeMotion("li"),
  ul: makeMotion("ul"),
  button: makeMotion("button"),
  section: makeMotion("section"),
};
// ---------------------------------------------------------------------------
// Presence: AnimatePresence over createPresenceList
// ---------------------------------------------------------------------------

/** What AnimatePresence accepts. */
export interface AnimatePresenceProps {
  readonly children?: ReactNode;
  /** The engine's three ordering policies. popLayout is refused (GAPS.10). */
  readonly mode?: PresenceMode | "popLayout";
  /** Fires with no argument when the last exiting child has settled (GAPS.10). */
  readonly onExitComplete?: () => void;
  /** The loop the presence machine observes settles on. See GAPS.0. */
  readonly frame?: FrameLoop;
}

/** One child found in the host's children: its key, and the element to render while it exits. */
interface KeyedChild {
  readonly key: Key;
  readonly element: ReactElement;
}

/**
 * The host's children as keyed slots.
 *
 * Keys are required (the machine keeps an exiting child mounted by key); an unkeyed child
 * falls back to its position, which is the only stable name React itself has for it. A
 * non-element child is refused: a string has no key and no stage, so "kept mounted while
 * it exits" has no meaning for it.
 */
function keyedChildren(children: ReactNode): readonly KeyedChild[] {
  const found: KeyedChild[] = [];
  let position = 0;
  Children.forEach(children, (child) => {
    const at = position;
    position += 1;
    if (child === null || child === undefined || typeof child === "boolean") return;
    if (!isValidElement(child)) {
      refuse(
        "AnimatePresence children must be elements: a " +
          typeof child +
          " child has no key and no stage (GAPS.11)",
      );
    }
    found.push({ key: child.key ?? "@position:" + at, element: child });
  });
  return found;
}

/**
 * Keeps exiting children mounted until their own stage says the exit is over.
 *
 * The machine is the engine's presence list: membership is the diff of the host's keys,
 * and removal waits for the child's stage to settle, never for a timer (presence.ts).
 * This component owns what the machine cannot: the last rendered element for a key the
 * host has already removed, because a child that is exiting is no longer in the children
 * prop and still has to be rendered.
 */
export function AnimatePresence(props: AnimatePresenceProps): ReactNode {
  const { children, mode, onExitComplete, frame } = props;
  if (mode === "popLayout") {
    refuse(
      'AnimatePresence mode="popLayout" has no counterpart: the engine\'s keep mode is what replaces it (GAPS.10)',
    );
  }
  const loop = compatFrame(frame);
  const listRef = useRef<PresenceList<Key> | null>(null);
  if (listRef.current === null) {
    // Created once. mode is read here and belongs to the machine: the three policies are
    // built at creation (MODES in presence.ts), so changing the prop later would be a
    // different machine - remount to change it.
    listRef.current = createPresenceList<Key>({
      frame: loop,
      mode: mode ?? "sync",
      name: "compat:AnimatePresence",
    });
  }
  const list = listRef.current;
  const [, forceRender] = useState(0);
  const rendered = useRef(new Map<Key, ReactElement>());
  const exitComplete = useRef(onExitComplete);
  exitComplete.current = onExitComplete;

  const items = keyedChildren(children);
  for (const item of items) rendered.current.set(item.key, item.element);

  // sync() during render is the machine's own instruction ("call it on every render"):
  // it is what turns an appearance into a membership and a disappearance into an exit,
  // and its only side effect is a frame request. An effect would render one empty commit
  // and make every first appearance land a frame late.
  list.sync(items.map((item) => item.key));

  useIsomorphicLayoutEffect(() => {
    const stop = list.onSettled((key) => {
      // The machine has already dropped the key; forget the element so a key that comes
      // back starts from the host's newest element rather than the exiting copy.
      rendered.current.delete(key);
      forceRender((count) => count + 1);
      // The reference fires one callback for the whole group; the engine reports one
      // settle per key, so "the group is over" is read from the machine's own entries.
      if (!list.entries.some((entry) => entry.phase === "exiting")) exitComplete.current?.();
    });
    return stop;
  }, [list]);

  // Disposal is deferred one microtask, the adapter's StrictMode rule: StrictMode's
  // cleanup is followed by the same component's setup, which re-arms mounted before the
  // microtask runs, and a real unmount has nothing to cancel it.
  const mounted = useRef(false);
  useIsomorphicLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      queueMicrotask(() => {
        if (mounted.current) return;
        list.dispose();
      });
    };
  }, [list]);

  const renderedEntries: ReactElement[] = [];
  for (const entry of list.entries) {
    const element = rendered.current.get(entry.key);
    // Unreachable in practice: an entry exists only for a key a commit stored. Skipped
    // rather than thrown because a render that cannot name an element must not crash.
    if (element === undefined) continue;
    renderedEntries.push(
      createElement(
        MotionPresenceContext.Provider,
        { key: entry.key, value: { presence: list, key: entry.key, phase: entry.phase } },
        element,
      ),
    );
  }
  // A fragment, so no wrapper element is added to the host's layout: AnimatePresence is a
  // scope over children, never a box around them.
  return createElement(Fragment, null, renderedEntries);
}

// ---------------------------------------------------------------------------
// useMotionValue / useTransform / useMotionTemplate: facades, not cells
// ---------------------------------------------------------------------------

/**
 * The facade a host's imperative code reads.
 *
 * Deliberately not a MotionValue: the engine has no value graph (GAPS.1). A facade is a
 * value and a listener set; set() notifies synchronously and nothing animates. on() takes
 * the listener rather than an event name, because there is exactly one event.
 */
export interface MotionValueFacade<T> {
  get(): T;
  set(value: T): void;
  on(change: (value: T) => void): () => void;
  /** Kept for source compatibility: a facade has no continuity, so it lands immediately. */
  jump(value: T): void;
}

interface FacadeStore<T> {
  value: T;
  readonly listeners: Set<(value: T) => void>;
}

function createFacade<T>(initial: T): MotionValueFacade<T> {
  const store: FacadeStore<T> = { value: initial, listeners: new Set() };
  const read = (): T => store.value;
  const write = (value: T): void => {
    if (Object.is(store.value, value)) return;
    store.value = value;
    // A copy, so a listener that subscribes or unsubscribes during the dispatch cannot
    // change who hears about the change it is being told about (gesture.ts's rule).
    for (const listener of [...store.listeners]) listener(value);
  };
  return {
    get: read,
    set: write,
    on(change) {
      store.listeners.add(change);
      return () => {
        store.listeners.delete(change);
      };
    },
    jump: write,
  };
}

/** Stable identity for a facade across renders, so effects that depend on it do not re-run. */
function useFacade<T>(initial: T): MotionValueFacade<T> {
  const ref = useRef<MotionValueFacade<T> | null>(null);
  ref.current ??= createFacade(initial);
  return ref.current;
}

/**
 * A host's imperative value, as a facade.
 *
 * Honest limit: this is not a track. Nothing the engine animates writes it, and nothing
 * it holds animates; a host that wants an engine value reads one with useTrack.
 */
export function useMotionValue(initial: number): MotionValueFacade<number> {
  return useFacade(initial);
}

/**
 * A value derived from a facade.
 *
 * The derivation runs when the source notifies, not once per frame: there is no frame
 * graph to attach to (GAPS.1), and a per-frame recompute would be a subscription the
 * engine does not offer. The transform may be inline: it is read through a ref.
 */
export function useTransform(
  source: MotionValueFacade<number>,
  transform: (value: number) => number,
): MotionValueFacade<number> {
  const transformRef = useRef(transform);
  transformRef.current = transform;
  const derived = useFacade(transform(source.get()));
  const last = useRef(source.get());
  useIsomorphicLayoutEffect(() => {
    return source.on((value) => {
      if (Object.is(last.current, value)) return;
      last.current = value;
      derived.set(transformRef.current(value));
    });
  }, [source, derived]);
  return derived;
}

/**
 * A template string over facades.
 *
 * The tagged-template shape is kept, including the static chunks: the result is a facade
 * of strings for the same reason useTransform is a facade of numbers. The subscription is
 * re-made when the facade list's identity changes, which is the caller's render
 * behaviour; subscribing is a Set add, so the cost is the effect, not a frame.
 */
export function useMotionTemplate(
  strings: TemplateStringsArray,
  ...values: readonly MotionValueFacade<number | string>[]
): MotionValueFacade<string> {
  const render = (): string => {
    let text = strings[0] ?? "";
    for (let index = 0; index < values.length; index += 1) {
      const value = values[index];
      text += (value === undefined ? "" : String(value.get())) + (strings[index + 1] ?? "");
    }
    return text;
  };
  const template = useFacade(render());
  const read = useRef(render);
  read.current = render;
  useIsomorphicLayoutEffect(() => {
    const stops = values.map((value) =>
      value.on(() => {
        template.set(read.current());
      }),
    );
    return () => {
      for (const stop of stops) stop();
    };
  }, [template, values]);
  return template;
}

// ---------------------------------------------------------------------------
// dnd: DndContext, useDraggable, useDroppable, useSortable, DragOverlay
// ---------------------------------------------------------------------------

/** The collision strategies a dnd-kit host can name instead of importing one. */
export type CollisionName = "closestCenter" | "closestCorners" | "rectIntersection" | "pointerWithin";

/** The pair one DndContext owns: one space, one controller (dnd/live/controller.ts). */
interface DragEngine {
  readonly space: DragSpace;
  readonly controller: DragController;
}

interface DragContextValue {
  readonly engine: DragEngine | null;
}

/**
 * The drag context. Null means "no provider": a hook outside a DndContext has nothing to
 * register with, and the null default is what lets that be an error rather than a silently
 * dead drag. Inside a provider the value is an object whose engine is null for the first
 * render only (the layout effect builds it).
 */
const DragContext = createContext<DragContextValue | null>(null);

/** dnd-kit's event, reduced to what the engine's snapshot and registry can honestly say. */
export interface DndDragEvent {
  readonly active: { readonly id: string; readonly data: unknown };
  readonly over: { readonly id: string; readonly data: unknown } | null;
  readonly delta: { readonly x: number; readonly y: number };
}

/** What DndContext accepts. */
export interface DndContextProps {
  readonly children?: ReactNode;
  /** One of the engine's strategies, or one of the strategy names dnd-kit ships by that name. */
  readonly collisionDetection?: Strategy | CollisionName;
  /** The engine's modifier chain, applied once per move before collision. */
  readonly modifiers?: readonly Modifier[];
  /**
   * dnd-kit's sensor list. Refused when non-empty: the engine has one input, the pointer
   * tracker, and activation is its own prop (GAPS.14).
   */
  readonly sensors?: readonly unknown[];
  /** When a press becomes a drag: the runtime pointer tracker's options. */
  readonly activation?: ActivationOptions;
  readonly onDragStart?: (event: DndDragEvent) => void;
  readonly onDragMove?: (event: DndDragEvent) => void;
  readonly onDragOver?: (event: DndDragEvent) => void;
  readonly onDragEnd?: (event: DndDragEvent) => void;
  readonly onDragCancel?: (event: DndDragEvent) => void;
  /** The loop the drag measures and re-resolves over on. See GAPS.0. */
  readonly frame?: FrameLoop;
  /** A name for diagnostics only. */
  readonly id?: string;
}

/**
 * dnd-kit props this bridge refuses: each one is a mechanism the engine either has under
 * another name or deliberately does not have.
 */
const UNSUPPORTED_DND_PROPS: readonly string[] = [
  "measuring",
  "cancelDrop",
  "autoScroll",
  "accessibility",
  "modifier",
  "container",
];

/** The dnd-kit strategy name as the engine's strategy. */
function resolveCollision(collision: Strategy | CollisionName): Strategy {
  if (typeof collision === "function") return collision;
  switch (collision) {
    case "closestCenter":
      return closestCenter;
    case "closestCorners":
      return closestCorners;
    case "rectIntersection":
      return rectIntersection;
    case "pointerWithin":
      // The engine's pointerWithin is a factory (it needs the point the pointer is at),
      // and the controller hands a strategy a rect, not a point. A name that cannot be
      // resolved is refused here rather than called and answered wrongly.
      return refuse(
        "collisionDetection pointerWithin needs the pointer, which the controller does not pass to a strategy; import pointerWithin from @ui-kit/dnd and pass pointerWithin(point) as the function (GAPS.15)",
      );
    default:
      // Reachable from JavaScript, where the union is not enforced. A strategy that is not
      // on this list is a dnd-kit import, which would be called with the engine's argument
      // shape and answer nonsense (GAPS.15).
      return refuse(
        'collisionDetection "' +
          String(collision) +
          '" is not a strategy of this engine; pass one of closestCenter, closestCorners, rectIntersection, pointerWithin or the function itself (GAPS.15)',
      );
  }
}

/** The registered data of a draggable, read live from the registry's own node. */
function draggableData(space: DragSpace, id: string | undefined): unknown {
  if (id === undefined) return undefined;
  for (const node of space.draggables()) if (node.id === id) return node.data;
  return undefined;
}

/** The registered data of a droppable, read live from the registry's own node. */
function droppableData(space: DragSpace, id: string | undefined): unknown {
  if (id === undefined) return undefined;
  for (const node of space.droppables()) if (node.id === id) return node.data;
  return undefined;
}

/**
 * The dnd-kit context: one space and one controller for the tree below it.
 *
 * Both are created in a layout effect, not during render: createDragController registers a
 * frame job and a rect-cache subscription, and a render can be discarded (StrictMode, a
 * concurrent render), which would leak those. The cost is one render in which the context
 * holds no engine; the hooks below report their idle shapes for it - what dnd-kit's own
 * provider does too.
 */
export function DndContext(props: DndContextProps): ReactElement {
  const {
    children,
    collisionDetection,
    modifiers,
    sensors,
    activation,
    onDragStart,
    onDragMove,
    onDragOver,
    onDragEnd,
    onDragCancel,
    frame,
    id,
  } = props;
  if (sensors !== undefined && sensors.length > 0) {
    refuse(
      "sensors is not expressible: this engine has one input (the runtime pointer tracker). Pass activation={distance, delayMs, tolerance} instead of a sensor class (GAPS.14)",
    );
  }
  const record = props as unknown as Readonly<Record<string, unknown>>;
  for (const name of UNSUPPORTED_DND_PROPS) {
    if (record[name] !== undefined) {
      refuse("prop " + name + " is not implemented by this bridge (GAPS.14, GAPS.24)");
    }
  }
  const loop = compatFrame(frame);
  const [engine, setEngine] = useState<DragEngine | null>(null);
  const callbacks = useRef({
    start: onDragStart,
    move: onDragMove,
    over: onDragOver,
    end: onDragEnd,
    cancel: onDragCancel,
  });
  callbacks.current = {
    start: onDragStart,
    move: onDragMove,
    over: onDragOver,
    end: onDragEnd,
    cancel: onDragCancel,
  };
  // A cancel clears the snapshot's activeId (the session is over), so the id is kept to
  // report the item that was cancelled, the one fact the event still needs.
  const lastActive = useRef<string | undefined>(undefined);

  // The controller's options are fixed at creation (GAPS.21), so they are read through a
  // ref: an inline collision function or modifier array in the host's render would
  // otherwise re-create the controller on every render and drop every registration.
  const optionsRef = useRef({ collisionDetection, modifiers, activation });
  optionsRef.current = { collisionDetection, modifiers, activation };

  useIsomorphicLayoutEffect(() => {
    const space = createDragSpace();
    const options = optionsRef.current;
    // The controller's settle() is the host's own drop animation finishing. This bridge
    // owns no drop animation (GAPS.25), so it settles immediately after the end event:
    // without it the controller would stay in its settling phase forever, and every hook
    // would keep the last delta and isDragging = true after the drag had ended.
    let settleAfterEnd: (() => void) | null = null;
    // Resolved once, at creation: a name becomes a strategy, a function is the strategy.
    const collision =
      options.collisionDetection === undefined ? undefined : resolveCollision(options.collisionDetection);
    // The early return of the inner callback is what lets TypeScript see the variable as
    // assigned; the controller's event stream starts only after this call returns.
    const controller = createDragController({
      space,
      frame: loop,
      ...(collision === undefined ? {} : { collision }),
      ...(options.modifiers === undefined ? {} : { modifiers: options.modifiers }),
      ...(options.activation === undefined ? {} : { activation: options.activation }),
      onEvent: (event: DragLifecycleEvent): void => {
        const snapshot: DragSnapshot = event.snapshot;
        const activeId = snapshot.activeId ?? lastActive.current;
        const overId = snapshot.overId;
        const detail: DndDragEvent = {
          // The active id can be absent only for an event the engine published before a
          // drag existed; the type needs a name, and the empty one is the honest one.
          active: { id: activeId ?? "", data: draggableData(space, activeId) },
          over: overId === undefined ? null : { id: overId, data: droppableData(space, overId) },
          delta: snapshot.delta,
        };
        const current = callbacks.current;
        switch (event.type) {
          case "start":
            lastActive.current = activeId ?? lastActive.current;
            current.start?.(detail);
            return;
          case "move":
            current.move?.(detail);
            return;
          case "over":
            current.over?.(detail);
            return;
          case "end":
            lastActive.current = undefined;
            current.end?.(detail);
            settleAfterEnd?.();
            return;
          case "cancel":
            lastActive.current = undefined;
            current.cancel?.(detail);
            return;
        }
      },
    });
    settleAfterEnd = () => {
      controller.settle();
    };
    setEngine({ space, controller });
    return () => {
      // The context created both, so it disposes both: the hooks registered nodes in the
      // space, and the space must outlive them only as long as the tree does.
      controller.dispose();
      space.dispose();
    };
    // Only the loop and the id create a new engine; the options are read through the ref
    // above, which is what keeps a host's inline options from re-creating it.
  }, [loop, id]);

  const value = useMemo<DragContextValue>(() => ({ engine }), [engine]);
  return createElement(DragContext.Provider, { value }, children);
}

/** The context, or a refusal: a hook outside a provider has nothing to register with. */
function useDragContext(): DragContextValue {
  const value = useContext(DragContext);
  if (value === null) refuse("dnd hooks must be used inside <DndContext>");
  return value;
}

/** The controller's answers, recomputed only when an event arrives. */
interface DragView {
  readonly snapshot: DragSnapshot;
  readonly plan: Plan;
}

/** What an idle view is: one frozen value, so useSyncExternalStore never sees a new object. */
const IDLE_SNAPSHOT: DragSnapshot = Object.freeze({
  phase: "idle",
  activeId: undefined,
  delta: { x: 0, y: 0 },
  overId: undefined,
  overContainerId: undefined,
  order: [],
});
const IDLE_VIEW: DragView = Object.freeze({ snapshot: IDLE_SNAPSHOT, plan: new Map() });

/**
 * The controller's snapshot and plan, cached per event.
 *
 * useSyncExternalStore compares snapshots by identity, so the view is built once per
 * publish and returned unchanged until the next one: recomputing it in getSnapshot would
 * return a new object every read and re-render forever. plan() is called here rather than
 * once per hook because it walks every measured item.
 */
function useDragView(): DragView {
  const { engine } = useDragContext();
  const cache = useRef<{ readonly engine: DragEngine; readonly view: DragView } | null>(null);
  const subscribe = useCallback(
    (notify: () => void): (() => void) => {
      if (engine === null) return NOOP;
      return engine.controller.subscribe(() => {
        cache.current = null;
        notify();
      });
    },
    [engine],
  );
  const read = useCallback((): DragView => {
    if (engine === null) return IDLE_VIEW;
    const snapshot = engine.controller.snapshot;
    const cached = cache.current;
    if (cached !== null && cached.engine === engine && cached.view.snapshot === snapshot) {
      return cached.view;
    }
    const view: DragView = { snapshot, plan: engine.controller.plan() };
    cache.current = { engine, view };
    return view;
  }, [engine]);
  return useSyncExternalStore(subscribe, read, read);
}

/** The empty handler bag dnd-kit's listeners is expected to spread (GAPS.16). */
const NO_HANDLERS: Readonly<Record<string, never>> = Object.freeze({});

/** A transform, in dnd-kit's shape: what a host writes into style.transform. */
export interface DndTransform {
  readonly x: number;
  readonly y: number;
  readonly scaleX: number;
  readonly scaleY: number;
}

/** What useDraggable and useSortable accept. */
export interface UseDraggableOptions {
  readonly id: string;
  readonly data?: unknown;
  readonly disabled?: boolean;
}

/** What useDraggable returns. */
export interface DraggableState {
  readonly setNodeRef: (node: Element | null) => void;
  /** Empty by design: the controller installs its own pointer listener in setNodeRef (GAPS.16). */
  readonly listeners: Readonly<Record<string, never>>;
  /** Empty by design: the controller has no keyboard path, so it advertises none (GAPS.16). */
  readonly attributes: Readonly<Record<string, never>>;
  /** The pointer's travel for the active item; null for everything else. */
  readonly transform: DndTransform | null;
  readonly isDragging: boolean;
  readonly over: { readonly id: string; readonly data: unknown } | null;
}

/**
 * One draggable node: registration through the space, the press through the controller.
 *
 * setNodeRef stores the element in state so the registration is an effect: StrictMode
 * double-mounts effects, and a ref callback would register the same element twice with two
 * different teardown pairs. data and disabled are live getters on the registered node, so
 * a host that changes them does not re-register (and abort a running drag).
 */
export function useDraggable(options: UseDraggableOptions): DraggableState {
  const { engine } = useDragContext();
  const { id, data, disabled } = options;
  const dataRef = useRef(data);
  dataRef.current = data;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const [node, setNode] = useState<Element | null>(null);
  const setNodeRef = useCallback((value: Element | null): void => {
    setNode(value);
  }, []);

  useIsomorphicLayoutEffect(() => {
    if (engine === null || node === null) return undefined;
    const spec: DraggableNode = {
      id,
      element: node,
      get data() {
        return dataRef.current;
      },
      get disabled() {
        return disabledRef.current === true;
      },
    };
    const unregister = engine.space.registerDraggable(spec);
    const detach = engine.controller.attach(spec);
    return () => {
      detach();
      unregister();
    };
  }, [engine, node, id]);

  const view = useDragView();
  const { snapshot } = view;
  const active = snapshot.activeId === id;
  const transform = useMemo<DndTransform | null>(
    () => (active ? { x: snapshot.delta.x, y: snapshot.delta.y, scaleX: 1, scaleY: 1 } : null),
    [active, snapshot],
  );
  const over = useMemo(() => {
    const overId = snapshot.overId;
    if (engine === null || overId === undefined) return null;
    return { id: overId, data: droppableData(engine.space, overId) };
  }, [engine, snapshot.overId]);

  return {
    setNodeRef,
    listeners: NO_HANDLERS,
    attributes: NO_HANDLERS,
    transform,
    isDragging: active,
    over,
  };
}

/** What useDroppable accepts. */
export interface UseDroppableOptions {
  readonly id: string;
  readonly data?: unknown;
  readonly disabled?: boolean;
}

/** What useDroppable returns. */
export interface DroppableState {
  readonly setNodeRef: (node: Element | null) => void;
  readonly isOver: boolean;
  /**
   * The engine's measured box (GAPS.23): {x, y, width, height}, read through the space's
   * cached table, so it is fresh after a scroll without a reflow per read. A getter, so the
   * value is read when the host reads it rather than frozen at event time.
   */
  readonly rect: Rect | null;
}

/** One drop target. The registry measures it; the controller decides when it is over. */
export function useDroppable(options: UseDroppableOptions): DroppableState {
  const { engine } = useDragContext();
  const { id, data, disabled } = options;
  const dataRef = useRef(data);
  dataRef.current = data;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const [node, setNode] = useState<Element | null>(null);
  const setNodeRef = useCallback((value: Element | null): void => {
    setNode(value);
  }, []);

  useIsomorphicLayoutEffect(() => {
    if (engine === null || node === null) return undefined;
    const unregister = engine.space.registerDroppable({
      id,
      element: node,
      get data() {
        return dataRef.current;
      },
      get disabled() {
        return disabledRef.current === true;
      },
    });
    return unregister;
  }, [engine, node, id]);

  const view = useDragView();
  const isOver = view.snapshot.overId === id;
  const space = engine?.space;

  return useMemo<DroppableState>(
    () => ({
      setNodeRef,
      isOver,
      // A getter, so the box is measured when it is read: the space's table is the one the
      // runtime cache invalidates on scroll and resize, which keeps this from freezing a
      // rect at event time (GAPS.23).
      get rect(): Rect | null {
        return space === undefined ? null : (space.rectOf(id) ?? null);
      },
    }),
    [setNodeRef, isOver, space, id],
  );
}

/** What useSortable returns. */
export interface SortableState {
  readonly setNodeRef: (node: Element | null) => void;
  /** Empty by design, as useDraggable's (GAPS.16). */
  readonly listeners: Readonly<Record<string, never>>;
  readonly attributes: Readonly<Record<string, never>>;
  /** The plan's offset for a displaced row; null for the active row (GAPS.17). */
  readonly transform: DndTransform | null;
  /** The house tween as CSS, because this surface applies the plan itself (GAPS.18). */
  readonly transition: string | undefined;
  readonly isDragging: boolean;
}

/**
 * The house tween as a CSS transition, for a host that applies the plan itself.
 *
 * The numbers are the engine's own default tween (segment.ts DEFAULT_TWEEN_MS and the ease
 * CSS calls "ease"), written as data because a CSS string cannot carry a function. Rejected
 * alternative: a spring's polynomial as a linear() easing, which is the engine's
 * acceleration path (waapi.ts) and belongs to a segment, not to a hook that owns no track.
 */
const GAP_TRANSITION_CSS =
  "transform " + DEFAULT_TWEEN_MS + "ms cubic-bezier(0.25, 0.1, 0.35, 1)";

/** The plan's entry as the transform a dnd-kit host writes. */
function transformOf(entry: PlanEntry | undefined): DndTransform | null {
  if (entry === undefined) return null;
  const scale = entry.scale ?? 1;
  return { x: entry.x, y: entry.y, scaleX: scale, scaleY: scale };
}

/**
 * One sortable row: both roles on one element, and the plan's answer as its transform.
 *
 * A row is a draggable and a droppable under one id (space.ts's Slot: one id, one element,
 * the roles share it), which is why this composes the two hooks instead of inventing a
 * third registration.
 */
export function useSortable(options: UseDraggableOptions): SortableState {
  const draggable = useDraggable(options);
  const droppable = useDroppable(options);
  const view = useDragView();
  const { id } = options;
  const active = view.snapshot.activeId === id;
  const transform = useMemo(
    () => (active ? null : transformOf(view.plan.get(id))),
    [active, view.plan, id],
  );
  const setNodeRef = useMemo(
    () => mergeRefs<Element>(draggable.setNodeRef, droppable.setNodeRef),
    [draggable.setNodeRef, droppable.setNodeRef],
  );
  return {
    setNodeRef,
    listeners: NO_HANDLERS,
    attributes: NO_HANDLERS,
    transform,
    // No transition while the active row follows the pointer: a CSS transition on a value
    // that changes every move is the rubber band the reference disables too.
    transition: active ? undefined : GAP_TRANSITION_CSS,
    isDragging: active,
  };
}

/** What SortableContext accepts. */
export interface SortableContextProps {
  /** Accepted and validated, not consulted: the plan covers the whole space (GAPS.19). */
  readonly items: readonly string[];
  /** Accepted, not consulted: the engine has one plan model (GAPS.19). */
  readonly strategy?: unknown;
  readonly children?: ReactNode;
}

/**
 * The sortable scope, as a passthrough.
 *
 * It exists so a dnd-kit host's JSX compiles and renders, and it says in one place why it
 * cannot do more: the controller plans every measured draggable in its space, so a "list"
 * is a measurement, not a declaration (GAPS.19). A strategy is a function over the item
 * list dnd-kit computes; the engine's sortablePlan owns that answer.
 */
export function SortableContext(props: SortableContextProps): ReactElement {
  const { items, children } = props;
  if (!Array.isArray(items) || items.some((item) => typeof item !== "string")) {
    refuse("SortableContext items must be a string[] of draggable ids (GAPS.19)");
  }
  return createElement(Fragment, null, children);
}

/** What DragOverlay accepts. */
export interface DragOverlayProps {
  readonly children?: ReactNode;
  readonly style?: CSSProperties;
  /**
   * The reference's drop animation. Only null is accepted: the engine's settle needs a
   * stage this component does not own (GAPS.20).
   */
  readonly dropAnimation?: unknown;
}

/**
 * The dragged element's stand-in: a portalled box at the active item's rect plus delta.
 *
 * The closest honest mapping (GAPS.20): the controller reports where the drag is, so a
 * portal can follow it, but nothing here clones the source element or animates a drop -
 * that is a stage, and the host owns the DOM the drag came from.
 */
export function DragOverlay(props: DragOverlayProps): ReactElement | null {
  const { children, style, dropAnimation } = props;
  if (dropAnimation !== undefined && dropAnimation !== null) {
    refuse(
      "DragOverlay dropAnimation is not expressible: a drop animation is a settle that needs a stage, and this component owns none. Pass dropAnimation={null} (GAPS.20)",
    );
  }
  const { engine } = useDragContext();
  const view = useDragView();
  const activeId = view.snapshot.activeId;
  if (engine === null || activeId === undefined || typeof document === "undefined") return null;
  const rect = engine.space.rectOf(activeId);
  const delta = view.snapshot.delta;
  const placement: CSSProperties = {
    position: "fixed",
    left: (rect?.x ?? 0) + delta.x,
    top: (rect?.y ?? 0) + delta.y,
    ...(rect === undefined ? {} : { width: rect.width, height: rect.height }),
    // The overlay is decoration over the drag: a pointer event on it must reach the
    // element underneath, exactly as the reference makes its overlay pointer-transparent.
    pointerEvents: "none",
    ...style,
  };
  return createPortal(
    createElement("div", { style: placement, "data-drag-overlay": "" }, children),
    document.body,
  );
}
