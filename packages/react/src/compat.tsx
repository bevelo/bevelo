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
//   activation               the pointer tracker's ActivationOptions, a racing
//                             list of them, or a per-press resolver
//   sensors                   PointerSensor/MouseSensor/TouchSensor contribute
//                             activationConstraint plus a pointer-type claim to
//                             that same guard (matching claims race); the
//                             KeyboardSensor is createKeyboardSensor over the
//                             measured layout, announcements through announceDrag
//                             (GAPS.14)
//   onDragStart/Move/Over/End the controller's DragLifecycleEvent stream, mapped 1:1
//   useDndMonitor             the same stream, as a hook that subscribes for its element's
//                             lifetime instead of being a prop
//   useDraggable              space.registerDraggable + controller.attach; transform
//                             is the controller snapshot's delta for the active id; the
//                             attributes bag is what the keyboard path needs (GAPS.16)
//   useDroppable              space.registerDroppable; isOver is snapshot.overId
//   useSortable               a row is both roles on one element; transform is the
//                             controller plan() offset, transition is the house tween
//                             as CSS because the host applies the transform itself
//   SortableContext           a passthrough (GAPS.19): the plan already covers every
//                             registered draggable, and a sorting strategy is not a
//                             strategy here - the plan is measured slots
//   DragOverlay               a portalled element at rect + delta that flies to
//                             the post-commit home on drop and back on cancel,
//                             owning the settle while it does (GAPS.20/25)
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
//  1. NO VALUE GRAPH, WITH ONE EXCEPTION. useMotionValue/useTransform/useMotionTemplate
//     are facades: a value and a listener set. set() notifies synchronously. What a
//     facade gained is `animate(to, {duration, ease})`: an ordinary tween over the value
//     that calls set() per frame, with the same stop/finish handle useAnimate returns.
//     What it still cannot do is drive a *track* — a stage's track reads host state, not
//     a facade — so an animated facade moves whatever reads it and nothing else.
//     useTrack (re-exported here) is the real per-frame escape hatch.
//
//     useAnimate IS IMPLEMENTED: `[scopeRef, animate(element, keyframes, options)]`,
//     where keyframes is `{opacity: [0, 1]}` and the returned handle reports when the
//     last property landed. The scope ref is accepted and unused (the engine writes to
//     the element the host names), and a keyframe array longer than two refuses rather
//     than pretending a multi-stop policy exists.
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
//  7. VARIANT PROPAGATION IS IMPLEMENTED, narrowly. A parent whose `animate` is a
//     *name* provides that name to its descendants (a context); a child with no
//     `animate` of its own adopts it when its own bag defines it. What is not
//     implemented is propagation of a target *object* (there is no name to adopt)
//     and the per-variant `transition` (GAPS.6).
//
//  8. initial IS ONE TARGET, NOT PER-KEY HISTORY. It fires on mount only; a later
//     animate change re-segments from continuity, never from a per-key from-value.
//
//  9. THE REMAINING PROP REFUSALS: dragListener, custom, inherit,
//     transformTemplate, transitionEnd, onUpdate. whileFocus, onViewportEnter and
//     onViewportLeave are IMPLEMENTED: focus reads the gesture state's
//     :focus-visible answer, and the two viewport callbacks share whileInView's
//     one observation — the entry argument is the observer's own where the
//     platform has one and undefined on the measurement fallback.
//
//     `drag` IS IMPLEMENTED (drag | "x" | "y", with dragConstraints as a number or an
//     object of bounds, dragElastic easing the overshoot, and the three callbacks). The
//     engine's controller does the measurement and collision; this wiring attaches it to
//     one node and writes the delta.
//
//     `whileInView`, `whileFocus` and `whileDrag` ARE IMPLEMENTED. In-view runs over
//     the engine's createInView with `viewport: {once, amount, margin}`; whileDrag
//     reads the drag controller's phase; focus reads the gesture snapshot. All
//     write a ref the intent's getters read, so none costs a React render. The
//     state order follows the reference's variantPriorityOrder — exit, drag,
//     tap, hover, focus, in-view — so a pressed drag reads as dragged and a
//     hovered reveal reads as hovered.
//
//     `dragMomentum` IS IMPLEMENTED. The controller's snapshot carries no release velocity,
//     so the hook samples its own — the last two deltas over the time between them, with a
//     per-frame plausibility guard so a re-measure is not read as a flick — and the travel
//     is the engine's inertiaSegment bounded by the same constraints. `true` is 0.8 of the
//     measured speed, a number is that fraction, `false` settles where it is.
//
//     `dragControls` IS IMPLEMENTED: start(event) dispatches a synthetic pointerdown
//     through the real pipeline — the tracker's activation constraints, capture guards
//     and document move binding all apply, and pointerId 1 lets the real pointer's
//     moves and release continue the press — while stop() and cancel(reason) end a
//     live drag through the controller.
//
//     `dragSnapToOrigin` IS IMPLEMENTED: a release or a cancel springs the element home on
//     the engine's default spring, from the constrained travel rather than the raw pointer
//     delta (an element held past a `dragConstraints` edge springs from that edge). It beats
//     `dragMomentum` when a host writes both, because both write the transform and a throw
//     that carried the element away would contradict the prop.
//
//     `layout` AND `layoutId` ARE IMPLEMENTED. `layout` is a single-element FLIP against
//     the previous commit (useLayoutFlip). `layoutId` bridges two commits through a
//     module-level registry of the last box each name was seen at: the arriving element
//     inverts from its predecessor's box, which is the same inversion the scene performs
//     inside one commit. What it does not do is cross-fade (GAPS.27).
//
//     `layoutDependency` IS IMPLEMENTED: a commit whose dependency is unchanged records the
//     new box and does not invert, which is what stops a parent re-rendering for an unrelated
//     reason from sliding its children. Recording while skipping is the part that matters —
//     otherwise the next real change would animate from the box before the skipped commit.
//     `layoutScroll` stays refused: it tells the reference's layout system to ignore a
//     scroll-induced offset, and this implementation measures per commit with no scroll
//     tracking to opt out of.
//
// 10. ANIMATEPRESENCE: mode="popLayout" throws (the engine's keep/sync/wait are its
//     three ordering policies; popLayout is the absolute-positioning hack that the
//     engine's keep mode replaces). initial={false} IS IMPLEMENTED with the
//     reference's own scoping: it reaches only the children the first commit
//     renders, and it beats a child's own initial prop — the reference's
//     isInitialAnimationBlocked picks animate over initial outright. A variant
//     label is refused (that is the child's initial prop to write).
//     onExitComplete takes no arguments and fires when the last exiting child
//     settles, because the engine reports one settle per key.
//
// 11. AN UNKEYED CHILD IS KEYED BY POSITION, so swapping it for a different child is
//     not an exit. React requires keys for lists; one child is the case the fallback
//     exists for.
//
// 12. EXITING CHILDREN KEEP THE ELEMENT THE HOST LAST GAVE THEM: their props are frozen
//     for the exit, and a host that changes shared state mid-exit sees the frozen
//     props until it settles.
//
// 13. useIsPresent IS EXPORTED: true outside AnimatePresence and through
//     entering/present inside it, false once the key exits. usePresence is not:
//     its safeToRemove seam needs a manual-completion path in the presence
//     machine (a stageless exit settles on its own frame today), and exporting
//     the tuple without it would promise a call that cannot work.
//
// 14. SENSORS: THE POINTER FAMILY AND THE KEYBOARD ONE, AS A LIST. sensors accepts
//     PointerSensor, MouseSensor, TouchSensor and KeyboardSensor, bare or inside
//     a descriptor shaped {sensor, options} (useSensor builds that descriptor and
//     useSensors collects them; both are identity helpers). A pointer descriptor's
//     activationConstraint is read: {distance} and {delay, tolerance} map
//     field-for-field onto the tracker's options (delay becomes delayMs), a bare
//     token is {distance: 0}, and several pointer sensors stack as claims the
//     per-press resolver races first-satisfied-wins — the same outcome dnd-kit's
//     independent sensor instances produce, because the first to satisfy starts
//     the one drag. The MouseSensor/TouchSensor split is the class division made
//     literal: each claims only its pointerType's presses, so a MouseSensor-only
//     list never drags a touch and a TouchSensor-only list never drags a mouse —
//     the touch gesture's multi-finger refusal is the tracker's isPrimary guard.
//     The keyboard path is the engine's own - createKeyboardSensor,
//     moveWithin, reorder and announceDrag - driven by the same controller
//     lifecycle, and a descriptor's sortableKeyboardCoordinates is accepted and
//     ignored (the insertion point is the plan's answer, not a coordinate
//     getter's). The limits: the order a lift steps through is the measured
//     layout read top-to-bottom then left-to-right (SortableContext items are
//     not consulted, because a plan is measurement); one arrow moves the
//     insertion point to the item nearest that way on screen (dnd/spatial.ts),
//     so a list answers Up and Down, a rail answers Left and Right, and a board
//     answers all four, while Shift is still the sensor's large pixel step
//     rather than a second slot; the drop is
//     reported through onDragEnd/onDragCancel and the host commits its own
//     arrayMove or adopts event.order; a row that was never measured cannot be
//     lifted; and a sensor that is not one of the four tokens (a custom sensor,
//     a subclass) throws the message naming them. The pointer pipeline itself
//     is always on — dnd-kit requires a pointer-family sensor in the list for a
//     pointer drag, this bridge does not, so the tokens' presence tunes the
//     activation guard and the claimed pointer types rather than gating the
//     input outright. activation={distance, delayMs, tolerance} — object, list,
//     or a function resolved per pointerdown with (event, node) — replaces
//     every pointer claim's constraint when given (the type gate still
//     applies), and the function's `null` answer is the target-based refusal
//     the sensor list cannot express: event.target says WHERE the press landed.
//
// 15. collisionDetection/modifiers MUST BE THE ENGINE'S OWN (@ui-kit/dnd), not
//     dnd-kit's: a foreign strategy would be called with a different argument shape
//     and answer nonsense. Three strategy names are accepted and resolved here;
//     pointerWithin is refused by name because the engine's is a factory that needs the
//     pointer, which the controller does not hand a strategy (the factory is exported, so a
//     host's import resolves; a dnd-kit call site pointerWithin(args) is a hand edit -
//     GAPS.26). The two sortable ones
//     (verticalListSortingStrategy, rectSortingStrategy) are accepted here and on
//     SortableContext and do nothing: each is a function over dnd-kit's item list, and
//     this engine's plan comes from measured slots, so the controller's own sortable
//     strategy answers instead (GAPS.19). A host that passes one where a collision
//     strategy belongs gets the controller's default, not a thrown error.
//
// 16. listeners IS EMPTY BY DESIGN; attributes IS NOT. The controller installs its own
//     pointerdown listener inside setNodeRef, so spreading listeners is a correct
//     no-op. Its type is Readonly<Record<string, (event: Event) => void>> (GAPS.26), so an
//     empty bag and a host's own spread both compile. attributes is {} while no keyboard
//     sensor is passed (there is no keyboard path to advertise) and, with one, is
//     {role: "button", tabIndex: 0,
//     aria-roledescription: "draggable", aria-describedby: <the instructions element's
//     id>}: the host spreads it as it always did, and the row becomes focusable, which is
//     what the keyboard path needs. The provider renders two hidden elements with the
//     keyboard path: those instructions ("press the space bar ..."), which is what
//     aria-describedby is for, and the live region a lift announces into, which is what
//     every step is heard from. Announcing a control that cannot be operated is the lie
//     this file refuses, which is why the bag is empty when the sensor is absent.
//
// 17. useSortable().transform IS null FOR THE ACTIVE ROW OF A POINTER DRAG: the plan never
//     contains the active item (it follows the pointer; a plan entry would make two
//     writers own one transform). Use useDraggable().transform on the same id, or
//     DragOverlay. A keyboard lift needs no special case and gets none: with no pointer
//     to follow, the plan's own entry for the active row is its transform, so the rule
//     the hooks keep is really "transform is the plan's answer" (GAPS.14).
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
// 20. DragOverlay IS A PORTAL, NOT A CLONE — AND IT NOW FLIES. The host supplies
//     the children (dnd-kit requires the same), className is applied to the
//     portalled box, and dropAnimation is honoured in both of the reference's
//     forms: an options bag ({duration, easing}; sideEffects and keyframes are
//     accepted-and-ignored) animates the frozen overlay box onto the dragged
//     element's post-commit rect over WAAPI, and a function owns the visuals
//     with the settle landing when its returned promise does. What is still
//     different: there is no clone or placeholder element — the box IS the
//     visual, so a host that wants the source hidden styles it through
//     isDragging, which stays true for the whole flight; the function's context
//     carries the reference's own field names — {active, source, element,
//     overlay/feedbackElement, placeholder, from, to, translate, moved} — with
//     source reduced to the node's public facts (id/element/data, not the
//     Draggable instance), placeholder always null because the source stays
//     mounted rather than swapping in a clone; and the flight is one WAAPI
//     animation, not the reference's animateTransform pipeline (no
//     running-animation pause/resume, no frame-transform math).
//
// 21. DNDCONTEXT READS ITS OPTIONS WHEN THE CONTROLLER IS CREATED (collision,
//     modifiers, activation, frame, and whether there is a keyboard path): changing them
//     later needs a remount (key=). Hooks re-render on every drag event, i.e. once per
//     move, from whichever input produced it: that is what dnd-kit does too, and it is
//     the one place this surface is not render-free.
//
// 22. EVENT SHAPE: {active: {id, data}, over: {id, data} | null, delta, order}.
//     The DragStartEvent/DragMoveEvent/DragEndEvent aliases are exported and ARE
//     this shape, honestly: dnd-kit's activatorEvent, collisions and rect/transform
//     payloads are absent (the engine measures through its own rect cache, not
//     dnd-kit's rect adapters), and active.data/over.data are the values the host
//     registered, not dnd-kit's {current} wrapper (they are TYPED as a bag,
//     Record<string, unknown>, because that is the shape a dnd-kit host writes -
//     the value is not reshaped, GAPS.26). `order` is this bridge's one addition
//     over the reference: the plan's prospective order, which a sortable host
//     adopts directly instead of recomputing arrayMove from over.id. useDndMonitor
//     hands the same fields plus the engine's snapshot, because a monitor is the
//     same stream with a different lifetime.
//
// 23. RECT SHAPE: the engine's Rect is {x, y, width, height}; dnd-kit's is
//     {width, height, top, left}. useDroppable().rect reads the space's cached table
//     (invalidated by the runtime cache on scroll and resize) through a getter, so it
//     is a cached read when the host reads it during render: still a read outside the
//     frame's read beat, which the engine otherwise never does.
//
// 24. AUTOSCROLL IS WIRED; THE SENSOR LIST COMPOSES. The autoScroll prop reaches the
//     controller's edge scrolling - the window and every scrollable ancestor of the
//     dragged node, the same computeAutoscroll the engine's own sortable uses - with
//     dnd-kit's threshold kept and its other AutoScrollOptions fields accepted-and-
//     ignored because the engine discovers its scrollers from the DOM. The sensor
//     list composes too (GAPS.14): PointerSensor/MouseSensor/TouchSensor
//     descriptors contribute their activationConstraint and pointer-type claim,
//     and matching claims stack as racing constraints. What is still not
//     expressible is a sensor that is not one of the four tokens — a custom
//     sensor class — or per-sensor activator events: dnd-kit sensors can listen
//     on events this bridge does not surface, and the honest answer stays the
//     refusal that names the tokens.
//
// 25. THE SETTLE BELONGS TO WHOEVER OWNS THE FLIGHT. The engine's controller
//     stays in its settling phase until someone calls settle() — that phase IS
//     the drop animation's window. A mounted DragOverlay with a configured
//     dropAnimation owns it: the context skips its immediate settle on the end
//     event, the overlay measures the post-commit home, flies, and calls
//     settleDrop() when the animation lands (the same notify tail every event
//     ends with, because controller.settle() alone moves the snapshot silently).
//     With no overlay, or dropAnimation={null}, the bridge still settles right
//     after onDragEnd, so isDragging and the transform clear on the same event.
//     A cancel never enters settling — the machine goes straight home — so the
//     overlay's return flight is driven off the monitor stream and needs no
//     settle at all.
//
// 26. THE MIGRATION SURFACE, AND WHAT IS ACCEPTED-AND-IGNORED. A dnd-kit host imports a
//     wider vocabulary than the three strategies this file used to take, so the names are
//     exported and each one states which of the three answers it gets:
//
//       exported as values     closestCenter, closestCorners, rectIntersection (the engine's
//                              own functions, re-exported) and pointerWithin (the engine's
//                              FACTORY: pointerWithin(point) is a strategy, not a strategy
//                              itself, so a dnd-kit call site pointerWithin(args) is a hand
//                              edit - a name cannot carry two signatures, and the engine's
//                              strategies take CollisionInput, not dnd-kit's args)
//       exported as types      Collision, CollisionInput, Strategy (the engine's own),
//                              ClientRect (= the engine's Rect: x/y/width/height, no
//                              top/left/right/bottom - GAPS.23 is the same difference),
//                              Over ({id, data}), UniqueIdentifier (= string: dnd-kit admits
//                              a number id, this engine keys every drag by string, so a
//                              number is refused by type here and by assertId at runtime),
//                              DropAnimation, AnimateLayoutChanges, DraggableSyntheticListeners
//       aliases                DragOverEvent and DragCancelEvent, exactly as DragStartEvent/
//                              DragMoveEvent/DragEndEvent already were
//       accepted-and-ignored   useSensor/useSensors (identity helpers building the
//                              {sensor, options} descriptor assertSensors validates, so the
//                              shape compiles and the existing refusal still names the gap),
//                              animateLayoutChanges (a per-key layout animation is the plan's
//                              job here, and the plan is measured slots - GAPS.18),
//                              defaultAnimateLayoutChanges (same reason; it answers false),
//                              measuring on DndContext (the engine measures per frame, so a
//                              measuring strategy has nothing left to decide - the prop is
//                              no longer in the refused list), and a DndDisabled bag
//                              ({draggable, droppable}) which IS honoured per role: the
//                              draggable half reaches the pointer guard, the droppable half
//                              skips its registration (the engine has no per-drop-target
//                              disabled filter)
//       honoured               setActivatorNodeRef: the second registration the engine
//                              already has. DraggableNode.handle is "where the press has to
//                              land, when the whole element must stay clickable", and the
//                              runtime pointer tracker attaches to it, so the element keeps
//                              its rect and moves while the press must land on the handle.
//                              The keyboard listener goes on both nodes, because a handle is
//                              a second place a key can land. No alias was needed.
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
  useId,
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
import type { ActivationConstraints, ActivationOptions, FrameLoop, Rect } from "@ui-kit/runtime";
import { DEFAULT_TWEEN_MS, animate, createGestureState, createInView, createPresenceList, createScheduler, createScrollSource, cubicBezier, easeOut, easeOutCubic, inertiaSegment, keyframesSegment, springSegment } from "@ui-kit/motion";
import type { Animation } from "@ui-kit/motion";
import type { Driver, Easing } from "@ui-kit/motion";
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
  announceDrag,
  closestCenter,
  closestCorners,
  createDragController,
  createDragSpace,
  createKeyboardSensor,
  moveWithin,
  pointerWithin,
  rectIntersection,
  reorder,
  spatialMove,
  systemClock,
} from "@ui-kit/dnd";
import type {
  Collision,
  CollisionInput,
  DragController,
  DragLifecycleEvent,
  DragSnapshot,
  DragSpace,
  DraggableNode,
  KeyboardSensorEvent,
  KeyboardSensorState,
  Modifier,
  Plan,
  PlanEntry,
  Point,
  SensorReducer,
  SpatialCandidate,
  Strategy,
} from "@ui-kit/dnd";
import { mergeRefs } from "./primitive";
import {
  applyTransform,
  flipTransform,
  measure,
  type LayoutSnapshot,
} from "@ui-kit/motion";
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
  /**
   * The target while the element has keyboard focus.
   *
   * "Focus" here is the gesture state's `:focus-visible` answer, not `:focus`: a
   * mouse click that focuses the element does not raise this target, because a
   * focus ring means the keyboard is driving (GAPS.9).
   */
  readonly whileFocus?: MotionTarget | string;
  /**
   * The target while the element is in the viewport.
   *
   * `viewport` tunes it: `once` stops watching after the first entry (the animation the
   * reference's docs recommend for a reveal), and `amount` is how much of the element has
   * to be visible. The engine's `createInView` owns the observation.
   */
  readonly whileInView?: MotionTarget | string;
  readonly viewport?: { readonly once?: boolean; readonly amount?: number | "some" | "all"; readonly margin?: string };
  /**
   * Called when the element enters the viewport, and when it leaves.
   *
   * They share the `viewport` configuration and the same observer `whileInView`
   * uses — one element, one observation. The argument is the observer's own
   * IntersectionObserverEntry where the platform has one; on the measurement
   * fallback (no IntersectionObserver: jsdom, older engines) it is undefined,
   * so a handler that reads entry fields must check (GAPS.9).
   */
  readonly onViewportEnter?: (entry: IntersectionObserverEntry | undefined) => void;
  readonly onViewportLeave?: (entry: IntersectionObserverEntry | undefined) => void;
  /** Called on the first frame of a target change, before the value moves. */
  readonly onAnimationStart?: (target: MotionResolvedTarget) => void;
  /** Called on the frame the last track settles, with the target it settled on. */
  readonly onAnimationComplete?: (target: MotionResolvedTarget) => void;
  /**
   * Animate the element's box when a render changes where or how big it is.
   *
   * `true` animates position and size, `"position"` only movement, `"size"` only growth
   * and shrinkage. It is a single-element FLIP measured against the previous commit; a
   * `layoutId` that matches a leaving element to an arriving one is the engine's scene and
   * is not implemented here (GAPS.9).
   */
  readonly layout?: boolean | "position" | "size";
  /**
   * A shared-element name: an element arriving with a name inverts from the box the last
   * element of that name left, which is what makes one element appear to become another
   * across two commits. Implies `layout`.
   *
   * It moves the box and nothing else — no cross-fade (GAPS.27).
   */
  readonly layoutId?: string;
  /**
   * Re-measure only when this value changes.
   *
   * Without it every commit that re-renders the element animates its box, which is what a
   * host wants for a list that reorders. With it, a commit whose dependency is unchanged
   * records the new box without animating — the reference's rule, and the reason it exists:
   * a parent re-rendering for an unrelated reason should not make its children slide.
   */
  readonly layoutDependency?: unknown;
  /**
   * Drag this element.
   *
   * `true` drags on both axes, `"x"` and `"y"` on one. The engine's controller does the
   * measurement and collision; this prop wires it to one node and reports the three
   * callbacks. `dragConstraints` bounds the travel: a number on both axes, or an object
   * naming each bound, with `dragElastic` easing the overshoot.
   */
  readonly drag?: boolean | "x" | "y";
  readonly dragConstraints?: number | { readonly left?: number; readonly right?: number; readonly top?: number; readonly bottom?: number };
  readonly dragElastic?: number;
  /**
   * Throw the element after a release.
   *
   * `true` keeps the pointer's momentum, `false` stops dead, a number is how much of it to
   * keep (0.9 is a heavy object, 0.2 a light one). The velocity is sampled from the drag's
   * own deltas here, because the controller's snapshot does not carry one; the travel is the
   * engine's inertia segment, bounded by the same `dragConstraints`.
   */
  readonly dragMomentum?: boolean | number;
  /**
   * Return the element to where the drag started, on the engine's spring.
   *
   * True for the reference's behaviour: a release (or a cancel) springs the element home
   * instead of leaving it where the pointer let go. It takes precedence over
   * {@link dragMomentum}, because a throw that carried the element away would contradict the
   * prop — both write the transform, so only one can own it.
   *
   * The spring starts from the *constrained* travel, so an element dragged past a
   * `dragConstraints` edge springs from that edge, not from where the pointer was.
   */
  readonly dragSnapToOrigin?: boolean;
  /**
   * An imperative handle on this element's drag.
   *
   * `start(event)` begins a drag from a synthetic pointerdown at the event's
   * coordinates (the element's centre when omitted), `stop()` ends a live drag
   * where it is, and `cancel(reason)` ends it and reports the reason. The
   * synthetic press goes through the same pipeline a user's does, so activation
   * constraints still apply.
   */
  readonly dragControls?: {
    start?: (event?: { readonly clientX?: number; readonly clientY?: number }) => void;
    stop?: () => void;
    cancel?: (reason?: string) => void;
  };
  readonly onDragStart?: () => void;
  readonly onDrag?: () => void;
  readonly onDragEnd?: () => void;
  /**
   * The target while this element is being dragged.
   *
   * Read from the engine's snapshot, so it is the same answer the transform follows: the
   * `drag` prop must be set for it to mean anything, because without a controller there is
   * no drag to be in.
   */
  readonly whileDrag?: MotionTarget | string;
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
  "dragListener",
  "custom",
  "inherit",
  "transformTemplate",
  "transitionEnd",
];

/** The presence scope a motion component sits in, when AnimatePresence is its parent. */
interface PresenceScope {
  readonly presence: PresenceList<Key>;
  readonly key: Key;
  readonly phase: PresenceEntryPhase;
  /**
   * True only for the children the FIRST commit rendered while the host wrote
   * initial={false}: they start at their animate values whatever their own
   * initial said (the reference's isInitialAnimationBlocked picks animate over
   * initial). Children added later read false and animate in normally.
   */
  readonly skipEnter: boolean;
}

/**
 * The presence scope's context: one context for the tree, not one per child.
 *
 * Null means "not inside AnimatePresence", which is a normal state (a motion element the
 * host renders on its own), so the default is not an error.
 */

/**
 * The variant a parent asked its descendants to show.
 *
 * framer-motion propagates an `animate="visible"` string down the tree: a child with a
 * `variants` bag and no `animate` of its own adopts the parent's name. This context is
 * that inheritance, and nothing else — the child still resolves the name against its own
 * bag, so a child that does not define the variant renders its `rest` state rather than
 * borrowing the parent's targets.
 */
interface InheritedVariant {
  readonly name: string;
  readonly variants: MotionVariants | undefined;
  readonly transition: MotionTransition | undefined;
}

const InheritedVariantContext = createContext<InheritedVariant | null>(null);


/**
 * The defaults a tree shares: one transition, and one reduced-motion policy.
 *
 * The reference's MotionConfig also carries a `nonce` for its injected styles; there are
 * no injected styles here (the engine writes inline), so only the two things that change
 * behaviour are kept.
 */
export interface MotionConfigValue {
  readonly transition?: MotionTransition;
  readonly reducedMotion?: "user" | "always" | "never";
}

const MotionConfigContext = createContext<MotionConfigValue | null>(null);

/** Supplies a transition and a reduced-motion policy to every motion component below. */
export function MotionConfig(props: MotionConfigValue & { readonly children?: ReactNode }): ReactElement {
  const value = useMemo<MotionConfigValue>(
    () => ({
      ...(props.transition === undefined ? {} : { transition: props.transition }),
      ...(props.reducedMotion === undefined ? {} : { reducedMotion: props.reducedMotion }),
    }),
    [props.transition, props.reducedMotion],
  );
  return createElement(MotionConfigContext.Provider, { value }, props.children);
}
MotionConfig.displayName = "MotionConfig";

/** The config in scope, or null outside a MotionConfig. */
function useMotionConfig(): MotionConfigValue | null {
  return useContext(MotionConfigContext);
}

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
  /** The target while the element has keyboard focus; see the whileFocus prop. */
  focus: MotionResolvedTarget | undefined;
  /** The target while the element is in view; see the whileInView prop. */
  inView: MotionResolvedTarget | undefined;
  /** The target while a drag is live; see the whileDrag prop. */
  drag: MotionResolvedTarget | undefined;
  /** Whether a drag is live right now, read by the intent's getters. */
  draggingNow: { readonly current: boolean } | undefined;
  /** Whether the element is in view right now, read by the intent's getters. */
  inViewNow: { readonly current: boolean } | undefined;
  readonly gesture: GestureState;
  keys: readonly string[];
  phase: PresenceEntryPhase | "detached";
  entered: boolean;
  /** What the last commit believed the target was, so a change can be detected. */
  previous: MotionResolvedTarget;
}

/**
 * The value a key should have right now: state first, then rest, then the channel's neutral.
 *
 * The order is the reference's variantPriorityOrder read from the top: exit claims
 * everything, then drag, tap, hover, focus and in-view in that order — a pressed
 * element that is also dragged reads as dragged, a hovered element that is also
 * in view reads as hovered. Initial sits under every live state because it is the
 * mount's own answer, not a state.
 */
function valueFor(live: MotionLive, property: string): number {
  const gesture: GestureSnapshot = live.gesture.state;
  if (live.phase === "exiting" && live.leave !== undefined) {
    const leaving = live.leave[property];
    if (leaving !== undefined) return leaving;
  }
  if (live.draggingNow?.current === true && live.drag !== undefined) {
    const dragging = live.drag[property];
    if (dragging !== undefined) return dragging;
  }
  if (gesture.pressed && live.tap !== undefined) {
    const pressed = live.tap[property];
    if (pressed !== undefined) return pressed;
  }
  if (gesture.hovered && live.hover !== undefined) {
    const hovered = live.hover[property];
    if (hovered !== undefined) return hovered;
  }
  if (gesture.focused && live.focus !== undefined) {
    const focused = live.focus[property];
    if (focused !== undefined) return focused;
  }
  if (live.inViewNow?.current === true && live.inView !== undefined) {
    const inView = live.inView[property];
    if (inView !== undefined) return inView;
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

/**
 * FLIP for one element, driven by React's own commit.
 *
 * The engine's `scene` takes the DOM change as a callback (`commit(run)`), which React
 * does not offer: by the time a layout effect runs, React has already committed. So the
 * measurement is taken from the previous commit instead — the element's box as it was
 * painted — and every commit compares it with the box the new render produced. That is
 * the same inversion the scene performs, one render later, and it needs no callback.
 *
 * What it does not do, and why the prop is refused rather than approximated for the rest:
 * a shared-element transition (`layoutId` matching a leaving element to an arriving one)
 * needs both boxes in one commit, and a React commit only ever shows one of them. The
 * scene owns that; this hook owns the single-element case, which is what a list row or a
 * growing panel actually asks for.
 */
/**
 * The last measured box of each `layoutId`, shared across the tree.
 *
 * The engine's scene matches a leaving element to an arriving one inside one commit, which
 * React does not give: the exit renders in one commit and the arrival in the next. What
 * works instead is a registry keyed by the host's name — an element records its box while
 * it is mounted, and an element arriving with the same name finds the box its predecessor
 * left and inverts from it. The two commits are bridged by data rather than by a callback,
 * which is the same inversion one commit later.
 *
 * The limit, stated because it is real: this moves one element's box into another's and
 * nothing about opacity, so a shared transition here has no cross-fade. A host that wants
 * one animates `opacity` on the arriving element with an ordinary target.
 */
const layoutRegistry = new Map<string, LayoutSnapshot>();

function useLayoutFlip(
  ref: { readonly current: HTMLElement | null },
  enabled: boolean,
  mode: "position" | "size" | "both",
  sharedName?: string,
  dependency?: unknown,
): void {
  const previous = useRef<LayoutSnapshot | null>(null);
  const first = useRef(true);
  // The reference's `layoutDependency`: when it is provided, a commit whose dependency did
  // not change does not animate — the box is recorded and nothing is inverted. The effect
  // below already runs per commit, so the whole feature is this comparison and the `undefined`
  // case (no prop) meaning "animate every commit", which is the reference's rule too.
  const lastDependency = useRef<{ readonly value: unknown } | undefined>(undefined);

  // Before paint, so the inverted transform is on the element the frame paints.
  useIsomorphicLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    if (!enabled) {
      previous.current = null;
      return;
    }
    const next = measure(element);
    // A dependency that has not changed means "the thing this layout belongs to did not
    // change", so the box is recorded and no inversion happens. Recording it is essential:
    // skipping the write as well would make the *next* real change measure against a stale
    // box and animate from the wrong place.
    if (dependency !== undefined && lastDependency.current?.value === dependency) {
      previous.current = next;
      if (sharedName !== undefined) layoutRegistry.set(sharedName, next);
      return;
    }
    lastDependency.current = { value: dependency };
    // A named element inverts from the box its predecessor left, not from its own previous
    // commit: that is what makes the transition look shared across the two mounts.
    const inherited = sharedName === undefined ? undefined : layoutRegistry.get(sharedName);
    if (sharedName !== undefined) {
      layoutRegistry.set(sharedName, next);
    }
    const before = inherited ?? previous.current;
    previous.current = next;
    if (first.current) {
      // The first commit is the element arriving; it has no previous box to invert.
      first.current = false;
      return;
    }
    if (before === null) return;
    const travel =
      Math.abs(next.rect.x - before.rect.x) > 0.5 ||
      Math.abs(next.rect.y - before.rect.y) > 0.5 ||
      Math.abs(next.rect.width - before.rect.width) > 0.5 ||
      Math.abs(next.rect.height - before.rect.height) > 0.5;
    if (!travel) return;

    const delta = flipTransform(before, next);
    // "size" keeps the box it had and animates the size difference; "position" moves it
    // from where it was; both is the whole inversion. Written as one transform on the
    // element React just committed — the same property the engine's stage writes, and the
    // reason this hook runs before paint.
    const inverted =
      mode === "size"
        ? "translate(0px, 0px) scale(" + String(delta.scaleX) + ", " + String(delta.scaleY) + ")"
        : mode === "position"
          ? "translate(" + String(delta.translateX) + "px, " + String(delta.translateY) + "px)"
          : "translate(" + String(delta.translateX) + "px, " + String(delta.translateY) + "px) scale(" + String(delta.scaleX) + ", " + String(delta.scaleY) + ")";
    element.style.transformOrigin = "top left";
    element.style.transform = inverted;
    element.style.transition = "none";
    // Next frame, animate the inversion away. One frame is what a FLIP needs: the browser
    // has already painted the inverted box.
    const frame = requestAnimationFrame(() => {
      element.style.transition = "transform 180ms cubic-bezier(0.2, 0, 0, 1)";
      element.style.transform = "";
      element.addEventListener(
        "transitionend",
        () => {
          element.style.transition = "";
          element.style.transformOrigin = "";
        },
        { once: true },
      );
    });
    return () => cancelAnimationFrame(frame);
  });

  useIsomorphicLayoutEffect(() => {
    if (sharedName === undefined) return;
    const element = ref.current;
    return () => {
      // Leave the last box in place for whoever arrives next; drop it only when nothing is
      // mounted and no successor claimed it in this commit.
      if (element !== null && layoutRegistry.get(sharedName)?.rect.x === element.getBoundingClientRect().x) {
        return;
      }
      layoutRegistry.delete(sharedName);
    };
  }, [ref, sharedName]);
}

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
    layout,
    layoutId,
    layoutDependency,
    drag,
    dragConstraints,
    dragElastic,
    dragMomentum,
    dragSnapToOrigin,
    dragControls,
    whileInView,
    whileDrag,
    viewport,
    onDragStart,
    onDrag,
    onDragEnd,
    whileHover,
    whileTap,
    whileFocus,
    onViewportEnter,
    onViewportLeave,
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
  const inherited = useContext(InheritedVariantContext);
  const loop = compatFrame(frame);
  const isClient = useIsClient();

  const resolvedVariants = resolveVariants(variants);
  // Inheritance, in the shape the reference uses: an `animate` of the component's own wins,
  // then the name a parent propagated, then nothing. The parent's bag is consulted only
  // when this component has none of its own, which is what lets a child declare a bag and
  // still be driven by the parent's name.
  const inheritedName = animate === undefined ? inherited?.name : undefined;
  const effectiveVariants = resolvedVariants ?? inherited?.variants;
  // An inherited name is used only when this component's own bag defines it. A child whose
  // bag does not name the parent's variant stays where it is — that is what the reference
  // does, and throwing here would turn "this child does not participate" into an error.
  const adopted =
    inheritedName !== undefined && effectiveVariants !== undefined && inheritedName in effectiveVariants
      ? inheritedName
      : undefined;
  const rest =
    resolveTarget(animate, effectiveVariants, "animate") ??
    (adopted === undefined ? undefined : resolveTarget(adopted, effectiveVariants, "animate")) ??
    {};
  const resolvedStart = resolveTarget(initial, resolvedVariants, "initial");
  // AnimatePresence initial={false}: a child the first commit mounted starts at
  // its animate values whatever its own initial said — the reference's
  // isInitialAnimationBlocked picks animate over initial outright (GAPS.10).
  const start = presence?.skipEnter === true ? undefined : resolvedStart;
  const leave = resolveTarget(exit, resolvedVariants, "exit");
  const hover = resolveTarget(whileHover, resolvedVariants, "whileHover");
  const tap = resolveTarget(whileTap, resolvedVariants, "whileTap");
  const focus = resolveTarget(whileFocus, resolvedVariants, "whileFocus");
  const inViewTarget = resolveTarget(whileInView, resolvedVariants, "whileInView");
  const dragTarget = resolveTarget(whileDrag, resolvedVariants, "whileDrag");
  const keys = targetKeys([rest, start, leave, hover, tap, focus, inViewTarget, dragTarget]);

  // One gesture state per element, created lazily: createGestureState installs nothing
  // until attach(), so a server render costs nothing.
  // In-view is a second bit of state beside the gesture snapshot, for the same reason: the
  // intent function reads it live, so a viewport entry re-segments a track with no render.
  const inViewRef = useRef(false);
  const draggingRef = useRef(false);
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
    focus: undefined,
    gesture,
    keys,
    inView: undefined,
    inViewNow: undefined,
    drag: undefined,
    draggingNow: undefined,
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
  live.focus = focus;
  live.inView = inViewTarget;
  live.inViewNow = inViewRef;
  live.drag = dragTarget;
  live.draggingNow = draggingRef;
  live.keys = keys;
  live.phase = presence === null ? "detached" : presence.phase;

  // The intent's identity has to change when the key set changes (a new track is
  // registered from the object's own keys at commit), and only then: a new object per
  // render would make useStage's present() cache miss for no reason.
  const keySignature = keys.join("|");
  const intent = useMemo(() => createIntent(live), [keySignature]);

  // The tree's default transition applies where this component names none: MotionConfig's
  // whole purpose is that a host writes `transition` once.
  const config = useMotionConfig();
  const effectiveTransition = transition ?? config?.transition;
  const policy = policyFromTransition(effectiveTransition);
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
  // The layout prop is a single-element FLIP against the previous commit. `layoutId` is
  // refused because matching two elements needs both boxes in one commit, which React
  // never shows; the scene does that, and this surface does not pretend to.
  const layoutMode =
    layout === true ? "both" : layout === "position" || layout === "size" ? layout : "both";
  const layoutNode = useRef<HTMLElement | null>(null);
  const layoutAttach = useCallback((node: Element | null) => {
    layoutNode.current = node instanceof HTMLElement ? node : null;
  }, []);
  // A layoutId implies a layout animation: the name is what makes the arrival start from its
  // predecessor's box, so a host that writes only layoutId still gets a transition.
  useLayoutFlip(
    layoutNode,
    (layout !== undefined && layout !== false) || layoutId !== undefined,
    layoutMode,
    layoutId,
    layoutDependency,
  );

  // whileInView and the viewport callbacks share one observation: the props that ask
  // for either get the same createInView, the same `viewport` tuning, and one
  // IntersectionObserver where the platform has one. The callbacks live in a ref so
  // an inline arrow does not tear the observer down every render.
  const wantsViewport =
    whileInView !== undefined || onViewportEnter !== undefined || onViewportLeave !== undefined;
  const viewportCallbacks = useRef({ enter: onViewportEnter, leave: onViewportLeave });
  viewportCallbacks.current = { enter: onViewportEnter, leave: onViewportLeave };
  useIsomorphicLayoutEffect(() => {
    const node = layoutNode.current;
    if (node === null || !wantsViewport || typeof window === "undefined") return;
    // `amount: "some"` is the observer's any-part default; "all" is the last threshold.
    const amount =
      viewport?.amount === "some" || viewport?.amount === undefined
        ? undefined
        : viewport.amount === "all"
          ? 1
          : viewport.amount;
    const inView = createInView(node, {
      frame: loop,
      ...(viewport?.once === undefined ? {} : { once: viewport.once }),
      ...(amount === undefined ? {} : { amount }),
      ...(viewport?.margin === undefined ? {} : { margin: viewport.margin }),
    });
    const stop = inView.subscribe((visible: boolean, entry?: IntersectionObserverEntry) => {
      if (inViewRef.current === visible) return;
      inViewRef.current = visible;
      const callbacks = viewportCallbacks.current;
      if (visible) callbacks.enter?.(entry);
      else callbacks.leave?.(entry);
      stageRef.current?.request();
    });
    inViewRef.current = inView.inView;
    return () => {
      stop();
      inView.dispose();
      inViewRef.current = false;
    };
  }, [loop, wantsViewport, whileInView, viewport?.once, viewport?.amount, viewport?.margin]);

  useDragProp(
    layoutNode,
    drag !== undefined && drag !== false,
    {
      id: (props as { id?: string }).id,
      axis: drag === "x" || drag === "y" ? drag : undefined,
      constraints: dragConstraints,
      elastic: dragElastic,
      momentum: dragMomentum,
      snapToOrigin: dragSnapToOrigin,
      controls: dragControls,
      onStart: onDragStart,
      onDrag,
      onEnd: onDragEnd,
    },
    frame,
    draggingRef,
    () => stageRef.current?.request(),
  );

  const mergedRef = useMemo(
    () => mergeRefs<Element>(handle.ref, attachGesture, hostRef as Ref<Element> | undefined, layoutAttach),
    [handle.ref, attachGesture, hostRef, layoutAttach],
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
    const element = createElement(tag, {
      ...render.domProps,
      ref: render.ref,
      style: render.style,
      children: render.children,
    });
    // A string `animate` is a variant name, and a variant propagates: the child below reads
    // this context when it has no `animate` of its own. A target object propagates nothing,
    // because there is no name for a child to adopt.
    const name = typeof props.animate === "string" ? props.animate : undefined;
    if (name === undefined) {
      return element;
    }
    const inherited: InheritedVariant = {
      name,
      variants: props.variants,
      transition: props.transition,
    };
    return createElement(InheritedVariantContext.Provider, { value: inherited }, element);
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
  /**
   * false disables enter animations on the children the first commit renders;
   * children added later still animate in (the reference's rule, GAPS.10).
   * A variant label is refused: naming one child's initial variant is the
   * child's own `initial` prop to write.
   */
  readonly initial?: boolean;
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
  const { children, mode, initial, onExitComplete, frame } = props;
  if (mode === "popLayout") {
    refuse(
      'AnimatePresence mode="popLayout" has no counterpart: the engine\'s keep mode is what replaces it (GAPS.10)',
    );
  }
  if (initial !== undefined && typeof initial !== "boolean") {
    refuse(
      "AnimatePresence initial accepts only a boolean: a variant label belongs on the child's own initial prop (GAPS.10)",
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
  // The reference's rule: initial={false} reaches only the children the first
  // commit renders, so the flag flips after that commit and children added
  // later animate in normally.
  const isInitialRender = useRef(true);
  useIsomorphicLayoutEffect(() => {
    isInitialRender.current = false;
  }, []);
  const skipEnter = initial === false && isInitialRender.current;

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
        {
          key: entry.key,
          value: { presence: list, key: entry.key, phase: entry.phase, skipEnter },
        },
        element,
      ),
    );
  }
  // A fragment, so no wrapper element is added to the host's layout: AnimatePresence is a
  // scope over children, never a box around them.
  return createElement(Fragment, null, renderedEntries);
}

/**
 * The reference's useIsPresent: whether this component is still in the tree.
 *
 * True outside AnimatePresence (there is nothing to leave), and true through
 * "entering" and "present" inside it — false only once the key is exiting, the
 * same bit the reference's isPresent reports. The tuple form, usePresence, is
 * not exported: its safeToRemove seam needs a manual-completion path in the
 * presence machine that does not exist, and a tuple without it would lie
 * (GAPS.13).
 */
export function useIsPresent(): boolean {
  const presence = useContextMotionPresence();
  return presence === null || presence.phase !== "exiting";
}

/**
 * A `drag` prop on one element: the engine's controller, attached to this node alone.
 *
 * The reference's drag is a value graph — a MotionValue per axis, a constraint solver, an
 * inertia launcher. The engine's is a controller: it measures, collides, plans, and
 * reports; the transform the host sees is `snapshot.delta`. What this hook does is the
 * wiring — one space, one controller, one node, an element that follows the delta while a
 * drag is live and reports the three callbacks — and nothing about the physics, because
 * the engine already has it.
 *
 * Constraints are applied as CSS-free arithmetic on the delta: a number bounds that axis, a
 * ref bounds it to an element's box, an object names each bound. That is the same
 * vocabulary as the reference's `dragConstraints` without the value graph underneath.
 */
/** What a host receives through `dragControls`. */
export interface DragControlsHandle {
  /**
   * Begins a drag programmatically: a synthetic pointerdown at the event's
   * coordinates (the element's centre when omitted) goes through the same
   * pipeline a real press does, so the tracker's activation constraints still
   * apply — a distance-constrained drag needs movement after start(), exactly
   * as a real press does.
   */
  start(event?: { readonly clientX?: number; readonly clientY?: number }): void;
  /** Ends a live drag where it is. */
  stop(): void;
  /** Ends a live drag and reports why. */
  cancel(reason?: string): void;
}

interface DragHookOptions {
  /** The id this element registers under inside a DndContext. */
  readonly id?: string | undefined;
  readonly axis?: "x" | "y" | undefined;
  readonly constraints?: number | { readonly left?: number; readonly right?: number; readonly top?: number; readonly bottom?: number } | undefined;
  readonly elastic?: number | undefined;
  readonly momentum?: boolean | number | undefined;
  readonly snapToOrigin?: boolean | undefined;
  readonly controls?:
    | {
        start?: (event?: { readonly clientX?: number; readonly clientY?: number }) => void;
        stop?: () => void;
        cancel?: (reason?: string) => void;
      }
    | undefined;
  readonly onStart?: (() => void) | undefined;
  readonly onDrag?: (() => void) | undefined;
  readonly onEnd?: (() => void) | undefined;
}

function useDragProp(
  nodeRef: { readonly current: HTMLElement | null },
  enabled: boolean,
  options: DragHookOptions,
  frame: FrameLoop | undefined,
  dragging: { current: boolean },
  onPhaseChange: () => void,
): void {
  const loop = compatFrame(frame);
  // The callbacks live in refs so a host's inline arrow does not re-attach the node on
  // every render (attach/unattach per frame would cancel a live drag).
  const latest = useRef(options);
  latest.current = options;
  // Inside a DndContext the drag joins that context's space and controller instead of
  // making its own: two controllers over one document would each measure the same nodes and
  // answer two different `over` ids, and a `motion.div drag` dropped among `useSortable`
  // rows would be invisible to them. `useContext` directly, not useDragContext, because a
  // motion component outside a provider is ordinary and must not throw.
  const outer = useContext(DragContext);

  useIsomorphicLayoutEffect(() => {
    const node = nodeRef.current;
    if (!enabled || node === null || typeof window === "undefined") return;
    // One controller per drag: the context's when there is one, a private one otherwise.
    const shared = outer?.engine ?? null;
    const space = shared?.space ?? createDragSpace(window.document);
    const controller = shared?.controller ?? createDragController({ space, frame: loop });
    const ownsController = shared === null;
    let travel = { x: 0, y: 0 };
    // Momentum needs a velocity, and the controller's snapshot does not carry one, so the
    // hook samples its own: the last two deltas over the time between them. That is the same
    // arithmetic the runtime's pointer tracker does, kept here because the tracker is not on
    // the controller's public surface.
    let lastSample = { x: 0, y: 0, t: 0 };
    let velocity = { x: 0, y: 0 };
    const restore = { transform: node.style.transform, transition: node.style.transition };

    const constrain = (delta: { x: number; y: number }): { x: number; y: number } => {
      const current = latest.current;
      const axis = current.axis;
      let x = axis === "y" ? 0 : delta.x;
      let y = axis === "x" ? 0 : delta.y;
      const constraints = current.constraints;
      if (constraints !== undefined) {
        const bounds =
          typeof constraints === "number"
            ? { left: -constraints, right: constraints, top: -constraints, bottom: constraints }
            : {
                left: constraints.left === undefined ? Number.NEGATIVE_INFINITY : constraints.left,
                right: constraints.right === undefined ? Number.POSITIVE_INFINITY : constraints.right,
                top: constraints.top === undefined ? Number.NEGATIVE_INFINITY : constraints.top,
                bottom: constraints.bottom === undefined ? Number.POSITIVE_INFINITY : constraints.bottom,
              };
        const elastic = current.elastic === undefined ? 0 : Math.max(0, current.elastic);
        x = resistAxis(x, bounds.left, bounds.right, elastic);
        y = resistAxis(y, bounds.top, bounds.bottom, elastic);
      }
      return { x, y };
    };

    const stop = controller.subscribe((event) => {
      if (event.type === "start") {
        node.style.transition = "none";
        dragging.current = true;
        // whileDrag reads this ref inside the intent, which the engine samples per frame;
        // asking for a frame is what makes the change visible without a React render.
        onPhaseChange();
        latest.current.onStart?.();
        return;
      }
      if (event.type === "move") {
        const next = constrain(event.snapshot.delta);
        const now = typeof performance === "undefined" ? Date.now() : performance.now();
        const dt = Math.max(1, now - lastSample.t);
        // A delta that jumped (a re-measure, not a pointer move) must not read as a flick:
        // only a plausible per-frame travel updates the velocity.
        const dx = next.x - lastSample.x;
        const dy = next.y - lastSample.y;
        if (Math.abs(dx) < 200 && Math.abs(dy) < 200) {
          velocity = { x: (dx / dt) * 16.7, y: (dy / dt) * 16.7 };
        }
        lastSample = { x: next.x, y: next.y, t: now };
        travel = next;
        node.style.transform = "translate3d(" + String(next.x) + "px, " + String(next.y) + "px, 0)";
        latest.current.onDrag?.();
        return;
      }
      if (event.type === "end" || event.type === "cancel") {
        dragging.current = false;
        onPhaseChange();
        const momentum = latest.current.momentum;
        // A snap-back beats momentum. The reference's `dragSnapToOrigin` means the element
        // returns to where it started, so a throw that carried it away would contradict the
        // prop; both write the same transform, so only one can own it. A cancel snaps back
        // too — the gesture was abandoned, and leaving the element where the pointer left it
        // is the bug the prop exists to prevent.
        const snapBack = latest.current.snapToOrigin === true;
        const started = snapBack
          ? startSnapBack(node, travel)
          : event.type === "end" && momentum !== undefined && momentum !== false
            ? startMomentum(node, travel, velocity, momentum === true ? 0.8 : momentum, latest.current.constraints, () => travel)
            : false;
        if (!started) {
          node.style.transition = "transform 160ms cubic-bezier(0.2, 0, 0, 1)";
          node.style.transform = "translate3d(" + String(travel.x) + "px, " + String(travel.y) + "px, 0)";
        }
        latest.current.onEnd?.();
      }
    });

    // A draggable is also a drop target: a `motion.div drag` among sortable rows has to be
    // something the other rows can be dropped onto, or the plan would route around it.
    //
    // The id has to be unique per element, and a private controller needs no registry entry
    // at all (nothing else would collide with it). A shared one does, so an element without
    // an `id` gets one from a counter — the alternative was every anonymous draggable
    // claiming "motion-drag" and the second registration throwing.
    const dragId = latest.current.id ?? "motion-drag-" + String(nextDragSerial++);
    const unregisterDroppable =
      shared === null ? undefined : space.registerDroppable({ id: dragId, element: node });
    const detach = controller.attach({ id: dragId, element: node });
    // The host's handle is filled here rather than returned, because the controller only
    // exists while the effect does. Assigning onto the object the host passed keeps the
    // reference stable across renders.
    const controls = latest.current.controls;
    if (controls !== undefined) {
      controls.stop = () => controller.cancel("controls");
      controls.cancel = (reason?: string) => controller.cancel(reason ?? "controls");
      controls.start = (event?: { readonly clientX?: number; readonly clientY?: number }): void => {
        // The programmatic press is a real pointerdown event dispatched on the node, so
        // the tracker's activation constraints, capture guards and document move binding
        // all apply — start() cannot do what a user's press could not. pointerId 1 is
        // the mouse's id, which is what lets the real pointer's moves and release
        // continue the press in a browser.
        const rect = node.getBoundingClientRect();
        const x =
          typeof event?.clientX === "number" && Number.isFinite(event.clientX)
            ? event.clientX
            : rect.left + rect.width / 2;
        const y =
          typeof event?.clientY === "number" && Number.isFinite(event.clientY)
            ? event.clientY
            : rect.top + rect.height / 2;
        const synthetic = new MouseEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          clientX: x,
          clientY: y,
          button: 0,
        });
        // The pointer fields a MouseEvent lacks; defined as own properties because the
        // platform interfaces are read-only.
        Object.defineProperty(synthetic, "pointerId", { value: 1 });
        Object.defineProperty(synthetic, "pointerType", { value: "mouse" });
        Object.defineProperty(synthetic, "isPrimary", { value: true });
        node.dispatchEvent(synthetic);
      };
    }
    return () => {
      detach();
      stop();
      unregisterDroppable?.();
      // A shared controller belongs to the provider: disposing it here would end every other
      // draggable on the page.
      if (ownsController) controller.dispose();
      node.style.transform = restore.transform;
      node.style.transition = restore.transition;
    };
  }, [nodeRef, enabled, loop, outer]);
}


/**
 * Snap the element back to where the drag started, on the engine's spring.
 *
 * The reference's `dragSnapToOrigin` is one line of policy — "return" — and the interesting
 * part is what it returns *on*: a spring, not a tween, because a snap-back that eases out on a
 * fixed duration reads as a UI transition while a spring reads as the element being pulled
 * home. The engine's default spring is the same one every other settle here uses.
 *
 * Both axes are animated from the travel the drag ended at, which is the constrained travel
 * rather than the raw pointer delta: an element dragged past a constraint and released must
 * spring from the edge it was held at, not from where the pointer was.
 *
 * Returns false when there is nothing to animate, so the caller can fall back to a plain write.
 */
function startSnapBack(node: HTMLElement, from: { x: number; y: number }): boolean {
  // Already home: no frame is needed, and animating a zero distance would keep the element's
  // transition attribute busy for a settle that has nothing to settle.
  if (from.x === 0 && from.y === 0) return false;
  const driver = createBrowserDriver();
  const start = driver.scheduler.now();
  // Velocity is zero, not the release velocity: a snap-back is "the element was let go and
  // returns", so carrying the throw's speed into it would make the same gesture mean two
  // things at once. The reference has the same rule — snap-to-origin wins over momentum.
  const x = springSegment({ type: "spring" }, { from: from.x, to: 0, velocity: 0 });
  const y = springSegment({ type: "spring" }, { from: from.y, to: 0, velocity: 0 });
  node.style.transition = "none";

  const tick = (): void => {
    const elapsed = driver.scheduler.now() - start;
    const px = x.at(elapsed).value;
    const py = y.at(elapsed).value;
    node.style.transform = "translate3d(" + String(px) + "px, " + String(py) + "px, 0)";
    if (x.done(elapsed) && y.done(elapsed)) {
      // End on an exact zero: a spring's asymptote reports "close enough", and leaving a
      // fraction of a pixel on the element would make the next drag start from an offset.
      node.style.transform = "translate3d(0px, 0px, 0)";
      return;
    }
    driver.scheduler.request(tick);
  };
  driver.scheduler.request(tick);
  return true;
}


/**
 * Throw the element: an inertia segment per axis, bounded by the drag constraints.
 *
 * The travel is the engine's own `inertiaSegment`, sampled on a frame like every other
 * animation here, and each axis is clamped by the same bounds the drag used. Returns false
 * when there is nothing to throw (no velocity, or the host said no momentum), so the caller
 * can fall back to its settle.
 */
function startMomentum(
  node: HTMLElement,
  from: { x: number; y: number },
  velocity: { x: number; y: number },
  momentum: number,
  constraints: DragHookOptions["constraints"],
  readTravel: () => { x: number; y: number },
): boolean {
  const power = Math.min(1, Math.max(0, momentum));
  if (power === 0) return false;
  const speed = Math.hypot(velocity.x, velocity.y);
  // Below one pixel per frame the release was a stop, not a throw.
  if (speed < 1) return false;
  const bounds =
    typeof constraints === "number"
      ? { left: -constraints, right: constraints, top: -constraints, bottom: constraints }
      : constraints === undefined
        ? {}
        : constraints;
  const limit = (value: number, low: number | undefined, high: number | undefined): number => {
    if (low !== undefined && value < low) return low;
    if (high !== undefined && value > high) return high;
    return value;
  };
  const segments = {
    x: inertiaSegment(
      { type: "inertia", power, ...(bounds.left === undefined ? {} : { min: bounds.left }), ...(bounds.right === undefined ? {} : { max: bounds.right }) },
      { from: from.x, to: from.x, velocity: velocity.x },
    ),
    y: inertiaSegment(
      { type: "inertia", power, ...(bounds.top === undefined ? {} : { min: bounds.top }), ...(bounds.bottom === undefined ? {} : { max: bounds.bottom }) },
      { from: from.y, to: from.y, velocity: velocity.y },
    ),
  };
  const driver = createBrowserDriver();
  const start = driver.scheduler.now();
  let handle: number | undefined;
  let cancelled = false;
  const tick = (): void => {
    if (cancelled) return;
    const elapsed = driver.scheduler.now() - start;
    const doneX = segments.x.done(elapsed);
    const doneY = segments.y.done(elapsed);
    const x = limit(segments.x.at(elapsed).value, bounds.left, bounds.right);
    const y = limit(segments.y.at(elapsed).value, bounds.top, bounds.bottom);
    node.style.transition = "none";
    node.style.transform = "translate3d(" + String(x) + "px, " + String(y) + "px, 0)";
    if (doneX && doneY) {
      readTravel();
      return;
    }
    handle = driver.scheduler.request(tick);
  };
  handle = driver.scheduler.request(tick);
  return handle !== undefined;
}

/** Distinguishes anonymous draggables inside one shared controller. */
let nextDragSerial = 1;

/** One axis of a constraint, with an elastic overshoot that approaches the bound. */
function resistAxis(value: number, min: number, max: number, elastic: number): number {
  if (elastic <= 0) {
    return Math.min(max, Math.max(min, value));
  }
  const stretch = elastic * 0.55;
  if (value > max) return max + Math.tanh((value - max) / stretch) * stretch;
  if (value < min) return min - Math.tanh((min - value) / stretch) * stretch;
  return value;
}

// ---------------------------------------------------------------------------
// useScroll: the page's or a container's position, as a facade
// ---------------------------------------------------------------------------

/** What `useScroll` reports. The reference's shape, minus the value graph. */
export interface ScrollFacade {
  /** Vertical position in px. */
  readonly scrollY: MotionValueFacade<number>;
  /** Horizontal position in px. */
  readonly scrollX: MotionValueFacade<number>;
  /** Progress through the scrollable length on the sampled axis, 0..1. */
  readonly scrollYProgress: MotionValueFacade<number>;
  /** Re-measure: call it after content changed size without a scroll. */
  resample(): void;
}

/**
 * The scroll position of the page, or of one container, as facades.
 *
 * The engine's `createScrollSource` does the work — it samples on a frame, coalesces a
 * burst into one read, and reports only when a number changed. What this hook adds is
 * lifetime (one source per component, disposed with it) and the facade shape, so a host
 * that already writes `scrollY.on(...)` keeps writing it.
 *
 * A source is a sensor, so it needs a loop: the same `frame` prop the motion components
 * take, for the same reason (GAPS.0 — passing one frame keeps the read-before-write order
 * a single guarantee).
 */
export function useScroll(options: {
  readonly container?: { readonly current: Element | null } | Element | null;
  readonly frame?: FrameLoop;
  readonly axis?: "x" | "y" | "both";
} = {}): ScrollFacade {
  const loop = compatFrame(options.frame);
  const rawTarget =
    options.container !== undefined && options.container !== null && "current" in options.container
      ? (options.container as { readonly current: Element | null }).current
      : (options.container as Element | null | undefined);
  // null is "not mounted yet"; the source takes undefined for "the viewport".
  const target: Element | undefined = rawTarget ?? undefined;
  const y = useMotionValue(0);
  const x = useMotionValue(0);
  const progress = useMotionValue(0);
  const sourceRef = useRef<{ source: ReturnType<typeof createScrollSource>; target: Element | undefined } | null>(null);

  useIsomorphicLayoutEffect(() => {
    if (typeof window === "undefined") return;
    const source = createScrollSource({
      frame: loop,
      ...(target === undefined ? {} : { container: target }),
      ...(options.axis === undefined ? {} : { axis: options.axis }),
      name: "useScroll",
    });
    sourceRef.current = { source, target };
    const stop = source.subscribe((state) => {
      y.set(state.y);
      x.set(state.x);
      progress.set(state.progress);
    });
    y.set(source.y);
    x.set(source.x);
    progress.set(source.progress);
    return () => {
      stop();
      source.dispose();
      sourceRef.current = null;
    };
  }, [loop, target, options.axis, y, x, progress]);

  return {
    scrollY: y,
    scrollX: x,
    scrollYProgress: progress,
    resample: () => sourceRef.current?.source.request(),
  };
}

// ---------------------------------------------------------------------------
// useAnimate: imperative animation with playback
// ---------------------------------------------------------------------------

/**
 * A running animation, as the host holds it.
 *
 * The reference's `useAnimate` returns a playback handle with `play`, `pause`, `stop`,
 * `time`, `speed` and `then`. What exists here is the half that means something without a
 * value graph: the animation travels from its current painted value to the target under
 * the engine's own segment, and the handle can stop it, jump to the end, or report when it
 * settled. `play()` after `pause()` restarts the remaining travel, and `speed` retimes it —
 * both are the same segment re-issued from where the screen is, which is what the engine
 * does for any interruption.
 */
export interface AnimatePlayback {
  /** Resolves when the travel lands, or at once when it is stopped. */
  then(resolve: () => void): void;
  /** Stop where it is and let it settle there. */
  stop(): void;
  /** Stop and jump to the target. */
  finish(): void;
  /** Nothing travels: there is no queued work to resume, so this is a no-op that reads true. */
  readonly paused: boolean;
}

/**
 * The animate function a `useAnimate` scope hands out: `(element, keyframes, options?)`.
 *
 * `keyframes` is the reference's shape — `{ opacity: [0, 1] }` — and every property must be
 * numeric or a two-number array. A property the engine cannot interpolate throws, because a
 * silent no-op is the failure this whole module refuses.
 */
export type ScopedAnimate = (
  element: Element | null,
  keyframes: Readonly<Record<string, number | readonly number[]>>,
  options?: { readonly duration?: number; readonly ease?: readonly [number, number, number, number] },
) => AnimatePlayback;

/**
 * An imperative animation scope, for a host that animates on an event rather than on a prop.
 *
 * The scope ref is accepted and unused: the engine writes to the element the host names, so
 * there is nothing to scope. `animate` returns a handle whose `then` resolves when the last
 * property lands, which is how a host sequences two calls.
 */
export function useAnimate(): [React.RefObject<null>, ScopedAnimate] {
  const scope = useRef<null>(null);
  const animateFn = useCallback<ScopedAnimate>((element, keyframes, options) => {
    const target = element;
    if (target === null) {
      return { then: (resolve) => resolve(), stop: () => undefined, finish: () => undefined, paused: true };
    }
    const node = target as HTMLElement;
    const entries = Object.entries(keyframes);
    if (entries.length === 0) {
      return { then: (resolve) => resolve(), stop: () => undefined, finish: () => undefined, paused: true };
    }
    const durationMs = options?.duration === undefined ? DEFAULT_TWEEN_MS : options.duration * 1000;
    const driver = createBrowserDriver();
    const frames = entries.map(([property, value]) => {
      const values = Array.isArray(value) ? [...value] : [value as number];
      if (values.some((entry) => typeof entry !== "number" || !Number.isFinite(entry))) {
        refuse(
          "useAnimate keyframes for " + property + " must be numbers; a colour or a string needs a policy this scope does not create",
        );
      }
      // One value is a constant, two is a tween, more is a multi-stop keyframe. The
      // engine's keyframesSegment takes all three, so this scope does not have to
      // refuse the long form any more.
      const numeric = values as number[];
      const from = numeric[0] as number;
      const to = numeric[numeric.length - 1] as number;
      return { property, values: numeric, from, to };
    });
    const cancel = { current: false };
    let settled = false;
    const done = (): void => {
      settled = true;
    };
    // One start per property, on the engine's loop. A multi-stop array travels through the
    // engine's own keyframes segment, so a host's three-value "pulse" is the same code path
    // as its two-value tween.
    const running = frames.map((frame) => {
      if (frame.values.length > 2) {
        return animateKeyframes(node, frame.property, frame.values, durationMs, options?.ease);
      }
      return animate({
        from: frame.from,
        to: frame.to,
        driver,
        easing:
          options?.ease === undefined
            ? easeOutCubic
            : cubicBezier(options.ease[0], options.ease[1], options.ease[2], options.ease[3]),
        durationMs,
        onUpdate: (value: number) => {
          if (!cancel.current) writeNumeric(node, frame.property, value);
        },
        onComplete: () => {
          if (!cancel.current) writeNumeric(node, frame.property, frame.to);
        },
      });
    });
    const waiters: (() => void)[] = [];
    void Promise.all(running.map((animation) => animation.finished)).then(() => {
      done();
      for (const waiter of waiters) waiter();
    });
    return {
      then: (resolve) => {
        if (settled) {
          resolve();
          return;
        }
        waiters.push(resolve);
      },
      stop: () => {
        cancel.current = true;
        for (const animation of running) animation.stop();
        done();
      },
      finish: () => {
        cancel.current = true;
        for (const animation of running) animation.stop();
        for (const frame of frames) writeNumeric(node, frame.property, frame.to);
        done();
      },
      paused: false,
    };
  }, []);
  return [scope, animateFn];
}

/**
 * The driver for a browser animation: the motion package's own scheduler, and the
 * reduced-motion answer read from the media query.
 *
 * A host that needs a scripted clock (a test, a deterministic recording) passes its own
 * `animate` call rather than this scope; that is why the driver is built here instead of
 * being read from a global inside the motion package.
 */
function createBrowserDriver(reduced?: () => boolean): Driver {
  return {
    scheduler: createScheduler(),
    reducedMotion:
      reduced ??
      (() =>
        typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)").matches : false),
  };
}


/**
 * A multi-stop keyframe animation for one property, driven by the engine's segment.
 *
 * `keyframesSegment` samples the whole curve at a time, so this writes `style` per frame
 * from that sample rather than starting one segment per pair of values. The handle is the
 * same shape `animate` returns, which is what lets the caller treat both the same way.
 */
function animateKeyframes(
  node: HTMLElement,
  property: string,
  values: readonly number[],
  durationMs: number,
  ease: readonly [number, number, number, number] | undefined,
): Animation {
  const driver = createBrowserDriver();
  const segment = keyframesSegment(
    {
      type: "keyframes",
      values,
      durationMs,
      ...(ease === undefined ? {} : { ease: cubicBezier(ease[0], ease[1], ease[2], ease[3]) }),
    },
    { from: values[0] as number, to: values[values.length - 1] as number, velocity: 0 },
  );
  let stop = false;
  let handle: number | undefined;
  let resolveFinished: (() => void) | undefined;
  const finished = new Promise<void>((resolve) => {
    resolveFinished = resolve;
  });
  // The same playback model `animate` runs: one integrated clock, rate for
  // speed/reverse, elapsed for pause/time. `stop` doubles as the done flag.
  const spanMs = segment.durationMs;
  let elapsedMs = 0;
  let lastNow = driver.scheduler.now();
  let rate = 1;
  let playing = true;

  const endMotion = (atEnd: boolean): void => {
    stop = true;
    if (handle !== undefined) {
      driver.scheduler.cancel(handle);
      handle = undefined;
    }
    // The boundary value is written exactly, not sampled: a segment's last
    // stop must land on the requested keyframe, epsilon and all.
    writeNumeric(node, property, atEnd ? (values[values.length - 1] as number) : (values[0] as number));
    resolveFinished?.();
  };

  const tick = (now: number): void => {
    handle = undefined;
    if (stop || !playing) return;
    elapsedMs += (now - lastNow) * rate;
    lastNow = now;
    // Boundaries are rate-aware: a reversed motion parked at the top by a time
    // jump must travel back, not complete forwards; a frozen rate (speed 0)
    // reaches neither and keeps sampling its held position.
    if (rate > 0 && (elapsedMs >= spanMs || segment.done(elapsedMs))) {
      endMotion(true);
      return;
    }
    if (rate < 0 && elapsedMs <= 0) {
      endMotion(false);
      return;
    }
    writeNumeric(node, property, segment.at(elapsedMs).value);
    if (stop || !playing) return;
    handle = driver.scheduler.request(tick);
  };
  handle = driver.scheduler.request(tick);
  return {
    get done() {
      return stop;
    },
    stop: () => {
      if (stop) return;
      stop = true;
      if (handle !== undefined) {
        driver.scheduler.cancel(handle);
        handle = undefined;
      }
      resolveFinished?.();
    },
    finished,
    pause: () => {
      playing = false;
      if (handle !== undefined) {
        driver.scheduler.cancel(handle);
        handle = undefined;
      }
    },
    play: () => {
      if (stop || playing) return;
      playing = true;
      lastNow = driver.scheduler.now();
      handle = driver.scheduler.request(tick);
    },
    reverse: () => {
      if (stop) return;
      rate = rate === 0 ? -1 : -rate;
    },
    get time() {
      return Math.min(Math.max(elapsedMs, 0), spanMs);
    },
    set time(ms: number) {
      if (stop || !Number.isFinite(ms)) return;
      elapsedMs = Math.min(Math.max(ms, 0), spanMs);
      writeNumeric(node, property, segment.at(elapsedMs).value);
    },
    get speed() {
      return rate;
    },
    set speed(value: number) {
      if (!Number.isFinite(value)) {
        throw new RangeError(`animate speed must be finite, received ${value}`);
      }
      rate = value;
    },
  };
}

/** One numeric CSS property written from a track value. */
function writeNumeric(node: HTMLElement, property: string, value: number): void {
  (node.style as unknown as Record<string, string>)[property] = String(value);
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
  /**
   * Travel to a value on the engine's loop instead of jumping.
   *
   * This is the one part of the reference's value graph that transfers without the graph:
   * a MotionValue here stays a value plus a listener set, and `animate` is an ordinary
   * tween over it that calls `set` per frame. What it does NOT do is drive a *track* — a
   * stage's track reads host state, not a facade — so a value animated this way moves
   * whatever reads the facade and nothing else. A number facade is the case: `opacity`
   * set on an element from a subscription, a scroll offset, a progress read. Interrupting
   * re-issues from the value it is at, which is the continuity the engine gives a segment.
   */
  animate(to: T, options?: { readonly duration?: number; readonly ease?: Easing }): AnimatePlayback;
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
    animate(to, options) {
      if (typeof store.value !== "number" || typeof to !== "number") {
        // A non-numeric value has no distance to travel; the honest answer is to land.
        write(to);
        return { then: (resolve) => resolve(), stop: () => undefined, finish: () => undefined, paused: true };
      }
      const from = store.value;
      const target = to;
      const cancel = { current: false };
      const running = animate({
        from,
        to: target,
        driver: createBrowserDriver(),
        easing: options?.ease ?? easeOutCubic,
        durationMs: options?.duration === undefined ? DEFAULT_TWEEN_MS : options.duration * 1000,
        onUpdate: (value: number) => {
          if (!cancel.current) write(value as T);
        },
        onComplete: () => {
          if (!cancel.current) write(target as T);
        },
      });
      const waiters: (() => void)[] = [];
      let settled = false;
      void running.finished.then(() => {
        settled = true;
        for (const waiter of waiters) waiter();
      });
      return {
        then: (resolve) => {
          if (settled) {
            resolve();
            return;
          }
          waiters.push(resolve);
        },
        stop: () => {
          cancel.current = true;
          running.stop();
        },
        finish: () => {
          cancel.current = true;
          running.stop();
          write(target as T);
        },
        paused: false,
      };
    },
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

/**
 * The one sensor class this bridge accepts, as the marker a host passes.
 *
 * Not a class: the engine's sensor is a reducer (dnd/sensors.ts createKeyboardSensor), and a
 * class whose constructor installed listeners is the shape this engine deliberately does not
 * have. A host passing it - or a descriptor {sensor: KeyboardSensor} - gets the keyboard
 * path; the token carries no behaviour of its own, which is why it is frozen (GAPS.14).
 */
export interface KeyboardSensorToken {
  readonly sensorKind: "keyboard";
}

/** The keyboard sensor, under the name a dnd-kit host imports. */
export const KeyboardSensor: KeyboardSensorToken = Object.freeze({ sensorKind: "keyboard" });

/**
 * The pointer sensor, under the name a dnd-kit host imports.
 *
 * Same marker shape as the keyboard token: the engine's pointer pipeline is always
 * on (the runtime tracker is the one activation guard per document), so the token
 * carries no behaviour of its own — what it contributes is its descriptor's
 * `activationConstraint`, mapped onto the tracker's constraint list. A bare
 * PointerSensor means dnd-kit's default constraint, `{distance: 0}`: the drag
 * starts on the first move, exactly as the reference's default sensor does
 * (GAPS.14).
 */
export interface PointerSensorToken {
  readonly sensorKind: "pointer";
}

/** The pointer sensor, under the name a dnd-kit host imports. */
export const PointerSensor: PointerSensorToken = Object.freeze({ sensorKind: "pointer" });

/**
 * The mouse-only sensor, under the name a dnd-kit host imports.
 *
 * dnd-kit's MouseSensor is a separate sensor class whose activator is
 * `mousedown`: with only it in the list a touch or pen press never becomes a
 * drag. This bridge's pointer pipeline is one tracker for every pointer type,
 * so the token contributes what the class split means here — a claim on
 * `pointerType: "mouse"` presses only — plus the same activationConstraint
 * mapping PointerSensor takes. The right-button refusal the reference's
 * activator makes is already the tracker's own guard for every pointer drag
 * (GAPS.14).
 */
export interface MouseSensorToken {
  readonly sensorKind: "mouse";
}

/** The mouse sensor, under the name a dnd-kit host imports. */
export const MouseSensor: MouseSensorToken = Object.freeze({ sensorKind: "mouse" });

/**
 * The touch-only sensor, under the name a dnd-kit host imports.
 *
 * dnd-kit's TouchSensor activates on `touchstart` and refuses a gesture that
 * begins with several fingers; the tracker's `isPrimary` guard is the same
 * refusal in pointer-event terms — a second finger's press never starts, and
 * the first keeps its own. Like its siblings the token claims only
 * `pointerType: "touch"` presses; the canonical dnd-kit touch recipe —
 * `{delay: 250, tolerance: 5}` — passes through activationConstraint
 * unchanged, and a bare token takes the same `{distance: 0}` default the
 * other pointer sensors do (GAPS.14).
 */
export interface TouchSensorToken {
  readonly sensorKind: "touch";
}

/** The touch sensor, under the name a dnd-kit host imports. */
export const TouchSensor: TouchSensorToken = Object.freeze({ sensorKind: "touch" });

/**
 * The sortable coordinate getter a dnd-kit host passes beside the keyboard sensor.
 *
 * Accepted and ignored, by design: in dnd-kit the getter decides which row the keyboard
 * drag has moved onto; here the controller's plan decides, from the rects it measured, so
 * the getter has no work left that would not be a second opinion about the insertion slot
 * (GAPS.14).
 */
export interface KeyboardCoordinateMark {
  readonly coordinates: "sortable";
}

/** The coordinate getter a keyboard descriptor may name. It changes nothing. */
export const sortableKeyboardCoordinates: KeyboardCoordinateMark = Object.freeze({ coordinates: "sortable" });

/**
 * The sortable strategies a host passes to SortableContext (or, by mistake, as
 * collisionDetection), as the tokens this bridge can recognise.
 *
 * A dnd-kit strategy is a function over the item list dnd-kit computes. This engine's plan
 * is measured slots and the order they take (dnd/live/plan.ts), so there is no item list to
 * hand a strategy, and a function called with the wrong argument shape would answer
 * nonsense. The tokens are constants a host's import resolves to, so the call that passes
 * one is accepted and does nothing, and the plan still runs (GAPS.15, GAPS.19).
 */
export interface SortingStrategyToken {
  readonly sorting: "vertical" | "horizontal" | "grid";
}

/** verticalListSortingStrategy, as a token this bridge accepts and ignores. */
export const verticalListSortingStrategy: SortingStrategyToken = Object.freeze({ sorting: "vertical" });

/** rectSortingStrategy, as a token this bridge accepts and ignores. */
export const rectSortingStrategy: SortingStrategyToken = Object.freeze({ sorting: "grid" });

/**
 * horizontalListSortingStrategy, as a token this bridge accepts and ignores.
 *
 * The third strategy name a dnd-kit host imports (the codemod routes every one of them to
 * this file rather than deleting the import, because a host may still reference the token
 * as a default parameter - GAPS.19). It changes nothing, like its two siblings.
 */
export const horizontalListSortingStrategy: SortingStrategyToken = Object.freeze({ sorting: "horizontal" });

/**
 * dnd-kit's SensorOptions, refused by type.
 *
 * A sensor descriptor's options describe a sensor class: an activation constraint, a
 * keyboard code map, a scroll behaviour. This bridge takes one sensor and reads none of
 * them - activation is DndContext's own prop, where the engine's tracker owns the one
 * guard - so the honest type is one no host can write through. The alternative was an
 * interface with fields this file never reads, which is the compile-clean lie the header
 * refuses. The migration reads this as a decision to make: pass
 * activation={distance, delayMs, tolerance} to DndContext instead (GAPS.14).
 */
export type SensorOptions = never;

/**
 * dnd-kit's SensorDescriptor, refused by type for the same reason as SensorOptions.
 *
 * What a host passes instead is a bare KeyboardSensor, a bare {sensor: KeyboardSensor}
 * descriptor, or a descriptor with {coordinateGetter: sortableKeyboardCoordinates}; the
 * sensors prop is typed readonly unknown[] on purpose, because narrowing it to this
 * bridge's shape is exactly the sensor-class surface it does not have (GAPS.14).
 */
export type SensorDescriptor<T extends SensorOptions = SensorOptions> = never;

/**
 * The attributes a draggable spreads on its element, in dnd-kit's shape.
 *
 * Every field is optional because the bag is empty unless the context was given a keyboard
 * sensor: advertising role="button" and a tabIndex over a drag that cannot be driven from
 * the keyboard is the lie GAPS.16 refuses. With the sensor present the four fields are the
 * whole bag, and they are what makes the row reachable by Tab and describable by a screen
 * reader.
 */
export interface DraggableAttributes {
  readonly role?: "button";
  readonly tabIndex?: number;
  readonly "aria-roledescription"?: "draggable";
  readonly "aria-describedby"?: string;
}

/** The collision strategies a dnd-kit host can name instead of importing one. */

export type CollisionName = "closestCenter" | "closestCorners" | "rectIntersection" | "pointerWithin";

// ---------------------------------------------------------------------------
// The collision vocabulary a dnd-kit host imports
// ---------------------------------------------------------------------------

// The three functions are re-exported exactly as @ui-kit/dnd publishes them, because the
// bridge already accepts them as collisionDetection by name and resolveCollision already
// maps the names onto them: exporting them means a host's existing import line resolves
// instead of becoming an unresolved identifier.
//
// pointerWithin is the engine's FACTORY (a Point becomes a Strategy), which is why it is
// exported here but refused as a collisionDetection string: a name the controller could
// call with a rect is not the same function. Its dnd-kit call shape - pointerWithin(args) -
// is a hand edit, and GAPS.26 says so.
export { closestCenter, closestCorners, pointerWithin, rectIntersection };

/** The engine's collision result: the winning id and its score. See CollisionInput. */
export type { Collision, CollisionInput };
/** The engine's strategy signature: one CollisionInput in, one Collision (or nothing) out. */
export type { Strategy };

/**
 * dnd-kit's ClientRect, as this engine has it: a measured box with x/y/width/height.
 *
 * Deliberately the engine's Rect, not dnd-kit's {width, height, top, left, right, bottom}:
 * the boxes this bridge hands out (useDroppable().rect) are measured through the runtime's
 * rect cache, which keeps x/y/width/height and no edges (GAPS.23). A host that reads
 * rect.left gets the compile error that names the difference rather than a silent undefined.
 */
export type ClientRect = Rect;

/**
 * dnd-kit's id type. A string here, and refusal rather than coercion for anything else.
 *
 * dnd-kit's UniqueIdentifier is string | number. This engine keys every drag by the string
 * the host registered, so a number would need a coercion at every registry lookup; the type
 * says string and assertId refuses a non-string that reaches a hook from JavaScript, naming
 * the reason (GAPS.26).
 */
export type UniqueIdentifier = string;

/**
 * The listeners bag a draggable returns, in dnd-kit's shape: event name to handler.
 *
 * Empty in this bridge (GAPS.16), and typed as an open record so an empty bag and a host's
 * own spread both compile. dnd-kit's own name for the type, so a host's annotation resolves.
 */
export type DraggableSyntheticListeners = Readonly<Record<string, (event: Event) => void>>;

/**
 * A dnd-kit sensor descriptor, as useSensor builds it.
 *
 * Not SensorDescriptor, which stays never on purpose (above): that type is dnd-kit's
 * class-shaped descriptor and this file refuses the class surface. This is the VALUE shape
 * useSensor returns and assertSensors validates - {sensor, options} - with the sensor left
 * unknown because any class (the keyboard token, a pointer sensor class a host still
 * imports) is a value this bridge can only refuse by identity at the provider (GAPS.26).
 */
export interface SensorBag {
  readonly sensor: unknown;
  readonly options?: Readonly<Record<string, unknown>>;
}

/**
 * dnd-kit's useSensor: identity, so the descriptor is the one the host asked for.
 *
 * The honest option, stated here because the spec for this bridge allowed either: this
 * COMPILES and the refusal happens at DndContext with the existing GAPS.14 message naming
 * activation={distance, delayMs, tolerance}. The alternative - make useSensor return never -
 * would be a type that lies about a value the function really builds, and the sensors prop
 * is readonly unknown[] anyway, so the provider is already the one gate.
 */
export function useSensor(sensor: unknown, options?: Readonly<Record<string, unknown>>): SensorBag {
  return useMemo(
    () => (options === undefined ? Object.freeze({ sensor }) : Object.freeze({ sensor, options })),
    [sensor, options],
  );
}

/** dnd-kit's useSensors: the descriptor list, unchanged. Validated by DndContext. */
export function useSensors(...sensors: readonly SensorBag[]): readonly SensorBag[] {
  return sensors;
}

/**
 * The layout-change question dnd-kit's AnimateLayoutChanges asks, accepted and ignored.
 *
 * A per-key layout animation is the plan's job here and the plan is measured slots, so the
 * bridge never calls this function. The argument shape is the one a dnd-kit host's function
 * reads (isSorting and wasDragging are the two fields a host's own composition touches),
 * with an open record for the rest: a host keeps its code, loses nothing, and the plan runs.
 */
export interface AnimateLayoutChangesArgs {
  readonly isSorting: boolean;
  readonly wasDragging: boolean;
  readonly [field: string]: unknown;
}

/**
 * Whether a displaced row animates, and how.
 *
 * `true` animates the plan's offset with the engine's tween on the injected frame loop; a
 * function is asked per move (dnd-kit's shape, called with no arguments). `false` and
 * `undefined` leave the movement to the CSS transition this surface has always written.
 */
export type AnimateLayoutChanges = boolean | ((args: AnimateLayoutChangesArgs) => boolean);

/**
 * dnd-kit's defaultAnimateLayoutChanges, accepted and ignored.
 *
 * It answers false - "do not animate a layout change" - because this bridge does no layout
 * animation to gate; a host that composes it with its own condition keeps compiling and the
 * answer changes nothing (GAPS.26).
 */
export const defaultAnimateLayoutChanges: AnimateLayoutChanges = () => false;

/**
 * dnd-kit's DropAnimationOptions: the object form of the drop animation.
 *
 * `duration` and `easing` are honoured; `sideEffects` and `keyframes` are accepted so a
 * host's annotation resolves, and ignored: side effects are the host's own styles to
 * write, and a keyframes override is the function form's job (GAPS.20).
 */
export interface DropAnimationOptions {
  readonly duration?: number;
  readonly easing?: string;
  readonly sideEffects?: unknown;
  readonly keyframes?: unknown;
}

/**
 * What a host's drop-animation function is handed — the honest subset of the
 * reference's context, under the reference's own field names where they map.
 *
 * `from`/`to` are viewport top-left positions in pixels: where the overlay was
 * released and where the dragged element now lives. `element` is the source
 * draggable's node when it is still mounted, `overlay`/`feedbackElement` the
 * portalled box the bridge is animating (one handle, two names — the reference
 * splits them because its feedback can differ from the overlay it portals),
 * `source` the dragged node's public facts rather than its Draggable instance,
 * and `moved` whether the drag travelled at all — the same fact the
 * reference's `moved` reports, computed from the final delta.
 *
 * `placeholder` is always null: this bridge keeps the source row mounted and
 * dims it through isDragging instead of swapping in a placeholder clone, so
 * there is no second element to hand over (GAPS.20).
 */
export interface DropAnimationContext {
  readonly active: { readonly id: string; readonly data: Record<string, unknown> };
  /** The dragged node's public facts — id, element, data — not a Draggable instance. */
  readonly source: {
    readonly id: string;
    readonly element: Element;
    readonly data: Record<string, unknown>;
  } | null;
  readonly element: Element | null;
  readonly overlay: HTMLElement | null;
  /** The reference's name for `overlay`. */
  readonly feedbackElement: HTMLElement | null;
  /** Always null here — see the note above (GAPS.20). */
  readonly placeholder: Element | null;
  readonly from: { readonly x: number; readonly y: number };
  readonly to: { readonly x: number; readonly y: number };
  /**
   * The drawn translation the overlay was carrying when the drag ended —
   * pointer travel plus any scroll compensation, the same `delta` the drag
   * events report. The reference's `translate` field, under the same name.
   */
  readonly translate: { readonly x: number; readonly y: number };
  readonly moved: boolean;
}

/** dnd-kit's function form: own the visuals, settle when the returned promise lands. */
export type DropAnimationFunction = (context: DropAnimationContext) => void | Promise<void>;

/** dnd-kit's DropAnimation: options bag or a function that owns the settle. */
export type DropAnimation = DropAnimationOptions | DropAnimationFunction;

/**
 * The per-role disabled bag dnd-kit's hooks accept.
 *
 * A boolean disables both roles; the object disables each role separately, which this
 * bridge DOES honour: useSortable is a draggable and a droppable on one element, so a host
 * that disables only one of them means exactly what it says (GAPS.26).
 */
export type DndDisabled = boolean | { readonly draggable?: boolean; readonly droppable?: boolean };

/**
 * What one DndContext owns: one space, one controller, and the keyboard path over them.
 *
 * The engine is also the one place the hooks read a drag from. It has to be a single object
 * rather than the controller alone, because a drag now has two possible drivers: the
 * controller's pointer pipeline and the keyboard reducer (GAPS.14). Whichever one is running
 * is what `view` reports, so useDraggable, useSortable and DragOverlay never learn which
 * input is behind a drag - the same reason the engine's own sensor interface is a reducer.
 */
interface DragEngine {
  readonly space: DragSpace;
  readonly controller: DragController;
  /** The keyboard path, or null when the context was given no keyboard sensor. */
  readonly keyboard: KeyboardDriver | null;
  /** The id of the instructions element every draggable describes itself by (GAPS.16). */
  readonly describedBy: string;
  /**
   * True while a mounted DragOverlay owns the post-drop settle: the context then
   * leaves the controller in its settling phase on the end event instead of
   * settling immediately, because the settling phase IS the drop animation's
   * window (GAPS.20). Written by the overlay, read by the event handler.
   */
  ownsDropSettle: boolean;
  /**
   * Ends the settling phase and tells the hooks: `controller.settle()` alone moves
   * the snapshot to idle silently, which would leave every subscriber rendering
   * the settling frame forever. The drop flight calls this when its animation
   * lands, the same notify tail every lifecycle event ends with.
   */
  settleDrop(): void;
  /**
   * The drag as it stands: the keyboard lift while one is running, the controller's
   * snapshot otherwise. Cached per event, because useSyncExternalStore compares by identity.
   */
  readonly view: DragView;
  /** Notified once per event, after the host's callbacks. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
  /** Also notified per event, for useDndMonitor's handlers. Returns the unsubscribe. */
  monitor(listener: (event: DndMonitorEvent) => void): () => void;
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

/**
 * One end of a drag, in dnd-kit's shape: the id, and the value the host registered.
 *
 * data is TYPED as a bag (Record<string, unknown>) because that is what a dnd-kit host
 * writes and reads - a plain {type: "row"} bag and a host's {current} wrapper both index
 * through it. The bridge does not reshape the value: it publishes exactly what the host
 * registered (GAPS.22, GAPS.26).
 */
export interface Over {
  readonly id: string;
  readonly data: Record<string, unknown>;
}

/** dnd-kit's event, reduced to what the engine's snapshot and registry can honestly say. */
export interface DndDragEvent {
  readonly active: { readonly id: string; readonly data: Record<string, unknown> };
  readonly over: Over | null;
  readonly delta: { readonly x: number; readonly y: number };
  /**
   * The order the drag would produce if it ended now — the engine's prospective
   * order, our addition over the reference's shape: dnd-kit hosts recompute it
   * from over.id and arrayMove, while the plan already resolved direction and
   * offset, so adopting this is both shorter and more accurate (GAPS.22).
   */
  readonly order: readonly string[];
}

/**
 * dnd-kit's three drag events, under the names a host imports.
 *
 * They are aliases of one shape, and that is the honest answer rather than a shortcut: this
 * bridge produces one event for start, move and end alike, from the controller's own
 * snapshot. Which dnd-kit fields are absent, and why:
 *
 *   activatorEvent      the DOM event that started the drag is the pointer tracker's, and
 *                       the tracker does not expose it; the bridge has no event to forward.
 *   collisions          the engine's strategy answers one id and one score, and the
 *                       controller keeps the answer rather than the candidate list.
 *   rect / transform    active.rect.current, over.rect and the two "translated"/"delta"
 *                       rect views come from dnd-kit's rect adapters. This engine measures
 *                       through its own rect cache, and re-publishing a second box shape
 *                       would be a second place a measure happens (GAPS.23).
 *   data.current        dnd-kit wraps a host's data as {current}. Here active.data and
 *                       over.data ARE the value the host registered; a host that read
 *                       .current must drop the wrapper.
 *
 * What IS present: active.id, over (null when nothing is under the drag), delta — the
 * pointer's travel for the active item, or the plan's offset for a keyboard lift — and
 * order, the prospective order this bridge adds over the reference's shape (GAPS.22).
 */
export type DragStartEvent = DndDragEvent;

/** dnd-kit's DragMoveEvent: the same shape, produced once per move. See DragStartEvent. */
export type DragMoveEvent = DndDragEvent;

/** dnd-kit's DragEndEvent: the same shape, produced once the drag is over. See DragStartEvent. */
export type DragEndEvent = DndDragEvent;

/** dnd-kit's DragOverEvent: the same shape, produced when the target under the drag changes. */
export type DragOverEvent = DndDragEvent;

/** dnd-kit's DragCancelEvent: the same shape, produced when Escape (or a lost pointer) ends it. */
export type DragCancelEvent = DndDragEvent;

/** The five moments a monitor is told about. */
export type DndMonitorEventType = "start" | "move" | "over" | "end" | "cancel";

/**
 * One event as useDndMonitor receives it: the onDrag* shape, plus which moment it is.
 *
 * The snapshot is the engine's own state at that moment (phase, activeId, delta, overId,
 * order), which is the part dnd-kit's events do not carry and this engine can answer: a host
 * that wanted "what order would a drop produce" reads it here instead of recomputing it.
 */
export interface DndMonitorEvent extends DndDragEvent {
  readonly type: DndMonitorEventType;
  readonly snapshot: DragSnapshot;
}

/** What a useDndMonitor handler bag accepts: the five prop names DndContext takes. */
export interface DndMonitorHandlers {
  readonly onDragStart?: (event: DndMonitorEvent) => void;
  readonly onDragMove?: (event: DndMonitorEvent) => void;
  readonly onDragOver?: (event: DndMonitorEvent) => void;
  readonly onDragEnd?: (event: DndMonitorEvent) => void;
  readonly onDragCancel?: (event: DndMonitorEvent) => void;
}

/** What DndContext accepts. */
export interface DndContextProps {
  readonly children?: ReactNode;
  /**
   * One of the engine's strategies, one of the strategy names dnd-kit ships by that name, or
   * a sortable strategy token a host passed by mistake. A token is accepted and ignored
   * (GAPS.15); so is a strategy function, which is only honest when it is the engine's own.
   */
  readonly collisionDetection?: Strategy | CollisionName | SortingStrategyToken;
  /** The engine's modifier chain, applied once per move before collision. */
  readonly modifiers?: readonly Modifier[];
  /**
   * dnd-kit's sensor list: PointerSensor, MouseSensor, TouchSensor and
   * KeyboardSensor, bare or inside a {sensor, options} descriptor, in any
   * number and order. Pointer-family descriptors contribute their
   * activationConstraint to the pointer pipeline — matching claims stack as
   * racing constraints, first satisfied wins; MouseSensor and TouchSensor
   * additionally claim only their pointerType's presses, so a list without
   * the generic PointerSensor refuses the other pointer types outright. A
   * bare token is dnd-kit's {distance: 0}. Any other sensor is refused with
   * the message that names the four this engine runs (GAPS.14).
   */
  readonly sensors?: readonly unknown[];
  /**
   * When a press becomes a drag — and, through the function form, WHERE it may:
   * the runtime pointer tracker's activation, one constraint or several racing.
   *
   * An object or a list applies to every draggable; a function is resolved per
   * pointerdown with the event and the node, so `event.target` can refuse a press
   * on a nested control by answering `null` — the "when, not where" gap GAPS.14
   * used to name. When this prop is given it replaces every pointer sensor's
   * activationConstraint; the pointer-type claims the sensors make still gate
   * which presses reach it, and the keyboard sensor is unaffected.
   */
  readonly activation?: ActivationConstraints | DndActivationResolver;
  /**
   * dnd-kit's autoScroll, as far as this bridge has an equivalent: `true` or an
   * options bag enables the controller's edge scrolling on the window and every
   * scrollable ancestor of the dragged node. `threshold` keeps dnd-kit's meaning
   * (pixels from the edge that starts the scroll); `maxSpeed` is this engine's
   * own cap, which dnd-kit derives from `acceleration` instead. dnd-kit's
   * remaining AutoScrollOptions fields — acceleration, activator, canScroll,
   * draggingRect, order, interval — are accepted and ignored (GAPS.24): the
   * engine's scrollers are discovered from the DOM, not configured.
   */
  readonly autoScroll?: boolean | DndAutoScrollOptions;
  readonly onDragStart?: (event: DndDragEvent) => void;
  readonly onDragMove?: (event: DndDragEvent) => void;
  readonly onDragOver?: (event: DndDragEvent) => void;
  readonly onDragEnd?: (event: DndDragEvent) => void;
  readonly onDragCancel?: (event: DndDragEvent) => void;
  /** The loop the drag measures and re-resolves over on. See GAPS.0. */
  readonly frame?: FrameLoop;
  /**
   * dnd-kit's measuring strategy, accepted and ignored (GAPS.26).
   *
   * The engine measures every registered node per frame from its own rect cache (the
   * controller's read beat), so there is no measuring schedule left for a host to choose:
   * the plan is measured slots. The alternative - refusing the prop - would turn a real
   * migration file into a compile error about a difference that changes nothing observable,
   * which is the class of complaint this bridge avoids; the comment says so instead.
   */
  readonly measuring?: unknown;
  /** A name for diagnostics only. */
  readonly id?: string;
}

/** dnd-kit's AutoScrollOptions shape, with this engine's two tunings named. */
export interface DndAutoScrollOptions {
  /** Pixels from the scrollable edge that starts the scroll. Same meaning as dnd-kit's. */
  readonly threshold?: number;
  /** Fastest scroll speed, in px per frame tick. This engine's cap; dnd-kit has no name for it. */
  readonly maxSpeed?: number;
  /** dnd-kit's other AutoScrollOptions fields land here and are ignored (GAPS.24). */
  readonly [option: string]: unknown;
}

/**
 * The per-press activation resolver DndContext's `activation` prop accepts in
 * function form: the pointerdown event (whose `target` says where the press
 * landed) and the draggable it landed on. `undefined` falls back to the tracker
 * defaults, `null` refuses the press entirely (GAPS.14).
 */
export type DndActivationResolver = (
  event: PointerEvent,
  node: DraggableNode,
) => ActivationConstraints | null | undefined;

/**
 * dnd-kit props this bridge refuses: each one is a mechanism the engine either has under
 * another name or deliberately does not have. measuring is NOT here any more: it is
 * accepted and ignored (GAPS.26) because the engine measures per frame. autoScroll is
 * NOT here either: it is wired to the controller since GAPS.24 was written (the prop
 * comment says which of its fields are read).
 */
const UNSUPPORTED_DND_PROPS: readonly string[] = [
  "cancelDrop",
  "accessibility",
  "modifier",
  "container",
];

/** Whether a value is one of the sortable strategy tokens: accepted, ignored (GAPS.15). */
function isSortingStrategy(value: unknown): value is SortingStrategyToken {
  if (typeof value !== "object" || value === null) return false;
  const sorting = (value as { readonly sorting?: unknown }).sorting;
  return sorting === "vertical" || sorting === "horizontal" || sorting === "grid";
}

/**
 * Whether one entry of a host's sensors list is the keyboard sensor.
 *
 * Two shapes, because dnd-kit hosts build both: the bare class, and the descriptor
 * useSensor returns ({sensor, options}). Identity is the test rather than a structural one -
 * a custom sensor that happens to look like this token is not the engine's keyboard reducer,
 * and pretending it is would run a drag the host did not ask for (GAPS.14).
 */
function isKeyboardSensor(entry: unknown): boolean {
  if (entry === KeyboardSensor) return true;
  return (
    typeof entry === "object" &&
    entry !== null &&
    (entry as { readonly sensor?: unknown }).sensor === KeyboardSensor
  );
}

/**
 * The pointer-family sensor kinds a descriptor can name: the generic one, and
 * the two dnd-kit splits that claim one pointer type each.
 */
type PointerSensorKind = "pointer" | "mouse" | "touch";

const POINTER_KIND_CLAIMS: Readonly<Record<PointerSensorKind, "all" | readonly string[]>> = {
  pointer: "all",
  mouse: ["mouse"],
  touch: ["touch"],
};

/**
 * Which pointer sensor an entry of a host's sensors list names, if any: the
 * same two shapes as the keyboard token — the bare token, and the descriptor
 * useSensor returns ({sensor, options}). Identity is the test rather than a
 * structural one, so a custom sensor class that happens to look like a token
 * is still refused rather than run (GAPS.14).
 */
function pointerSensorKindOf(entry: unknown): PointerSensorKind | undefined {
  const sensor =
    entry === PointerSensor || entry === MouseSensor || entry === TouchSensor
      ? entry
      : typeof entry === "object" && entry !== null
        ? (entry as { readonly sensor?: unknown }).sensor
        : undefined;
  if (sensor === PointerSensor) return "pointer";
  if (sensor === MouseSensor) return "mouse";
  if (sensor === TouchSensor) return "touch";
  return undefined;
}

/** dnd-kit's PointerSensor default activationConstraint: activate on the first move. */
const POINTER_DEFAULT_CONSTRAINT: ActivationOptions = Object.freeze({ distance: 0 });

/**
 * The activationConstraint a pointer sensor descriptor carries, as the tracker's
 * ActivationOptions.
 *
 * dnd-kit's constraint is a union - {distance} or {delay, tolerance} - and this
 * engine's is the same three fields under delayMs, so the mapping is field-for-field.
 * A constraint that names both shapes is refused rather than silently picking one,
 * because dnd-kit's own type would not have compiled it (GAPS.14).
 */
function pointerConstraintOf(entry: unknown): ActivationOptions {
  if (
    entry === PointerSensor ||
    entry === MouseSensor ||
    entry === TouchSensor
  ) {
    return POINTER_DEFAULT_CONSTRAINT;
  }
  const options = (entry as { readonly options?: unknown }).options;
  if (options === undefined) return POINTER_DEFAULT_CONSTRAINT;
  if (typeof options !== "object" || options === null) {
    refuse("sensors descriptor options must be an object (GAPS.14)");
  }
  const record = options as Readonly<Record<string, unknown>>;
  for (const name of Object.keys(record)) {
    if (name !== "activationConstraint") {
      refuse(
        "sensors options." +
          name +
          " is not read by this bridge: the pointer path's only tunable is activationConstraint (GAPS.14)",
      );
    }
  }
  const constraint = record.activationConstraint;
  if (constraint === undefined) return POINTER_DEFAULT_CONSTRAINT;
  if (typeof constraint !== "object" || constraint === null) {
    refuse("sensors options.activationConstraint must be an object (GAPS.14)");
  }
  const bag = constraint as Readonly<Record<string, unknown>>;
  const hasDistance = bag.distance !== undefined;
  const hasDelay = bag.delay !== undefined;
  if (hasDistance && hasDelay) {
    refuse(
      "sensors options.activationConstraint names both distance and delay: dnd-kit's constraint is one or the other, and this engine reads it the same way (GAPS.14)",
    );
  }
  if (hasDistance) {
    if (typeof bag.distance !== "number") {
      refuse("sensors options.activationConstraint.distance must be a number (GAPS.14)");
    }
    return { distance: bag.distance };
  }
  if (hasDelay) {
    if (typeof bag.delay !== "number") {
      refuse("sensors options.activationConstraint.delay must be a number (GAPS.14)");
    }
    return {
      delayMs: bag.delay,
      ...(typeof bag.tolerance === "number" ? { tolerance: bag.tolerance } : {}),
    };
  }
  return POINTER_DEFAULT_CONSTRAINT;
}

/**
 * The keyboard options this bridge can honour: none, except that it must recognise
 * sortableKeyboardCoordinates.
 *
 * A coordinate getter IS honoured structurally - it is accepted - but any other value could
 * only be ignored, which would silently move a row somewhere the getter did not ask for. So
 * every key other than coordinateGetter is refused by name, and the activation constraint's
 * sentence names the prop that replaces it, which is the decision the migration needs to
 * report (GAPS.14).
 */
function assertKeyboardOptions(entry: unknown): void {
  if (entry === KeyboardSensor) return;
  const options = (entry as { readonly options?: unknown }).options;
  if (options === undefined) return;
  if (typeof options !== "object" || options === null) {
    refuse("sensors descriptor options must be an object (GAPS.14)");
  }
  const record = options as Readonly<Record<string, unknown>>;
  for (const name of Object.keys(record)) {
    if (name === "coordinateGetter") {
      const getter = record[name];
      if (getter !== undefined && getter !== sortableKeyboardCoordinates) {
        refuse(
          "sensors coordinateGetter is not expressible: this engine's insertion point is the plan's measured slot, not a coordinate getter's answer; pass sortableKeyboardCoordinates (accepted, does nothing) or drop the option (GAPS.14)",
        );
      }
      continue;
    }
    if (name === "activationConstraint") {
      refuse(
        "sensors options.activationConstraint is not read from a descriptor: pass activation={distance, delayMs, tolerance} to DndContext, where the engine's pointer tracker owns the one activation guard (GAPS.14)",
      );
    }
    refuse(
      "sensors options." +
        name +
        " is not read by this bridge: the keyboard path's behaviour is the engine's (GAPS.14)",
    );
  }
}

/**
 * One pointer sensor's contribution to a press: the constraint it asks for and
 * the pointer types it answers. The generic PointerSensor answers all of them;
 * MouseSensor and TouchSensor are the dnd-kit class split — one pointer type
 * each — expressed as a claim the per-press resolver enforces (GAPS.14).
 */
interface PointerClaim {
  readonly constraint: ActivationOptions;
  readonly pointerTypes: "all" | readonly string[];
}

/** What the sensors list resolves to: which paths exist, and the pointer claims to race. */
interface SensorPlan {
  readonly keyboard: boolean;
  /** One entry per pointer sensor in the list, in order; empty when none was named. */
  readonly pointer: readonly PointerClaim[];
}

/**
 * The whole sensors prop, checked once at the call that passed it.
 *
 * Two sensor kinds run here: the keyboard path and the pointer pipeline's
 * activation claims. Several pointer sensors stack as a claim list — matching
 * claims' constraints race first-satisfied-wins, which is what dnd-kit's
 * independent sensor instances do, and a press whose pointer type no sensor
 * claims never activates at all (the MouseSensor-only list refusing touch,
 * GAPS.14). A sensor that is neither kind is refused: running the drag
 * without it, on a threshold the host did not ask for, is the silent
 * difference the header refuses.
 */
function assertSensors(sensors: readonly unknown[] | undefined): SensorPlan {
  if (sensors === undefined || sensors.length === 0) {
    return { keyboard: false, pointer: [] };
  }
  let keyboard = false;
  const pointer: PointerClaim[] = [];
  for (const entry of sensors) {
    if (isKeyboardSensor(entry)) {
      assertKeyboardOptions(entry);
      keyboard = true;
      continue;
    }
    const kind = pointerSensorKindOf(entry);
    if (kind !== undefined) {
      pointer.push({
        constraint: pointerConstraintOf(entry),
        pointerTypes: POINTER_KIND_CLAIMS[kind],
      });
      continue;
    }
    refuse(
      "sensors is not expressible: this engine runs the pointer pipeline and the keyboard path only. Pass PointerSensor, MouseSensor, TouchSensor or KeyboardSensor (bare or as a {sensor, options} descriptor), or activation on DndContext for the pointer guard (GAPS.14)",
    );
  }
  return { keyboard, pointer };
}

/** The dnd-kit strategy name as the engine's strategy, or undefined for "the default". */
function resolveCollision(
  collision: Strategy | CollisionName | SortingStrategyToken,
): Strategy | undefined {
  // A sortable strategy token where a collision strategy was meant: the controller's own
  // sortable strategy is the answer to the question the token was trying to ask (GAPS.15).
  if (isSortingStrategy(collision)) return undefined;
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
 * The registered value, published under the event's bag type.
 *
 * A cast, not a reshape: the engine stores whatever the host passed as data (unknown), and
 * dnd-kit's event types call it a bag because that is how a host reads it. The bridge does
 * not wrap it in {current} and does not copy it, so the assertion is about the surface a
 * host writes (GAPS.22, GAPS.26).
 */
function asDragData(value: unknown): Record<string, unknown> {
  return value as Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// The keyboard path
// ---------------------------------------------------------------------------

/**
 * One keyboard lift's frozen facts: the layout it measured, and the slot the insertion point
 * is on now.
 *
 * Measured once, at the lift, for the same reason the pointer path measures once when its
 * drag begins: the rows do not move in the document until the host commits the drop, so every
 * offset a step needs is in this table, and re-measuring per arrow would be a layout read per
 * keypress that could disagree with the plan already on screen.
 */
interface KeyboardLift {
  readonly id: string;
  /** The slot the lift began on, as an index into order. */
  readonly from: number;
  /** The slot the insertion point is on now. */
  readonly to: number;
  /** Every measured draggable, in the layout's reading order. */
  readonly order: readonly string[];
  /** The rects order names, so a step is a function of one table. */
  readonly rects: readonly Rect[];
}

/** One row, measured: what the reading order is computed from. */
interface MeasuredRow {
  readonly id: string;
  readonly rect: Rect;
}

/**
 * The measured rows in the order a reader reads them: top to bottom, and left to right inside
 * one row.
 *
 * The keyboard path needs an order before it can move one item through it, and the only order
 * this bridge owns is the one it measured (SortableContext items are not consulted - GAPS.19).
 * Reading order is the honest answer for the three layouts a sortable produces: a vertical
 * list and a horizontal rail are both one band, and a grid is bands.
 *
 * Rows are grouped with a tolerance rather than by exact y: a rail whose items differ by a
 * pixel of vertical centring is still one row, and half the smallest item's height is the step
 * below which two y values cannot be two rows.
 */
function readingOrder(rows: readonly MeasuredRow[]): readonly MeasuredRow[] {
  if (rows.length === 0) return [];
  const sorted = [...rows].sort(
    (first, second) => first.rect.y - second.rect.y || first.rect.x - second.rect.x,
  );
  let smallest = sorted[0]?.rect.height ?? 0;
  for (const row of sorted) smallest = Math.min(smallest, row.rect.height);
  const tolerance = Number.isFinite(smallest) ? smallest / 2 : 0;
  const bands: MeasuredRow[][] = [];
  for (const row of sorted) {
    const band = bands[bands.length - 1];
    const head = band?.[0];
    if (band === undefined || head === undefined || row.rect.y - head.rect.y > tolerance) {
      bands.push([row]);
      continue;
    }
    band.push(row);
  }
  const ordered: MeasuredRow[] = [];
  for (const band of bands) {
    band.sort((first, second) => first.rect.x - second.rect.x);
    ordered.push(...band);
  }
  return ordered;
}

/** The distance one arrow press travels, from the slots the lift measured. */
function pitchOf(rects: readonly Rect[]): number {
  for (let index = 1; index < rects.length; index += 1) {
    const previous = rects[index - 1];
    const current = rects[index];
    if (previous === undefined || current === undefined) continue;
    const gap = Math.abs(current.y - previous.y);
    if (gap > 1) return gap;
  }
  for (let index = 1; index < rects.length; index += 1) {
    const previous = rects[index - 1];
    const current = rects[index];
    if (previous === undefined || current === undefined) continue;
    const gap = Math.abs(current.x - previous.x);
    if (gap > 1) return gap;
  }
  const first = rects[0];
  return first === undefined || first.height <= 0 ? 40 : first.height + 8;
}

/** The order a drop would produce: the engine's pure move, applied to the measured order. */
function liftOrder(lift: KeyboardLift): readonly string[] {
  return reorder(lift.order, lift.from, lift.to);
}

/**
 * Where every row should be drawn for the lift's current slot.
 *
 * moveWithin is the engine's own answer to "how far does each row travel", and mapping its
 * offsets through the measured order is the whole plan. The active row is included, because
 * with no pointer to follow it has to be moved by the plan like every row the move displaces
 * (GAPS.17).
 */
function liftPlan(lift: KeyboardLift): Plan {
  const plan = new Map<string, PlanEntry>();
  const move = moveWithin(lift.rects, lift.from, lift.to);
  if (move === undefined) return plan;
  for (const offset of [move.moved, ...move.displaced]) {
    const id = lift.order[offset.from];
    if (id !== undefined) plan.set(id, { x: offset.dx, y: offset.dy });
  }
  return plan;
}

/** The slot the drop would land on, or undefined when the lift has not moved. */
function liftOverId(lift: KeyboardLift): string | undefined {
  if (lift.to === lift.from) return undefined;
  return lift.order[lift.to];
}

/** The lift, as the drag snapshot the hooks, the callbacks and a monitor read. */
function liftSnapshot(lift: KeyboardLift, phase: "dragging" | "settling"): DragSnapshot {
  const entry = liftPlan(lift).get(lift.id);
  return {
    phase,
    activeId: lift.id,
    delta: { x: entry?.x ?? 0, y: entry?.y ?? 0 },
    // A keyboard lift has no pointer and no scroll: compensation is always zero.
    compensation: { x: 0, y: 0 },
    overId: liftOverId(lift),
    overContainerId: undefined,
    order: liftOrder(lift),
  };
}

/** The snapshot an idle or cancelled drag reports: no active item and no travel. */
function idleSnapshotOf(order: readonly string[]): DragSnapshot {
  return {
    phase: "idle",
    activeId: undefined,
    delta: { x: 0, y: 0 },
    compensation: { x: 0, y: 0 },
    overId: undefined,
    overContainerId: undefined,
    order,
  };
}

/** The keys that lift and drop. The sensor owns the same set; this is for preventDefault. */
const LIFT_KEYS: ReadonlySet<string> = new Set([" ", "Spacebar", "Space", "Enter"]);

/** What the keyboard path needs from the context that owns it. */
interface KeyboardDriverOptions {
  readonly space: DragSpace;
  /** The context's event handler: the same one the controller's stream goes through. */
  readonly emit: (event: DragLifecycleEvent) => void;
  /** The live region to announce into, read lazily because it mounts beside the children. */
  readonly liveRegion: () => HTMLElement | null;
}

/** The keyboard path: one lift at a time, driven by the engine's own keyboard reducer. */
interface KeyboardDriver {
  /** The drag a lift is showing, or null when nothing is lifted. */
  view(): DragView | null;
  /** One keydown from a draggable's element. */
  handleKey(event: KeyboardEvent, id: string, disabled: boolean): void;
  dispose(): void;
}

/**
 * The keyboard drag, built from the engine's reducer and announcement helper.
 *
 * This is the worked example in examples/experiments/dnd/dnd-keyboard.tsx, moved inside the
 * provider so a host writes nothing: the reducer turns Space, the arrows, Space and Escape
 * into the same start/move/drop/cancel the pointer sensor emits, the pure reorder and
 * moveWithin answer where the insertion point and the rows are, and announceDrag writes the
 * sentence a screen reader reads. What this file adds is only the wiring - which element
 * owns the keys, and when a lift ends.
 */
function createKeyboardDriver(options: KeyboardDriverOptions): KeyboardDriver {
  const { space, emit, liveRegion } = options;
  let lift: KeyboardLift | null = null;
  /** The reducer for the current lift, built per lift because its step is the measured pitch. */
  let sensor: SensorReducer<KeyboardSensorState, KeyboardSensorEvent> | null = null;
  let sensorState: KeyboardSensorState | undefined;
  /** The measurement a lift made, handed to the sensor's own start event. */
  let pending: {
    readonly id: string;
    readonly index: number;
    readonly order: readonly string[];
    readonly rects: readonly Rect[];
  } | null = null;
  let disposed = false;

  /** Writes one announcement into the live region (dnd/dom.ts announceDrag). */
  function announce(message: string): void {
    const element = liveRegion();
    if (element !== null) announceDrag(element, message);
  }

  /**
   * The sensor's start event, which is what makes a lift.
   *
   * The lift is built from the measurement the reducer was fed, not before it: a lift that
   * set itself up by hand would leave the reducer idle, and the arrows would have nothing to
   * move (the example's own reason for feeding it the activating key).
   */
  function startLift(): void {
    const measured = pending;
    pending = null;
    if (measured === null) return;
    const next: KeyboardLift = {
      id: measured.id,
      from: measured.index,
      to: measured.index,
      order: measured.order,
      rects: measured.rects,
    };
    lift = next;
    announce(
      measured.id +
        " lifted. Position " +
        String(measured.index + 1) +
        " of " +
        String(measured.order.length) +
        ". Use the arrow keys to move, Space to drop, Escape to cancel.",
    );
    emit({ type: "start", snapshot: liftSnapshot(next, "dragging") });
  }

  /**
   * One arrow: the insertion point moves to the item nearest that way on screen.
   *
   * The sensor's vector names one axis per key, so its sign recovers the arrow, and
   * spatialMove answers it in the measured geometry: a vertical list answers Up and
   * Down, a rail answers Left and Right, and a board answers all four - an arrow with
   * nothing ahead of it is a no-op rather than a slot in reading order (GAPS.14).
   * Directions stay physical; the bridge owns no locale signal to swap them.
   */
  function step(by: Point): void {
    const current = lift;
    if (current === null) return;
    const key =
      by.y < 0
        ? "ArrowUp"
        : by.y > 0
          ? "ArrowDown"
          : by.x < 0
            ? "ArrowLeft"
            : by.x > 0
              ? "ArrowRight"
              : undefined;
    const originId = key === undefined ? undefined : current.order[current.to];
    if (key === undefined || originId === undefined) return;
    const candidates: SpatialCandidate[] = [];
    for (let index = 0; index < current.order.length; index += 1) {
      const id = current.order[index];
      const rect = current.rects[index];
      if (id !== undefined && rect !== undefined) candidates.push({ id, rect });
    }
    const targetId = spatialMove(candidates, originId, key);
    if (targetId === undefined) return;
    const to = current.order.indexOf(targetId);
    if (to < 0 || to === current.to) return;
    const previousOver = liftOverId(current);
    const next: KeyboardLift = { ...current, to };
    lift = next;
    announce(
      current.id +
        " moved to position " +
        String(to + 1) +
        " of " +
        String(current.order.length) +
        ".",
    );
    emit({ type: "move", snapshot: liftSnapshot(next, "dragging") });
    // The controller reports a changed target as its own event; a lift does the same.
    if (liftOverId(next) !== previousOver) {
      emit({ type: "over", snapshot: liftSnapshot(next, "dragging") });
    }
  }

  /** Space or Enter on the lifted row: the drop is reported, the host commits it. */
  function drop(): void {
    const current = lift;
    if (current === null) return;
    const snapshot = liftSnapshot(current, "settling");
    lift = null;
    sensor = null;
    sensorState = undefined;
    announce(
      current.id +
        " dropped at position " +
        String(current.to + 1) +
        " of " +
        String(current.order.length) +
        ".",
    );
    emit({ type: "end", snapshot });
  }

  /**
   * Escape: the lift ends where it began.
   *
   * The plan is already gone with the lift - the hooks read the controller's idle snapshot
   * again - so a cancel needs no animation of its own, and the announcement says the row never
   * moved, which is what the document is showing.
   */
  function cancel(): void {
    const current = lift;
    if (current === null) return;
    lift = null;
    sensor = null;
    sensorState = undefined;
    announce(
      "Reordering cancelled. " + current.id + " stays at position " + String(current.from + 1) + ".",
    );
    // The reason is the sensor's own vocabulary (sensors.ts CancelReason): an Escape is an
    // escape, which is the fact a host's onDragCancel cannot otherwise tell from a detach.
    emit({ type: "cancel", snapshot: idleSnapshotOf(current.order), reason: "escape" });
  }

  /** The sensor's emitted events, applied to the lift. */
  function feed(event: KeyboardSensorEvent): void {
    const reducer = sensor;
    if (reducer === null) return;
    const result = reducer(sensorState, event);
    sensorState = result.state;
    for (const emitted of result.emit ?? []) {
      switch (emitted.type) {
        case "start":
          startLift();
          return;
        case "move":
          step(emitted.by);
          return;
        case "drop":
          drop();
          return;
        case "cancel":
          cancel();
          return;
        case "activate":
        case "settle":
          return;
      }
    }
  }

  /**
   * Space or Enter from a draggable's element: measure the layout, build a sensor with the
   * measured step, and hand it the activating key.
   */
  function begin(id: string): void {
    if (disposed || lift !== null) return;
    // A lift is a layout question: drop the cached rects first, so a row that moved since the
    // last measure is not planned against a slot it no longer holds.
    space.invalidate();
    const rows: MeasuredRow[] = [];
    for (const node of space.draggables()) {
      const rect = space.rectOf(node.id);
      // A row with no box is one the measurement cannot see (display: none, not laid out):
      // there is no slot to move through, so it is not part of the order.
      if (rect === undefined || (rect.width === 0 && rect.height === 0)) continue;
      rows.push({ id: node.id, rect });
    }
    const ordered = readingOrder(rows);
    const index = ordered.findIndex((row) => row.id === id);
    if (ordered[index] === undefined) return;
    const rects = ordered.map((row) => row.rect);
    pending = { id, index, order: ordered.map((row) => row.id), rects };
    sensor = createKeyboardSensor({ clock: systemClock, step: pitchOf(rects) });
    sensorState = undefined;
    feed({ type: "keydown", key: " ", id });
  }

  function handleKey(event: KeyboardEvent, id: string, disabled: boolean): void {
    if (disposed) return;
    const current = lift;
    if (current === null) {
      if (disabled || !LIFT_KEYS.has(event.key)) return;
      // Space scrolls the page and Enter activates a nested control; both would happen under
      // a lift that starts on the same key.
      event.preventDefault();
      begin(id);
      return;
    }
    // Only the lifted row drives its own lift; another row's keys are that row's business.
    if (current.id !== id) return;
    if (LIFT_KEYS.has(event.key) || event.key === "Escape" || event.key.startsWith("Arrow")) {
      event.preventDefault();
    }
    feed({ type: "keydown", key: event.key, shiftKey: event.shiftKey });
  }

  return {
    view(): DragView | null {
      const current = lift;
      if (current === null) return null;
      return { snapshot: liftSnapshot(current, "dragging"), plan: liftPlan(current) };
    },
    handleKey,
    dispose(): void {
      disposed = true;
      lift = null;
      sensor = null;
      sensorState = undefined;
      pending = null;
    },
  };
}

/** The prefix of the announcer's id: a stable, unique name for aria-describedby. */
const ANNOUNCEMENT_PREFIX = "dnd-announcements-";

/**
 * What a keyboard user is told about a draggable, as the reference's own instructions do.
 *
 * This is the text aria-describedby points at, because the description of a control is how to
 * operate it; the live region next door is what the drag says while it runs. Two elements, two
 * jobs - one element doing both would read the last announcement when the row is focused.
 */
const SCREEN_READER_INSTRUCTIONS =
  "To pick up a draggable item, press the space bar. While dragging, use the arrow keys to " +
  "move the item. Press space again to drop the item in its new position, or press escape to cancel.";

/**
 * How the announcer is hidden: a live region a screen reader reads and a sighted reader never
 * sees. The same clipped box every accessibility tool kit writes, as data.
 */
const ANNOUNCEMENT_STYLE: CSSProperties = Object.freeze({
  position: "absolute",
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
  border: 0,
});

/**
 * The dnd-kit context: one space, one controller and one keyboard path for the tree below.
 *
 * They are created in a layout effect, not during render: createDragController registers a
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
    autoScroll,
    onDragStart,
    onDragMove,
    onDragOver,
    onDragEnd,
    onDragCancel,
    frame,
    id,
  } = props;
  // Checked during render, at the call that asked for it: a sensor this engine cannot run is a
  // refusal, not a warning, and the message names the prop that replaces it (GAPS.14).
  const sensorPlan = assertSensors(sensors);
  const keyboardEnabled = sensorPlan.keyboard;
  const announcementId = ANNOUNCEMENT_PREFIX + useId();
  const describedBy = announcementId + "-instructions";
  const record = props as unknown as Readonly<Record<string, unknown>>;
  for (const name of UNSUPPORTED_DND_PROPS) {
    if (record[name] !== undefined) {
      refuse("prop " + name + " is not implemented by this bridge (GAPS.14, GAPS.24)");
    }
  }
  const loop = compatFrame(frame);
  const [engine, setEngine] = useState<DragEngine | null>(null);
  const liveRegion = useRef<HTMLElement | null>(null);
  const attachLiveRegion = useCallback((node: HTMLDivElement | null): void => {
    liveRegion.current = node;
  }, []);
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
  // A cancel clears the snapshot's activeId (the session is over), so the id is kept to report
  // the item that was cancelled, the one fact the event still needs.
  const lastActive = useRef<string | undefined>(undefined);

  // The controller's options are fixed at creation (GAPS.21), so they are read through a
  // ref: an inline collision function or modifier array in the host's render would otherwise
  // re-create the controller on every render and drop every registration.
  const optionsRef = useRef({
    collisionDetection,
    modifiers,
    activation,
    autoScroll,
    sensorPointer: sensorPlan.pointer,
  });
  optionsRef.current = {
    collisionDetection,
    modifiers,
    activation,
    autoScroll,
    sensorPointer: sensorPlan.pointer,
  };

  useIsomorphicLayoutEffect(() => {
    const space = createDragSpace();
    const options = optionsRef.current;
    const listeners = new Set<() => void>();
    const monitors = new Set<(event: DndMonitorEvent) => void>();
    let cachedView: DragView | null = null;
    let settleAfterEnd: (() => void) | null = null;
    // The overlay's claim on the settle, as a box the event handler can read before
    // engineValue exists: a drag cannot end before the engine is built, but the
    // handler is defined first and the box keeps the read honest.
    const dropSettle = { owned: false };

    /**
     * One event, both audiences: the props' callbacks, then the monitors, then the re-render.
     *
     * The monitor bag is fed the same event the callbacks get (plus the snapshot) rather than
     * a second subscription to the controller: one stream, one place a drag event is built,
     * so a monitor can never disagree with the prop it shadows (GAPS.22).
     */
    const handleEvent = (event: DragLifecycleEvent): void => {
      const snapshot: DragSnapshot = event.snapshot;
      const activeId = snapshot.activeId ?? lastActive.current;
      const overId = snapshot.overId;
      const detail: DndDragEvent = {
        // The active id can be absent only for an event the engine published before a drag
        // existed; the type needs a name, and the empty one is the honest one.
        active: { id: activeId ?? "", data: asDragData(draggableData(space, activeId)) },
        over:
          overId === undefined
            ? null
            : { id: overId, data: asDragData(droppableData(space, overId)) },
        // The drawn translation, scroll shift included: what an overlay or a
        // follower needs is where the element visually is, not where the pointer
        // travelled relative to a layout that has since moved.
        delta: {
          x: snapshot.delta.x + snapshot.compensation.x,
          y: snapshot.delta.y + snapshot.compensation.y,
        },
        // The prospective order the plan already computed: what a sortable host
        // adopts on drag end, without re-deriving it from over.id (GAPS.22).
        order: snapshot.order,
      };
      const current = callbacks.current;
      switch (event.type) {
        case "start":
          lastActive.current = activeId ?? lastActive.current;
          current.start?.(detail);
          break;
        case "move":
          current.move?.(detail);
          break;
        case "over":
          current.over?.(detail);
          break;
        case "end":
          lastActive.current = undefined;
          current.end?.(detail);
          break;
        case "cancel":
          lastActive.current = undefined;
          current.cancel?.(detail);
          break;
      }
      const monitored: DndMonitorEvent = { type: event.type, ...detail, snapshot };
      for (const monitor of [...monitors]) monitor(monitored);
      // The controller's settle() is the host's own drop animation finishing. When no
      // overlay owns the settle (GAPS.20/25), this bridge settles immediately after the
      // end event: without it the controller would stay in its settling phase forever,
      // and every hook would keep the last delta and isDragging = true after the drag
      // had ended.
      if (event.type === "end" && !dropSettle.owned) settleAfterEnd?.();
      // Every event is also a new answer for the hooks: nothing is re-read per frame.
      cachedView = null;
      for (const listener of [...listeners]) listener();
    };

    // Resolved once, at creation: a name becomes a strategy, a function is the strategy, and a
    // sortable token means "the controller's own" (GAPS.15).
    const collision =
      options.collisionDetection === undefined
        ? undefined
        : resolveCollision(options.collisionDetection);
    // dnd-kit's boolean|options bag onto the controller's {threshold?, maxSpeed?}:
    // true means "on with the engine's defaults", an object passes the two tunings
    // it names and ignores the rest (GAPS.24).
    const autoScrollOption =
      options.autoScroll === undefined || options.autoScroll === false
        ? undefined
        : options.autoScroll === true
          ? {}
          : {
              ...(typeof options.autoScroll.threshold === "number"
                ? { threshold: options.autoScroll.threshold }
                : {}),
              ...(typeof options.autoScroll.maxSpeed === "number"
                ? { maxSpeed: options.autoScroll.maxSpeed }
                : {}),
            };
    // The activation the controller gets. With no pointer claims the prop (or
    // nothing, for the tracker default) passes through untouched. With claims,
    // resolution is per pointerdown: a press whose pointer type no sensor
    // claims never activates — the MouseSensor-only list refusing touch is the
    // dnd-kit class split made literal — and the claims that do match race
    // their constraints, or yield to the activation prop when it is given
    // (the prop replaces the constraints; the type gate is the sensors' own
    // statement about which inputs exist, so it still applies, GAPS.14).
    const claims = options.sensorPointer;
    const activationProp = options.activation;
    const resolvedActivation =
      claims.length === 0
        ? activationProp
        : (event: PointerEvent, node: DraggableNode): ActivationConstraints | null | undefined => {
            const matching = claims.filter(
              (claim) => claim.pointerTypes === "all" || claim.pointerTypes.includes(event.pointerType),
            );
            if (matching.length === 0) return null;
            if (activationProp !== undefined) {
              return typeof activationProp === "function"
                ? activationProp(event, node)
                : activationProp;
            }
            const [first] = matching;
            if (matching.length === 1 && first !== undefined) return first.constraint;
            return matching.map((claim) => claim.constraint);
          };
    const controller = createDragController({
      space,
      frame: loop,
      ...(collision === undefined ? {} : { collision }),
      ...(options.modifiers === undefined ? {} : { modifiers: options.modifiers }),
      ...(resolvedActivation === undefined ? {} : { activation: resolvedActivation }),
      ...(autoScrollOption === undefined ? {} : { autoScroll: autoScrollOption }),
      onEvent: handleEvent,
    });
    settleAfterEnd = () => {
      controller.settle();
    };
    // The keyboard path is created only when the host asked for it, and it is the same
    // event handler: a lift publishes the controller's lifecycle shape, so the hooks, the
    // callbacks and the monitors cannot tell the two inputs apart (GAPS.14).
    const keyboard = keyboardEnabled
      ? createKeyboardDriver({ space, emit: handleEvent, liveRegion: () => liveRegion.current })
      : null;

    const engineValue: DragEngine = {
      space,
      controller,
      keyboard,
      describedBy,
      // Backed by the box the event handler reads: the overlay writes through this
      // accessor and the end event sees the same value, whichever side ran first.
      get ownsDropSettle(): boolean {
        return dropSettle.owned;
      },
      set ownsDropSettle(value: boolean) {
        dropSettle.owned = value;
      },
      settleDrop(): void {
        controller.settle();
        // The silent settle moves the snapshot to idle without an event; the hooks
        // only re-render when the notify tail runs, so the drop flight ends with the
        // same invalidation and fan-out every lifecycle event ends with.
        cachedView = null;
        for (const listener of [...listeners]) listener();
      },
      get view(): DragView {
        const cached = cachedView;
        if (cached !== null) return cached;
        const keyboardView = keyboard?.view() ?? null;
        const next: DragView =
          keyboardView ?? { snapshot: controller.snapshot, plan: controller.plan() };
        cachedView = next;
        return next;
      },
      subscribe(listener: () => void): () => void {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      monitor(listener: (event: DndMonitorEvent) => void): () => void {
        monitors.add(listener);
        return () => {
          monitors.delete(listener);
        };
      },
    };
    setEngine(engineValue);
    return () => {
      // The context created all three, so it disposes all three: the hooks registered nodes in
      // the space, and a lift in flight has nothing left to move.
      keyboard?.dispose();
      controller.dispose();
      space.dispose();
      listeners.clear();
      monitors.clear();
    };
    // Only the loop, the id, the keyboard decision and the ids of what the provider renders
    // create a new engine; the options are read through the ref above, which is what keeps a
    // host's inline options from re-creating it.
  }, [loop, id, keyboardEnabled, describedBy]);

  const value = useMemo<DragContextValue>(() => ({ engine }), [engine]);
  // The two hidden elements dnd-kit's DndContext renders too, and for the same two jobs: the
  // instructions every draggable is described by, and the live region a lift announces into
  // (GAPS.16). Both exist only when there is a keyboard path to describe.
  return createElement(
    DragContext.Provider,
    { value },
    children,
    keyboardEnabled
      ? createElement(
          "div",
          {
            key: "dnd-instructions",
            id: describedBy,
            "data-drag-instructions": "",
            style: ANNOUNCEMENT_STYLE,
          },
          SCREEN_READER_INSTRUCTIONS,
        )
      : null,
    keyboardEnabled
      ? createElement("div", {
          key: "dnd-announcements",
          id: announcementId,
          "aria-live": "polite",
          "aria-atomic": "true",
          "data-drag-announcements": "",
          ref: attachLiveRegion,
          style: ANNOUNCEMENT_STYLE,
        })
      : null,
  );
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
  compensation: { x: 0, y: 0 },
  overId: undefined,
  overContainerId: undefined,
  order: [],
});
const IDLE_VIEW: DragView = Object.freeze({ snapshot: IDLE_SNAPSHOT, plan: new Map() });

/**
 * The drag as it stands: the keyboard lift while one is running, the controller's answer
 * otherwise.
 *
 * useSyncExternalStore compares snapshots by identity, so the engine builds the view once per
 * event and returns it unchanged until the next one: recomputing it in getSnapshot would
 * return a new object every read and re-render forever. plan() is called here rather than once
 * per hook because it walks every measured item.
 */
function useDragView(): DragView {
  const { engine } = useDragContext();
  const subscribe = useCallback(
    (notify: () => void): (() => void) => {
      if (engine === null) return NOOP;
      return engine.subscribe(notify);
    },
    [engine],
  );
  const read = useCallback((): DragView => (engine === null ? IDLE_VIEW : engine.view), [engine]);
  return useSyncExternalStore(subscribe, read, read);
}

/**
 * Listens to every drag in the context it is mounted in, dnd-kit's useDndMonitor.
 *
 * A monitor is a prop that unmounts with its element rather than one the provider owns: a
 * column, a card or a drag kernel registers for as long as it is on screen. The subscription
 * is keyed on the engine, and the handlers are read through a ref, so a host that writes the
 * bag inline - every host does, because the callbacks close over its own state - does not
 * resubscribe on every render (and a drag in flight does not lose its listener mid-gesture).
 *
 * It hears exactly the provider's own events: the pointer pipeline's and a keyboard lift's,
 * in the order the callbacks see them, through the one place an event is built (GAPS.22).
 */
export function useDndMonitor(handlers: DndMonitorHandlers): void {
  const { engine } = useDragContext();
  const current = useRef(handlers);
  current.current = handlers;
  useIsomorphicLayoutEffect(() => {
    if (engine === null) return undefined;
    // The engine is the subscription's identity: one provider, one stream, so two providers
    // on a page deliver each event once, to the monitors inside the one that ran it.
    return engine.monitor((event) => {
      const bag = current.current;
      switch (event.type) {
        case "start":
          bag.onDragStart?.(event);
          return;
        case "move":
          bag.onDragMove?.(event);
          return;
        case "over":
          bag.onDragOver?.(event);
          return;
        case "end":
          bag.onDragEnd?.(event);
          return;
        case "cancel":
          bag.onDragCancel?.(event);
          return;
      }
    });
  }, [engine]);
}

/** The empty handler bag dnd-kit's listeners is expected to spread (GAPS.16). */
const NO_HANDLERS: Readonly<Record<string, never>> = Object.freeze({});

/** The empty attributes bag a pointer-only context hands out: nothing to advertise (GAPS.16). */
const NO_ATTRIBUTES: DraggableAttributes = Object.freeze({});

/** A transform, in dnd-kit's shape: what a host writes into style.transform. */
export interface DndTransform {
  readonly x: number;
  readonly y: number;
  readonly scaleX: number;
  readonly scaleY: number;
}

/**
 * Whether a hook's disabled bag disables one role.
 *
 * dnd-kit's Disabled is boolean | {draggable, droppable}; this bridge honours both forms,
 * because useSortable really is two registrations on one element, so "dock the draggable
 * but keep the droppable" is a sentence it can keep (GAPS.26).
 */
function roleDisabled(disabled: DndDisabled | undefined, role: "draggable" | "droppable"): boolean {
  if (disabled === undefined) return false;
  if (typeof disabled === "boolean") return disabled;
  return disabled[role] === true;
}

/**
 * Refuse an id that is not a string, naming why.
 *
 * The type says string, so only JavaScript can reach this; dnd-kit accepts a number id and
 * the registry here would have to coerce it at every lookup, which is why the answer is a
 * refusal rather than a silent String(id) (GAPS.26).
 */
function assertId(id: unknown): void {
  if (typeof id !== "string") {
    refuse(
      "id must be a string: this engine keys every drag by string, and a non-string dnd-kit id is refused rather than coerced (GAPS.26)",
    );
  }
}

/** What useDraggable and useSortable accept. */
export interface UseDraggableOptions {
  readonly id: string;
  readonly data?: unknown;
  /** A boolean, or the per-role bag dnd-kit's hooks take (GAPS.26). */
  readonly disabled?: DndDisabled;
  /**
   * Whether the displaced rows travel through the engine or through CSS.
   *
   * `false` (the default) writes `transition` and leaves the movement to CSS, which is what a
   * host already reading that string expects. `true` animates the plan's offset with the
   * engine's tween on the injected frame loop, and a function is asked per move (dnd-kit's
   * shape, called with no arguments). `gapPolicy` chooses the curve; without one it is the
   * house tween.
   *
   * Why it is not the default: switching it changes how every existing board moves, and a
   * CSS transition is not wrong — it is just less controllable than a segment.
   */
  readonly animateLayoutChanges?: AnimateLayoutChanges;
  /** The curve an animated gap travels on. Defaults to the house tween. */
  readonly gapPolicy?: Policy;
  /** The loop an animated gap runs on. Without one the compat frame is used. */
  readonly frame?: FrameLoop;
}

/** What useDraggable returns. */
export interface DraggableState {
  readonly setNodeRef: (node: Element | null) => void;
  /**
   * dnd-kit's drag-handle registration: the press has to land on this node (GAPS.26).
   *
   * Not an alias of setNodeRef: the engine already has the second registration -
   * DraggableNode.handle is "where the press has to land, when the whole element must stay
   * clickable", and the runtime pointer tracker attaches to it while the node stays the
   * element whose rect collides and moves. So a row with a handle really is a row that
   * drags from its handle and nowhere else.
   */
  readonly setActivatorNodeRef: (node: Element | null) => void;
  /** Empty by design: the controller installs its own pointer listener in setNodeRef (GAPS.16). */
  readonly listeners: DraggableSyntheticListeners;
  /**
   * What the element must carry to be lifted by the keyboard: empty when the context has no
   * keyboard sensor, the role/tabIndex/description bag when it has one (GAPS.16).
   */
  readonly attributes: DraggableAttributes;
  /** The pointer's travel for the active item, or a lift's plan offset; null otherwise. */
  readonly transform: DndTransform | null;
  readonly isDragging: boolean;
  readonly over: Over | null;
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
  const { id, data } = options;
  assertId(id);
  const dataRef = useRef(data);
  dataRef.current = data;
  // A per-role bag is resolved here, so the draggable half of a sortable row obeys
  // {draggable} and the droppable half obeys {droppable} (GAPS.26).
  const disabled = roleDisabled(options.disabled, "draggable");
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const [node, setNode] = useState<Element | null>(null);
  const setNodeRef = useCallback((value: Element | null): void => {
    setNode(value);
  }, []);
  // dnd-kit's activator node: the element a press has to land on, when the whole row must
  // stay clickable (GAPS.26). State rather than a ref for the same reason setNodeRef is:
  // the registration is an effect, and a ref callback would register twice under
  // StrictMode with two different teardown pairs.
  const [handle, setHandle] = useState<Element | null>(null);
  const setActivatorNodeRef = useCallback((value: Element | null): void => {
    setHandle(value);
  }, []);

  useIsomorphicLayoutEffect(() => {
    if (engine === null || node === null) return undefined;
    const spec: DraggableNode = {
      id,
      element: node,
      // The engine's own second registration: the press lands on handle, while element
      // stays the box that moves and collides (DraggableNode.handle).
      ...(handle === null ? {} : { handle }),
      get data() {
        return dataRef.current;
      },
      get disabled() {
        return disabledRef.current === true;
      },
    };
    const unregister = engine.space.registerDraggable(spec);
    const detach = engine.controller.attach(spec);
    // The keyboard path's keydown listener, installed on the element the host gave the hook:
    // the provider owns the drag, so the element only has to say which draggable a key landed
    // on. The listener reads disabled through the ref, so a host disabling a row mid-drag does
    // not re-attach it.
    const keyboard = engine.keyboard;
    const onKeyDown =
      keyboard === null
        ? null
        : (event: Event): void => {
            // A keydown reaching an element is a KeyboardEvent; the Event signature is what
            // Element.addEventListener declares for a string event name.
            keyboard.handleKey(event as KeyboardEvent, id, disabledRef.current);
          };
    // A handle is a second place a key can land: dnd-kit's keyboard sensor listens on the
    // activator, so both elements get the listener when they are different nodes.
    const keyTargets = handle === null || handle === node ? [node] : [node, handle];
    if (onKeyDown !== null) for (const target of keyTargets) target.addEventListener("keydown", onKeyDown);
    return () => {
      if (onKeyDown !== null) for (const target of keyTargets) target.removeEventListener("keydown", onKeyDown);
      detach();
      unregister();
    };
  }, [engine, node, handle, id]);

  const view = useDragView();
  const { snapshot } = view;
  const active = snapshot.activeId === id;
  // The delta only means something while the drag is live: in the settling phase
  // the host's onDragEnd has already committed the reorder, so the element sits
  // at its new home and a stale delta would only displace it away from it — the
  // overlay owns the travel home from there (GAPS.20).
  const transform = useMemo<DndTransform | null>(
    () =>
      active && snapshot.phase === "dragging"
        ? { x: snapshot.delta.x, y: snapshot.delta.y, scaleX: 1, scaleY: 1 }
        : null,
    [active, snapshot],
  );
  const over = useMemo<Over | null>(() => {
    const overId = snapshot.overId;
    if (engine === null || overId === undefined) return null;
    return { id: overId, data: asDragData(droppableData(engine.space, overId)) };
  }, [engine, snapshot.overId]);
  const attributes = useMemo<DraggableAttributes>(() => {
    if (engine === null || engine.keyboard === null) return NO_ATTRIBUTES;
    // The bag is only non-empty when the keyboard path exists: role="button" and a tabIndex
    // over a drag nothing can drive from the keyboard is the advertisement GAPS.16 refuses.
    return {
      role: "button",
      tabIndex: 0,
      "aria-roledescription": "draggable",
      "aria-describedby": engine.describedBy,
    };
  }, [engine]);

  return {
    setNodeRef,
    setActivatorNodeRef,
    listeners: NO_HANDLERS,
    attributes,
    transform,
    isDragging: active,
    over,
  };
}

/** What useDroppable accepts. */
export interface UseDroppableOptions {
  readonly id: string;
  readonly data?: unknown;
  /** A boolean, or the per-role bag dnd-kit's hooks take (GAPS.26). */
  readonly disabled?: DndDisabled;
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
  const { id, data } = options;
  assertId(id);
  const dataRef = useRef(data);
  dataRef.current = data;
  const disabled = roleDisabled(options.disabled, "droppable");
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const [node, setNode] = useState<Element | null>(null);
  const setNodeRef = useCallback((value: Element | null): void => {
    setNode(value);
  }, []);

  useIsomorphicLayoutEffect(() => {
    // {droppable: true} means what it says: no registration, so the node is not a target at
    // all. The engine has no per-droppable disabled filter in collision (a disabled flag on
    // a DroppableNode is not consulted there), which is why this role is honoured by not
    // registering rather than by a live getter (GAPS.26).
    if (engine === null || node === null || disabled) return undefined;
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
  }, [engine, node, id, disabled]);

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
  /**
   * dnd-kit's drag-handle registration: the press has to land on this node (GAPS.26).
   *
   * The draggable's own handle registration, so a sortable row keeps the same two-node
   * shape dnd-kit gives it: the row is what moves and collides, the handle is what the press
   * must hit.
   */
  readonly setActivatorNodeRef: (node: Element | null) => void;
  /** Empty by design, as useDraggable's (GAPS.16). */
  readonly listeners: DraggableSyntheticListeners;
  /** The draggable's bag: empty, or a focusable row described by the announcer (GAPS.16). */
  readonly attributes: DraggableAttributes;
  /** The plan's offset for a displaced row; null for the active row of a pointer drag (GAPS.17). */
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


/**
 * The plan's displacement, animated by the engine instead of by CSS.
 *
 * GAPS.18 used to say this was CSS and that was the end of it. That is a real loss on a
 * board: a `transition` on a transform the pointer writes every frame is a rubber band on the
 * active row, and a row that jumps two slots in one move gets one long tween rather than the
 * acceleration of a spring. The core `sortable` component has animated its gaps through
 * `@ui-kit/motion` from the start — this is the same call, on the surface dnd-kit's shape gets.
 *
 * A host opts in with `animateGaps`, or by passing a `gapPolicy` (a spring). The default stays
 * CSS, because a host that already reads `transition` should keep seeing a string: changing
 * the default would change every existing board at once.
 */
function useAnimatedGaps(
  nodeRef: { readonly current: Element | null },
  entry: PlanEntry | undefined,
  active: boolean,
  enabled: boolean,
  policy: Policy | undefined,
  frame: FrameLoop | undefined,
): void {
  const loop = compatFrame(frame);
  const node = nodeRef.current;
  const track = useRef<{ animation: Animation | null; x: number; y: number } | null>(null);
  const target = useRef({ x: 0, y: 0 });
  target.current = { x: entry?.x ?? 0, y: entry?.y ?? 0 };

  useIsomorphicLayoutEffect(() => {
    if (!enabled || node === null || active) {
      // The active row follows the pointer, so a tween on it is the rubber band GAPS.17
      // names; it is written directly by the host and left alone here.
      track.current?.animation?.stop();
      track.current = null;
      return;
    }
    const to = target.current;
    const from = track.current === null ? { x: 0, y: 0 } : track.current;
    if (Math.abs(to.x - from.x) < 0.5 && Math.abs(to.y - from.y) < 0.5) return;
    track.current?.animation?.stop();
    const current = { x: from.x, y: from.y };
    const animationX = animateScalar("x", current.x, to.x, policy, loop, (value) => {
      current.x = value;
      writeTranslate(node, current);
    });
    const animationY = animateScalar("y", current.y, to.y, policy, loop, (value) => {
      current.y = value;
      writeTranslate(node, current);
    });
    track.current = {
      animation: {
        get done() {
          return animationX.done && animationY.done;
        },
        stop: () => {
          animationX.stop();
          animationY.stop();
        },
        finished: Promise.all([animationX.finished, animationY.finished]).then(() => undefined),
        // Both axes run the same policy on the same clock, so they share
        // duration and rate; the composite forwards every control to both.
        pause: () => {
          animationX.pause();
          animationY.pause();
        },
        play: () => {
          animationX.play();
          animationY.play();
        },
        reverse: () => {
          animationX.reverse();
          animationY.reverse();
        },
        get time() {
          return animationX.time;
        },
        set time(ms: number) {
          animationX.time = ms;
          animationY.time = ms;
        },
        get speed() {
          return animationX.speed;
        },
        set speed(value: number) {
          animationX.speed = value;
          animationY.speed = value;
        },
      },
      x: current.x,
      y: current.y,
    };
    return () => {
      animationX.stop();
      animationY.stop();
    };
  }, [node, enabled, active, entry?.x, entry?.y, loop, policy]);
}

/**
 * One axis of a gap animation.
 *
 * The axis reads only its own coordinate: a shared `current` object that both axes write is
 * how a two-axis tween ends up with the y half overwriting the x half's progress. The
 * driver is the loop the host passed, not a fresh one — a second scheduler would put the gap
 * animation on a different clock from every other stage on the page, which is the thing
 * passing a frame exists to prevent (GAPS.0).
 *
 * `policy` is the engine's own: a tween travels in `durationMs`, a spring is solved in closed
 * form. A caller that resolved to something else — keyframes, instant — gets the instant
 * segment, because a gap is a two-stop move and those policies describe a different shape.
 */
function animateScalar(
  _axis: "x" | "y",
  from: number,
  to: number,
  policy: Policy | undefined,
  loop: FrameLoop,
  write: (value: number) => void,
): Animation {
  const resolved = policy ?? { type: "tween", durationMs: DEFAULT_TWEEN_MS };
  // The engine's own scheduler: a FrameLoop is the runtime's loop, not a `Scheduler`, and the
  // motion package's driver takes the latter. One scheduler per animation is what the engine
  // expects; the host's frame prop decides ordering within a frame, not the clock's identity.
  const driver: Driver = { scheduler: createScheduler(), reducedMotion: () => false };
  void loop;
  if (resolved.type === "tween") {
    return animate({
      from,
      to,
      driver,
      durationMs: resolved.durationMs ?? DEFAULT_TWEEN_MS,
      easing: (resolved.ease as Easing | undefined) ?? easeOut,
      onUpdate: write,
    });
  }
  if (resolved.type === "spring") {
    return animate({ from, to, driver, spring: resolved, onUpdate: write });
  }
  // Keyframes and instant have no travel to interpolate here; land immediately rather than
  // pretending a two-stop gap is a curve.
  write(to);
  return {
    get done() {
      return true;
    },
    stop: () => undefined,
    finished: Promise.resolve(),
    pause: () => undefined,
    play: () => undefined,
    reverse: () => undefined,
    get time() {
      return 0;
    },
    set time(_ms: number) {},
    get speed() {
      return 1;
    },
    set speed(_value: number) {},
  };
}

/** A plan offset as the transform string a row is drawn with. */
function writeTranslate(node: Element, offset: { x: number; y: number }): void {
  (node as HTMLElement).style.transform =
    "translate3d(" + String(offset.x) + "px, " + String(offset.y) + "px, 0)";
}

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
  // The plan's answer for this row, and nothing else: a pointer drag never puts the active row
  // in the plan (it follows the pointer), so this is null for it exactly as GAPS.17 says, and
  // a keyboard lift - whose plan does include the lifted row - gets its own offset the same
  // way every displaced row does.
  const entry = view.plan.get(id);
  // The plan's answer for a displaced row; the draggable's own delta for the active one.
  //
  // GAPS.17 said a pointer drag never puts the active row in the plan, because it follows
  // the pointer rather than travelling to a slot — true, and it left the host with a null
  // transform for the one card the user is holding. dnd-kit's useSortable returns that
  // displacement, so this does too, from the same snapshot the draggable half already reads.
  const transform = useMemo(
    () => transformOf(entry) ?? (active ? draggable.transform : null),
    [view.plan, id, active, draggable.transform],
  );

  // The engine half, opt-in: when the host asks for animated gaps the plan's offset is
  // written by a track on the frame loop instead of by the CSS transition below.
  const wantsAnimation =
    options.animateLayoutChanges === true ||
    (typeof options.animateLayoutChanges === "function" && options.animateLayoutChanges({} as never));
  const nodeRef = useRef<Element | null>(null);
  const attachNode = useCallback((node: Element | null) => {
    nodeRef.current = node;
  }, []);
  useAnimatedGaps(nodeRef, entry, active, wantsAnimation, options.gapPolicy, options.frame);
  const setNodeRef = useMemo(
    () => mergeRefs<Element>(draggable.setNodeRef, droppable.setNodeRef, attachNode),
    [draggable.setNodeRef, droppable.setNodeRef, attachNode],
  );
  return {
    setNodeRef,
    // The handle is the draggable half's registration, not the row's merged refs: the row
    // stays the element that moves and collides, and this is the node the press must land on
    // (GAPS.26).
    setActivatorNodeRef: draggable.setActivatorNodeRef,
    listeners: NO_HANDLERS,
    // The draggable's bag: with a keyboard sensor the row is focusable and described by the
    // announcer, which is what makes the keyboard path reachable at all (GAPS.16).
    attributes: draggable.attributes,
    transform,
    // No transition while the active row follows the pointer: a CSS transition on a value
    // that changes every move is the rubber band the reference disables too.
    transition: active || wantsAnimation ? undefined : GAP_TRANSITION_CSS,
    isDragging: active,
  };
}

/** What SortableContext accepts. */
export interface SortableContextProps {
  /** Accepted and validated, not consulted: the plan covers the whole space (GAPS.19). */
  readonly items: readonly string[];
  /**
   * Accepted, not consulted: verticalListSortingStrategy and rectSortingStrategy are tokens
   * this bridge recognises, a foreign strategy function is ignored with them, and the plan
   * comes from measured slots either way (GAPS.19).
   */
  readonly strategy?: unknown;
  readonly children?: ReactNode;
}

/**
 * The sortable scope, as a passthrough.
 *
 * It exists so a dnd-kit host's JSX compiles and renders, and it says in one place why it
 * cannot do more: the controller plans every measured draggable in its space, so a "list" is a
 * measurement, not a declaration (GAPS.19). A strategy is a function over the item list
 * dnd-kit computes; the engine's sortablePlan owns that answer, which is why the two tokens
 * (and any function a host still passes) change nothing here.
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
  /** Applied to the portalled box, where dnd-kit applies it (GAPS.20). */
  readonly className?: string;
  /**
   * The drop animation, in the reference's two forms.
   *
   * Absent means the default flight: 250ms on `ease`, the reference's own
   * numbers. `null` ends the drag with no return flight, exactly as the
   * reference's `dropAnimation={null}` does. An options bag tunes
   * `duration`/`easing`; `sideEffects` and `keyframes` are accepted for
   * migration and ignored (GAPS.20). A function owns the visuals itself and
   * the settle lands when its returned promise does.
   */
  readonly dropAnimation?: DropAnimation | null;
}

/**
 * One drop or return flight: the frozen box the overlay was painting when the
 * drag ended, and the measured box it is flying to.
 *
 * Both ends carry size because the reference's drop animation morphs the
 * overlay onto the element's final rect, not only its position: a drag released
 * over a differently-sized droppable still lands flush.
 */
interface OverlayFlight {
  /** The drag it belongs to, for the function form's context bag. */
  readonly id: string;
  /** "end" flies to the post-reorder home; "cancel" flies back to the origin. */
  readonly mode: "end" | "cancel";
  readonly from: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly to: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  /** Whether the pointer travelled at all, the reference's `moved` fact. */
  readonly moved: boolean;
  /** The drawn translation at release, for the function form's `translate`. */
  readonly translate: { readonly x: number; readonly y: number };
}

/** The reference's default drop animation: 250ms on `ease`. */
const DROP_DURATION_MS = 250;
const DROP_EASING = "ease";

/** The user's motion preference, read once per flight rather than subscribed. */
function prefersReducedMotionNow(): boolean {
  return (
    typeof matchMedia === "function" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * The dragged element's stand-in: a portalled box that follows the drag, then
 * flies to its landing spot when the drag ends.
 *
 * While a dropAnimation is configured this component owns the controller's
 * settle: the context leaves it in the settling phase on the end event, the
 * flight measures where the dragged element landed, animates the frozen box
 * there, and only then calls `settleDrop` — the same seam a host's own drop
 * animation would end on (GAPS.20). A cancel never enters that phase, so its
 * return flight is driven off the monitor stream instead, back to the origin
 * rect the space still has cached because nothing reordered.
 */
export function DragOverlay(props: DragOverlayProps): ReactElement | null {
  const { children, style, className, dropAnimation } = props;
  const { engine } = useDragContext();
  const view = useDragView();
  const snapshot = view.snapshot;
  const activeId = snapshot.activeId;
  const phase = snapshot.phase;

  const [flight, setFlight] = useState<OverlayFlight | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  // `flight` mirrored for the monitor callback and the layout effects, which
  // cannot read the state they are about to set.
  const flightRef = useRef<OverlayFlight | null>(null);
  // An end the monitor saw but no flight has measured yet. The monitor runs
  // inside the event dispatch, before the listeners' re-render commits the
  // host's onDragEnd reorder to the DOM — measuring there would read the OLD
  // layout. The consume effect below runs after that commit instead.
  const pendingEnd = useRef<{
    readonly id: string;
    readonly moved: boolean;
    readonly translate: { readonly x: number; readonly y: number };
  } | null>(null);
  // The last drawn translation a live drag event reported. A cancel's own
  // event reads delta 0 — the snapshot has already reset — so the return
  // flight's `translate` comes from here instead of the event.
  const lastDelta = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  // The last box the overlay painted while the drag was live: the position a
  // drop or a cancel animates away from. Written from the measured rect plus
  // delta each render, which is exactly what the portal is about to paint.
  const lastBox = useRef<{
    x: number;
    y: number;
    width: number;
    height: number;
    moved: boolean;
  } | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  // dropAnimation read through a ref inside the effects: a host writes the bag or
  // the function inline, so its identity changes every render, and an effect that
  // depended on it would cancel a running flight — or invoke the host's function
  // a second time — on every unrelated re-render.
  const dropAnimationRef = useRef(dropAnimation);
  dropAnimationRef.current = dropAnimation;

  // While a dropAnimation is configured the overlay owns the settle. The claim
  // is the overlay's lifetime, not the phase's: it is taken on mount and handed
  // back on unmount, and an unmount mid-settle would strand the controller in
  // its settling phase with every hook reporting isDragging forever, so the
  // cleanup settles it through the same notifying path the flight ends on.
  //
  // The dep is the BOOLEAN, not the spec: an inline options bag is a new object
  // every render, and a cleanup keyed on that identity would fire mid-flight —
  // phase is still "settling" while the animation runs, so it would settle the
  // drag out from under its own animation.
  const ownsSettle = dropAnimation !== null;
  useIsomorphicLayoutEffect(() => {
    if (engine === null) return undefined;
    engine.ownsDropSettle = ownsSettle;
    return () => {
      engine.ownsDropSettle = false;
      if (ownsSettle && phaseRef.current === "settling") engine.settleDrop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, ownsSettle]);

  // Both endings arrive on the monitor stream, because they are the same fact:
  // the drag is over and the overlay still has a box to fly home with. A cancel
  // goes straight back — nothing reordered, so the space's cached rect is still
  // the origin and the flight can start inside the callback. An end only RECORDS
  // the pending flight: the host's onDragEnd commits in the same batch as the
  // snapshot that follows, and the consume effect below measures once that
  // commit is in the document. This one path covers the pointer pipeline's
  // settling phase and the keyboard lift's transient one alike (GAPS.20).
  useIsomorphicLayoutEffect(() => {
    if (engine === null) return undefined;
    return engine.monitor((event) => {
      if (dropAnimationRef.current === null || flightRef.current !== null) return;
      const box = lastBox.current;
      const id = event.active.id === "" ? undefined : event.active.id;
      if (box === null || id === undefined) return;
      if (event.type !== "cancel") lastDelta.current = event.delta;
      if (event.type === "cancel") {
        const home = engine.space.rectOf(id);
        if (home === undefined || (home.width === 0 && home.height === 0)) return;
        const next: OverlayFlight = {
          id,
          mode: "cancel",
          from: { x: box.x, y: box.y, width: box.width, height: box.height },
          to: { x: home.x, y: home.y, width: home.width, height: home.height },
          moved: box.moved,
          translate: lastDelta.current,
        };
        flightRef.current = next;
        setFlight(next);
        return;
      }
      if (event.type === "end") {
        pendingEnd.current = { id, moved: box.moved, translate: event.delta };
      }
    });
    // dropAnimation is read through the ref for the same reason as above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine]);

  // The pending end, consumed after the commit that carries the reorder: the
  // layout effect runs post-mutation, so invalidate-then-measure reads where
  // the dragged element actually landed. The space's cache only knows scroll
  // and resize — the reorder that just landed is neither, which is why the
  // invalidate comes first.
  useIsomorphicLayoutEffect(() => {
    if (engine === null) return;
    const pending = pendingEnd.current;
    if (pending === null || flightRef.current !== null) return;
    pendingEnd.current = null;
    const box = lastBox.current;
    if (box === null) {
      engine.settleDrop();
      return;
    }
    engine.space.invalidate(pending.id);
    const home = engine.space.rectOf(pending.id);
    if (home === undefined || (home.width === 0 && home.height === 0)) {
      engine.settleDrop();
      return;
    }
    const next: OverlayFlight = {
      id: pending.id,
      mode: "end",
      from: { x: box.x, y: box.y, width: box.width, height: box.height },
      to: { x: home.x, y: home.y, width: home.width, height: home.height },
      moved: pending.moved,
      translate: pending.translate,
    };
    flightRef.current = next;
    setFlight(next);
  });

  // The flight itself: one WAAPI animation of the frozen box onto the measured
  // home for the options forms, the host's own function for the function form —
  // which owns the visuals and the settle lands when its promise does. Reduced
  // motion and a zero duration both collapse to the same immediate settle.
  useIsomorphicLayoutEffect(() => {
    const node = overlayRef.current;
    const current = flightRef.current;
    if (node === null || current === null || engine === null) return undefined;
    const animationSpec = dropAnimationRef.current;
    const finish = (): void => {
      if (flightRef.current !== current) return;
      flightRef.current = null;
      setFlight(null);
      if (current.mode === "end") engine.settleDrop();
    };
    if (typeof animationSpec === "function") {
      const dragged = engine.space
        .draggables()
        .find((draggable) => draggable.id === current.id);
      void Promise.resolve(
        animationSpec({
          active: {
            id: current.id,
            data: asDragData(draggableData(engine.space, current.id)),
          },
          source:
            dragged === undefined
              ? null
              : {
                  id: dragged.id,
                  element: dragged.element,
                  data: asDragData(dragged.data),
                },
          element: dragged?.element ?? null,
          overlay: node,
          feedbackElement: node,
          placeholder: null,
          from: { x: current.from.x, y: current.from.y },
          to: { x: current.to.x, y: current.to.y },
          translate: current.translate,
          moved: current.moved,
        }),
      ).then(finish, finish);
      return undefined;
    }
    const options =
      typeof animationSpec === "object" && animationSpec !== null ? animationSpec : {};
    const duration = prefersReducedMotionNow() ? 0 : (options.duration ?? DROP_DURATION_MS);
    const easing = options.easing ?? DROP_EASING;
    if (duration <= 0 || typeof node.animate !== "function") {
      finish();
      return undefined;
    }
    const dx = current.to.x - current.from.x;
    const dy = current.to.y - current.from.y;
    // Size is only a keyframe when it actually changes: the reference morphs
    // min/max constraints for the same reason — a same-size drop (every sortable
    // row) should not pay a layout pass per frame for a no-op.
    const sizeDiffers =
      current.from.width !== current.to.width || current.from.height !== current.to.height;
    const animation = node.animate(
      [
        {
          transform: "translate(0px, 0px)",
          ...(sizeDiffers
            ? {
                width: `${String(current.from.width)}px`,
                height: `${String(current.from.height)}px`,
              }
            : {}),
        },
        {
          transform: `translate(${String(dx)}px, ${String(dy)}px)`,
          ...(sizeDiffers
            ? {
                width: `${String(current.to.width)}px`,
                height: `${String(current.to.height)}px`,
              }
            : {}),
        },
      ],
      { duration, easing },
    );
    void animation.finished.then(finish, finish);
    return () => {
      animation.cancel();
    };
    // dropAnimation is read through the ref: the flight is keyed on `flight`,
    // and a new spec mid-flight is the host's problem to express as a new drag.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flight, engine]);

  // The release position tracker: while the drag is live the overlay paints
  // rect + delta, and this mirrors exactly that box so a flight has a `from`.
  // Skipped during a flight, when the painted box is the frozen `from` anyway.
  useIsomorphicLayoutEffect(() => {
    if (engine === null || flightRef.current !== null) return;
    if (activeId === undefined) {
      lastBox.current = null;
      return;
    }
    const rect = engine.space.rectOf(activeId);
    if (rect === undefined) return;
    lastBox.current = {
      x: rect.x + snapshot.delta.x,
      y: rect.y + snapshot.delta.y,
      width: rect.width,
      height: rect.height,
      moved: snapshot.delta.x !== 0 || snapshot.delta.y !== 0,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  });

  if (engine === null || typeof document === "undefined") return null;
  const flying = flight !== null;
  if (!flying && activeId === undefined) return null;

  let placement: CSSProperties;
  if (flying && flight !== null) {
    // The flight's frozen start box: left/top/size stay put and the WAAPI
    // animation carries the travel on transform + size, so the React style
    // never fights the animation's own writes.
    placement = {
      position: "fixed",
      left: flight.from.x,
      top: flight.from.y,
      width: flight.from.width,
      height: flight.from.height,
      // The overlay is decoration over the drag: a pointer event on it must reach the
      // element underneath, exactly as the reference makes its overlay pointer-transparent.
      pointerEvents: "none",
      ...style,
    };
  } else {
    const rect = activeId === undefined ? undefined : engine.space.rectOf(activeId);
    const delta = snapshot.delta;
    placement = {
      position: "fixed",
      left: (rect?.x ?? 0) + delta.x,
      top: (rect?.y ?? 0) + delta.y,
      ...(rect === undefined ? {} : { width: rect.width, height: rect.height }),
      pointerEvents: "none",
      ...style,
    };
  }
  return createPortal(
    createElement(
      "div",
      { ref: overlayRef, className, style: placement, "data-drag-overlay": "" },
      children,
    ),
    document.body,
  );
}
