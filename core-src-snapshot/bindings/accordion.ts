// An accordion as a composable DOM behavior. The foundation owns the open-set
// maths and the meaning of opening/closing presence; this binding owns the DOM
// facts those decisions need: trigger presses, one tab stop among triggers,
// arrow/Home/End movement, trigger/panel ids and ARIA, hidden and inert panel
// state, and each panel's animation settle. The host still owns item markup,
// headings, panel content and whether an unmounted panel is actually removed.
//
// Selection is not a separate idea here: the open set is the value. It can be
// controlled through `value` or uncontrolled through `defaultValue`; gestures
// report the next set either way.
//
// @experimental — the shape may change in any minor release.

import { prefersReducedMotion, whenSettled } from "@ui-kit/dom";
import {
  normalizeOpenSet,
  openState,
  panelPresence,
  phaseAfter,
  toggleOpenSet,
} from "../foundation/disclosure";
import type { DisclosurePhase, DisclosureType, PanelPresence } from "../foundation/disclosure";
import { createInstanceId } from "../id";

const DEFAULT_TRIGGER_SELECTOR = "[data-accordion-trigger]";
const DEFAULT_PANEL_SELECTOR = "[data-accordion-panel]";
const DEFAULT_ITEM_SELECTOR = "[data-accordion-item]";
const DEFAULT_HEADING_SELECTOR = "[data-accordion-header]";

/** Options for {@link bindAccordion}. */
export interface AccordionBindingOptions {
  /** Controlled open values, or a getter re-read by gestures and `refresh()`. Undefined means uncontrolled. */
  readonly value?: readonly string[] | (() => readonly string[] | undefined);
  /** Initial uncontrolled open values. */
  readonly defaultValue?: readonly string[];
  /** `single` keeps at most one item open; `multiple` keeps a set. Defaults to `single`. */
  readonly type?: DisclosureType;
  /** In single mode, whether the open item may close again. Defaults to true. */
  readonly collapsible?: boolean;
  /** Disables every trigger. A getter is re-read on every gesture and refresh. */
  readonly disabled?: boolean | (() => boolean);
  /** Selector for triggers. Defaults to `[data-accordion-trigger]`. */
  readonly triggerSelector?: string;
  /** Selector for panels. Defaults to `[data-accordion-panel]`. */
  readonly panelSelector?: string;
  /** Selector for optional item wrappers. Defaults to `[data-accordion-item]`. */
  readonly itemSelector?: string;
  /** Selector for optional heading wrappers. Defaults to `[data-accordion-header]`. Native h1-h6 need nothing. */
  readonly headingSelector?: string;
  /** Heading level written on non-native heading wrappers. Defaults to 3 and is clamped to 1..6. */
  readonly headingLevel?: number;
  /** Trigger value. Defaults to `data-value`, then trimmed text. */
  readonly valueFor?: (trigger: HTMLElement, index: number) => string;
  /** Host-disabled answer for a trigger. Defaults to native disabled, `[data-accordion-disabled]`, or the aria/data-disabled state present before this binding first writes the element. */
  readonly disabledFor?: (trigger: HTMLElement, index: number) => boolean;
  /** Panel value. Defaults to `data-value`, then trimmed text. */
  readonly panelValueFor?: (panel: HTMLElement, index: number) => string;
  /** Whether closed panels stay in the DOM. The binding never removes them; render open panels from `isOpen(value) || presence(value).mounted`, the second half being what keeps an exit alive. */
  readonly keepMounted?: boolean;
  /** Whether open/close uses opening/closing phases when a panel element exists. Defaults to true unless reduced motion. */
  readonly animate?: boolean;
  readonly reducedMotion?: () => boolean;
  /** Reports the next open set after open/close/toggle gestures and imperative open-all calls. */
  readonly onChange?: (values: readonly string[]) => void;
  /** Reports a panel presence change. Hosts that unmount panels should re-render when this fires. */
  readonly onPresence?: (value: string, presence: PanelPresence) => void;
}

/** The handle an accordion binding returns. */
export interface AccordionBinding {
  /** Current open values, normalised. */
  values(): readonly string[];
  /** Whether one value is open. */
  isOpen(value: string): boolean;
  /** The trigger value carrying the tab stop after fallback resolution. */
  focusedValue(): string | undefined;
  /** Opens one value. Reports the request. */
  open(value: string): boolean;
  /** Closes one value unless policy locks it open. Reports the request. */
  close(value: string): boolean;
  /** Toggles one value. Reports the request. */
  toggle(value: string): boolean;
  /** Replaces uncontrolled open values without reporting a user gesture. */
  setValue(values: readonly string[]): void;
  /** Opens every enabled value in multiple mode. */
  openAll(): boolean;
  /** Closes every value that policy allows to close. */
  closeAll(): boolean;
  /** Moves DOM focus to one enabled trigger. */
  focus(value: string): boolean;
  /** The panel presence for one value, including whether the host may unmount it. */
  presence(value: string): PanelPresence;
  /** Re-reads controlled state and host-rendered triggers/panels, then rewrites DOM facts. */
  refresh(): void;
  /** Removes listeners and pending settle waits. Written attributes stay the DOM's facts. */
  dispose(): void;
}

interface AccordionTrigger {
  readonly element: HTMLElement;
  readonly value: string;
  readonly disabled: boolean;
}

interface AccordionPanel {
  readonly element: HTMLElement;
  readonly value: string;
}

interface PanelRuntime {
  appliedOpen: boolean;
  phase: DisclosurePhase;
  cancelSettle: (() => void) | undefined;
  settleElement: HTMLElement | undefined;
  presenceKey: string | undefined;
}

function readControlled(input: AccordionBindingOptions["value"]): readonly string[] | undefined {
  return typeof input === "function" ? input() : input;
}

function defaultValueFor(element: HTMLElement, index: number): string {
  return element.getAttribute("data-value") ?? ((element.textContent ?? "").trim() || String(index));
}

function headingLevelOf(input: number | undefined): number {
  const level = Math.floor(input ?? 3);
  return Math.min(6, Math.max(1, Number.isFinite(level) ? level : 3));
}

function sameValues(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value) => right.includes(value));
}

/**
 * Binds a host-rendered accordion. Movement is vertical and clamps at the ends:
 * arrows move focus, they never open a panel. A single non-collapsible open
 * trigger remains focusable but is marked disabled because the close it offers
 * is not available.
 */
export function bindAccordion(
  container: HTMLElement,
  options: AccordionBindingOptions = {},
): AccordionBinding {
  const type = options.type ?? "single";
  const collapsible = options.collapsible !== false;
  const triggerSelector = options.triggerSelector ?? DEFAULT_TRIGGER_SELECTOR;
  const panelSelector = options.panelSelector ?? DEFAULT_PANEL_SELECTOR;
  const itemSelector = options.itemSelector ?? DEFAULT_ITEM_SELECTOR;
  const headingSelector = options.headingSelector ?? DEFAULT_HEADING_SELECTOR;
  const instanceId = createInstanceId("accordion");
  const disabled = () => typeof options.disabled === "function" ? options.disabled() : options.disabled === true;

  const firstInput = readControlled(options.value);
  let uncontrolled: readonly string[] = normalizeOpenSet(firstInput ?? options.defaultValue ?? [], type);
  let focused: string | undefined;
  let wantsDomFocus = false;
  let disposed = false;
  const runtimes = new Map<string, PanelRuntime>();
  const initiallyDisabled = new WeakMap<HTMLElement, boolean>();

  const elementDisabled = (element: HTMLElement, index: number): boolean => {
    if (options.disabledFor !== undefined) return options.disabledFor(element, index);
    if ((element as HTMLButtonElement).disabled === true || element.hasAttribute("data-accordion-disabled")) return true;
    const seen = initiallyDisabled.get(element);
    if (seen !== undefined) return seen;
    // aria-disabled is both a host input and this binding's output for a
    // locked trigger. The first read is the host's; after that the output must
    // not feed back into the input on the next scan.
    const initial = element.getAttribute("aria-disabled") === "true" || element.hasAttribute("data-disabled");
    initiallyDisabled.set(element, initial);
    return initial;
  };

  const controlled = () => readControlled(options.value);
  const values = () => normalizeOpenSet(controlled() ?? uncontrolled, type);

  const triggers = (): AccordionTrigger[] =>
    [...container.querySelectorAll<HTMLElement>(triggerSelector)].map((element, index) => ({
      element,
      value: (options.valueFor ?? defaultValueFor)(element, index),
      disabled: elementDisabled(element, index),
    }));

  const panels = (): AccordionPanel[] =>
    [...container.querySelectorAll<HTMLElement>(panelSelector)].map((element, index) => ({
      element,
      value: (options.panelValueFor ?? defaultValueFor)(element, index),
    }));

  const triggerFor = (value: string): AccordionTrigger | undefined =>
    triggers().find((trigger) => trigger.value === value);

  const panelFor = (value: string): HTMLElement | undefined =>
    panels().find((panel) => panel.value === value)?.element;

  const knownValues = (): string[] => {
    const seen = new Set<string>();
    const add = (value: string): void => {
      if (!seen.has(value)) seen.add(value);
    };
    for (const trigger of triggers()) add(trigger.value);
    for (const panel of panels()) add(panel.value);
    for (const value of runtimes.keys()) add(value);
    return [...seen];
  };

  const motionless = () =>
    options.animate === false || (options.reducedMotion?.() ?? prefersReducedMotion(container.ownerDocument));

  const locked = (value: string): boolean =>
    type === "single" && !collapsible && values()[0] === value;

  const triggerBlocked = (trigger: AccordionTrigger | undefined): boolean =>
    trigger === undefined || disabled() || trigger.disabled;

  const runtimeFor = (value: string): PanelRuntime => {
    let runtime = runtimes.get(value);
    if (runtime === undefined) {
      const open = values().includes(value);
      runtime = {
        appliedOpen: open,
        phase: open ? "open" : "closed",
        cancelSettle: undefined,
        settleElement: undefined,
        presenceKey: undefined,
      };
      runtimes.set(value, runtime);
    }
    return runtime;
  };

  const presenceFor = (value: string): PanelPresence =>
    panelPresence(runtimeFor(value).phase, {
      ...(options.keepMounted === undefined ? {} : { keepMounted: options.keepMounted }),
    });

  function publishPresence(value: string): void {
    const runtime = runtimeFor(value);
    const presence = presenceFor(value);
    const key = `${presence.phase}:${presence.state}:${presence.mounted}:${presence.hidden}:${presence.inert}`;
    if (runtime.presenceKey === key) return;
    runtime.presenceKey = key;
    options.onPresence?.(value, presence);
  }

  function finishPhase(value: string, entering: boolean): void {
    const runtime = runtimeFor(value);
    runtime.cancelSettle = undefined;
    runtime.settleElement = undefined;
    const before = runtime.phase;
    runtime.phase = phaseAfter(runtime.phase, { kind: entering ? "enter-end" : "exit-end" });
    if (runtime.phase !== before) write();
  }

  function armSettle(value: string): void {
    const runtime = runtimeFor(value);
    if (runtime.phase !== "opening" && runtime.phase !== "closing") return;
    const panel = panelFor(value);
    if (panel === undefined) {
      // A panel that is not there cannot animate. Presence still reaches its
      // final state; a host that wants motion keeps the element mounted for it.
      runtime.cancelSettle?.();
      runtime.cancelSettle = undefined;
      runtime.settleElement = undefined;
      finishPhase(value, runtime.phase === "opening");
      return;
    }
    if (runtime.cancelSettle !== undefined && runtime.settleElement === panel) return;
    // Host rendering commonly replaces the panel element. The old element's
    // animation is no longer the exit the user sees, so the wait moves rather
    // than finishing early against a detached node.
    runtime.cancelSettle?.();
    const entering = runtime.phase === "opening";
    runtime.settleElement = panel;
    runtime.cancelSettle = whenSettled(panel, () => {
      if (disposed) return;
      finishPhase(value, entering);
    }, { reducedMotion: motionless() });
  }

  function reconcileTransitions(): void {
    for (const value of knownValues()) {
      const runtime = runtimeFor(value);
      const open = values().includes(value);
      if (open === runtime.appliedOpen) continue;
      const panelExists = panelFor(value) !== undefined;
      if (open && !panelExists) {
        // The host renders after the value report. Entering "open" now would
        // both skip the entry and lose the fact that no panel has arrived yet;
        // the transition starts on the refresh that adopts that panel.
        continue;
      }
      runtime.appliedOpen = open;
      runtime.cancelSettle?.();
      runtime.cancelSettle = undefined;
      runtime.settleElement = undefined;
      runtime.phase = phaseAfter(
        runtime.phase,
        { kind: open ? "open" : "close" },
        { animate: !motionless() && panelExists },
      );
    }
  }

  const enabledTriggers = (): AccordionTrigger[] =>
    disabled() ? [] : triggers().filter((trigger) => !trigger.disabled);

  const tabStop = (): string | undefined => {
    const enabled = enabledTriggers();
    if (enabled.length === 0) return undefined;
    const open = values();
    return (
      enabled.find((trigger) => trigger.value === focused)?.value ??
      enabled.find((trigger) => open.includes(trigger.value))?.value ??
      enabled[0]?.value
    );
  };

  function writeTrigger(
    trigger: AccordionTrigger,
    index: number,
    panel: HTMLElement | undefined,
    current: string | undefined,
  ): void {
    const open = values().includes(trigger.value);
    const blocked = disabled() || trigger.disabled;
    const unavailable = blocked || locked(trigger.value);
    const element = trigger.element;
    if (element instanceof HTMLButtonElement) {
      element.type = "button";
    } else {
      element.setAttribute("role", "button");
    }
    if (element.id === "") {
      element.id = `${instanceId}-trigger-${index}-${encodeURIComponent(trigger.value)}`;
    }
    element.setAttribute("aria-expanded", open ? "true" : "false");
    if (panel !== undefined) {
      if (panel.id === "") {
        panel.id = `${instanceId}-panel-${index}-${encodeURIComponent(trigger.value)}`;
      }
      element.setAttribute("aria-controls", panel.id);
    } else {
      element.removeAttribute("aria-controls");
    }
    if (unavailable) {
      element.setAttribute("aria-disabled", "true");
      element.setAttribute("data-disabled", "");
    } else {
      element.removeAttribute("aria-disabled");
      element.removeAttribute("data-disabled");
    }
    element.setAttribute("data-value", trigger.value);
    element.setAttribute("data-state", openState(open));
    element.tabIndex = current === trigger.value ? 0 : -1;
  }

  function writePanel(panel: AccordionPanel): void {
    const trigger = triggerFor(panel.value);
    const presence = presenceFor(panel.value);
    const element = panel.element;
    element.setAttribute("role", "region");
    if (trigger !== undefined) {
      element.setAttribute("aria-labelledby", trigger.element.id);
    } else {
      element.removeAttribute("aria-labelledby");
    }
    element.setAttribute("data-value", panel.value);
    element.setAttribute("data-state", presence.state);
    element.toggleAttribute("hidden", presence.hidden);
    element.toggleAttribute("inert", presence.inert);
  }

  function writeItemsAndHeadings(): void {
    const level = headingLevelOf(options.headingLevel);
    for (const item of container.querySelectorAll<HTMLElement>(itemSelector)) {
      const trigger = item.querySelector<HTMLElement>(triggerSelector);
      if (trigger === null) continue;
      const index = triggers().findIndex((candidate) => candidate.element === trigger);
      if (index === -1) continue;
      const value = (options.valueFor ?? defaultValueFor)(trigger, index);
      const open = values().includes(value);
      item.setAttribute("data-value", value);
      item.setAttribute("data-state", openState(open));
      item.toggleAttribute("data-disabled", disabled() || triggers()[index]?.disabled === true);
    }
    for (const heading of container.querySelectorAll<HTMLElement>(headingSelector)) {
      if (/^H[1-6]$/i.test(heading.tagName)) continue;
      heading.setAttribute("role", "heading");
      heading.setAttribute("aria-level", String(level));
    }
  }

  function write(): void {
    reconcileTransitions();
    const current = tabStop();
    const panelByValue = new Map(panels().map((panel) => [panel.value, panel.element]));
    container.setAttribute("data-orientation", "vertical");
    container.setAttribute("data-type", type);
    container.toggleAttribute("data-disabled", disabled());
    triggers().forEach((trigger, index) => {
      writeTrigger(trigger, index, panelByValue.get(trigger.value), current);
    });
    for (const panel of panels()) {
      writePanel(panel);
    }
    writeItemsAndHeadings();
    for (const value of knownValues()) {
      armSettle(value);
      publishPresence(value);
    }
  }

  function restoreFocus(): void {
    if (!wantsDomFocus) return;
    const value = tabStop();
    if (value === undefined) return;
    const element = triggerFor(value)?.element;
    if (element === undefined || element.ownerDocument.activeElement === element) return;
    const active = element.ownerDocument.activeElement;
    if (active === element.ownerDocument.body || (active instanceof Node && container.contains(active))) {
      element.focus();
    }
  }

  function moveFocus(value: string): boolean {
    const trigger = triggerFor(value);
    if (trigger === undefined || triggerBlocked(trigger)) return false;
    focused = value;
    wantsDomFocus = true;
    write();
    trigger.element.focus();
    return true;
  }

  function requestValues(nextInput: readonly string[]): boolean {
    const next = normalizeOpenSet(nextInput, type);
    const before = values();
    if (sameValues(before, next)) return false;
    if (controlled() === undefined) {
      uncontrolled = next;
    }
    write();
    options.onChange?.([...next]);
    return true;
  }

  function canOperate(value: string): boolean {
    return !triggerBlocked(triggerFor(value));
  }

  function open(value: string): boolean {
    if (!canOperate(value) || values().includes(value)) return false;
    return requestValues(type === "single" ? [value] : [...values(), value]);
  }

  function close(value: string): boolean {
    if (!canOperate(value) || !values().includes(value) || locked(value)) return false;
    return requestValues(values().filter((entry) => entry !== value));
  }

  function toggle(value: string): boolean {
    if (!canOperate(value)) return false;
    return requestValues(toggleOpenSet(values(), value, { type, collapsible }));
  }

  const onClick = (event: MouseEvent): void => {
    if (event.defaultPrevented) return;
    const target = event.target instanceof Element ? event.target : null;
    const element = target?.closest<HTMLElement>(triggerSelector) ?? null;
    if (element === null || !container.contains(element)) return;
    const trigger = triggers().find((candidate) => candidate.element === element);
    if (trigger === undefined || triggerBlocked(trigger)) {
      event.preventDefault();
      return;
    }
    moveFocus(trigger.value);
    toggle(trigger.value);
  };

  const onKeydown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target instanceof Element ? event.target : null;
    const element = target?.closest<HTMLElement>(triggerSelector) ?? null;
    if (element === null || !container.contains(element)) return;
    const trigger = triggers().find((candidate) => candidate.element === element);
    if (trigger === undefined || triggerBlocked(trigger)) return;

    if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
      // Native buttons would turn the same key into a click after keydown.
      // Preventing that activation is what keeps one press from toggling twice.
      event.preventDefault();
      moveFocus(trigger.value);
      toggle(trigger.value);
      return;
    }

    const enabled = enabledTriggers();
    const index = enabled.findIndex((candidate) => candidate.value === trigger.value);
    if (index === -1) return;
    let next: AccordionTrigger | undefined;
    if (event.key === "ArrowDown") {
      next = enabled[index + 1];
    } else if (event.key === "ArrowUp") {
      next = enabled[index - 1];
    } else if (event.key === "Home") {
      next = enabled[0];
    } else if (event.key === "End") {
      next = enabled[enabled.length - 1];
    }
    if (next === undefined) return;
    event.preventDefault();
    moveFocus(next.value);
  };

  const onFocusIn = (event: FocusEvent): void => {
    const target = event.target instanceof Element ? event.target : null;
    const element = target?.closest<HTMLElement>(triggerSelector) ?? null;
    if (element === null || !container.contains(element)) return;
    const trigger = triggers().find((candidate) => candidate.element === element);
    if (trigger === undefined || triggerBlocked(trigger)) return;
    focused = trigger.value;
    wantsDomFocus = true;
    write();
  };

  const onFocusOut = (event: FocusEvent): void => {
    if (!(event.target instanceof Element) || !container.contains(event.target)) return;
    const next = event.relatedTarget;
    if (next instanceof Node && container.contains(next)) return;
    if (next !== null || event.target.isConnected) {
      wantsDomFocus = false;
    }
  };

  container.addEventListener("click", onClick);
  container.addEventListener("keydown", onKeydown);
  container.addEventListener("focusin", onFocusIn);
  container.addEventListener("focusout", onFocusOut);
  write();

  return {
    values() {
      return [...values()];
    },
    isOpen(value) {
      return values().includes(value);
    },
    focusedValue: tabStop,
    open,
    close,
    toggle,
    setValue(next) {
      uncontrolled = normalizeOpenSet(next, type);
      write();
    },
    openAll() {
      if (type !== "multiple") return false;
      const additions = enabledTriggers().map((trigger) => trigger.value);
      return requestValues([...new Set([...values(), ...additions])]);
    },
    closeAll() {
      const current = values();
      const next = current.filter((value) => {
        const trigger = triggerFor(value);
        return locked(value) || disabled() || trigger?.disabled === true;
      });
      return requestValues(next);
    },
    focus: moveFocus,
    presence: presenceFor,
    refresh() {
      write();
      restoreFocus();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const runtime of runtimes.values()) {
        runtime.cancelSettle?.();
        runtime.cancelSettle = undefined;
        runtime.settleElement = undefined;
      }
      container.removeEventListener("click", onClick);
      container.removeEventListener("keydown", onKeydown);
      container.removeEventListener("focusin", onFocusIn);
      container.removeEventListener("focusout", onFocusOut);
    },
  };
}
