// View transitions: the browser's own shared-element morph.
//
// Where the scene engine morphs by measuring boxes and writing transforms, this
// hands the whole before/after capture to the platform: the browser snapshots
// the old state, runs the update, snapshots the new one, and animates between
// them on the compositor. The two mechanisms are not competitors — a scene
// works everywhere and survives interruption mid-flight; a view transition is
// native, cheaper, and understands things measurement cannot (clipping, corner
// shapes, filtered content), at the price of Chromium/Safari-only support.
//
// The API is Motion's animateView shape: call it with the DOM update, then
// .add() pairs of elements before the new state is captured. Duration and
// easing are applied by retiming the generated ::view-transition pseudo
// animations once `ready` fires — the platform owns their keyframes, the host
// owns their clock.
//
// Rejected alternatives:
// - Polyfilling with the scene engine: that is what scene mode "shared" already
//   is, and silently swapping mechanisms by browser would make the demo's
//   behaviour differ per engine for no caller benefit.
// - Naming elements ourselves per transition: the name must exist before the
//   old snapshot is captured, which only the caller's synchronous code can
//   guarantee; .add() is that code.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import { getDocumentRuntime } from "@bevelo/runtime";

/** What a view transition needs from its host. */
export interface ViewTransitionOptions {
  /** Duration applied to every pseudo-element animation, in milliseconds. */
  readonly duration?: number;
  /** CSS easing applied to the same animations (keyword or cubic-bezier()). */
  readonly easing?: string;
}

/**
 * What `.add()` accepts: an element, or a selector resolved against the
 * document at call time. A selector that matches nothing refuses — naming an
 * element that is not there is a bug the caller should hear about, not a
 * transition that silently morphs nothing.
 */
export type ViewTransitionTarget = Element | string;

/**
 * The five animation roles a named layer can carry, matching the pseudo-tree
 * the platform builds: `layout` drives `::view-transition-group` (the morph),
 * `new`/`old` drive the two snapshots whenever they exist, and `enter`/`exit`
 * are the presence-gated halves — `enter` fires only when the layer has a new
 * view and no old one, `exit` only the reverse.
 */
export type ViewRole = "enter" | "exit" | "new" | "old" | "layout";

/**
 * Keyframes for one role, as CSS declarations: property → value or value
 * list. camelCase properties are kebab-cased on the way out. A list of N
 * values becomes N evenly spaced stops; a single value becomes the 100% stop
 * and the layer's natural state supplies the start. Numbers are emitted
 * verbatim — write units in strings where CSS needs them ("100px", "50%").
 */
export type ViewKeyframes = Record<
  string,
  string | number | readonly (string | number)[]
>;

/** Per-role timing, in milliseconds / CSS easing — the same units options take. */
export interface ViewKeyframesOptions {
  readonly duration?: number;
  readonly easing?: string;
  readonly delay?: number;
}

/** Resolves a target to its element, or throws with the selector in the message. */
function resolveTarget(target: ViewTransitionTarget, doc: Document | undefined): Element {
  if (typeof target !== "string") return target;
  const element = doc?.querySelector(target) ?? null;
  if (element === null) {
    throw new Error("animateView: selector matched no element: " + target);
  }
  return element;
}

/** A running view transition. */
export interface ViewTransition {
  /** Resolves when the transition's animations finish (or are skipped). */
  readonly finished: Promise<void>;
  /** Resolves once the pseudo-element tree exists and can be retimed. */
  readonly ready: Promise<void>;
  /** Resolves when the update callback's returned promise settles. */
  readonly updateCallbackDone: Promise<void>;
  /**
   * Pairs two elements into one morph: the first carries a `view-transition-name`
   * into the old snapshot, and the update callback moves that name onto the
   * second before the new snapshot — so the browser animates the first into the
   * second instead of treating them as unrelated boxes. Call it synchronously
   * after {@link animateView}, before the update renders.
   *
   * Both arguments resolve at call time — an element or a selector — so the
   * pair's new end must already be in the document (a hidden modal, a moved
   * card). An element the update itself creates cannot be named this way;
   * that is the enter/exit DSL's job, which this surface does not yet have.
   *
   * `name` defaults to a generated unique ident, which is what allows several
   * pairs in one transition. Pass a shared name when CSS has to target the
   * pair's pseudo-elements (`::view-transition-old(name)`) — the caller then
   * owns uniqueness across concurrent transitions. Names are released back to
   * `none` when the transition settles.
   */
  add(oldTarget: ViewTransitionTarget, newTarget?: ViewTransitionTarget, name?: string): this;
  /**
   * Tags every element this transition named with a `view-transition-class`,
   * so authors can target the generated layers from CSS —
   * `::view-transition-group(.name)`, `::view-transition-old/new(.name)` —
   * without knowing the opaque generated name. Applies to pairs added after
   * the call and before it; elements already named get the class too.
   */
  class(name: string): this;
  /**
   * Group nesting control. By default a named element's layer nests under its
   * nearest named ancestor (`view-transition-group: contain`), mirroring how
   * the DOM paints. `.group(false)` writes `view-transition-group: none` on the
   * resolved elements so the layer stays flat and escapes an ancestor's
   * clip/transform — the lift-out-of-a-card case. `.group(true)` restores the
   * default by removing the property.
   */
  group(enabled?: boolean): this;
  /**
   * Registers a target that only exists in the new snapshot — an element the
   * update creates or reveals. Unlike {@link add} the target resolves inside
   * the update callback, so a selector can match DOM the update itself
   * renders. An Element reference works too when the update appends it. A
   * target that never materialises simply produces no layer.
   *
   * Presence is sampled when the update callback settles, before the browser
   * captures the new snapshot — the same contract `startViewTransition`
   * itself has. If the update defers its DOM writes (a React `setState` that
   * has not committed), return a promise from `update` that resolves after
   * the commit, or the enter layer resolves against stale DOM.
   */
  enter(target: ViewTransitionTarget): this;
  /**
   * Registers a target leaving in this update — resolved eagerly like
   * {@link add}'s first argument, named into the old snapshot, and left alone
   * so the update can remove it. If the element survives the update it becomes
   * an ordinary morph instead, and `exit` keyframes stay gated off.
   */
  exit(target: ViewTransitionTarget): this;
  /**
   * Registers a self-morph: the same element in both snapshots, grouped under
   * its own name — the explicit form of `.add(target)` for hosts that think
   * in roles rather than pairs.
   */
  layout(target: ViewTransitionTarget): this;
  /**
   * Attaches keyframes to the last registered target's role. The definition
   * compiles to `@keyframes` plus a `::view-transition-*` rule injected for the
   * duration of the transition and removed when it settles; presence gating is
   * automatic — `enter` rules are emitted only for new-only layers, `exit`
   * only for old-only ones. `layout` with an empty definition and options
   * retimes just the group morph. Timing falls back to the transition-level
   * `duration`/`easing`, then to 250ms/`ease`.
   */
  keyframes(
    role: ViewRole,
    definition: ViewKeyframes,
    options?: ViewKeyframesOptions,
  ): this;
  /** Jumps straight to the new state, skipping the animation. */
  skipAnimation(): void;
}

/** The platform call, typed loosely because support is the feature being detected. */
type ViewTransitionRunner = (update: () => void | Promise<void>) => {
  readonly finished: Promise<void>;
  readonly ready: Promise<void>;
  readonly updateCallbackDone: Promise<void>;
  skipTransition(): void;
};

let pairCounter = 0;
let keyframeCounter = 0;

function setTransitionName(element: Element, name: string): void {
  (element as HTMLElement).style.setProperty("view-transition-name", name);
}

/** All elements a selector matches, or the element itself; [] when nothing matches. */
function resolveAll(target: ViewTransitionTarget, doc: Document | undefined): Element[] {
  if (typeof target !== "string") return [target];
  return doc === undefined ? [] : Array.from(doc.querySelectorAll(target));
}

/** One role's compiled definition, shared by every layer a registration produced. */
interface RoleDef {
  readonly keyframes?: ViewKeyframes | undefined;
  readonly options?: ViewKeyframesOptions | undefined;
}
type RoleBag = Partial<Record<ViewRole, RoleDef>>;

/**
 * Whether the element would be captured in a snapshot: connected and generating
 * a box. `display:none` and `display:contents` produce no principal box, so the
 * browser never builds a layer for them; `visibility:hidden` still counts —
 * the platform captures it.
 */
function present(element: Element): boolean {
  if (!element.isConnected) return false;
  const display =
    typeof getComputedStyle === "function"
      ? getComputedStyle(element).display
      : "";
  return display !== "none" && display !== "contents";
}

const ROLE_PSEUDO: Record<"group" | "old" | "new", readonly ViewRole[]> = {
  group: ["layout"],
  new: ["new", "enter"],
  old: ["old", "exit"],
};

/** camelCase property → kebab-case, and a guard against rule-breaking values. */
function cssProperty(property: string): string {
  return property.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());
}

function cssValue(value: string | number): string {
  const text = String(value);
  if (/[{}]/.test(text) || text.includes("</")) {
    throw new Error("animateView: keyframe value cannot contain '{', '}' or '</': " + text);
  }
  return text;
}

/**
 * Compiles a role's keyframes into `@keyframes` CSS. N values become N stops
 * spaced evenly from 0% to 100%; a single value lands on 100% and the layer's
 * natural style supplies the start, which is what makes `exit({opacity: 0})`
 * a fade-out without a from-stop.
 */
function keyframesCss(id: string, definition: ViewKeyframes): string {
  const stops = new Map<number, string[]>();
  for (const [property, raw] of Object.entries(definition)) {
    const values = Array.isArray(raw) ? raw : [raw];
    const name = cssProperty(property);
    values.forEach((value, index) => {
      const offset = values.length === 1 ? 100 : (index / (values.length - 1)) * 100;
      const decl = name + ": " + cssValue(value) + ";";
      const bucket = stops.get(offset) ?? [];
      bucket.push(decl);
      stops.set(offset, bucket);
    });
  }
  const body = Array.from(stops.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([offset, decls]) => "  " + String(offset) + "% { " + decls.join(" ") + " }")
    .join("\n");
  return "@keyframes " + id + " {\n" + body + "\n}\n";
}

/** `pseudoElement` strings like "::view-transition-new(ui-view-1)" → "new:ui-view-1". */
function pseudoKey(pseudoElement: string): string | null {
  const match = /::view-transition-(old|new|group-children|group|image-pair)\((.*?)\)/.exec(
    pseudoElement,
  );
  if (match === null) return null;
  const name = match[2]!.replace(/^"|"$/g, "");
  return match[1] + ":" + name;
}

/**
 * Runs `update` inside a native view transition. Where the platform has no
 * `startViewTransition`, the update still runs and every promise resolves —
 * the caller gets the end state either way, which is the graceful-degradation
 * contract Motion's own wrapper keeps.
 */
export function animateView(
  update: () => void | Promise<void>,
  options?: ViewTransitionOptions,
): ViewTransition {
  const doc = globalThis.document as
    | (Document & { startViewTransition?: ViewTransitionRunner })
    | undefined;

  // Assigned by whichever branch runs; add() can only be called after this
  // function returns, so the closure always sees the finished handle.
  let handle: ViewTransition;

  /**
   * Registered pairs, applied inside the update callback. The name has to move
   * old -> new between the two captures: the old element still renders in the
   * new snapshot (visibility:hidden keeps it captured), so leaving the name on
   * it would collide with the new element's — the browser aborts the whole
   * transition on a duplicate view-transition-name.
   */
  const pairs: Array<{
    oldElement: Element;
    newElement: Element;
    name: string;
    /** view-transition-group override to restore on settle; undefined = untouched. */
    groupFlat?: boolean;
    /** Presence per snapshot, for enter/exit gating: connected+visible when named / after update. */
    sawOld: boolean;
    sawNew: boolean;
    roles: RoleBag;
  }> = [];
  /** Deferred new-phase targets: resolved inside the update callback, after it settles. */
  const enters: Array<{ target: ViewTransitionTarget; roles: RoleBag }> = [];
  /** Enter layers resolved during the update: named only in the new snapshot. */
  const enterLayers: Array<{ name: string; element: Element; roles: RoleBag; sawNew: boolean }> = [];
  /** The pair `.class()`/`.group()` apply to — the last one `.add()` registered. */
  let lastPair: (typeof pairs)[number] | undefined;
  /** The role bag `.keyframes()` writes to — the last registration's, pair or enter. */
  let lastRoles: RoleBag | undefined;
  /** The injected <style> carrying compiled keyframes, removed on settle. */
  let viewStyle: HTMLStyleElement | null = null;
  /** `${pseudo}:${name}` pairs we styled — the retime pass leaves their timing alone. */
  const styledLayers = new Set<string>();

  const addPair = (
    oldElement: Element,
    newElement: Element,
    name: string,
    roles: RoleBag,
  ): void => {
    const pair = {
      oldElement,
      newElement,
      name,
      sawOld: present(oldElement),
      sawNew: false,
      roles,
    };
    pairs.push(pair);
    lastPair = pair;
    lastRoles = roles;
  };

  const add = (
    oldTarget: ViewTransitionTarget,
    newTarget?: ViewTransitionTarget,
    name?: string,
  ): ViewTransition => {
    const doc = globalThis.document as Document | undefined;
    const oldElement = resolveTarget(oldTarget, doc);
    // One argument names a single element: it is in both snapshots, so the
    // browser morphs it with no pairing needed — the layout-animation case.
    const newElement = newTarget === undefined ? oldElement : resolveTarget(newTarget, doc);
    const transitionName = name ?? "ui-view-" + String(++pairCounter);
    // The old snapshot is captured after this synchronous code but before the
    // update callback, so the name lands on the old element now; the wrapped
    // update moves it to the new element before the new snapshot.
    setTransitionName(oldElement, transitionName);
    addPair(oldElement, newElement, transitionName, {});
    return handle;
  };

  /** exit/layout register like a single-element add: named now, kept through the update. */
  const addSelf = (target: ViewTransitionTarget): ViewTransition => {
    const doc = globalThis.document as Document | undefined;
    const elements = resolveAll(target, doc);
    if (elements.length === 0) {
      throw new Error("animateView: selector matched no element: " + String(target));
    }
    const roles: RoleBag = {};
    for (const element of elements) {
      const transitionName = "ui-view-" + String(++pairCounter);
      setTransitionName(element, transitionName);
      addPair(element, element, transitionName, roles);
    }
    lastRoles = roles;
    return handle;
  };

  const forPairElements = (
    pair: (typeof pairs)[number] | undefined,
    apply: (element: Element) => void,
  ): void => {
    if (pair === undefined) return;
    apply(pair.oldElement);
    if (pair.newElement !== pair.oldElement) apply(pair.newElement);
  };

  const setClass = (className: string): ViewTransition => {
    forPairElements(lastPair, (element) => {
      const style = (element as HTMLElement).style;
      const existing = style.getPropertyValue("view-transition-class");
      const tokens = existing === "" ? [] : existing.split(/\s+/);
      if (!tokens.includes(className)) {
        style.setProperty("view-transition-class", tokens.concat(className).join(" "));
      }
    });
    return handle;
  };

  const setGroup = (enabled: boolean): ViewTransition => {
    forPairElements(lastPair, (element) => {
      const style = (element as HTMLElement).style;
      if (enabled) style.removeProperty("view-transition-group");
      else style.setProperty("view-transition-group", "none");
    });
    if (lastPair !== undefined) lastPair.groupFlat = !enabled;
    return handle;
  };

  const enter = (target: ViewTransitionTarget): ViewTransition => {
    const roles: RoleBag = {};
    enters.push({ target, roles });
    lastRoles = roles;
    return handle;
  };

  const defineRole = (
    role: ViewRole,
    definition: ViewKeyframes,
    options?: ViewKeyframesOptions,
  ): ViewTransition => {
    if (lastRoles === undefined) {
      throw new Error(
        "animateView: keyframes() needs a target — call add(), enter(), exit() or layout() first",
      );
    }
    // Validate eagerly: a value that could break out of the generated rule is
    // an authoring error, and hearing it at the call beats a silent bad inject.
    for (const raw of Object.values(definition)) {
      for (const value of Array.isArray(raw) ? raw : [raw]) cssValue(value);
    }
    if (options?.easing !== undefined) cssValue(options.easing);
    lastRoles[role] = { keyframes: definition, options };
    return handle;
  };

  /**
   * Names are per-transition state, not element state: once the transition
   * settles — finished, skipped or aborted — every element goes back to `none`,
   * so a stale name can never collide with a later pair or animate an element
   * that has nothing to do with it. The injected stylesheet goes with it.
   */
  const releasePairs = (): void => {
    for (const pair of pairs) {
      setTransitionName(pair.oldElement, "none");
      setTransitionName(pair.newElement, "none");
      // The group override is transition-scoped: it decided this morph's
      // nesting, and leaving `none` behind would flatten every later
      // transition the element takes part in. The class stays — it is the
      // author's CSS hook, not transition state.
      if (pair.groupFlat === true) {
        (pair.oldElement as HTMLElement).style.removeProperty("view-transition-group");
        (pair.newElement as HTMLElement).style.removeProperty("view-transition-group");
      }
    }
    for (const layer of enterLayers) setTransitionName(layer.element, "none");
    viewStyle?.remove();
    viewStyle = null;
  };

  const runUpdate = (): void | Promise<void> => {
    for (const pair of pairs) {
      setTransitionName(pair.oldElement, "none");
      setTransitionName(pair.newElement, pair.name);
    }
    const settle = (): void => {
      for (const pair of pairs) pair.sawNew = present(pair.newElement);
      // Enter targets resolve only now: the update has rendered, so a selector
      // sees the DOM it produced and an Element the update appended is connected.
      const doc = globalThis.document as Document | undefined;
      for (const entry of enters) {
        for (const element of resolveAll(entry.target, doc)) {
          if (!present(element)) continue;
          const name = "ui-view-" + String(++pairCounter);
          setTransitionName(element, name);
          enterLayers.push({ name, element, roles: entry.roles, sawNew: true });
        }
      }
    };
    const result = update();
    if (result != null && typeof (result as Promise<void>).then === "function") {
      return (result as Promise<void>).then(() => {
        settle();
      });
    }
    settle();
    return result;
  };

  /**
   * Compiles every applicable role into one injected stylesheet. Runs at
   * `ready`, when the pseudo tree exists and presence is known; rules for
   * gated roles are emitted only when the layer actually has that snapshot.
   * Pseudos we style are recorded so the retime pass leaves their authored
   * timing alone.
   */
  const injectViewCSS = (): void => {
    const head = doc?.head ?? doc?.documentElement ?? null;
    if (head === null) return;
    interface Layer {
      readonly name: string;
      readonly sawOld: boolean;
      readonly sawNew: boolean;
      readonly roles: RoleBag;
    }
    const layers: Layer[] = [
      ...pairs.map((pair) => ({
        name: pair.name,
        sawOld: pair.sawOld,
        sawNew: pair.sawNew,
        roles: pair.roles,
      })),
      ...enterLayers.map((layer) => ({
        name: layer.name,
        sawOld: false,
        sawNew: layer.sawNew,
        roles: layer.roles,
      })),
    ];
    // pseudo type → animation shorthand entries and longhand overrides, per layer name
    const rules = new Map<
      string,
      { animations: string[]; longhands: string[] }
    >();
    let css = "";
    const emit = (
      pseudo: "new" | "old" | "group",
      rawName: string,
      quotedName: string,
      def: RoleDef,
    ): void => {
      const keyframes = def.keyframes;
      const hasKeyframes =
        keyframes !== undefined && Object.keys(keyframes).length > 0;
      const key = "::view-transition-" + pseudo + "(" + quotedName + ")";
      const bucket = rules.get(key) ?? { animations: [], longhands: [] };
      if (hasKeyframes) {
        const id = "ui-vk-" + String(++keyframeCounter);
        css += keyframesCss(id, keyframes);
        const timing = def.options;
        const duration = timing?.duration ?? options?.duration ?? 250;
        const easing = timing?.easing ?? options?.easing ?? "ease";
        const delay = timing?.delay ?? 0;
        bucket.animations.push(
          id + " " + String(duration) + "ms " + easing + " " + String(delay) + "ms both",
        );
        styledLayers.add(pseudo + ":" + rawName);
      } else {
        // Timing-only role (layout with no keyframes): override just the
        // options the caller gave, leaving the platform's morph keyframes be.
        const timing = def.options;
        if (timing?.duration !== undefined) {
          bucket.longhands.push("animation-duration: " + String(timing.duration) + "ms;");
        }
        if (timing?.easing !== undefined) {
          bucket.longhands.push("animation-timing-function: " + timing.easing + ";");
        }
        if (timing?.delay !== undefined) {
          bucket.longhands.push("animation-delay: " + String(timing.delay) + "ms;");
        }
        if (bucket.longhands.length > 0) styledLayers.add(pseudo + ":" + rawName);
      }
      rules.set(key, bucket);
    };
    for (const layer of layers) {
      const quoted = '"' + layer.name.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
      for (const pseudo of ["new", "old", "group"] as const) {
        for (const role of ROLE_PSEUDO[pseudo]) {
          const def = layer.roles[role];
          if (def === undefined) continue;
          const gated =
            (role === "enter" && !(layer.sawNew && !layer.sawOld)) ||
            (role === "exit" && !(layer.sawOld && !layer.sawNew)) ||
            (role === "new" && !layer.sawNew) ||
            (role === "old" && !layer.sawOld) ||
            (role === "layout" && !layer.sawOld && !layer.sawNew);
          if (gated) continue;
          // enter/exit share the new/old pseudos; ROLE_PSEUDO order keeps them
          // after `new`/`old` so they win shared properties in the animation list.
          emit(pseudo, layer.name, quoted, def);
        }
      }
    }
    if (css === "" && rules.size === 0) return;
    for (const [key, bucket] of rules) {
      const decls: string[] = [];
      if (bucket.animations.length > 0) {
        decls.push("  animation: " + bucket.animations.join(", ") + ";");
      }
      decls.push(...bucket.longhands.map((decl) => "  " + decl));
      css += key + " {\n" + decls.join("\n") + "\n}\n";
    }
    const style = doc!.createElement("style");
    style.setAttribute("data-ui-view", "");
    style.textContent = css;
    head.appendChild(style);
    viewStyle = style;
  };

  if (doc === undefined || typeof doc.startViewTransition !== "function") {
    // No platform transition: run the update on a microtask, like the real
    // callback's timing, and resolve every stage immediately after it. Pairing
    // still names the elements — the property is inert without the API, and a
    // caller should not have to branch on support to write the same code.
    const updateCallbackDone = Promise.resolve().then(() => runUpdate());
    const settled = updateCallbackDone.then(() => undefined, () => undefined);
    void settled.then(releasePairs);
    handle = {
      finished: settled,
      ready: settled,
      updateCallbackDone: settled,
      add,
      enter,
      exit: addSelf,
      layout: addSelf,
      keyframes: defineRole,
      class: setClass,
      group: setGroup,
      skipAnimation: () => {},
    };
    return handle;
  }

  const transition = doc.startViewTransition(runUpdate);
  if (getDocumentRuntime(doc).env.reducedMotion()) {
    transition.skipTransition();
  }
  // finished rejects on skip/abort; either way the names are done being needed.
  void transition.finished.then(releasePairs, releasePairs);

  // Pseudo-element styling has to wait for `ready`: the animations do not
  // exist until the browser has built the transition tree. Injected rules
  // replace the platform defaults for the layers they name, so they land
  // before the retime pass — which then skips those layers and leaves their
  // authored timing alone.
  void transition.ready.then(
    () => {
      injectViewCSS();
      if (typeof doc.getAnimations !== "function") return;
      const timing: { duration?: number; easing?: string } = {};
      if (options?.duration !== undefined) timing.duration = options.duration;
      if (options?.easing !== undefined) timing.easing = options.easing;
      if (Object.keys(timing).length === 0) return;
      for (const animation of doc.getAnimations()) {
        const effect = animation.effect as
          | (KeyframeEffect & { readonly pseudoElement?: string | null })
          | null;
        if (effect === null || typeof effect.pseudoElement !== "string") continue;
        const key = pseudoKey(effect.pseudoElement);
        if (key === null || styledLayers.has(key)) continue;
        effect.updateTiming(timing);
      }
    },
    () => {},
  );

  handle = {
    finished: transition.finished,
    ready: transition.ready,
    updateCallbackDone: transition.updateCallbackDone,
    add,
    enter,
    exit: addSelf,
    layout: addSelf,
    keyframes: defineRole,
    class: setClass,
    group: setGroup,
    skipAnimation: () => transition.skipTransition(),
  };
  return handle;
}
