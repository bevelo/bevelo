// Layout fidelity for the compat layer: FLIP measurement, the layoutId
// registry, scale correctors, and LayoutGroup namespacing. Split out of
// compat.tsx — this module owns everything layout-shaped and nothing else.
//
// The design constraint that shaped it: React commits before effects run, so
// the inversion is measured against the previous commit's box rather than a
// scene callback. See the doc comments on useLayoutFlip and the registry.
//
// @stable — follows semver.

import { createContext, createElement, useContext, useRef } from "react";
import type { ReactElement, ReactNode } from "react";
import { getDocumentRuntime } from "@bevelo/runtime";
import { useIsomorphicLayoutEffect } from "./primitive";
import { DEFAULT_STOPS, flipTransform, measure, resolvePolicy, segmentCssEasing } from "@bevelo/motion";
import type { LayoutSnapshot, Policy } from "@bevelo/motion";
import { transformOf } from "@bevelo/core/foundation/direct-manipulation";

type LayoutMode = "position" | "size" | "both";
const layoutModes = new Map<HTMLElement, LayoutMode>();

function nearestLayoutAncestor(element: HTMLElement): HTMLElement | undefined {
  let parent = element.parentElement;
  while (parent !== null) {
    if (layoutModes.has(parent)) return parent;
    parent = parent.parentElement;
  }
  return undefined;
}

function directPositionChildren(element: HTMLElement): HTMLElement[] {
  const children: HTMLElement[] = [];
  for (const [candidate, mode] of layoutModes) {
    if (mode === "position" && nearestLayoutAncestor(candidate) === element) children.push(candidate);
  }
  return children;
}

interface PositionCorrection {
  readonly element: HTMLElement;
  readonly priorTransform: string;
  readonly priorOrigin: string;
  readonly priorTransition: string;
  readonly transformAt: (progress: number) => string;
  animation?: Animation;
}

/**
 * FLIP for one element, driven by React's own commit.
 *
 * The engine's `scene` takes the DOM change as a callback (`commit(run)`), which React
 * does not offer: by the time a layout effect runs, React has already committed. So the
 * measurement is taken from the previous commit instead — the element's box as it was
 * painted — and every commit compares it with the box the new render produced. That is
 * the same inversion the scene performs, one render later, and it needs no callback.
 *
 * A shared-element `layoutId` handoff is kept in a WeakRef registry: the previous
 * box survives unmount without retaining the detached DOM node. Position children
 * counter-scale their nearest layout parent; this is not a full projection tree.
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
/**
 * One registered layoutId claim: the box to inherit, the element that left it
 * (so a successor can tell "same element, new commit" from "a different element
 * took the name" — the difference a cross-fade needs), and the rotation the
 * predecessor was under, so the inversion can carry it instead of snapping.
 */
interface LayoutClaim {
  readonly snapshot: LayoutSnapshot;
  readonly element: WeakRef<Element>;
  readonly rotate: number;
  readonly skewX: number;
}

const layoutRegistry = new Map<string, LayoutClaim>();

function pruneLayoutRegistry(): void {
  for (const [key, claim] of layoutRegistry) {
    if (claim.element.deref() === undefined) layoutRegistry.delete(key);
  }
}

/**
 * The angular part of a computed transform: rotation and skewX decomposed from
 * the matrix (the RQ split in @bevelo/core — exact for every invertible 2D
 * matrix, so a `skew(x, y)` or a rotate+shear combination lands on the same
 * channels). Scale and translate stay with the box: the flip's translate/scale
 * already approximates them through the measured rects, and carrying them
 * again would double-apply. Non-matrix transforms (matrix3d, none, absent)
 * read as 0 — the same approximation the box already makes.
 */
function decomposeTransform(transform: string): { rotate: number; skewX: number } {
  const match = /matrix\(([^)]+)\)/.exec(transform);
  if (match === null) return { rotate: 0, skewX: 0 };
  const parts = match[1]!.split(",").map((part) => Number(part.trim()));
  if (parts.length !== 6 || parts.some((value) => !Number.isFinite(value))) {
    return { rotate: 0, skewX: 0 };
  }
  const decomposed = transformOf({
    a: parts[0]!,
    b: parts[1]!,
    c: parts[2]!,
    d: parts[3]!,
    e: parts[4]!,
    f: parts[5]!,
  });
  return { rotate: decomposed.rotate, skewX: decomposed.skewX };
}

/**
 * What the flip needs to know about the element's own transform: the computed
 * value verbatim (composed inside the inversion so it isn't dropped for the
 * duration) and the decomposed angles a shared-element claim carries forward.
 */
interface OwnTransform {
  readonly css: string;
  readonly rotate: number;
  readonly skewX: number;
}

const NO_TRANSFORM: OwnTransform = { css: "", rotate: 0, skewX: 0 };

function measureTransform(element: HTMLElement): OwnTransform {
  if (typeof getComputedStyle !== "function") return NO_TRANSFORM;
  const css = getComputedStyle(element).transform;
  if (css === "" || css === "none") return NO_TRANSFORM;
  const { rotate, skewX } = decomposeTransform(css);
  return { css, rotate, skewX };
}

/**
 * The angular suffix a flip writes after its translate/scale: a shared-element
 * arrival opens in its predecessor's absolute rotate/skew (the box channels
 * already carry position and size, so only the angles the rect can't express
 * are handed over), and every other flip appends nothing here — the element's
 * own transform is composed separately.
 */
function angularCss(rotate: number, skewX: number): string {
  let css = "";
  if (Math.abs(rotate) >= 0.5) css += " rotate(" + String(rotate) + "deg)";
  if (Math.abs(skewX) >= 0.5) css += " skewX(" + String(skewX) + "deg)";
  return css;
}

/**
 * Scale correctors: properties whose painted value must follow the layout
 * scale or the flipped element distorts (a 2x-wide box with unscaled corners
 * reads as a different element). Each corrector gets the declared value and
 * the flip's scale factors and returns the value to paint while inverted.
 * The registry is global like the reference's — a corrector registered once
 * applies to every layout animation.
 */
export type LayoutCorrector = (value: string, scaleX: number, scaleY: number) => string;
const layoutCorrectors = new Map<string, LayoutCorrector>();

/**
 * Registers a corrector for one CSS property during layout scale animations.
 * `borderRadius` and `boxShadow` ship built in; a host corrects its own
 * properties (a stroked SVG outline, a custom property) the same way.
 */
export function addLayoutCorrector(property: string, correct: LayoutCorrector): void {
  layoutCorrectors.set(property, correct);
}

/** borderRadius: divides by the inversion scale so corner radii stay unstretched with valid slash syntax. */
function correctBorderRadius(value: string, scaleX: number, scaleY: number): string {
  if (scaleX === 0 || scaleY === 0 || !Number.isFinite(scaleX) || !Number.isFinite(scaleY)) return value;
  const [hPart, vPart] = value.split("/").map((part) => part.trim());
  const hTokens = (hPart ?? "").split(/\s+/).filter(Boolean);
  const vTokens = (vPart ?? hPart ?? "").split(/\s+/).filter(Boolean);
  if (hTokens.length === 0) return value;
  const scaleTokens = (tokens: readonly string[], factor: number): string[] =>
    tokens.map((token) => {
      const match = /^(-?(?:\d+\.?\d*|\.\d+))(px|em|rem|%)?$/.exec(token);
      if (match === null) return token;
      const unit = match[2] ?? "px";
      if (unit === "%") return token;
      return `${formatCorrected(Number(match[1]) / factor)}${unit}`;
    });
  const hs = scaleTokens(hTokens, scaleX);
  const vs = scaleTokens(vTokens, scaleY);
  const hText = hs.join(" ");
  const vText = vs.join(" ");
  return hText === vText ? hText : `${hText} / ${vText}`;
}

function formatCorrected(value: number): string {
  return String(Math.round(value * 100) / 100);
}

addLayoutCorrector("border-radius", correctBorderRadius);
addLayoutCorrector("borderRadius", correctBorderRadius);
addLayoutCorrector("box-shadow", (value, scaleX, scaleY) => {
  if (value === "none" || value.trim() === "") return value;
  const scale = Math.max(Math.abs(scaleX), Math.abs(scaleY));
  if (scaleX === 0 || scaleY === 0 || scale === 0) return value;
  // Each shadow layer: "<offset-x> <offset-y> <blur> [<spread>] <color>".
  return value
    .split(/,(?![^()]*\))/)
    .map((layer) => {
      const parts = layer.trim().split(/\s+/);
      const numbers = parts.filter((part) => /^[-\d.]/.test(part));
      if (numbers.length < 2) return layer;
      const scaled = parts.map((part, index) => {
        if (index > 3 || !/^[-\d.]+(px|em|rem)?$/.test(part)) return part;
        const unit = /[a-z%]+$/.exec(part)?.[0] ?? "";
        const n = Number.parseFloat(part);
        const factor = index === 0 ? scaleX : index === 1 ? scaleY : scale;
        return formatCorrected(n / factor) + unit;
      });
      return scaled.join(" ");
    })
    .join(", ");
});
addLayoutCorrector("boxShadow", layoutCorrectors.get("box-shadow")!);

/**
 * LayoutGroup's namespace: a React context whose value prefixes every
 * layoutId inside it, so two groups can reuse a name without claiming each
 * other's transitions. The empty string is the global namespace.
 */
const LayoutGroupContext = createContext("");

/**
 * The nearest `layoutScroll` ancestor's element, as a live ref. A layout
 * child's measure() adds the scroller's offsets back into its box, so a pure
 * scroll produces the same content-space snapshot and no phantom flip — the
 * browser already moved the pixels; the animation must not chase them.
 */
export const LayoutScrollContext = createContext<{ readonly current: HTMLElement | null } | null>(null);

/**
 * Namespaces `layoutId` transitions: elements with the same `layoutId` only
 * match inside the same group. `id` names the group; without one a generated
 * id still scopes children away from the global registry.
 */
export function LayoutGroup(props: {
  readonly children?: ReactNode;
  readonly id?: string;
}): ReactElement {
  const parent = useContext(LayoutGroupContext);
  const own = useRef<string | undefined>(undefined);
  if (own.current === undefined) {
    own.current = props.id ?? "layout-group-" + String(nextLayoutGroupSerial++);
  }
  return createElement(LayoutGroupContext.Provider, {
    value: parent === "" ? own.current : parent + "/" + own.current,
    children: props.children,
  });
}
let nextLayoutGroupSerial = 1;

export interface MeasuredBox extends LayoutSnapshot {
  readonly x: { readonly min: number; readonly max: number };
  readonly y: { readonly min: number; readonly max: number };
}

export function useLayoutFlip(
  ref: { readonly current: HTMLElement | null },
  enabled: boolean,
  mode: LayoutMode,
  sharedName?: string,
  dependency?: unknown,
  onMeasure?: (snapshot: MeasuredBox) => void,
  policy?: Policy,
): void {
  const previous = useRef<LayoutSnapshot | null>(null);
  const first = useRef(true);
  // The running flip's settle, so the next commit can end it before measuring:
  // getBoundingClientRect includes the in-flight transform, and a delta built
  // on that reads a box that never existed.
  const settleFlip = useRef<(() => void) | null>(null);
  const group = useContext(LayoutGroupContext);
  const scroller = useContext(LayoutScrollContext);
  const registryName = sharedName === undefined ? undefined : group + "|" + sharedName;
  // The reference's `layoutDependency`: when it is provided, a commit whose dependency did
  // not change does not animate — the box is recorded and nothing is inverted. The effect
  // below already runs per commit, so the whole feature is this comparison and the `undefined`
  // case (no prop) meaning "animate every commit", which is the reference's rule too.
  const lastDependency = useRef<{ readonly value: unknown } | undefined>(undefined);

  useIsomorphicLayoutEffect(() => {
    const element = ref.current;
    if (!enabled || element === null) return;
    layoutModes.set(element, mode);
    return () => { layoutModes.delete(element); };
  }, [ref, enabled, mode]);

  // Before paint, so the inverted transform is on the element the frame paints.
  useIsomorphicLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    if (!enabled) {
      previous.current = null;
      return;
    }
    // A flip still in flight owns the element's transform. End it first — the
    // newest measurement wins, the same rule an interrupted layout follows —
    // or measure() reads the mid-flight box and the next delta is a lie.
    settleFlip.current?.();
    const measured = measure(element);
    // Inside a layoutScroll container the box is reported in content space:
    // scroll offsets added back, so scrolling alone reads as no change.
    const sc = scroller?.current;
    const next: LayoutSnapshot =
      sc === null || sc === undefined || (sc.scrollLeft === 0 && sc.scrollTop === 0)
        ? measured
        : {
            rect: {
              x: measured.rect.x + sc.scrollLeft,
              y: measured.rect.y + sc.scrollTop,
              width: measured.rect.width,
              height: measured.rect.height,
            },
          };
    // The measurement callback fires on every measured commit — including the
    // ones the dependency check below skips animating for, because the box was
    // still read and a host listening for it asked for the read, not the flip.
    onMeasure?.({
      ...next,
      x: { min: next.rect.x, max: next.rect.x + next.rect.width },
      y: { min: next.rect.y, max: next.rect.y + next.rect.height },
    });
    const own = measureTransform(element);
    // A dependency that has not changed means "the thing this layout belongs to did not
    // change", so the box is recorded and no inversion happens. Recording it is essential:
    // skipping the write as well would make the *next* real change measure against a stale
    // box and animate from the wrong place.
    if (dependency !== undefined && lastDependency.current?.value === dependency) {
      previous.current = next;
      if (registryName !== undefined) {
        layoutRegistry.set(registryName, {
          snapshot: next,
          element: new WeakRef(element),
          rotate: own.rotate,
          skewX: own.skewX,
        });
      }
      return;
    }
    lastDependency.current = { value: dependency };
    // A named element inverts from the box its predecessor left, not from its own previous
    // commit: that is what makes the transition look shared across the two mounts. The
    // registry wins over the local previous box because a claim is fresher: it was
    // written by whichever element held the name most recently.
    const inherited = registryName === undefined ? undefined : layoutRegistry.get(registryName);
    if (registryName !== undefined) {
      pruneLayoutRegistry();
      layoutRegistry.set(registryName, {
        snapshot: next,
        element: new WeakRef(element),
        rotate: own.rotate,
        skewX: own.skewX,
      });
    }
    const before = inherited?.snapshot ?? previous.current;
    previous.current = next;
    if (first.current) {
      // The first commit is the element arriving; it has no previous box to invert —
      // unless a predecessor already claimed the name, in which case this IS the
      // shared-element arrival and the cross-fade applies.
      first.current = false;
      if (inherited === undefined || inherited.element.deref() === element) return;
    } else if (before === null) {
      return;
    }
    if (before === null) return;
    if (getDocumentRuntime(element.ownerDocument ?? undefined).env.reducedMotion()) return;
    // A position child is driven by its nearest layout parent: it counter-scales
    // the parent's inversion instead of starting a second, competing FLIP.
    if (mode === "position" && nearestLayoutAncestor(element) !== undefined) return;
    const travel =
      Math.abs(next.rect.x - before.rect.x) > 0.5 ||
      Math.abs(next.rect.y - before.rect.y) > 0.5 ||
      Math.abs(next.rect.width - before.rect.width) > 0.5 ||
      Math.abs(next.rect.height - before.rect.height) > 0.5;
    // A shared-element arrival opens in its predecessor's angular state — the
    // angles are absolute, not a delta: the transition's end state is this
    // element's own transform, so the interpolation runs predecessor → own.
    const crossElement = inherited !== undefined && inherited.element.deref() !== element;
    const rotateDelta = crossElement ? inherited.rotate - own.rotate : 0;
    const skewDelta = crossElement ? inherited.skewX - own.skewX : 0;
    if (!travel && Math.abs(rotateDelta) < 0.5 && Math.abs(skewDelta) < 0.5) return;

    // The element sits at `next`; what makes it look like `before` is the
    // inverse difference — flipTransform(to, from) like the engine's own flip,
    // not the forward delta (which would move it twice as far from home).
    const delta = flipTransform(next, before);
    // The pivot is the box's centre — the reference's centred morph, not a
    // corner-anchored grow. With the origin at the middle the translate has to
    // carry the pivot's share of the scale, or the painted old box lands
    // off-centre; the correction is (scale - 1) * half the new box per axis.
    const scx = mode === "position" ? 1 : delta.scaleX;
    const scy = mode === "position" ? 1 : delta.scaleY;
    const tx = (mode === "size" ? 0 : delta.translateX) + (scx - 1) * (next.rect.width / 2);
    const ty = (mode === "size" ? 0 : delta.translateY) + (scy - 1) * (next.rect.height / 2);
    // "size" keeps the box it had and animates the size difference; "position" moves it
    // from where it was; both is the whole inversion. Written as one transform on the
    // element React just committed — the same property the engine's stage writes, and the
    // reason this hook runs before paint.
    const inverted =
      mode === "position"
        ? "translate(" + String(tx) + "px, " + String(ty) + "px)"
        : "translate(" + String(tx) + "px, " + String(ty) + "px) scale(" + String(scx) + ", " + String(scy) + ")";
    // What the inversion composes after its translate/scale: a shared-element
    // arrival opens in the predecessor's absolute angles (rotate+skew — the
    // channels a bounding rect can't express); every other flip appends the
    // element's own transform verbatim so rotate/skew/translate aren't dropped
    // while the box un-inverts.
    const inner = crossElement
      ? angularCss(inherited.rotate, inherited.skewX)
      : own.css === ""
        ? ""
        : " " + own.css;
    const segment = resolvePolicy(policy, "transform").build({ from: 0, to: 1, velocity: 0 });
    if (!Number.isFinite(segment.durationMs)) {
      throw new TypeError("layout transition must have a finite duration");
    }
    const flipEase = segmentCssEasing(segment);
    const flipMs = String(segment.durationMs) + "ms";

    const positionCorrections: PositionCorrection[] = [];
    if ((scx !== 1 || scy !== 1) && scx !== 0 && scy !== 0) {
      const parentX = next.rect.x + next.rect.width / 2;
      const parentY = next.rect.y + next.rect.height / 2;
      for (const child of directPositionChildren(element)) {
        const rect = measure(child).rect;
        const childX = rect.x + rect.width / 2;
        const childY = rect.y + rect.height / 2;
        const priorTransform = child.style.transform;
        const authored = priorTransform === "" || priorTransform === "none" ? "" : " " + priorTransform;
        const transformAt = (progress: number): string => {
          const eased = segment.at(progress * segment.durationMs).value;
          const currentX = scx + (1 - scx) * eased;
          const currentY = scy + (1 - scy) * eased;
          const currentTx = tx * (1 - eased);
          const currentTy = ty * (1 - eased);
          const ux = (childX - parentX) * (1 / currentX - 1) - currentTx / currentX;
          const uy = (childY - parentY) * (1 / currentY - 1) - currentTy / currentY;
          return "translate(" + String(ux) + "px, " + String(uy) + "px) scale(" + String(1 / currentX) + ", " + String(1 / currentY) + ")" + authored;
        };
        const correction: PositionCorrection = {
          element: child,
          priorTransform,
          priorOrigin: child.style.transformOrigin,
          priorTransition: child.style.transition,
          transformAt,
        };
        child.style.transition = "none";
        child.style.transformOrigin = "50% 50%";
        child.style.transform = transformAt(0);
        positionCorrections.push(correction);
      }
    }

    // The inline transform and origin the flip is about to overwrite, kept so
    // settle can hand them back — an authored `style.transform` must survive
    // the animation, not be cleared into the stylesheet's mercy.
    const priorTransform = element.style.transform;
    const priorOrigin = element.style.transformOrigin;
    const priorTransition = element.style.transition;
    const priorOpacity = element.style.opacity;
    element.style.transformOrigin = "50% 50%";
    element.style.transform = inverted + inner;
    element.style.transition = "none";

    // Scale correctors: while the box is inverted, corrected properties paint
    // their scale-adjusted values; the same transition that un-inverts the
    // transform restores them, because both run the same duration and curve.
    // Correctors register under both casings, so dedupe on the CSS name —
    // applying one twice would scale the value twice.
    const corrected: Array<{ cssName: string; original: string; restore: string }> = [];
    const seen = new Set<string>();
    if (Math.abs(delta.scaleX - 1) > 0.001 || Math.abs(delta.scaleY - 1) > 0.001) {
      for (const [property, correct] of layoutCorrectors) {
        const cssName = property.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());
        if (seen.has(cssName)) continue;
        seen.add(cssName);
        const declared = element.style.getPropertyValue(cssName);
        const computed = typeof getComputedStyle === "function" ? getComputedStyle(element).getPropertyValue(cssName) : "";
        const value = declared !== "" ? declared : computed.trim();
        if (value === "" || value === "none") continue;
        const corrected2 = correct(value, delta.scaleX, delta.scaleY);
        if (corrected2 === value) continue;
        element.style.setProperty(cssName, corrected2);
        // restore is what the property goes back to: the declared inline value
        // when there was one, nothing (stylesheet wins) when there was not.
        corrected.push({ cssName, original: value, restore: declared });
      }
    }

    // A shared-element arrival cross-fades: the predecessor is already gone,
    // so what fades is this element — opacity 0 to its natural value over the
    // same window the box un-inverts.
    const crossfade = inherited !== undefined && inherited.element.deref() !== element;
    if (crossfade) {
      element.style.opacity = "0";
    }
    const transitionParts = ["transform " + flipMs + " " + flipEase];
    if (crossfade) transitionParts.push("opacity " + flipMs + " " + flipEase);
    for (const { cssName } of corrected) transitionParts.push(cssName + " " + flipMs + " " + flipEase);
    // finish hands back everything the flip borrowed: transition, transform,
    // origin and the corrected properties. It runs on transitionend, and the
    // next commit can invoke it early through settleFlip — idempotent either
    // way, since every write lands on the same natural state.
    let safetyTimer: ReturnType<typeof setTimeout> | undefined;
    const onTransitionEnd = (event: Event): void => {
      if (event.target !== element) return;
      naturalFinish();
    };
    const finish = (restoreOpacity: boolean): void => {
      if (safetyTimer !== undefined) {
        clearTimeout(safetyTimer);
        safetyTimer = undefined;
      }
      element.removeEventListener("transitionend", onTransitionEnd);
      element.style.transition = priorTransition;
      element.style.transform = priorTransform;
      if (crossfade && (restoreOpacity || priorOpacity !== "")) element.style.opacity = priorOpacity;
      element.style.transformOrigin = priorOrigin;
      for (const { cssName, restore } of corrected) element.style.setProperty(cssName, restore);
      for (const correction of positionCorrections) {
        correction.animation?.cancel();
        correction.element.style.transition = correction.priorTransition;
        correction.element.style.transform = correction.priorTransform;
        correction.element.style.transformOrigin = correction.priorOrigin;
      }
      if (settleFlip.current === earlyFinish) settleFlip.current = null;
    };
    const naturalFinish = (): void => finish(true);
    const earlyFinish = (): void => finish(false);
    settleFlip.current = earlyFinish;
    // Next frame, animate the inversion away. One frame is what a FLIP needs: the browser
    // has already painted the inverted box.
    const frame = requestAnimationFrame(() => {
      element.style.transition = transitionParts.join(", ");
      // The end state is the transform the element had before the flip — the
      // authored inline value when there was one, the stylesheet's when there
      // wasn't — so the interpolation lands exactly on the natural state.
      element.style.transform = priorTransform;
      if (crossfade) element.style.opacity = priorOpacity;
      for (const { cssName, original } of corrected) {
        element.style.setProperty(cssName, original);
      }
      for (const correction of positionCorrections) {
        if (typeof correction.element.animate === "function") {
          const keyframes = Array.from({ length: DEFAULT_STOPS }, (_, index) => ({
            offset: index / (DEFAULT_STOPS - 1),
            transform: correction.transformAt(index / (DEFAULT_STOPS - 1)),
          }));
          correction.animation = correction.element.animate(keyframes, {
            duration: segment.durationMs,
            easing: "linear",
            fill: "forwards",
          });
        } else {
          correction.element.style.transition = "transform " + flipMs + " " + flipEase;
          correction.element.style.transform = correction.priorTransform;
        }
      }
      element.addEventListener("transitionend", onTransitionEnd);
      safetyTimer = setTimeout(naturalFinish, segment.durationMs + 100);
    });
    return () => {
      cancelAnimationFrame(frame);
      if (safetyTimer !== undefined) {
        clearTimeout(safetyTimer);
        safetyTimer = undefined;
      }
      element.removeEventListener("transitionend", onTransitionEnd);
    };
  });

  useIsomorphicLayoutEffect(() => {
    if (registryName === undefined) return;
    const element = ref.current;
    return () => {
      pruneLayoutRegistry();
      // Leave the last box in place for whoever arrives next; drop it only when nothing is
      // mounted and no successor claimed it in this commit.
      const claim = layoutRegistry.get(registryName);
      if (element !== null && claim !== undefined && claim.element.deref() === element) {
        return;
      }
      layoutRegistry.delete(registryName);
    };
  }, [ref, registryName]);
}
