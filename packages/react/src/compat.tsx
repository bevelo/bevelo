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
//     A facade can also be the readout for an animated style channel: the stage's
//     sampled value mirrors into it each frame, and the shared transform composer
//     keeps one writer. It is still a facade, not Motion's full value graph.
//     useTrack (re-exported here) is the real per-frame escape hatch.
//
//     useAnimate IS IMPLEMENTED: `[scopeRef, animate(element, keyframes, options)]`,
//     where keyframes is `{opacity: [0, 1]}` and the returned handle reports when the
//     last property landed. The scope ref is accepted and unused (the engine writes to
//     the element the host names). Multi-stop arrays play through every stop —
//     numeric stops on the numeric driver, CSS text stops through per-segment
//     mixValue.
//
//     The animate PROP also takes keyframe sequences. Numeric stops use TrackSpec.keyframes;
//     text stops use a value-track timeline with per-segment mixValue. A null stop reads
//     the current CSS value, including measured width/height, and times/ease lists apply
//     to both kinds.
//
//  2. TRANSITION UPDATES AT COMMIT. The stage keeps the element and current
//     value, but each commit updates the policy used by the next retarget.
//     An in-flight segment keeps its own curve; a new target uses the newest one.
//
//  3. TRANSITION FIELDS THAT DO NOT EXIST HERE: elasticity, bounceStiffness,
//     bounceDamping. when/times/ease lists are implemented, including real
//     before/after-children schedules, delay/repeat and stagger direction. transition.path
//     maps arc() onto a shared progress track and derived x/y/pathRotation channels.
//
//  4. EASE NAMES include the engine's closed forms and Motion's circ/back/anticipate
//     aliases, a four-number bezier or a function. Unknown names still refuse.
//
//  5. TEXT TARGETS RUN ON VALUE TRACKS. x: "100%", color: "#fff", boxShadow:
//     "0px 4px rgba(0,0,0,.2)" animate: the intent's string registers a value
//     track (live/bundle.ts), which decomposes the value into numeric lanes and
//     formats them back each frame. Text keyframes share the same track and mix each
//     segment on one timeline; only values no lane can carry (objects, booleans) refuse.
//     Numeric and text targets may replace each other across commits;
//     incompatible CSS length units are measured at the DOM stage boundary.
//
//  6. DYNAMIC (function) VARIANTS receive custom data and resolve to a target before
//     track registration. Per-variant `transition` IS implemented — splitVariantBag lifts it
//     out of the target and the named variant's transition overrides the prop's.
//
//  7. VARIANT PROPAGATION IS IMPLEMENTED, narrowly. A parent whose `animate` is a
//     *name* provides that name to its descendants (a context); a child with no
//     `animate` of its own adopts it when its own bag defines it. Target objects do not
//     propagate, as in the reference. custom and presence propagate feed the same context.
//     String initial/exit labels propagate through the same context.
//
//  8. initial IS ONE TARGET, NOT PER-KEY HISTORY. It fires on mount only; a later
//     animate change re-segments from continuity, never from a per-key from-value.
//
//  9. THE REMAINING PROP REFUSALS: dragListener and inherit.
//     transformTemplate and transitionEnd are implemented. whileFocus, onViewportEnter and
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
//     `dragDirectionLock` IS IMPLEMENTED with its callback: the first decisive travel picks
//     the axis (measured on the raw delta, so constraints cannot disguise the direction),
//     `onDirectionLock` reports the pick once, and the losing axis freezes at zero for the
//     rest of the drag. `dragTransition` feeds the momentum throw's inertia segment —
//     `power` overrides dragMomentum's retention, `timeConstant` the decay, and
//     `bounceStiffness`/`bounceDamping` the spring off a `dragConstraints` bound. The
//     reference's modifyTarget/restDelta/restSpeed are not modeled.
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
//     `layoutScroll` IS IMPLEMENTED as content-space measurement: a layoutScroll
//     container provides its node through context, and a layout descendant's
//     measure() adds scrollLeft/scrollTop back into the box — a pure scroll
//     reads as no change, so no phantom flip. Nested scrollers resolve to the
//     nearest ancestor, matching the reference's nearest-scroll-container rule.
//
// 10. ANIMATEPRESENCE: mode="popLayout" IS IMPLEMENTED as keep mode plus a
//     PresenceScope flag: an exiting child writes position:absolute at its last
//     measured box (the same trick the reference plays, done in the child's own
//     layout effect rather than by the parent). initial={false} IS IMPLEMENTED
//     with the reference's own scoping: it reaches only the children the first
//     commit renders, and it beats a child's own initial prop — the reference's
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
// 13. useIsPresent and usePresence ARE EXPORTED. safeToRemove explicitly settles
//     a manual exit through the presence machine; a stageless exit also settles
//     on its own frame.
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
  cloneElement,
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
  JSX,
  ReactElement,
  ReactNode,
  Ref,
} from "react";
import type { FrameLoop } from "@ui-kit/runtime";
import { composeOrigin, composeTransform, createGestureState, createInView, createScrollSource, cubicBezier, isOriginChannel, isTransformChannel, resolvePolicy, springFromDuration } from "@ui-kit/motion";
import type { GestureEvent, GesturePoint, PanGestureInfo } from "@ui-kit/motion";
import type { Easing } from "@ui-kit/motion";
import type {
  Ease,
  EaseName,
  GestureSnapshot,
  GestureState,
  Policy,
  PresenceEntryPhase,
  Stage,
  StageIntent,
} from "@ui-kit/motion";
import { mergeRefs } from "./primitive";
import { keyframeTiming, MOTION_PATH_PROGRESS, roleOf, useStage } from "./stage-hooks";
import type { StageEngineOptions } from "./stage-hooks";
import { isMotionPath } from "./compat-motion-utils";
import type { MotionPath } from "./compat-motion-utils";
import type { StageTag } from "./stage";
import { useIsClient, useIsomorphicLayoutEffect } from "./primitive";
import { useLayoutFlip } from "./compat-layout";
import { createFacade, useMotionValue } from "./compat-facades";
import type { MotionValueFacade } from "./compat-facades";
import { compatFrame, refuse } from "./compat-internal";
import { useDragProp } from "./compat-drag";
import { usePinchProp } from "./compat-pinch";
import type { PinchChannels, PinchOptions } from "./compat-pinch";
import type { DragPosition, DragTransitionOptions } from "./compat-drag";
import { useContextMotionPresence } from "./compat-presence";

// AnimatePresence lives in compat-presence.tsx; re-exported so "./compat"
// keeps the public name. The context is imported above for useCompatMotion
// and usePresence.
export { AnimatePresence } from "./compat-presence";
export type { AnimatePresenceProps } from "./compat-presence";

// The dnd surface lives in compat-dnd.tsx; export * keeps every public name
// (DndContext, useDraggable, useSortable, DragOverlay, SortableContext,
// Reorder and their types) reachable through "./compat" unchanged. DragContext
// itself is imported above for useDragProp's context read.
export * from "./compat-dnd";

// The layout surface lives in compat-layout.tsx and the MotionValue facades in
// compat-facades.tsx; both are re-exported here so the package's public path
// (@ui-kit/react/compat consumers via index.ts) is unchanged by the split.
export { LayoutGroup, addLayoutCorrector, addLayoutCorrector as addScaleCorrector } from "./compat-layout";
export { arc, spring, frame, frameData, domAnimation, domMax, pinchFeatures, transformViewBoxPoint } from "./compat-motion-utils";
export type { CSSProperties } from "react";
export type Transition = MotionTransition;
export type Box = MeasuredBox;
import { LayoutScrollContext } from "./compat-layout";
import type { MeasuredBox } from "./compat-layout";
export type { LayoutCorrector } from "./compat-layout";
export {
  createFacade,
  useMotionValue,
  useMotionValueEvent,
  useMotionTemplate,
  useSpring,
  useTransform,
  useVelocity,
  useCycle,
  useDeprecatedAnimatedState,
} from "./compat-facades";
export type { MotionValueFacade } from "./compat-facades";
export type { PinchInfo, PinchLimits, PinchOptions } from "./compat-pinch";

// The imperative animation scope lives in compat-animate.tsx.
export { animate, useAnimate } from "./compat-animate";
export type { AnimatePlayback, ScopedAnimate } from "./compat-animate";

// The reference's answer to "what is the user's motion preference", re-exported rather
// than reimplemented: two matchMedia listeners would be two answers. useTrack is
// re-exported beside it because it is the honest escape hatch GAPS.1 points at.
export { useReducedMotion, useTrack } from "./stage-hooks";
export type { StageTag } from "./stage";

// NOOP, compatFrame, refuse and createBrowserDriver live in compat-internal.ts
// now — every compat-* module shares them from there.

// ---------------------------------------------------------------------------
// Targets, variants and transitions
// ---------------------------------------------------------------------------

/** A framer-motion target: property name to value. Strings are CSS text and animate through a value track. */
export interface MotionTarget {
  readonly [property: string]: number | string | readonly (number | string | null)[] | MotionValueFacade<number | string> | MotionTransitionProp | Readonly<Record<string, number | string>> | undefined;
  readonly transition?: MotionTransitionProp;
  readonly transitionEnd?: Readonly<Record<string, number | string>>;
}

/** A resolved target: numbers, CSS text, or a sequence whose null stops read the current value. */
export type MotionResolvedTarget = Readonly<Record<string, number | string | readonly (number | string | null)[]>>;

/**
 * A variant's target bag: scalar properties, plus an optional `transition`.
 * Variant bags cross the runtime boundary as unknown records. splitVariantBag
 * lifts `transition` and `duration`; resolveTargetMap validates the rest.
 */
export type MotionVariantTarget = Readonly<Record<string, unknown>>;

/** A named bag of intents: the framer-motion variants prop. */
export type MotionVariants = Readonly<Record<string, MotionVariantTarget | ((custom: unknown) => MotionVariantTarget)>>;
type ResolvedMotionVariants = Readonly<Record<string, MotionVariantTarget>>;

/**
 * A transition, as far as this bridge maps it.
 *
 * The known fields are typed; the runtime check walks Object.keys, because a JavaScript
 * host (or a spread object) can carry repeat past the compiler, and a silently ignored
 * repeat is the class of lie this file refuses.
 */
export interface MotionTransition {
  readonly [property: string]: unknown;
  readonly type?: "spring" | "tween";
  /** Seconds, the reference's unit. */
  readonly duration?: number;
  readonly dampingRatio?: number;
  readonly easings?: Ease | string;
  readonly easing?: Ease | string;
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
  /** Seconds to wait before the motion starts. */
  readonly delay?: number;
  /** Extra plays after the first: repeat 2 is three traversals. Infinity loops. */
  readonly repeat?: number;
  readonly repeatType?: "loop" | "reverse" | "mirror";
  /** Seconds of rest between repetitions. */
  readonly repeatDelay?: number;
  /**
   * Keyframe stop positions, normalised 0..1 — only meaningful alongside a
   * keyframe sequence target. On a scalar target it is accepted and ignored,
   * the same answer the reference gives.
   */
  readonly times?: readonly number[];
  /** Spring-from-duration: settle within this many seconds, with this much bounce (0..1). */
  readonly visualDuration?: number;
  readonly bounce?: number;
  readonly path?: MotionPath;
  /**
   * Orchestration, not policy: seconds each variant-propagated child waits beyond
   * delayChildren, indexed by adoption order. Consumed through the variant
   * context, never by policyFromTransition.
   */
  readonly staggerChildren?: number;
  /** 1 follows adoption order; -1 starts from the last child. */
  readonly staggerDirection?: number;
  /** Seconds every variant-propagated child waits before starting. */
  readonly delayChildren?: number | ((index: number, total: number) => number);
  /**
   * Orchestration order against variant-propagated children.
   * "beforeChildren" delays children by the parent's actual segment duration;
   * "afterChildren" delays the parent until the last moving child's segment ends.
   */
  readonly when?: "beforeChildren" | "afterChildren";
}

/** The transition keys a tween policy can carry. */
const TWEEN_KEYS: ReadonlySet<string> = new Set([
  "type",
  "duration",
  "ease",
  "times",
  "delay",
  "repeat",
  "repeatType",
  "repeatDelay",
  "dampingRatio",
  "easing",
  "easings",
  "path",
  "staggerChildren",
  "staggerDirection",
  "delayChildren",
  "when",
]);

/** The transition keys a spring policy can carry. */
const SPRING_KEYS: ReadonlySet<string> = new Set([
  "type",
  "duration",
  "dampingRatio",
  "times",
  "stiffness",
  "damping",
  "mass",
  "velocity",
  "restDelta",
  "restSpeed",
  "delay",
  "repeat",
  "repeatType",
  "repeatDelay",
  "visualDuration",
  "bounce",
  "path",
  "staggerChildren",
  "staggerDirection",
  "delayChildren",
  "when",
]);

/**
 * Every key a single transition may carry — the union of what the two policy
 * kinds accept plus orchestration and path fields (used for transition-bag detection).
 */
const TRANSITION_FIELDS: ReadonlySet<string> = new Set([...TWEEN_KEYS, ...SPRING_KEYS, "when", "path"]);

/**
 * A transition prop: one bag applied to every property, or a per-property map
 * `{ x: {...}, opacity: {...}, default: {...} }`. Detection is by key: a bag's
 * keys are property names, so any key outside TRANSITION_FIELDS makes the whole
 * object a map. A property literally named "duration" cannot be animated this
 * way — it is not an animatable CSS property, so the ambiguity cannot arise.
 */
export type MotionTransitionProp = MotionTransition;

/** Whether a transition prop is the per-property map rather than one bag. */
function isTransitionBag(transition: MotionTransitionProp): boolean {
  return Object.keys(transition).some((key) => !TRANSITION_FIELDS.has(key));
}

/**
 * A transition prop split into the fallback bag and the per-property bags.
 * `default` inside a map is the fallback; every other key names a property.
 */
function splitTransition(transition: MotionTransitionProp): {
  readonly fallback: MotionTransition | undefined;
  readonly perProperty: Readonly<Record<string, MotionTransition>> | undefined;
} {
  if (!isTransitionBag(transition)) return { fallback: transition, perProperty: undefined };
  const perProperty: Record<string, MotionTransition> = {};
  let fallback: MotionTransition | undefined;
  for (const [key, value] of Object.entries(transition)) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      refuse("transition." + key + " must be a transition bag");
    }
    if (key === "default") fallback = value as MotionTransition;
    else perProperty[key] = value as MotionTransition;
  }
  return { fallback, perProperty };
}

/**
 * Motion's named easings, translated to the engine's Ease representation.
 */
const circIn: Easing = (progress) => 1 - Math.sin(Math.acos(progress));
const reverseEase = (ease: Easing): Easing => (progress) => 1 - ease(1 - progress);
const mirrorEase = (ease: Easing): Easing => (progress) => progress < 0.5 ? ease(2 * progress) / 2 : 1 - ease(2 * (1 - progress)) / 2;
const backOut = cubicBezier(0.33, 1.53, 0.69, 0.99);
const backIn = reverseEase(backOut);
const MOTION_EASES: Readonly<Record<string, Ease>> = {
  easeIn: [0.42, 0, 1, 1],
  easeOut: [0, 0, 0.58, 1],
  easeInOut: [0.42, 0, 0.58, 1],
  circIn,
  circOut: reverseEase(circIn),
  circInOut: mirrorEase(circIn),
  backIn,
  backOut,
  backInOut: mirrorEase(backIn),
  anticipate: (progress) => {
    if (progress >= 1) return 1;
    const doubled = progress * 2;
    return doubled < 1 ? backIn(doubled) / 2 : (2 - 2 ** (-10 * (doubled - 1))) / 2;
  },
};
const MOTION_DEFAULT_EASE = [0.42, 0, 0.58, 1] as const;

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
    const reference = MOTION_EASES[ease];
    if (reference !== undefined) return reference;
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


/** Whether an ease value is a per-segment list rather than a bezier tuple. */
function isEaseList(ease: Ease | string | undefined): boolean {
  return (
    Array.isArray(ease) &&
    !(ease.length === 4 && ease.every((part) => typeof part === "number"))
  );
}

/**
 * An ease list for a keyframe sequence: every entry must be a valid ease —
 * a named form, a function, or a four-number bezier. Returns the list as the
 * engine's Ease; anything else refuses, because a half-valid list would play
 * some segments on the wrong curve silently.
 */
function resolveEaseList(ease: readonly unknown[]): Ease {
  for (const entry of ease) {
    const single = entry as Ease | string;
    if (typeof single === "function") continue;
    if (typeof single === "string" && (EASE_NAMES.has(single as EaseName) || MOTION_EASES[single] !== undefined)) continue;
    if (
      Array.isArray(entry) &&
      entry.length === 4 &&
      entry.every((part) => typeof part === "number")
    ) {
      continue;
    }
    refuse("transition.ease entries must each be a named easing, a bezier or a function");
  }
  return ease.map((entry) => typeof entry === "string" ? MOTION_EASES[entry] ?? entry : entry) as Ease;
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
  if (transition.path !== undefined && !isMotionPath(transition.path)) refuse("transition.path must be created by arc()");
  const duration = transition.duration;
  const springField =
    transition.stiffness !== undefined ||
    transition.damping !== undefined ||
    transition.mass !== undefined ||
    transition.velocity !== undefined ||
    transition.restDelta !== undefined ||
    transition.restSpeed !== undefined ||
    transition.visualDuration !== undefined ||
    transition.bounce !== undefined ||
    transition.dampingRatio !== undefined;
  const kind =
    transition.type ?? (springField ? "spring" : duration !== undefined ? "tween" : undefined);

  if (kind === "tween") {
    assertTransitionKeys(transition, TWEEN_KEYS, "tween");
    if (duration !== undefined && (!Number.isFinite(duration) || duration < 0)) {
      refuse("transition.duration must be a finite, non-negative number of seconds");
    }
    const requestedEase = transition.ease ?? transition.easings ?? transition.easing;
    const easeIsList = isEaseList(requestedEase);
    const ease = easeIsList ? undefined : resolveEase(requestedEase);
    return {
      type: "tween",
      // Seconds in, milliseconds out: the engine's unit is the one a frame carries.
      ...(duration === undefined ? {} : { durationMs: duration * 1000 }),
      ease: ease ?? MOTION_DEFAULT_EASE,
      ...timingFields(transition),
      // times and ease lists ride along as extra fields: scalar tracks never
      // read them, and the keyframes path picks them up through keyframeTiming.
      ...(transition.times === undefined ? {} : { times: transition.times }),
      ...(easeIsList ? { keyframeEase: resolveEaseList(requestedEase as readonly unknown[]) } : {}),
    } as Policy;
  }

  if (kind === "spring") {
    assertTransitionKeys(transition, SPRING_KEYS, "spring");
    // visualDuration + bounce is the duration-shaped way to ask for a spring:
    // converted to stiffness/damping here, explicit fields win per-field.
    const springDuration = transition.visualDuration ?? transition.duration;
    const bounce = transition.bounce ?? (transition.dampingRatio === undefined ? 0.25 : 1 - transition.dampingRatio);
    const converted: { stiffness?: number; damping?: number } =
      springDuration === undefined
        ? {}
        : springFromDuration(springDuration * 1000, bounce);
    // Explicit fields win per-field; the conversion only fills what was not said.
    const stiffness = transition.stiffness ?? converted.stiffness;
    const damping = transition.damping ?? converted.damping;
    return {
      type: "spring",
      ...(stiffness === undefined ? {} : { stiffness }),
      ...(damping === undefined ? {} : { damping }),
      ...(transition.mass === undefined ? {} : { mass: transition.mass }),
      ...(transition.velocity === undefined ? {} : { velocity: transition.velocity }),
      ...(transition.restDelta === undefined ? {} : { restDistance: transition.restDelta }),
      ...(transition.restSpeed === undefined ? {} : { restVelocity: transition.restSpeed }),
      ...timingFields(transition),
      ...(transition.times === undefined ? {} : { times: transition.times }),
    } as Policy;
  }

  // No kind and no field that names one: every key is unsupported, and the tween check
  // reports them with the gap name.
  assertTransitionKeys(transition, TWEEN_KEYS, "transition without a type or duration");
  return undefined;
}

/** The timing modifiers a transition carries, in the engine's units (ms). */
function timingFields(transition: MotionTransition): {
  delayMs?: number;
  repeat?: number;
  repeatType?: "loop" | "reverse" | "mirror";
  repeatDelayMs?: number;
} {
  return {
    ...(transition.delay === undefined ? {} : { delayMs: transition.delay * 1000 }),
    ...(transition.repeat === undefined ? {} : { repeat: transition.repeat }),
    ...(transition.repeatType === undefined ? {} : { repeatType: transition.repeatType }),
    ...(transition.repeatDelay === undefined ? {} : { repeatDelayMs: transition.repeatDelay * 1000 }),
  };
}

/**
 * The stage timing an adopted variant inherits from its propagating parent.
 *
 * delayChildren waits every child the same amount; staggerChildren adds
 * `index * stagger` on top, where index is the child's position among adopters.
 * Returns undefined when the parent's transition names neither field — and
 * consumes no index, so children of an unorchestrated variant do not shift the
 * positions of siblings that do stagger.
 */
type OrchestrationTiming = StageEngineOptions["timing"];

function delayMs(timing: OrchestrationTiming): number {
  const value = timing?.delayMs;
  return (typeof value === "function" ? value() : value) ?? 0;
}

function sumTiming(left: OrchestrationTiming, right: OrchestrationTiming): OrchestrationTiming {
  if (left === undefined) return right;
  if (right === undefined) return left;
  return { ...left, delayMs: () => delayMs(left) + delayMs(right) };
}

function orchestrationTiming(
  inherited: InheritedVariant,
  duration: (timing: OrchestrationTiming) => number,
): OrchestrationTiming {
  const parent =
    inherited.transition === undefined ? undefined : splitTransition(inherited.transition).fallback;
  const delayChildren = parent?.delayChildren;
  const staggerChildren = parent?.staggerChildren;
  const direction = parent?.staggerDirection ?? 1;
  if (direction !== 1 && direction !== -1) refuse("transition.staggerDirection must be 1 or -1");
  const when = parent?.when;
  const index = inherited.plan.count;
  inherited.plan.count += 1;
  const timing: OrchestrationTiming = {
    delayMs: () => {
      const total = inherited.plan.count;
      const ordered = direction === -1 ? total - 1 - index : index;
      const parentWait = when === "beforeChildren" ? inherited.plan.parentDuration() : 0;
      const childDelay = typeof delayChildren === "function"
        ? delayChildren(index, total) * 1000
        : (delayChildren ?? 0) * 1000;
      return parentWait + childDelay + ordered * (staggerChildren ?? 0) * 1000;
    },
  };
  inherited.plan.children.push(() => duration(timing));
  return timing;
}

/** Motion's delayChildren factory, including first/last/centre/custom origins. */
export function stagger(
  duration = 0.1,
  options: { readonly from?: "first" | "last" | "center" | number } = {},
): (index: number, total: number) => number {
  const from = options.from ?? "first";
  return (index, total) => {
    if (from === "last") return (total - 1 - index) * duration;
    if (from === "center") return Math.abs(index - (total - 1) / 2) * duration;
    if (typeof from === "number") return Math.abs(index - from) * duration;
    return index * duration;
  };
}

/** Whether a target entry is a MotionValue facade: get/set/on/jump/animate. */
function isFacadeTarget(entry: unknown): boolean {
  if (entry === null || typeof entry !== "object") return false;
  const candidate = entry as Partial<MotionValueFacade<unknown>>;
  return (
    typeof candidate.get === "function" &&
    typeof candidate.set === "function" &&
    typeof candidate.on === "function"
  );
}

/** A target as the engine's intent values, refusing what no lane can carry. */
function resolveTargetMap(
  value: Readonly<Record<string, unknown>>,
  variantName: string | undefined,
): MotionResolvedTarget {
  const resolved: Record<string, number | string | readonly (number | string | null)[]> = {};
  for (const [property, entry] of Object.entries(value)) {
    if (property === "transition" || property === "transitionEnd") continue;
    if (typeof entry === "string") {
      // CSS text: "50%", "#fff", "0px 4px". The value track decomposes it into
      // numeric lanes; anything unparseable lands as an opaque jump, which is
      // the same answer mixValue gives a broken colour.
      resolved[property] = entry;
      continue;
    }
    if (Array.isArray(entry)) {
      if (entry.length === 0) refuse("the target names " + property + " as an empty keyframe sequence");
      resolved[property] = entry.map((stop) => {
        if (stop === null || typeof stop === "string") return stop;
        if (typeof stop === "number" && Number.isFinite(stop)) return stop;
        return refuse("the target names " + property + " as a keyframe sequence with a stop that is neither a finite number, CSS text, nor null");
      });
      continue;
    }
    if (isFacadeTarget(entry)) {
      // A MotionValue as target: the animation goes to the value the facade
      // reads now — the same snapshot the reference takes when it resolves a
      // value target. Later set() calls do not retarget; a re-render with a
      // new read does.
      const read = (entry as MotionValueFacade<number | string>).get();
      if (typeof read === "number") {
        if (!Number.isFinite(read)) refuse("the target names " + property + " as a non-finite facade value");
        resolved[property] = read;
        continue;
      }
      if (typeof read === "string") {
        resolved[property] = read;
        continue;
      }
      refuse("the target names " + property + " as a facade holding neither number nor CSS text");
    }
    if (typeof entry !== "number") {
      const where = variantName === undefined ? "the target" : 'variant "' + variantName + '"';
      // A nested transition is the common case and gets its own sentence: it is the one
      // variant field a host is most likely to write and least likely to expect refused.
      const because =
        entry !== null && typeof entry === "object"
          ? "a per-variant transition or a dynamic variant is not expressible (GAPS.6)"
          : "a lane carries numbers and CSS text (GAPS.5)";
      refuse(where + " names " + property + " as " + JSON.stringify(entry) + "; " + because);
    }
    if (!Number.isFinite(entry)) refuse("the target names " + property + " as a non-finite number");
    resolved[property] = entry;
  }
  return resolved;
}

/** A variant bag, with each dynamic variant resolved against the current custom value. */
interface SplitVariants {
  /** The targets with each variant's `transition` key lifted out. */
  readonly targets: ResolvedMotionVariants;
  /** The transition each named variant carries, if it carries one. */
  readonly transitions: Readonly<Record<string, MotionTransitionProp>>;
}

/**
 * A variants bag split into animatable targets and per-variant transitions.
 *
 * `transition` inside a variant is orchestration metadata, not a property: it is
 * lifted out here so resolveTargetMap never sees it as a target key, and looked
 * up by name when that variant drives an animation. Rejected alternative —
 * leaving it in the target — animates a property literally named "transition".
 */
function splitVariantBag(variants: MotionVariants | undefined, custom?: unknown): SplitVariants | undefined {
  if (variants === undefined) return undefined;
  const targets: Record<string, MotionTarget> = {};
  const transitions: Record<string, MotionTransitionProp> = {};
  for (const [name, definition] of Object.entries(variants)) {
    const target = typeof definition === "function" ? definition(custom) : definition;
    if (target === null || typeof target !== "object" || Array.isArray(target)) {
      refuse('variant "' + name + '" is not a target object');
    }
    const { transition, duration, ...rest } = target;
    targets[name] = rest as MotionTarget;
    if (transition !== undefined && (typeof transition !== "object" || transition === null)) {
      refuse('variant "' + name + '" has a transition that is not a bag');
    }
    if (duration !== undefined && (typeof duration !== "number" || !Number.isFinite(duration) || duration < 0)) {
      refuse('variant "' + name + '" has an invalid duration');
    }
    if (transition !== undefined || duration !== undefined) {
      transitions[name] = {
        ...(transition as MotionTransitionProp | undefined),
        ...(duration === undefined ? {} : { duration }),
      };
    }
  }
  return { targets, transitions };
}

/**
 * One reference-shaped target as the engine's numeric intent.
 *
 * A string names a variant; an object is the target; false and undefined mean "no
 * statement". A label missing from this element's bag contributes no target, so an
 * orchestration-only parent can still propagate that label to descendants that define it.
 */
function isTargetRecord(value: MotionTarget | readonly (MotionTarget | string)[]): value is MotionTarget {
  return !Array.isArray(value);
}

function isTransitionRecord(value: unknown): value is MotionTransitionProp {
  return typeof value === "object" && value !== null && !Array.isArray(value) && !isFacadeTarget(value);
}

function isStyleValues(value: unknown): value is Readonly<Record<string, number | string>> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.values(value).every((entry) => typeof entry === "number" || typeof entry === "string");
}

function resolveTarget(
  value: MotionTarget | string | readonly (MotionTarget | string)[] | false | undefined,
  variants: ResolvedMotionVariants | undefined,
  label: string,
): MotionResolvedTarget | undefined {
  if (value === undefined || value === false) return undefined;
  if (Array.isArray(value)) {
    let target: MotionResolvedTarget = {};
    for (const entry of value) {
      const resolved = resolveTarget(entry, variants, label);
      if (resolved !== undefined) target = { ...target, ...resolved };
    }
    return target;
  }
  if (typeof value === "string") {
    if (variants === undefined) return undefined;
    const variant = variants[value];
    if (variant === undefined) return undefined;
    return resolveTargetMap(variant, value);
  }
  if (isTargetRecord(value)) return resolveTargetMap(value, undefined);
  return refuse(label + " must be a target or a variant name");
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
  readonly animate?: MotionTarget | string | readonly (MotionTarget | string)[] | AnimationControls;
  readonly custom?: unknown;
  readonly transformTemplate?: (latest: Readonly<Record<string, number | string>>, generated: string) => string;
  readonly transitionEnd?: Readonly<Record<string, number | string>>;
  /** The target while AnimatePresence lists this key as exiting. */
  readonly exit?: MotionTarget | string;
  readonly variants?: MotionVariants;
  readonly transition?: MotionTransitionProp;
  readonly whileHover?: MotionTarget | string;
  readonly whileTap?: MotionTarget | string;
  readonly pinch?: boolean | PinchOptions;
  readonly whilePinch?: MotionTarget | string;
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
   * and shrinkage. It is a single-element FLIP measured against the previous commit;
   * layoutId additionally hands the predecessor's measured box to an arriving element.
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
   * Called with the measured box on every commit the layout hook measures —
   * including commits whose animation the dependency check skips. The snapshot
   * is plain data ({rect: {x, y, width, height}}); it never reads the DOM.
   */
  readonly onLayoutMeasure?: (snapshot: Box) => void;
  /**
   * This element is a scroll container whose `layout` descendants measure in
   * content space: scroll offsets are added back into their boxes, so a pure
   * scroll produces no phantom flip. Pair with `layout` on the children.
   */
  readonly layoutScroll?: boolean;
  /**
   * Drag this element.
   *
   * `true` drags on both axes, `"x"` and `"y"` on one. The engine's controller does the
   * measurement and collision; this prop wires it to one node and reports the three
   * callbacks. `dragConstraints` bounds the travel: a number on both axes, or an object
   * naming each bound, with `dragElastic` easing the overshoot.
   */
  readonly drag?: boolean | "x" | "y";
  readonly dragConstraints?:
    | number
    | { readonly left?: number; readonly right?: number; readonly top?: number; readonly bottom?: number }
    | { readonly element: Element }
    | { readonly relative: "parent" | "x" | "y" };
  /**
   * Elastic resistance past `dragConstraints` bounds: the overshoot keeps this
   * fraction of its travel, so 0.2 follows at a fifth of pointer speed and 1 is
   * a free drag. The reference's mix model — not a hard clamp.
   */
  readonly dragElastic?: number;
  /**
   * Lock the drag to one axis: once the pointer has moved far enough to pick a
   * direction, only that axis may still move. The reference's dragDirectionLock.
   */
  readonly dragDirectionLock?: boolean;
  /**
   * Called once, at the moment {@link dragDirectionLock} picks the drag's axis —
   * the reference's onDirectionLock. It fires on the first decisive travel, so a
   * caller can light up the winning axis while the drag is still live.
   */
  readonly onDirectionLock?: (direction: "x" | "y") => void;
  /**
   * The release physics of a drag with momentum — the reference's dragTransition,
   * minus the fields the inertia segment does not model (modifyTarget, restDelta,
   * restSpeed). `power` is how much of the throw survives and overrides the
   * retention `dragMomentum` implies; `timeConstant` is how fast it decays;
   * `bounceStiffness`/`bounceDamping` are the spring constants the throw uses
   * when it meets a `dragConstraints` bound.
   */
  readonly dragTransition?: DragTransitionOptions;
  /**
   * MotionValues the drag writes its constrained position into on every move —
   * readouts for useTransform chains and counters. The drag itself owns the
   * transform; putting these in style.x would give transform two writers.
   */
  readonly _dragX?: MotionValueFacade<number>;
  readonly _dragY?: MotionValueFacade<number>;
  /**
   * Throw the element after a release.
   *
   * Defaults to true, like the reference: `true` keeps the pointer's momentum at 0.8,
   * `false` stops dead, a number is how much of it to keep (0.9 is a heavy object,
   * 0.2 a light one). The velocity is sampled from the drag's own deltas here, because
   * the controller's snapshot does not carry one; the travel is the engine's inertia
   * segment, bounded by the same `dragConstraints`.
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
  readonly onDragStart?: (event: unknown, info: PanGestureInfo) => void;
  readonly onDrag?: (event: unknown, info: PanGestureInfo) => void;
  readonly onDragEnd?: (event: unknown, info: PanGestureInfo) => void;
  // Gesture events: occurrences the gesture state reports, mapped onto the
  // reference's callback names. `point` is client coordinates; pan info adds
  // offset (from pointerdown), delta (since pan start) and velocity (px/s).
  readonly onTap?: (event: Event, info: { readonly point: GesturePoint }) => void;
  readonly onTapStart?: (event: Event, info: { readonly point: GesturePoint }) => void;
  readonly onTapCancel?: (event: Event, info: { readonly point: GesturePoint }) => void;
  readonly onHoverStart?: (event: Event, info: { readonly point: GesturePoint }) => void;
  readonly onHoverEnd?: (event: Event, info: { readonly point: GesturePoint }) => void;
  readonly onFocus?: (event: Event, info: { readonly point: GesturePoint }) => void;
  readonly onBlur?: (event: Event, info: { readonly point: GesturePoint }) => void;
  readonly onPanStart?: (event: Event, info: PanGestureInfo) => void;
  readonly onPan?: (event: Event, info: PanGestureInfo) => void;
  readonly onPanEnd?: (event: Event, info: PanGestureInfo) => void;
  readonly onPanSessionStart?: (event: Event, info: { readonly point: GesturePoint }) => void;
  /**
   * When true, a press released anywhere — inside the element or not — still
   * reports onTap. Read live by the gesture state, so flipping the prop takes
   * effect on the next release without re-attaching.
   */
  readonly globalTapTarget?: boolean;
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
  readonly style?: MotionStyle;
  readonly children?: MotionChild;
}

export type MotionChild = ReactNode | MotionValueFacade<number | string> | readonly MotionChild[];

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
  "inherit",
];

/** The presence scope a motion component sits in, when AnimatePresence is its parent. */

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
interface OrchestrationPlan {
  count: number;
  readonly children: Array<() => number>;
  parentDuration: () => number;
}

interface InheritedVariant {
  readonly name?: string;
  readonly variants?: ResolvedMotionVariants;
  /** The propagating bag's per-variant transitions, already lifted out of targets. */
  readonly variantTransitions?: Readonly<Record<string, MotionTransitionProp>>;
  readonly transition: MotionTransitionProp | undefined;
  readonly initial?: string;
  readonly custom?: unknown;
  readonly tap?: string;
  readonly hover?: string;
  readonly focus?: string;
  readonly drag?: string;
  readonly inView?: string;
  /** One render's complete child schedule, populated before layout effects run. */
  readonly plan: OrchestrationPlan;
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
  readonly transition?: MotionTransitionProp;
  /**
   * "user" follows the OS preference, "always" makes every animation instant,
   * "never" disables the preference. A component's own `reducedMotion` prop
   * beats this.
   */
  readonly reducedMotion?: "user" | "always" | "never";
  /**
   * When true, every animation in the tree is instant — gesture targets,
   * presence exits and layout flips included. The reference's isStatic.
   */
  readonly isStatic?: boolean;
  /**
   * Maps a page point before gesture callbacks see it — the hook the reference
   * uses to correct for page offsets (a scrolled canvas, an embedded frame).
   * Applied to `point` in tap/hover/pan/drag info; `offset`, `delta` and
   * `velocity` stay in client space because they are differences, not points.
   */
  readonly transformPagePoint?: (point: { readonly x: number; readonly y: number }) => { readonly x: number; readonly y: number };
  /**
   * Accepted for API compatibility: the engine writes inline styles and
   * injects no stylesheets, so there is nothing for a nonce to guard.
   */
  readonly nonce?: string;
}

const MotionConfigContext = createContext<MotionConfigValue | null>(null);

/** Supplies a transition and a reduced-motion policy to every motion component below. */
export function MotionConfig(props: MotionConfigValue & { readonly children?: ReactNode }): ReactElement {
  const value = useMemo<MotionConfigValue>(
    () => ({
      ...(props.transition === undefined ? {} : { transition: props.transition }),
      ...(props.reducedMotion === undefined ? {} : { reducedMotion: props.reducedMotion }),
      ...(props.isStatic === undefined ? {} : { isStatic: props.isStatic }),
      ...(props.transformPagePoint === undefined ? {} : { transformPagePoint: props.transformPagePoint }),
      ...(props.nonce === undefined ? {} : { nonce: props.nonce }),
    }),
    [props.transition, props.reducedMotion, props.isStatic, props.transformPagePoint, props.nonce],
  );
  return createElement(MotionConfigContext.Provider, { value }, props.children);
}
MotionConfig.displayName = "MotionConfig";

/** The config in scope, or null outside a MotionConfig. */
function useMotionConfig(): MotionConfigValue | null {
  return useContext(MotionConfigContext);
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
  pinch: MotionResolvedTarget | undefined;
  pinchValues: { current: PinchChannels } | undefined;
  pinchingNow: { readonly current: boolean } | undefined;
  dragPosition: { current: DragPosition } | undefined;
  /** Whether a drag is live right now, read by the intent's getters. */
  draggingNow: { readonly current: boolean } | undefined;
  /** Whether the element is in view right now, read by the intent's getters. */
  inViewNow: { readonly current: boolean } | undefined;
  readonly gesture: GestureState;
  base: Readonly<Record<string, number | string>>;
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
function valueFor(live: MotionLive, property: string): number | string | readonly (number | string | null)[] {
  const gesture: GestureSnapshot = live.gesture.state;
  if (live.phase === "exiting" && live.leave !== undefined) {
    const leaving = live.leave[property];
    if (leaving !== undefined) return leaving;
  }
  if (live.pinchingNow?.current === true && live.pinch !== undefined) {
    const pinching = live.pinch[property];
    if (pinching !== undefined) return pinching;
  }
  const pinchValue = live.pinchValues?.current[property as keyof PinchChannels];
  if (pinchValue !== undefined) return pinchValue;
  const dragPosition = live.dragPosition?.current;
  if (property === "translateX" && dragPosition !== undefined) return dragPosition.x;
  if (property === "translateY" && dragPosition !== undefined) return dragPosition.y;
  if ((property === "x" || property === "y") && dragPosition?.translateX === undefined) {
    const position = dragPosition?.[property];
    if (position !== undefined) return position;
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
  const initial = live.start?.[property];
  if (initial !== undefined) return initial;
  return live.base[property] ?? neutralValue(property);
}

/** The whole effective target, for the callbacks' argument. */
function effectiveTarget(live: MotionLive): MotionResolvedTarget {
  const target: Record<string, number | string | readonly (number | string | null)[]> = {};
  for (const property of live.keys) target[property] = valueFor(live, property);
  return target;
}

/** Whether two targets say the same thing. */
function sameTarget(a: MotionResolvedTarget, b: MotionResolvedTarget): boolean {
  const aNames = Object.keys(a);
  if (aNames.length !== Object.keys(b).length) return false;
  for (const name of aNames) {
    const left = a[name];
    const right = b[name];
    if (Array.isArray(left) || Array.isArray(right)) {
      if (!Array.isArray(left) || !Array.isArray(right)) return false;
      if (left.length !== right.length) return false;
      for (let i = 0; i < left.length; i++) {
        if (left[i] !== right[i]) return false;
      }
      continue;
    }
    if (left !== right) return false;
  }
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
  const map: Record<string, number | string> = {};
  for (const property of live.keys) {
    Object.defineProperty(map, property, {
      enumerable: true,
      configurable: false,
      get: () => valueFor(live, property),
    });
  }
  return map;
}

// ---------------------------------------------------------------------------
// MotionValues in style: facades written straight to the element
// ---------------------------------------------------------------------------

/**
 * Whether a style value is a facade. Structural, not a brand: the five-method
 * shape (get/set/on/jump/animate) is what createFacade returns, and a host
 * object that imitates it closely enough to pass is also close enough to be
 * treated as one.
 */
function isFacadeValue(value: unknown): value is MotionValueFacade<number | string> {
  if (value === null || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.get === "function" &&
    typeof candidate.set === "function" &&
    typeof candidate.on === "function" &&
    typeof candidate.jump === "function" &&
    typeof candidate.animate === "function"
  );
}

/** One facade found in a style object, with the channel it writes to. */
interface StyleFacade {
  readonly name: string;
  readonly facade: MotionValueFacade<number | string>;
  /** "transform" and "origin" compose with siblings; anything else is one property. */
  readonly channel: "transform" | "origin" | "property";
}

/**
 * A style object that may hold facades: every CSS property plus MotionValue
 * facades, which splitStyleFacades routes to direct element writes. This is
 * the reference's `style={{ x: mv }}` made typeable.
 */
export type MotionStyle =
  | CSSProperties
  | Readonly<Record<string, string | number | MotionValueFacade<number | string> | undefined>>;

interface SplitStyle {
  /** The style minus facade values: what React keeps rendering. */
  readonly staticStyle: CSSProperties | undefined;
  readonly facades: readonly StyleFacade[];
  readonly transforms: Readonly<Record<string, number | string>>;
  readonly origins: Readonly<Record<string, number | string>>;
}

/**
 * Splits a style object into the part React renders and the facades that write
 * the element directly. A facade in style is the reference's core pattern —
 * `style={{ x: mv }}` — and it works here the same way it works there: the
 * value notifies, the element's style updates, no React render is involved.
 */
function FacadeChild({ facade }: { readonly facade: MotionValueFacade<number | string> }): ReactNode {
  const subscribe = useCallback((notify: () => void) => facade.on(notify), [facade]);
  return useSyncExternalStore(subscribe, facade.get, facade.get);
}

function isMotionChildList(children: MotionChild): children is readonly MotionChild[] {
  return Array.isArray(children);
}

function motionChildren(children: MotionChild): ReactNode {
  if (isFacadeValue(children)) return createElement(FacadeChild, { facade: children });
  if (isMotionChildList(children)) return children.map((child, index) => {
    const transformed = motionChildren(child);
    return isValidElement(transformed) && transformed.key === null ? cloneElement(transformed, { key: index }) : transformed;
  });
  return children;
}

function splitStyleFacades(style: MotionStyle | CSSProperties | undefined): SplitStyle {
  if (style === undefined) return { staticStyle: undefined, facades: [], transforms: {}, origins: {} };
  const statics: Record<string, unknown> = {};
  const transforms: Record<string, number | string> = {};
  const origins: Record<string, number | string> = {};
  const facades: StyleFacade[] = [];
  let hasStatics = false;
  for (const [name, value] of Object.entries(style)) {
    if (isFacadeValue(value)) {
      facades.push({
        name,
        facade: value,
        channel: isTransformChannel(name) ? "transform" : isOriginChannel(name) ? "origin" : "property",
      });
    } else if ((typeof value === "number" || typeof value === "string") && isTransformChannel(name)) {
      transforms[name] = value;
    } else if ((typeof value === "number" || typeof value === "string") && isOriginChannel(name)) {
      origins[name] = value;
    } else {
      statics[name] = value;
      hasStatics = true;
    }
  }
  return {
    staticStyle: hasStatics ? (statics as CSSProperties) : undefined,
    facades,
    transforms,
    origins,
  };
}

/** camelCase to kebab-case for setProperty; custom properties pass through. */
function cssName(property: string): string {
  if (property.startsWith("--") || !/[A-Z]/.test(property)) return property;
  return property.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());
}

/**
 * The style a server render can honestly produce for facade values: their
 * current readings, with transform and origin channels composed into the one
 * string each owns — the same shape the live painter writes.
 */
function facadeSsrStyle(facades: readonly StyleFacade[]): CSSProperties {
  if (facades.length === 0) return {};
  const style: Record<string, unknown> = {};
  const transform: Record<string, number | string> = {};
  const origin: Record<string, number | string> = {};
  for (const entry of facades) {
    const value = entry.facade.get();
    if (entry.channel === "transform") transform[entry.name] = value;
    else if (entry.channel === "origin") origin[entry.name] = value;
    else style[entry.name] = value;
  }
  const transformText = composeTransform(transform);
  if (transformText.length > 0) style.transform = transformText;
  const originText = composeOrigin(origin);
  if (originText.length > 0) style.transformOrigin = originText;
  return style as CSSProperties;
}

/** What one motion element passes back to its tag's factory. */
interface MotionRender<Tag extends StageTag> {
  readonly domProps: Omit<ComponentPropsWithRef<Tag>, "style" | "children" | "ref">;
  readonly ref: Ref<Element>;
  readonly style: CSSProperties | undefined;
  readonly children: ReactNode;
  readonly orchestration: OrchestrationPlan;
  readonly transition: MotionTransitionProp | undefined;
  readonly variantName: string | undefined;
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
    custom,
    transformTemplate,
    transitionEnd: transitionEndProp,
    exit,
    variants,
    transition,
    layout,
    layoutId,
    layoutDependency,
    onLayoutMeasure,
    layoutScroll,
    drag,
    dragConstraints,
    dragElastic,
    dragMomentum,
    dragSnapToOrigin,
    dragControls,
    whileInView,
    whileDrag,
    pinch,
    whilePinch,
    viewport,
    onDragStart,
    onDrag,
    onDragEnd,
    dragDirectionLock,
    onDirectionLock,
    dragTransition,
    _dragX,
    _dragY,
    whileHover,
    whileTap,
    whileFocus,
    onViewportEnter,
    onViewportLeave,
    onAnimationStart,
    onAnimationComplete,
    onTap,
    onTapStart,
    onTapCancel,
    onHoverStart,
    onHoverEnd,
    onFocus,
    onBlur,
    onPanStart,
    onPan,
    onPanEnd,
    onPanSessionStart,
    globalTapTarget,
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

  // animate={controls}: the controls object is not a target — it is a channel
  // that pushes targets into this component's animate slot on start()/set().
  const controls = isAnimationControls(animate) ? animate : undefined;
  const controlsStore = controls === undefined ? undefined : storeFor(controls);
  const [controlTarget, setControlTarget] = useState<string | MotionTarget | undefined>(undefined);
  const animateValue: MotionTarget | string | readonly (MotionTarget | string)[] | undefined =
    controls === undefined ? (animate as MotionTarget | string | readonly (MotionTarget | string)[] | undefined) : controlTarget;

  const variantSplit = splitVariantBag(variants, custom ?? inherited?.custom ?? presence?.custom);
  const resolvedVariants = variantSplit?.targets;
  const ownVariantTransitions = variantSplit?.transitions;
  // Inheritance, in the shape the reference uses: an `animate` of the component's own wins,
  // then the name a parent propagated, then nothing. The parent's bag is consulted only
  // when this component has none of its own, which is what lets a child declare a bag and
  // still be driven by the parent's name.
  const inheritedName = animateValue === undefined ? inherited?.name : undefined;
  const effectiveVariants = resolvedVariants ?? inherited?.variants;
  // An inherited name is used only when this component's own bag defines it. A child whose
  // bag does not name the parent's variant stays where it is — that is what the reference
  // does, and throwing here would turn "this child does not participate" into an error.
  const adopted =
    inheritedName !== undefined && effectiveVariants !== undefined && inheritedName in effectiveVariants
      ? inheritedName
      : undefined;
  const rest =
    resolveTarget(animateValue, effectiveVariants, "animate") ??
    (adopted === undefined ? undefined : resolveTarget(adopted, effectiveVariants, "animate")) ??
    {};
  const resolveInheritedTarget = (
    own: MotionTarget | string | false | undefined,
    inheritedName: string | undefined,
    label: string,
  ): MotionResolvedTarget | undefined => {
    const requested = own ?? inheritedName;
    if (requested === undefined) return undefined;
    if (own === undefined && typeof requested === "string" && (effectiveVariants === undefined || !(requested in effectiveVariants))) return undefined;
    return resolveTarget(requested, effectiveVariants, label);
  };
  const resolvedStart = initial === undefined
    ? resolveInheritedTarget(undefined, inherited?.initial, "initial")
    : resolveTarget(initial, effectiveVariants, "initial");
  // AnimatePresence initial={false}: a child the first commit mounted starts at
  // its animate values whatever its own initial said — the reference's
  // isInitialAnimationBlocked picks animate over initial outright (GAPS.10).
  const start = presence?.skipEnter === true ? undefined : resolvedStart;
  const leave = resolveTarget(exit, effectiveVariants, "exit");
  const hover = resolveInheritedTarget(whileHover, inherited?.hover, "whileHover");
  const tap = resolveInheritedTarget(whileTap, inherited?.tap, "whileTap");
  const focus = resolveInheritedTarget(whileFocus, inherited?.focus, "whileFocus");
  const inViewTarget = resolveInheritedTarget(whileInView, inherited?.inView, "whileInView");
  const dragTarget = resolveInheritedTarget(whileDrag, inherited?.drag, "whileDrag");
  const pinchTarget = resolveTarget(whilePinch, effectiveVariants, "whilePinch");
  const styleSplit = splitStyleFacades(style);
  const keys: string[] = [...targetKeys([rest, start, leave, hover, tap, focus, inViewTarget, dragTarget, pinchTarget, styleSplit.transforms, styleSplit.origins])];
  if (pinch !== undefined && pinch !== false) {
    for (const name of ["scale", "rotate", "x", "y"]) if (!keys.includes(name)) keys.push(name);
  }
  if (drag !== undefined && drag !== false) {
    for (const name of ["x", "y", "translateX", "translateY"]) if (!keys.includes(name)) keys.push(name);
  }

  // MotionValues in style: facades leave the React style and write the element
  // directly on notify. The conflicts are real — a track and a facade would be
  // two writers on one channel, and transform channels share ONE string — so
  // they refuse rather than race (GAPS.1).
  const mvFacades = styleSplit.facades;
  const mvNodeRef = useRef<Element | null>(null);
  const mvAttach = useCallback((node: Element | null) => {
    mvNodeRef.current = node;
  }, []);

  // One gesture state per element, created lazily: createGestureState installs nothing
  // until attach(), so a server render costs nothing.
  // In-view is a second bit of state beside the gesture snapshot, for the same reason: the
  // intent function reads it live, so a viewport entry re-segments a track with no render.
  const inViewRef = useRef(false);
  const draggingRef = useRef(false);
  const pinchingRef = useRef(false);
  const pinchValues = useRef<PinchChannels>({});
  const dragPosition = useRef({
    x: Number.parseFloat(String(styleSplit.transforms["x"] ?? styleSplit.transforms["translateX"] ?? 0)) || 0,
    y: Number.parseFloat(String(styleSplit.transforms["y"] ?? styleSplit.transforms["translateY"] ?? 0)) || 0,
  });
  // The options object is stable and mutated per render: globalTapTarget is
  // read live at release time, so flipping the prop needs no re-attach.
  const gestureOptionsRef = useRef<{ globalTapTarget?: boolean }>({});
  gestureOptionsRef.current.globalTapTarget = globalTapTarget === true;
  const gestureRef = useRef<GestureState | null>(null);
  const created = gestureRef.current;
  const gesture = created ?? (gestureRef.current = createGestureState(gestureOptionsRef.current));

  const liveRef = useRef<MotionLive | null>(null);
  const live: MotionLive = liveRef.current ?? {
    rest,
    start,
    leave,
    hover,
    tap,
    focus: undefined,
    gesture,
    base: {},
    keys,
    inView: undefined,
    inViewNow: undefined,
    drag: undefined,
    pinch: undefined,
    pinchValues: undefined,
    pinchingNow: undefined,
    dragPosition: undefined,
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
  live.pinch = pinchTarget;
  live.pinchingNow = pinchingRef;
  live.pinchValues = pinchValues;
  live.dragPosition = drag === undefined || drag === false ? undefined : dragPosition;
  live.draggingNow = draggingRef;
  live.base = {
    ...Object.fromEntries(mvFacades.filter((entry) => keys.includes(entry.name)).map((entry) => [entry.name, entry.facade.get()])),
    ...styleSplit.transforms,
    ...styleSplit.origins,
  };
  live.keys = keys;
  live.phase = presence === null ? "detached" : presence.phase;

  // The tree's default transition applies where this component names none: MotionConfig's
  // whole purpose is that a host writes `transition` once.
  const config = useMotionConfig();
  // A variant's own transition beats the component's for the animation that
  // name drives: `animate="visible"` reads variants.visible.transition first,
  // then the prop, then MotionConfig.
  const variantName = presence?.phase === "exiting" && typeof exit === "string"
    ? exit
    : typeof animateValue === "string"
      ? animateValue
      : adopted;
  const variantTransition =
    variantName === undefined
      ? undefined
      : (ownVariantTransitions?.[variantName] ?? inherited?.variantTransitions?.[variantName]);
  const embeddedTransition = (() => {
    const target = presence?.phase === "exiting" ? exit : animateValue;
    if (typeof target !== "object" || target === null || !("transition" in target)) return undefined;
    const value = target.transition;
    if (value === undefined) return undefined;
    if (!isTransitionRecord(value)) refuse("target.transition must be a transition bag");
    return value;
  })();
  const embeddedEnd = (() => {
    const target = presence?.phase === "exiting" ? exit : animateValue;
    if (typeof target !== "object" || target === null || !("transitionEnd" in target)) return undefined;
    const value = target.transitionEnd;
    if (value === undefined) return undefined;
    if (!isStyleValues(value)) return refuse("target.transitionEnd must contain CSS text or numbers");
    return value;
  })();
  const transitionEndValues = transitionEndProp ?? embeddedEnd;
  const effectiveTransition = embeddedTransition ?? variantTransition ?? transition ?? config?.transition;
  // reducedMotion resolves to the engine's predicate: the component's own
  // function wins, then MotionConfig's policy word, then isStatic's blanket
  // instant. "user" is the browser's media query — the same answer the
  // engine's default driver gives, spelled out so the config word means
  // something here.
  const configReduced = config?.reducedMotion;
  const reducedMotionFn =
    reducedMotion ??
    (instantDepth > 0 || config?.isStatic === true
      ? () => true
      : configReduced === "always"
        ? () => true
        : configReduced === "never"
          ? () => false
          : configReduced === "user"
            ? () =>
                typeof matchMedia === "function"
                  ? matchMedia("(prefers-reduced-motion: reduce)").matches
                  : false
            : undefined);
  // A transition prop is either one bag or a per-property map; the fallback
  // (the bag itself, or the map's `default`) becomes the stage policy and each
  // named property gets its own through the policies channel.
  const { fallback: fallbackTransition, perProperty } =
    effectiveTransition === undefined
      ? { fallback: undefined, perProperty: undefined }
      : splitTransition(effectiveTransition);
  const pathRef = useRef<MotionPath | undefined>(fallbackTransition?.path);
  pathRef.current = fallbackTransition?.path;
  const routedPathRef = useRef<MotionPath | undefined>(pathRef.current);
  if (pathRef.current !== undefined) routedPathRef.current = pathRef.current;
  const routedPath = routedPathRef.current;
  if (routedPath !== undefined) {
    for (const name of ["x", "y", "pathRotation"]) if (!keys.includes(name)) keys.push(name);
  }
  const keySignature = keys.join("|");
  const intent = useMemo(() => createIntent(live), [keySignature]);
  const policy = policyFromTransition(fallbackTransition);
  let policies: Record<string, Policy> | undefined;
  if (perProperty !== undefined) {
    policies = {};
    for (const [name, bag] of Object.entries(perProperty)) {
      const resolved = policyFromTransition(bag);
      if (resolved !== undefined) policies[name] = resolved;
    }
    if (Object.keys(policies).length === 0) policies = undefined;
  }
  const pathPolicy = policies?.x ?? policy;
  if (routedPath !== undefined && pathPolicy !== undefined) {
    policies = { ...policies, [MOTION_PATH_PROGRESS]: pathPolicy };
  }
  const planRef = useRef<OrchestrationPlan | null>(null);
  const plan = planRef.current ?? { count: 0, children: [], parentDuration: () => 0 };
  planRef.current = plan;
  plan.count = 0;
  plan.children.length = 0;
  const previousTarget = live.previous;
  const durationFor = (property: string, timing: OrchestrationTiming): number => {
    const target = valueFor(live, property);
    const previous = previousTarget[property];
    if (previous !== undefined && sameTarget({ [property]: previous }, { [property]: target })) return 0;
    const role = roleOf(property);
    const propertyPolicy = policies?.[property] ?? policy;
    if (Array.isArray(target)) {
      return resolvePolicy(
        { type: "keyframes", values: target.map((_, index) => index), ...keyframeTiming(propertyPolicy) },
        role,
        timing,
      ).build({ from: 0, to: 1, velocity: 0 }).durationMs;
    }
    return resolvePolicy(propertyPolicy, role, timing).build({ from: 0, to: 1, velocity: 0 }).durationMs;
  };
  plan.parentDuration = () => Math.max(0, ...keys.map((property) => durationFor(property, undefined)));
  const inheritedTiming =
    adopted === undefined || inherited === null
      ? undefined
      : orchestrationTiming(inherited, (timing) => Math.max(0, ...keys.map((property) => durationFor(property, timing))));
  const afterChildrenTiming: OrchestrationTiming =
    fallbackTransition?.when === "afterChildren"
      ? { delayMs: () => Math.max(0, ...plan.children.map((duration) => duration())) }
      : undefined;
  const stageTiming = sumTiming(inheritedTiming, afterChildrenTiming);
  const pathTarget = (property: "x" | "y"): number => {
    const value = valueFor(live, property);
    if (typeof value !== "number" || !Number.isFinite(value)) refuse("transition.path requires numeric " + property + " targets");
    return value;
  };
  const engineOptions: StageEngineOptions = {
    frame: loop,
    cssValueTracks: true,
    sequenceKey: () => variantName ?? "",
    settleInitialKeyframes: initial === false && !live.entered,
    ...(routedPath === undefined ? {} : { path: () => ({
      ...(pathRef.current === undefined ? {} : { path: pathRef.current }),
      to: { x: pathTarget("x"), y: pathTarget("y") },
    }) }),
    ...(policy === undefined ? {} : { policy }),
    ...(policies === undefined ? {} : { policies }),
    ...(stageTiming === undefined ? {} : { timing: stageTiming }),
    ...(reducedMotionFn === undefined ? {} : { reducedMotion: reducedMotionFn }),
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
  const transitionEndRef = useRef<Readonly<Record<string, number | string>> | undefined>(transitionEndValues);
  transitionEndRef.current = transitionEndValues;

  // The element the engine owns, plus the gesture state's attachment. Both are ref
  // callbacks, so a tag change (a different element) re-attaches instead of leaking.
  const gestureDetach = useRef<(() => void) | null>(null);
  const attachGesture = useCallback((node: Element | null): void => {
    gestureDetach.current?.();
    gestureDetach.current = null;
    if (node === null) return;
    gestureDetach.current = gesture.attach(node);
  }, [gesture]);
  // The layout prop is a single-element FLIP against the previous commit; layoutId
  // carries the predecessor's measured box into an arriving element.
  const layoutMode =
    layout === true ? "both" : layout === "position" || layout === "size" ? layout : "both";
  const layoutNode = useRef<HTMLElement | null>(null);
  // Drag works on SVG elements too — only the layout FLIP needs an HTMLElement
  // (it measures boxes), so the drag ref keeps every Element while layoutNode
  // keeps the HTML subset.
  const dragNode = useRef<(HTMLElement | SVGElement) | null>(null);
  const layoutAttach = useCallback((node: Element | null) => {
    layoutNode.current = node instanceof HTMLElement ? node : null;
    dragNode.current = node instanceof HTMLElement || node instanceof SVGElement ? node : null;
  }, []);
  // A layoutId implies a layout animation: the name is what makes the arrival start from its
  // predecessor's box, so a host that writes only layoutId still gets a transition.
  useLayoutFlip(
    layoutNode,
    // isStatic makes layout flips instant too: no inversion is written, the
    // element simply appears at its new box.
    (layout !== undefined && layout !== false || layoutId !== undefined) && config?.isStatic !== true,
    layoutMode,
    layoutId,
    layoutDependency,
    onLayoutMeasure,
    policy,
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
    dragNode,
    drag !== undefined && drag !== false,
    {
      id: (props as { id?: string }).id,
      axis: drag === "x" || drag === "y" ? drag : undefined,
      constraints: dragConstraints,
      elastic: dragElastic,
      momentum: dragMomentum === undefined ? true : dragMomentum,
      snapToOrigin: dragSnapToOrigin,
      directionLock: dragDirectionLock,
      onDirectionLock,
      transition: dragTransition,
      dragX: _dragX,
      dragY: _dragY,
      transformPoint: config?.transformPagePoint,
      stage: stageRef,
      position: dragPosition,
      blocked: pinchingRef,
      controls: dragControls,
      onStart: onDragStart,
      onDrag,
      onEnd: onDragEnd,
    },
    frame,
    draggingRef,
    () => stageRef.current?.request(),
  );

  usePinchProp(dragNode, pinch, frame, pinchingRef, pinchValues, stageRef, () => {
    if (pinchingRef.current) draggingRef.current = false;
    stageRef.current?.request();
  });

  const mergedRef = useMemo(
    () =>
      mergeRefs<Element>(
        handle.ref,
        attachGesture,
        hostRef as Ref<Element> | undefined,
        layoutAttach,
        mvAttach,
      ),
    [handle.ref, attachGesture, hostRef, layoutAttach, mvAttach],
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

  // Gesture events dispatch to whichever callbacks the host wrote this render.
  // The ref indirection is the viewportCallbacks pattern: an inline arrow must
  // not tear the subscription down every render.
  const gestureCallbacksRef = useRef({
    tap: onTap,
    tapStart: onTapStart,
    tapCancel: onTapCancel,
    hoverStart: onHoverStart,
    hoverEnd: onHoverEnd,
    focus: onFocus,
    blur: onBlur,
    panStart: onPanStart,
    pan: onPan,
    panEnd: onPanEnd,
    panSessionStart: onPanSessionStart,
  });
  gestureCallbacksRef.current = {
    tap: onTap,
    tapStart: onTapStart,
    tapCancel: onTapCancel,
    hoverStart: onHoverStart,
    hoverEnd: onHoverEnd,
    focus: onFocus,
    blur: onBlur,
    panStart: onPanStart,
    pan: onPan,
    panEnd: onPanEnd,
    panSessionStart: onPanSessionStart,
  };
  useIsomorphicLayoutEffect(() => {
    const transformPoint = config?.transformPagePoint;
    const point = (p: GesturePoint): GesturePoint =>
      transformPoint === undefined ? p : transformPoint(p);
    const info = (i: PanGestureInfo): PanGestureInfo =>
      transformPoint === undefined ? i : { ...i, point: transformPoint(i.point) };
    return gesture.onGesture((event: GestureEvent) => {
      const callbacks = gestureCallbacksRef.current;
      switch (event.type) {
        case "hoverStart":
          callbacks.hoverStart?.(event.event, { point: point(event.point) });
          return;
        case "hoverEnd":
          callbacks.hoverEnd?.(event.event, { point: point(event.point) });
          return;
        case "pressStart":
          callbacks.tapStart?.(event.event, { point: point(event.point) });
          return;
        case "panSessionStart":
          callbacks.panSessionStart?.(event.event, { point: point(event.point) });
          return;
        case "panStart":
          callbacks.panStart?.(event.event, info(event.info));
          return;
        case "pan":
          callbacks.pan?.(event.event, info(event.info));
          return;
        case "panEnd":
          callbacks.panEnd?.(event.event, info(event.info));
          return;
        case "tap":
          callbacks.tap?.(event.event, { point: point(event.point) });
          return;
        case "tapCancel":
          callbacks.tapCancel?.(event.event, { point: point(event.point) });
          return;
        case "focus":
          callbacks.focus?.(event.event, { point: point(event.point) });
          return;
        case "blur":
          callbacks.blur?.(event.event, { point: point(event.point) });
          return;
      }
    });
  }, [gesture, config?.transformPagePoint]);

  // Every commit: take the stage, flip the initial latch, notice a changed target, and
  // keep the presence machine pointed at this child's stage. No dependency list on
  // purpose: a key that appeared needs its track, and the loop needs one request per
  // host change (registering a job is not standing demand).
  // popLayout: an exiting child leaves the flow at its last measured box, so
  // the siblings reflow around the gap immediately while the exit animates.
  // Written once per exit — the element is already mounted, so this is a DOM
  // write, not a React one.
  useIsomorphicLayoutEffect(() => {
    if (presence?.phase !== "exiting" || presence.popLayout !== true) return;
    const node = layoutNode.current;
    if (node === null) return;
    const rect = node.getBoundingClientRect();
    node.style.position = "absolute";
    node.style.left = String(rect.x) + "px";
    node.style.top = String(rect.y) + "px";
    node.style.width = String(rect.width) + "px";
    node.style.height = String(rect.height) + "px";
    node.style.margin = "0";
  }, [presence?.phase, presence?.popLayout, layoutNode]);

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

  // useAnimation's subscriber half: the store pushes targets into controlTarget
  // (a state slot the intent already reads as `animate`), and nextSettle resolves
  // on the stage's settled edge — armed only after the stage has been seen
  // moving, so a step that changes nothing cannot resolve before it starts. A
  // bounded fallback covers the never-moving case; without it a no-op step
  // would hang start() forever.
  const settleWaitersRef = useRef<Array<(settled: boolean) => void>>([]);
  useIsomorphicLayoutEffect(() => {
    if (controlsStore === undefined) return;
    const id = ++controlsStore.nextId;
    let releaseWaiters: (() => void)[] = [];
    controlsStore.subscribers.set(id, {
      apply: (target) => setControlTarget(target),
      nextSettle: () =>
        new Promise<void>((resolve) => {
          let armed = false;
          let done = false;
          const finish = (): void => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve();
          };
          const timer = setTimeout(finish, 500);
          settleWaitersRef.current.push((settled) => {
            if (done) return;
            if (!settled) armed = true;
            else if (armed) finish();
          });
          releaseWaiters.push(finish);
        }),
      release: () => {
        for (const finish of releaseWaiters.splice(0)) finish();
      },
    });
    return () => {
      controlsStore.subscribers.delete(id);
      for (const finish of releaseWaiters.splice(0)) finish();
    };
  }, [controlsStore]);

  // The callbacks' observer: one job, registered once per element. It reads nothing but
  // settled, at the engine's commit beat - after every stage sampled, the same slot
  // presence uses, for the same reason.
  useIsomorphicLayoutEffect(() => {
    const complete = (target: MotionResolvedTarget): void => {
      const values = transitionEndRef.current;
      const node = mvNodeRef.current;
      if (values !== undefined && (node instanceof HTMLElement || node instanceof SVGElement)) {
        for (const [name, value] of Object.entries(values)) node.style.setProperty(cssName(name), String(value));
      }
      callbacksRef.current.complete?.(target);
    };
    const stop = loop.job({
      kind: "compute",
      beat: "commit",
      name: "compat:callbacks:" + tag,
      run: (): void => {
        const stage = stageRef.current;
        if (stage !== undefined && settleWaitersRef.current.length > 0) {
          const waiters = stage.settled
            ? settleWaitersRef.current.splice(0)
            : [...settleWaitersRef.current];
          for (const waiter of waiters) waiter(stage.settled);
        }
        const pending = pendingRef.current;
        if (pending === null || stage === undefined) return;
        if (!pending.started) {
          if (stage.settled) {
            // A change that needs no travel (the value is already there) completes
            // without a start: there was never an animation to start.
            pendingRef.current = null;
            complete(pending.target);
            return;
          }
          pending.started = true;
          callbacksRef.current.start?.(pending.target);
          return;
        }
        if (!stage.settled) return;
        pendingRef.current = null;
        complete(pending.target);
      },
    });
    return stop;
  }, [loop, tag]);

  // Facade values in style write the element directly: subscribe once per
  // facade set, paint the current values immediately, then repaint on every
  // notify. Transform and origin channels compose into their one shared string
  // — the same rule the stage's writer keeps, because two writers on one
  // channel is the conflict the checks above already refused.
  useIsomorphicLayoutEffect(() => {
    const node = mvNodeRef.current;
    if (node === null || !(node instanceof HTMLElement || node instanceof SVGElement) || (mvFacades.length === 0 && Object.keys(styleSplit.transforms).length === 0 && Object.keys(styleSplit.origins).length === 0)) return;
    const element = node;
    const hasTransform = keys.some(isTransformChannel) || mvFacades.some((entry) => entry.channel === "transform") || Object.keys(styleSplit.transforms).length > 0;
    const hasOrigin = keys.some(isOriginChannel) || mvFacades.some((entry) => entry.channel === "origin") || Object.keys(styleSplit.origins).length > 0;
    let painting = false;
    const paint = (): void => {
      if (painting) return;
      painting = true;
      try {
      const stage = stageRef.current;
      if (stage !== undefined) {
        for (const entry of mvFacades) {
          if (!keys.includes(entry.name)) continue;
          const value = stage.value(entry.name);
          if (value === undefined) continue;
          const current = entry.facade.get();
          entry.facade.set(typeof current === "number" && typeof value === "string" && Number.isFinite(Number.parseFloat(value)) ? Number.parseFloat(value) : value);
        }
      }
      if (hasTransform) {
        const channels: Record<string, number | string> = { ...styleSplit.transforms };
        for (const name of keys) {
          if (!isTransformChannel(name)) continue;
          const value = stage?.value(name);
          if (value !== undefined) channels[name] = value;
        }
        for (const entry of mvFacades) {
          if (entry.channel === "transform") channels[entry.name] = entry.facade.get();
        }
        const generated = composeTransform(channels);
        const base = styleSplit.staticStyle?.transform ?? "";
        const text = base === "" ? generated : base + (generated === "" ? "" : " " + generated);
        if (text.length === 0) element.style.removeProperty("transform");
        else element.style.transform = text;
      }
      if (hasOrigin) {
        const channels: Record<string, number | string> = { ...styleSplit.origins };
        for (const name of keys) {
          if (!isOriginChannel(name)) continue;
          const value = stage?.value(name);
          if (value !== undefined) channels[name] = value;
        }
        for (const entry of mvFacades) {
          if (entry.channel === "origin") channels[entry.name] = entry.facade.get();
        }
        const text = composeOrigin(channels);
        if (text.length === 0) element.style.removeProperty("transform-origin");
        else element.style.transformOrigin = text;
      }
      const drawing = mvFacades.find((entry) => entry.name === "pathLength");
      if (drawing !== undefined && element instanceof SVGElement) {
        const spacing = mvFacades.find((entry) => entry.name === "pathSpacing");
        const offset = mvFacades.find((entry) => entry.name === "pathOffset");
        const length = Number(drawing.facade.get());
        // A pathLength facade means "how much of this path is drawn", 0 to 1. The pair that
        // expresses that in normalised coordinates is a growing dash and a gap of the WHOLE
        // path: 0.3 drawn is "0.3 1", one dash covering a third of the outline and a gap long
        // enough that the pattern never repeats. Writing the pathLength into the gap as well
        // (the old `length * gap`) keeps them equal while both grow, which paints the outline
        // as a ring of evenly spaced dots instead of one stroke travelling from A to B.
        //
        // pathSpacing stays "the gap as a fraction of the whole path", defaulting to 1 so the
        // pattern never repeats; a host that wants dashes asks for a smaller number.
        const gap = Number(spacing?.facade.get() ?? 1);
        element.setAttribute("pathLength", "1");
        element.style.strokeDasharray = String(length) + " " + String(gap);
        element.style.strokeDashoffset = String(-Number(offset?.facade.get() ?? 0));
      }
      for (const entry of mvFacades) {
        if (entry.channel !== "property" || entry.name === "pathLength" || entry.name === "pathSpacing" || entry.name === "pathOffset") continue;
        element.style.setProperty(cssName(entry.name), String(entry.facade.get()));
      }
      } finally {
        painting = false;
      }
    };
    paint();
    const stopFrame = loop.job({ kind: "compute", beat: "commit", name: "compat:facades:" + tag, run: paint });
    const stops = mvFacades.map((entry) => entry.facade.on(paint));
    return () => {
      stopFrame();
      for (const stop of stops) stop();
    };
  }, [loop, tag, keySignature, mvFacades, styleSplit]);

  useIsomorphicLayoutEffect(() => {
    if (transformTemplate === undefined) return;
    const apply = (): void => {
      const node = mvNodeRef.current;
      if (!(node instanceof HTMLElement || node instanceof SVGElement)) return;
      const latest: Record<string, number | string> = { ...styleSplit.transforms };
      for (const name of keys) {
        const value = stageRef.current?.value(name);
        if (value !== undefined) latest[name] = value;
      }
      for (const entry of mvFacades) latest[entry.name] = entry.facade.get();
      node.style.transform = transformTemplate(latest, node.style.transform);
    };
    const stop = loop.job({ kind: "compute", beat: "commit", name: "compat:transform-template:" + tag, run: apply });
    apply();
    return stop;
  }, [loop, tag, transformTemplate, keySignature, mvFacades, styleSplit]);

  // The stage-hooks rule, kept here because AnimatePresence needs the stage handle that
  // <Stage> does not expose: on the client the engine owns the properties the intent
  // names, so present() is left out of the style; on a server there is no engine and the
  // intent IS the markup. Facade values join the server style at their current
  // reading — the only honest SSR answer a live value has.
  const mergedStyle: CSSProperties | undefined = isClient
    ? styleSplit.staticStyle
    : { ...styleSplit.staticStyle, ...facadeSsrStyle(mvFacades), ...handle.present };

  return {
    domProps: domProps as Omit<ComponentPropsWithRef<Tag>, "style" | "children" | "ref">,
    ref: mergedRef,
    style: mergedStyle,
    // layoutScroll provides the scroller's live node to layout descendants:
    // their measure() adds scrollLeft/scrollTop back, so scrolling alone is
    // not a layout change. The ref object is stable, so the provider never
    // re-renders on scroll — only the read at measure time matters.
    children: layoutScroll === true
      ? createElement(LayoutScrollContext.Provider, { value: layoutNode }, motionChildren(children))
      : motionChildren(children),
    orchestration: plan,
    transition: effectiveTransition,
    variantName,
  };
}

/** A component for one tag. One per tag the bridge publishes, not one per HTML element. */
export type MotionComponent<Tag extends StageTag> = (props: MotionProps<Tag>) => ReactElement;

function makeMotion<Tag extends StageTag>(tag: Tag): MotionComponent<Tag> {
  const Component = (props: MotionProps<Tag>): ReactElement => {
    const parent = useContext(InheritedVariantContext);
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
    const name = render.variantName;
    const tap = typeof props.whileTap === "string" ? props.whileTap : parent?.tap;
    const hover = typeof props.whileHover === "string" ? props.whileHover : parent?.hover;
    const focus = typeof props.whileFocus === "string" ? props.whileFocus : parent?.focus;
    const drag = typeof props.whileDrag === "string" ? props.whileDrag : parent?.drag;
    const inView = typeof props.whileInView === "string" ? props.whileInView : parent?.inView;
    // The provider must not appear only when a label arrives: that would replace the
    // host element and reset the running animation. Its value may change; its place cannot.
    // Children receive the stripped targets: a variant's `transition` key is
    // metadata for the child's own transition lookup, never an animatable prop.
    const split = splitVariantBag(props.variants, props.custom ?? parent?.custom);
    const inheritedTargets = split?.targets ?? parent?.variants;
    const inheritedTransitions = split?.transitions ?? parent?.variantTransitions;
    const inherited: InheritedVariant = {
      ...(name === undefined ? {} : { name }),
      ...(inheritedTargets === undefined ? {} : { variants: inheritedTargets }),
      ...(inheritedTransitions === undefined ? {} : { variantTransitions: inheritedTransitions }),
      transition: render.transition,
      ...(typeof props.initial === "string" ? { initial: props.initial } : parent?.initial === undefined ? {} : { initial: parent.initial }),
      ...(props.custom === undefined && parent?.custom === undefined ? {} : { custom: props.custom ?? parent?.custom }),
      ...(tap === undefined ? {} : { tap }),
      ...(hover === undefined ? {} : { hover }),
      ...(focus === undefined ? {} : { focus }),
      ...(drag === undefined ? {} : { drag }),
      ...(inView === undefined ? {} : { inView }),
      plan: render.orchestration,
    };
    return createElement(InheritedVariantContext.Provider, { value: inherited }, element);
  };
  Component.displayName = "motion." + tag;
  return Component;
}

/**
 * The motion namespace: every intrinsic element, each one a stage.
 *
 * A proxy rather than sixty hand-written exports: a tag is the one thing a host
 * can write itself, and the engine routes by the DOM node's namespace — <motion.circle>
 * gets the svg stage because the element says so, not because a lookup table
 * knew the tag. Component identity is cached per tag so a re-render never hands
 * React a new component type and remounts the subtree.
 */
/**
 * motion.create(Component): the same motion behaviour wrapped around a host's
 * own component. The component must forward its ref to the DOM element it
 * renders — the stage binds to that node, whatever tag it turns out to be.
 */
export function motionCreate<Props extends { readonly ref?: Ref<Element> }>(
  Component: (props: Props) => ReactElement | null,
): (props: Props & MotionSharedProps) => ReactElement {
  const Wrapped = (props: Props & MotionSharedProps): ReactElement => {
    const render = useCompatMotion("div" as StageTag, props as unknown as MotionProps<"div">);
    return createElement(Component, {
      ...(render.domProps as Props),
      ref: render.ref,
      style: render.style,
      children: render.children,
    } as Props);
  };
  Wrapped.displayName = "motion.create";
  return Wrapped;
}

const motionCache = new Map<string, MotionComponent<StageTag>>();

function motionFor(tag: string): MotionComponent<StageTag> {
  let component = motionCache.get(tag);
  if (component === undefined) {
    component = makeMotion(tag as StageTag);
    motionCache.set(tag, component);
  }
  return component;
}

export const motion: {
  readonly create: typeof motionCreate;
} & {
  readonly [K in keyof JSX.IntrinsicElements]: MotionComponent<K>;
} = new Proxy({} as Record<string, MotionComponent<StageTag>>, {
  get: (_target, tag) =>
    tag === "create" ? motionCreate : typeof tag === "string" ? motionFor(tag) : undefined,
}) as never;
// ---------------------------------------------------------------------------
// useAnimation: imperative variant controls
// ---------------------------------------------------------------------------

/**
 * The controls object `useAnimation` returns and `animate={controls}` accepts.
 * start() applies each step to every subscribed component in order and resolves
 * when the last step's animations have all settled; set() applies at once.
 */
export interface AnimationControls {
  start(targets: string | MotionTarget | readonly (string | MotionTarget)[]): Promise<void>;
  stop(): void;
  set(targets: string | MotionTarget): void;
}

interface ControlsSubscriber {
  /** Pushes a variant name or target into the component's animate slot. */
  readonly apply: (target: string | MotionTarget) => void;
  /** Resolves on the component's next stage settle. */
  readonly nextSettle: () => Promise<void>;
  /** Called by stop(): releases any pending nextSettle wait. */
  readonly release: () => void;
}

interface ControlsStore {
  readonly subscribers: Map<number, ControlsSubscriber>;
  nextId: number;
}

/** Controls identity → internals, so the public object stays clean. */
const controlsStores = new WeakMap<AnimationControls, ControlsStore>();

function isAnimationControls(value: unknown): value is AnimationControls {
  if (value === null || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.start === "function" &&
    typeof candidate.stop === "function" &&
    typeof candidate.set === "function"
  );
}

function storeFor(controls: AnimationControls): ControlsStore | undefined {
  return controlsStores.get(controls);
}

/**
 * Imperative animation controls: `const controls = useAnimation()` then
 * `<motion.div animate={controls} variants={...} />` and
 * `controls.start("visible")` later. Components sharing one controls object
 * all receive each step; the returned promise resolves when every subscriber's
 * animation for the final step has settled — the same completion the
 * onAnimationComplete callback reports.
 */
export function useAnimation(): AnimationControls {
  return useMemo<AnimationControls>(() => {
    const store: ControlsStore = { subscribers: new Map(), nextId: 0 };
    const controls: AnimationControls = {
      async start(targets) {
        const steps = Array.isArray(targets) ? targets : [targets];
        for (const step of steps) {
          for (const subscriber of [...store.subscribers.values()]) subscriber.apply(step);
          // Wait for every subscriber's next settle before the next step —
          // a step that animates nothing resolves on the frame it lands.
          await Promise.all(
            [...store.subscribers.values()].map((subscriber) => subscriber.nextSettle()),
          );
        }
      },
      stop() {
        for (const subscriber of [...store.subscribers.values()]) subscriber.release();
      },
      set(targets) {
        const step = Array.isArray(targets) ? targets[targets.length - 1] : targets;
        if (step === undefined) return;
        for (const subscriber of [...store.subscribers.values()]) subscriber.apply(step);
      },
    };
    controlsStores.set(controls, store);
    return controls;
  }, []);
}

/**
 * The reference's usePresence: `[isPresent, safeToRemove]`.
 *
 * isPresent is the same bit useIsPresent reports. safeToRemove completes an
 * in-progress exit early — the presence machine's forceSettle marks the key's
 * stage settled, and the observe pass removes it on its next beat through the
 * same path a natural settle takes. Outside AnimatePresence both halves are
 * inert: present is true and safeToRemove has nothing to complete.
 */
export function usePresence(): readonly [boolean, () => void] {
  const presence = useContextMotionPresence();
  const isPresent = presence === null || presence.phase !== "exiting";
  const safeToRemove = useCallback(() => {
    presence?.presence.forceSettle(presence.key);
  }, [presence]);
  return [isPresent, safeToRemove];
}

/**
 * The reference's useIsPresent: whether this component is still in the tree —
 * the first half of usePresence's tuple, on its own.
 */
export function useIsPresent(): boolean {
  return usePresence()[0];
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
/**
 * A stable handle a host passes to `dragControls`. The drag hook fills its
 * methods when the element mounts — before that they are honest no-ops, which
 * is what calling start() on an unmounted element should do anyway.
 */
export function useDragControls(): DragControlsHandle {
  return useMemo<DragControlsHandle>(
    () => ({
      start: () => undefined,
      stop: () => undefined,
      cancel: () => undefined,
    }),
    [],
  );
}

/**
 * The reference's deprecated alias for useScroll — kept because example code
 * still names it.
 */
export function useViewportScroll(): ReturnType<typeof useScroll> {
  return useScroll();
}

export function useElementScroll(ref: { readonly current: HTMLElement | null }): ReturnType<typeof useScroll> {
  return useScroll({ container: ref });
}

/**
 * Whether an element is inside the viewport, as a hook.
 *
 * The same createInView the whileInView prop drives, exposed for hosts that
 * need the bit themselves — a read-more fade, a lazy section. `ref` attaches
 * to the element; `inView` is the boolean, live-updated without a render.
 */
export function useInView(options?: {
  readonly once?: boolean;
  readonly amount?: number | "some" | "all";
  readonly margin?: string;
}): { readonly ref: (node: Element | null) => void; readonly inView: boolean } {
  const [node, setNode] = useState<Element | null>(null);
  const [inView, setInView] = useState(false);
  const ref = useCallback((next: Element | null) => {
    setNode((current) => (current === next ? current : next));
  }, []);
  useIsomorphicLayoutEffect(() => {
    if (node === null || typeof window === "undefined") return;
    const amount =
      options?.amount === "some" || options?.amount === undefined
        ? undefined
        : options.amount === "all"
          ? 1
          : options.amount;
    const observer = createInView(node, {
      ...(options?.once === undefined ? {} : { once: options.once }),
      ...(amount === undefined ? {} : { amount }),
      ...(options?.margin === undefined ? {} : { margin: options.margin }),
    });
    const stop = observer.subscribe((visible: boolean) => setInView(visible));
    setInView(observer.inView);
    return () => {
      stop();
      observer.dispose();
    };
  }, [node, options?.once, options?.amount, options?.margin]);
  return { ref, inView };
}

// ---------------------------------------------------------------------------
// useInstantTransition: one commit, all instant
// ---------------------------------------------------------------------------

/**
 * How many instant-transition callbacks are currently open. Read during render
 * by every motion component: a positive count makes that commit's animations
 * instant, which is the reference's semantics — the flag is a window, not a
 * mode.
 */
let instantDepth = 0;

/**
 * Returns a function that runs a callback with every animation it triggers
 * made instant — the reference's `useInstantTransition`. The window closes on
 * a macrotask: long enough for the batched commit the callback schedules,
 * short enough that the next unrelated render animates normally. A transition
 * that stays pending past the macrotask (a suspended concurrent render) reads
 * as animated — `MotionConfig isStatic` is the answer for that case, and the
 * distinction is documented rather than silently wrong.
 */
export function useInstantTransition(): (callback: () => void) => void {
  return useCallback((callback: () => void) => {
    instantDepth += 1;
    try {
      callback();
    } finally {
      setTimeout(() => {
        instantDepth -= 1;
      }, 0);
    }
  }, []);
}

/** What a host receives through `dragControls`. */
export interface DragControlsHandle {
  /**
   * Begins a drag programmatically: a synthetic pointerdown at the event's
   * coordinates (the element's centre when omitted) goes through the same
   * pipeline a real press does, so the tracker's activation constraints still
   * apply — a distance-constrained drag needs movement after start(), exactly
   * as a real press does.
   */
  start(
    event?: { readonly clientX?: number; readonly clientY?: number },
    options?: { readonly snapToCursor?: boolean },
  ): void;
  /** Ends a live drag where it is. */
  stop(): void;
  /** Ends a live drag and reports why. */
  cancel(reason?: string): void;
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
  const containerRef =
    options.container !== undefined && options.container !== null && "current" in options.container
      ? (options.container as { readonly current: Element | null })
      : undefined;
  const target: Element | undefined = containerRef === undefined
    ? ((options.container as Element | null | undefined) ?? undefined)
    : (containerRef.current ?? undefined);
  const y = useMotionValue(0);
  const x = useMotionValue(0);
  const progress = useMotionValue(0);
  const sourceRef = useRef<{ source: ReturnType<typeof createScrollSource>; target: Element | undefined } | null>(null);

  useIsomorphicLayoutEffect(() => {
    if (typeof window === "undefined") return;
    const attachedTarget = containerRef?.current ?? target;
    const source = createScrollSource({
      frame: loop,
      ...(attachedTarget === undefined ? {} : { container: attachedTarget }),
      ...(options.axis === undefined ? {} : { axis: options.axis }),
      name: "useScroll",
    });
    sourceRef.current = { source, target: attachedTarget };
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
  }, [loop, containerRef, target, options.axis, y, x, progress]);

  return {
    scrollY: y,
    scrollX: x,
    scrollYProgress: progress,
    resample: () => sourceRef.current?.source.request(),
  };
}

/**
 * The reference's imperative scroll(): the same source useScroll wraps, without
 * the hook — for code that runs outside a component (an effect's body, a
 * controller, a test). The returned facades live until `dispose()`; nothing
 * else tears them down, which is the honest difference from the hook's
 * lifetime-owned source.
 */
export function scroll(options: {
  readonly container?: Element | null;
  readonly frame?: FrameLoop;
  readonly axis?: "x" | "y" | "both";
} = {}): ScrollFacade & { readonly dispose: () => void } {
  const loop = compatFrame(options.frame);
  const y = createFacade(0);
  const x = createFacade(0);
  const progress = createFacade(0);
  const source = createScrollSource({
    frame: loop,
    ...(options.container === undefined || options.container === null ? {} : { container: options.container }),
    ...(options.axis === undefined ? {} : { axis: options.axis }),
    name: "scroll",
  });
  const stop = source.subscribe((state) => {
    y.set(state.y);
    x.set(state.x);
    progress.set(state.progress);
  });
  y.set(source.y);
  x.set(source.x);
  progress.set(source.progress);
  return {
    scrollY: y,
    scrollX: x,
    scrollYProgress: progress,
    resample: () => source.request(),
    dispose: () => {
      stop();
      source.dispose();
    },
  };
}



/** Wraps `value` into [min, max): 370deg at 360 is 10, -5 at 0 is 355. */
export function wrap(min: number, max: number, value: number): number {
  const range = max - min;
  if (range === 0) return min;
  return ((((value - min) % range) + range) % range) + min;
}

/** Euclidean distance between two points. */
export function distance2D(a: { readonly x: number; readonly y: number }, b: { readonly x: number; readonly y: number }): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Linear interpolation between two numbers. For CSS text use `mixValue`. */
export function mix(from: number, to: number, progress: number): number {
  return from + (to - from) * progress;
}

export function clamp(min: number, max: number, value: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Where `value` sits between `from` and `to`, unclamped: 0.5 is halfway. */
export function progress(from: number, to: number, value: number): number {
  return to === from ? 0 : (value - from) / (to - from);
}

/** Per-second velocity from a per-frame sample: the frame duration is the argument. */
export function velocityPerSecond(velocity: number, frameDuration = 1 / 60): number {
  return velocity / frameDuration;
}

/**
 * `m.*` is the reference's name for the same proxy under LazyMotion's feature
 * bundles. There is one proxy here — every intrinsic element is already
 * supported — so the alias is honest rather than a second implementation.
 */
export const m: typeof motion = motion;

// ---------------------------------------------------------------------------
// LazyMotion: the reference's feature-bundle loader
// ---------------------------------------------------------------------------

/**
 * The reference's LazyMotion exists to defer gesture/animation feature bundles
 * until needed. This bridge has no feature split — the `motion` proxy and `m`
 * already expose every intrinsic element with every capability — so the
 * component is an honest passthrough: it renders its children and records that
 * a host asked for the lazy shape. `features` and `strict` are accepted so a
 * migrating host's JSX compiles; both are documented no-ops here.
 */
export function LazyMotion(props: {
  readonly features?: unknown;
  readonly strict?: boolean;
  readonly children?: ReactNode;
}): ReactNode {
  return props.children;
}
LazyMotion.displayName = "LazyMotion";
