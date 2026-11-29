// Shared DOM behavior for list, popup, palette, mention, and trigger-menu
// primitives: focus restoration/targeting, anchored positioning, focus layers,
// caret panels, shortcut registration, controlled input synchronization, and
// outside/Escape handling.
//
// @experimental — internal DOM binding helpers for list-popup primitives.

import { resolvePlacement } from "../engines/placement-props";
import type { Placement } from "../engines/positioning";
import type { PrimitiveBoundContext, PrimitiveOptions } from "../primitive";
import { createAnchoredPanel } from "./anchored-panel";
import type { AnchoredPanel } from "./anchored-panel";
import { createCaretPanel } from "./caret-mirror";
import type { CaretPanel, MentionFieldElement } from "./caret-mirror";
import { createFocusLayer } from "./focus-layer";
import type { FocusLayer } from "./focus-layer";

function syncInputValue(el: HTMLInputElement | null, expected: string): void {
  if (el !== null && el.value !== expected) {
    el.value = expected;
  }
}

// ---------------------------------------------------------------------------
// Listbox
// ---------------------------------------------------------------------------

interface ListboxBindOptions extends PrimitiveOptions {
  disabled?: boolean;
}

/** Keeps DOM focus on the listbox root when a non-disabled option row is clicked. */
export function bindListboxRoot<
  Options extends ListboxBindOptions,
  State extends object,
  Api,
>(
  el: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const onClick = (event: Event): void => {
    if (ctx.options().disabled === true) {
      return;
    }
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    const row = target.closest('[role="option"]');
    if (
      row !== null &&
      el.contains(row) &&
      row.getAttribute("aria-disabled") !== "true"
    ) {
      el.focus();
    }
  };
  el.addEventListener("click", onClick, true);
  return () => {
    el.removeEventListener("click", onClick, true);
  };
}

// ---------------------------------------------------------------------------
// Combobox
// ---------------------------------------------------------------------------

interface ComboboxBindApi {
  close(reason?: "escape-key" | "outside-press" | "imperative", event?: unknown): void;
  dismiss(reason?: "escape-key" | "outside-press" | "imperative", event?: unknown): void;
  displayedText(): string;
}

interface ComboboxBindOptions extends PrimitiveOptions {
  open?: boolean;
  disabled?: boolean;
  placement?: Placement;
  offset?: number;
  alignOffset?: number;
  padding?: unknown;
  boundary?: unknown;
  arrow?: () => unknown;
  arrowPadding?: number;
}

interface ComboboxBindState {
  readonly open: boolean;
  readonly focusToken: number;
}

interface ComboboxBindController {
  inputEl: HTMLInputElement | null;
  panelEl: HTMLElement | null;
  lastFocus: number;
  dismissedFor: boolean;
  readonly panelBinding: AnchoredPanel;
  syncPosition(
    ctx: PrimitiveBoundContext<ComboboxBindOptions, ComboboxBindState, ComboboxBindApi>,
  ): void;
  syncInput(
    ctx: PrimitiveBoundContext<ComboboxBindOptions, ComboboxBindState, ComboboxBindApi>,
  ): void;
  syncDisabledDismiss(
    ctx: PrimitiveBoundContext<ComboboxBindOptions, ComboboxBindState, ComboboxBindApi>,
  ): void;
}

const comboboxControllers = new WeakMap<object, ComboboxBindController>();

function comboboxControllerFor(
  ctx: PrimitiveBoundContext<ComboboxBindOptions, ComboboxBindState, ComboboxBindApi>,
): ComboboxBindController {
  const existing = comboboxControllers.get(ctx.api as unknown as object);
  if (existing !== undefined) {
    return existing;
  }

  let controller!: ComboboxBindController;

  const panelBinding = createAnchoredPanel({
    isOpen: () => true,
    dismiss: (reason, event) => {
      const input = controller.inputEl;
      const target = event.target;
      // Clicking the input belongs to the input; closing here would immediately
      // re-toggle or fight its focus gesture.
      if (
        reason === "outside-press" &&
        input !== null &&
        target instanceof Node &&
        input.contains(target)
      ) {
        return false;
      }
      if (reason === "escape-key") {
        ctx.api.close("escape-key", event);
      } else {
        ctx.api.dismiss("outside-press", event);
      }
      return true;
    },
  });

  controller = {
    inputEl: null,
    panelEl: null,
    lastFocus: ctx.get().focusToken,
    dismissedFor: false,
    panelBinding,
    syncPosition(currentCtx) {
      const node = controller.panelEl;
      if (node === null) {
        panelBinding.dispose();
        return;
      }
      if (!node.isConnected) {
        return;
      }
      const opts = currentCtx.options();
      const resolved = resolvePlacement({
        placement: opts.placement,
        defaultPlacement: "bottom",
        defaultOffset: 8,
      });
      panelBinding.sync(node, {
        anchor: controller.inputEl ?? undefined,
        placement: resolved.placement,
        offset: opts.offset ?? resolved.offset ?? 8,
        alignOffset: opts.alignOffset,
        padding: (opts.padding as never) ?? resolved.padding,
        boundary: (opts.boundary as never) ?? resolved.boundary,
        arrow: opts.arrow as (() => HTMLElement | undefined) | undefined,
        arrowPadding: opts.arrowPadding,
      });
    },
    syncInput(currentCtx) {
      const token = currentCtx.get().focusToken;
      if (token !== controller.lastFocus) {
        if (controller.inputEl !== null && controller.inputEl.isConnected) {
          controller.lastFocus = token;
          controller.inputEl.focus();
        }
      }
      syncInputValue(controller.inputEl, currentCtx.api.displayedText());
    },
    syncDisabledDismiss(currentCtx) {
      const opts = currentCtx.options();
      if (opts.disabled !== true) {
        controller.dismissedFor = false;
        return;
      }
      const requestedOpen = opts.open ?? currentCtx.get().open;
      if (requestedOpen === true && !controller.dismissedFor) {
        controller.dismissedFor = true;
        currentCtx.api.dismiss();
      }
    },
  };

  comboboxControllers.set(ctx.api as unknown as object, controller);
  return controller;
}

/** Binds single-shot disabled dismissal onto the combobox `root` slot. */
export function bindComboboxRoot<
  Options extends ComboboxBindOptions,
  State extends ComboboxBindState,
  Api extends ComboboxBindApi,
>(
  _el: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const typedCtx = ctx as unknown as PrimitiveBoundContext<
    ComboboxBindOptions,
    ComboboxBindState,
    ComboboxBindApi
  >;
  const ctrl = comboboxControllerFor(typedCtx);
  ctrl.syncDisabledDismiss(typedCtx);
  const offSub = ctx.subscribe(() => ctrl.syncDisabledDismiss(typedCtx));
  const offCommit = ctx.onCommit?.(() => ctrl.syncDisabledDismiss(typedCtx));
  return () => {
    offSub();
    offCommit?.();
  };
}

/** Binds the combobox `input` slot for focus requests, controlled text sync, and positioning anchor. */
export function bindComboboxInput<
  Options extends ComboboxBindOptions,
  State extends ComboboxBindState,
  Api extends ComboboxBindApi,
>(
  el: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const typedCtx = ctx as unknown as PrimitiveBoundContext<
    ComboboxBindOptions,
    ComboboxBindState,
    ComboboxBindApi
  >;
  const ctrl = comboboxControllerFor(typedCtx);
  ctrl.inputEl = el instanceof HTMLInputElement ? el : null;
  ctrl.syncInput(typedCtx);
  ctrl.syncPosition(typedCtx);
  const onSync = (): void => {
    ctrl.syncInput(typedCtx);
  };
  const offSub = ctx.subscribe(onSync);
  const offCommit = ctx.onCommit?.(onSync);
  return () => {
    offSub();
    offCommit?.();
    if (ctrl.inputEl === el) {
      ctrl.inputEl = null;
    }
  };
}

/** Keeps focus on the combobox input when clicking the `trigger` button. */
export function bindComboboxTrigger<
  Options extends ComboboxBindOptions,
  State extends ComboboxBindState,
  Api extends ComboboxBindApi,
>(
  el: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const typedCtx = ctx as unknown as PrimitiveBoundContext<
    ComboboxBindOptions,
    ComboboxBindState,
    ComboboxBindApi
  >;
  const ctrl = comboboxControllerFor(typedCtx);
  const onClick = (): void => {
    ctrl.inputEl?.focus();
  };
  el.addEventListener("click", onClick);
  return () => {
    el.removeEventListener("click", onClick);
  };
}

/** Binds anchored positioning and Escape/outside dismissal onto the combobox `content` panel. */
export function bindComboboxContent<
  Options extends ComboboxBindOptions,
  State extends ComboboxBindState,
  Api extends ComboboxBindApi,
>(
  el: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const typedCtx = ctx as unknown as PrimitiveBoundContext<
    ComboboxBindOptions,
    ComboboxBindState,
    ComboboxBindApi
  >;
  const ctrl = comboboxControllerFor(typedCtx);
  ctrl.panelEl = el;
  ctrl.syncPosition(typedCtx);
  const onSync = (): void => ctrl.syncPosition(typedCtx);
  const offSub = ctx.subscribe(onSync);
  const offCommit = ctx.onCommit?.(onSync);
  return () => {
    offSub();
    offCommit?.();
    if (ctrl.panelEl === el) {
      ctrl.panelEl = null;
      ctrl.panelBinding.dispose();
    }
  };
}

// ---------------------------------------------------------------------------
// Autocomplete
// ---------------------------------------------------------------------------

interface AutocompleteBindApi {
  text(): string;
  close(): void;
}

interface AutocompleteBindState {
  readonly focusRequest: number;
}

interface AutocompleteBindController {
  inputEl: HTMLInputElement | null;
  lastFocus: number;
  syncFocus(
    ctx: PrimitiveBoundContext<PrimitiveOptions, AutocompleteBindState, AutocompleteBindApi>,
  ): void;
}

const autocompleteControllers = new WeakMap<object, AutocompleteBindController>();

function autocompleteControllerFor(
  ctx: PrimitiveBoundContext<PrimitiveOptions, AutocompleteBindState, AutocompleteBindApi>,
): AutocompleteBindController {
  const existing = autocompleteControllers.get(ctx.api as unknown as object);
  if (existing !== undefined) {
    return existing;
  }
  const controller: AutocompleteBindController = {
    inputEl: null,
    lastFocus: ctx.get().focusRequest,
    syncFocus(currentCtx) {
      const request = currentCtx.get().focusRequest;
      if (request !== controller.lastFocus) {
        if (request > 0 && controller.inputEl !== null && controller.inputEl.isConnected) {
          controller.lastFocus = request;
          controller.inputEl.focus();
        } else if (request === 0) {
          controller.lastFocus = 0;
        }
      }
      syncInputValue(controller.inputEl, currentCtx.api.text());
    },
  };
  autocompleteControllers.set(ctx.api as unknown as object, controller);
  return controller;
}

/** Closes autocomplete when focus leaves the root container entirely. */
export function bindAutocompleteRoot<
  Options extends PrimitiveOptions,
  State extends AutocompleteBindState,
  Api extends AutocompleteBindApi,
>(
  el: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const onFocusOut = (event: FocusEvent): void => {
    const next = event.relatedTarget;
    if (next instanceof Node && el.contains(next)) {
      return;
    }
    ctx.api.close();
  };
  el.addEventListener("focusout", onFocusOut);
  return () => {
    el.removeEventListener("focusout", onFocusOut);
  };
}

/** Binds focus requests and controlled text enforcement onto autocomplete's `input`. */
export function bindAutocompleteInput<
  Options extends PrimitiveOptions,
  State extends AutocompleteBindState,
  Api extends AutocompleteBindApi,
>(
  el: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const typedCtx = ctx as unknown as PrimitiveBoundContext<
    PrimitiveOptions,
    AutocompleteBindState,
    AutocompleteBindApi
  >;
  const ctrl = autocompleteControllerFor(typedCtx);
  ctrl.inputEl = el instanceof HTMLInputElement ? el : null;
  ctrl.syncFocus(typedCtx);
  const onSync = (): void => ctrl.syncFocus(typedCtx);
  const offSub = ctx.subscribe(onSync);
  const offCommit = ctx.onCommit?.(onSync);
  return () => {
    offSub();
    offCommit?.();
    if (ctrl.inputEl === el) {
      ctrl.inputEl = null;
    }
  };
}

// ---------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------

interface CommandShortcutRegistrar {
  register(
    keys: string,
    handler: () => void,
    options?: { readonly id?: string; readonly description?: string },
  ): () => void;
}

interface CommandBindApi {
  isOpen(): boolean;
  close(reason?: "escape-key" | "outside-press" | "run" | "imperative"): void;
  toggle(): void;
  query(): string;
  instanceId(): string;
}

interface CommandBindOptions extends PrimitiveOptions {
  shortcuts?: CommandShortcutRegistrar | undefined;
  openShortcut?: string | undefined;
}

interface CommandBindState {
  readonly focusRequest: number;
}

interface CommandBindController {
  panelEl: HTMLElement | null;
  inputEl: HTMLInputElement | null;
  lastFocus: number;
  shortcutRelease: (() => void) | undefined;
  shortcutRegistrar: CommandShortcutRegistrar | undefined;
  shortcutChord: string;
  readonly layerBinding: FocusLayer;
  syncRoot(ctx: PrimitiveBoundContext<CommandBindOptions, CommandBindState, CommandBindApi>): void;
  syncInput(ctx: PrimitiveBoundContext<CommandBindOptions, CommandBindState, CommandBindApi>): void;
  dispose(): void;
}

const commandControllers = new WeakMap<object, CommandBindController>();

function commandControllerFor(
  ctx: PrimitiveBoundContext<CommandBindOptions, CommandBindState, CommandBindApi>,
): CommandBindController {
  const existing = commandControllers.get(ctx.api as unknown as object);
  if (existing !== undefined) {
    return existing;
  }

  let controller!: CommandBindController;
  const layerBinding = createFocusLayer({
    isOpen: () => ctx.api.isOpen(),
    dismiss: (reason) => {
      ctx.api.close(reason === "escape-key" ? "escape-key" : "outside-press");
      return true;
    },
  });

  const syncShortcut = (opts: CommandBindOptions): void => {
    const registrar = opts.shortcuts;
    const chord = opts.openShortcut ?? "";
    if (registrar === undefined || chord === "") {
      controller.shortcutRelease?.();
      controller.shortcutRelease = undefined;
      controller.shortcutRegistrar = undefined;
      controller.shortcutChord = "";
      return;
    }
    if (
      controller.shortcutRelease !== undefined &&
      controller.shortcutRegistrar === registrar &&
      controller.shortcutChord === chord
    ) {
      return;
    }
    controller.shortcutRelease?.();
    controller.shortcutRegistrar = registrar;
    controller.shortcutChord = chord;
    controller.shortcutRelease = registrar.register(
      chord,
      () => ctx.api.toggle(),
      { id: ctx.api.instanceId() + "-open", description: "Open the command palette" },
    );
  };

  controller = {
    panelEl: null,
    inputEl: null,
    lastFocus: 0,
    shortcutRelease: undefined,
    shortcutRegistrar: undefined,
    shortcutChord: "",
    layerBinding,
    syncRoot(currentCtx) {
      layerBinding.sync(controller.panelEl);
      syncShortcut(currentCtx.options());
      const request = currentCtx.get().focusRequest;
      if (request !== controller.lastFocus) {
        if (request > 0 && controller.inputEl !== null && controller.inputEl.isConnected) {
          controller.lastFocus = request;
          if (controller.inputEl.ownerDocument.activeElement !== controller.inputEl) {
            controller.inputEl.focus();
          }
        } else if (request === 0) {
          controller.lastFocus = 0;
        }
      }
    },
    syncInput(currentCtx) {
      syncInputValue(controller.inputEl, currentCtx.api.query());
    },
    dispose() {
      layerBinding.dispose();
      controller.shortcutRelease?.();
      controller.shortcutRelease = undefined;
      controller.shortcutRegistrar = undefined;
      controller.shortcutChord = "";
    },
  };

  commandControllers.set(ctx.api as unknown as object, controller);
  return controller;
}

/** Binds focus layer, shortcut registration, and palette focus transitions on `command` root. */
export function bindCommandRoot<
  Options extends CommandBindOptions,
  State extends CommandBindState,
  Api extends CommandBindApi,
>(
  el: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const typedCtx = ctx as unknown as PrimitiveBoundContext<
    CommandBindOptions,
    CommandBindState,
    CommandBindApi
  >;
  const ctrl = commandControllerFor(typedCtx);
  ctrl.panelEl = el;
  ctrl.syncRoot(typedCtx);
  const onSync = (): void => ctrl.syncRoot(typedCtx);
  const offSub = ctx.subscribe(onSync);
  const offCommit = ctx.onCommit?.(onSync);
  return () => {
    offSub();
    offCommit?.();
    if (ctrl.panelEl === el) {
      ctrl.panelEl = null;
      ctrl.dispose();
    }
  };
}

/** Binds focus and controlled query sync on `command`'s `input` slot. */
export function bindCommandInput<
  Options extends CommandBindOptions,
  State extends CommandBindState,
  Api extends CommandBindApi,
>(
  el: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const typedCtx = ctx as unknown as PrimitiveBoundContext<
    CommandBindOptions,
    CommandBindState,
    CommandBindApi
  >;
  const ctrl = commandControllerFor(typedCtx);
  ctrl.inputEl = el instanceof HTMLInputElement ? el : null;
  ctrl.syncInput(typedCtx);
  const onSync = (): void => ctrl.syncInput(typedCtx);
  const offSub = ctx.subscribe(onSync);
  const offCommit = ctx.onCommit?.(onSync);
  return () => {
    offSub();
    offCommit?.();
    if (ctrl.inputEl === el) {
      ctrl.inputEl = null;
    }
  };
}

// ---------------------------------------------------------------------------
// MentionMenu
// ---------------------------------------------------------------------------

interface MentionMenuBindApi {
  isOpen(): boolean;
  close(): void;
  text(): string;
  hostText(text: string, caret: number): void;
  syncDisabled(): void;
}

interface MentionMenuBindOptions extends PrimitiveOptions {
  text?: string;
  disabled?: boolean;
}

interface MentionMenuBindState {
  readonly commitToken: number;
  readonly focusToken: number;
  readonly text: string;
  readonly caret: number;
}

interface MentionMenuBindController {
  fieldEl: MentionFieldElement | null;
  panelEl: HTMLElement | null;
  appliedText: string | undefined;
  appliedCommit: number;
  appliedFocus: number;
  readonly panelBinding: CaretPanel;
  syncAll(
    ctx: PrimitiveBoundContext<MentionMenuBindOptions, MentionMenuBindState, MentionMenuBindApi>,
  ): void;
}

const mentionMenuControllers = new WeakMap<object, MentionMenuBindController>();

function mentionMenuControllerFor(
  ctx: PrimitiveBoundContext<MentionMenuBindOptions, MentionMenuBindState, MentionMenuBindApi>,
): MentionMenuBindController {
  const existing = mentionMenuControllers.get(ctx.api as unknown as object);
  if (existing !== undefined) {
    return existing;
  }
  const controller: MentionMenuBindController = {
    fieldEl: null,
    panelEl: null,
    appliedText: ctx.options().text,
    appliedCommit: ctx.get().commitToken,
    appliedFocus: ctx.get().focusToken,
    panelBinding: createCaretPanel({
      isOpen: () => ctx.api.isOpen(),
      close: () => ctx.api.close(),
    }),
    syncAll(currentCtx) {
      controller.panelBinding.sync(controller.panelEl, controller.fieldEl);
      const current = currentCtx.get();
      const field = controller.fieldEl;

      if (current.commitToken !== controller.appliedCommit) {
        controller.appliedCommit = current.commitToken;
        if (field !== null) {
          if (field.value !== current.text) {
            field.value = current.text;
          }
          field.setSelectionRange(current.caret, current.caret);
        }
      }

      if (current.focusToken !== controller.appliedFocus) {
        controller.appliedFocus = current.focusToken;
        field?.focus();
      }

      const hostText = currentCtx.options().text;
      if (hostText === undefined) {
        controller.appliedText = undefined;
      } else if (hostText !== controller.appliedText) {
        controller.appliedText = hostText;
        if (field === null) {
          currentCtx.api.hostText(hostText, hostText.length);
        } else {
          if (field.value !== hostText) {
            field.value = hostText;
            if (field.ownerDocument.activeElement === field) {
              field.setSelectionRange(hostText.length, hostText.length);
            }
          }
          currentCtx.api.hostText(hostText, field.selectionEnd ?? hostText.length);
        }
      }

      if (currentCtx.options().disabled === true) {
        currentCtx.api.syncDisabled();
      }
    },
  };
  mentionMenuControllers.set(ctx.api as unknown as object, controller);
  return controller;
}

/** Binds caret-anchored panel positioning and outside dismissal on `mention-menu`'s `panel`. */
export function bindMentionMenuPanel<
  Options extends MentionMenuBindOptions,
  State extends MentionMenuBindState,
  Api extends MentionMenuBindApi,
>(
  el: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const typedCtx = ctx as unknown as PrimitiveBoundContext<
    MentionMenuBindOptions,
    MentionMenuBindState,
    MentionMenuBindApi
  >;
  const ctrl = mentionMenuControllerFor(typedCtx);
  ctrl.panelEl = el;
  ctrl.panelBinding.sync(ctrl.panelEl, ctrl.fieldEl);
  const onSync = (): void => ctrl.panelBinding.sync(ctrl.panelEl, ctrl.fieldEl);
  const offSub = ctx.subscribe(onSync);
  const offCommit = ctx.onCommit?.(onSync);
  return () => {
    offSub();
    offCommit?.();
    if (ctrl.panelEl === el) {
      ctrl.panelEl = null;
      ctrl.panelBinding.dispose();
    }
  };
}

/** Binds field value seeding, selection commit restoration, focus requests, and controlled text sync on `mention-menu`'s `input`. */
export function bindMentionMenuInput<
  Options extends MentionMenuBindOptions,
  State extends MentionMenuBindState,
  Api extends MentionMenuBindApi,
>(
  el: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const typedCtx = ctx as unknown as PrimitiveBoundContext<
    MentionMenuBindOptions,
    MentionMenuBindState,
    MentionMenuBindApi
  >;
  const ctrl = mentionMenuControllerFor(typedCtx);
  const control =
    el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement ? el : null;
  ctrl.fieldEl = control;
  if (control !== null && control.value !== typedCtx.api.text()) {
    control.value = typedCtx.api.text();
  }
  ctrl.syncAll(typedCtx);
  const onSync = (): void => ctrl.syncAll(typedCtx);
  const offSub = ctx.subscribe(onSync);
  const offCommit = ctx.onCommit?.(onSync);
  return () => {
    offSub();
    offCommit?.();
    if (ctrl.fieldEl === control) {
      ctrl.fieldEl = null;
    }
  };
}

// ---------------------------------------------------------------------------
// TriggerMenu
// ---------------------------------------------------------------------------

interface TriggerMenuBindApi {
  isOpen(): boolean;
  markReturnFocus(): void;
}

/** Marks trigger-owned closes when Escape is pressed while `trigger-menu` is open. */
export function bindTriggerMenuRoot<
  Options extends PrimitiveOptions,
  State extends object,
  Api extends TriggerMenuBindApi,
>(
  el: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  let escapeRelease: (() => void) | undefined;
  const sync = (): void => {
    const open = ctx.api.isOpen();
    if (!open) {
      escapeRelease?.();
      escapeRelease = undefined;
      return;
    }
    if (escapeRelease !== undefined) {
      return;
    }
    const doc = el.ownerDocument ?? document;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        ctx.api.markReturnFocus();
      }
    };
    doc.addEventListener("keydown", onKeyDown, true);
    escapeRelease = () => {
      doc.removeEventListener("keydown", onKeyDown, true);
    };
  };
  sync();
  const offSub = ctx.subscribe(sync);
  const offCommit = ctx.onCommit?.(sync);
  return () => {
    offSub();
    offCommit?.();
    escapeRelease?.();
    escapeRelease = undefined;
  };
}
