// Declarative companion elements for strict overlay custom elements:
// - `<bevelo-*-trigger for="overlay-id">`: opens or toggles a target/ancestor overlay
// - `<bevelo-*-close action="confirm">`: closes a target/ancestor overlay or emits a
//   cancelable `bevelo-action` with `event.detail.waitUntil(promise)` so async work
//   keeps the panel open and marks the button pending until settled.
//
// @stable — follows semver.

import { elementBase, registerElement } from "../runtime/index";
import { portalHostOf } from "./element";
import { closeOverlayWithValue } from "./overlay-controller";

export interface OverlayActionDetail {
  readonly action: string;
  readonly value: string;
  waitUntil(promise: Promise<unknown>): void;
}

type OverlayHostElement = HTMLElement & {
  anchor?: unknown;
  open?: boolean;
  instance?: {
    subscribe?(listener: () => void): () => void;
    emit?(name: string, ...args: unknown[]): boolean;
    api?: {
      isOpen?: () => boolean;
      open?: (reason?: string) => void;
      close?: (reason?: string) => void;
      toggle?: () => void;
    };
  };
  api?: {
    isOpen?: () => boolean;
    open?: (reason?: string) => void;
    close?: (reason?: string) => void;
    toggle?: () => void;
  };
};

function resolveOverlayTarget(host: HTMLElement, selector: string): OverlayHostElement | null {
  const targetId = host.getAttribute("for");
  if (targetId !== null && targetId !== "") {
    const root = host.getRootNode() as { getElementById?(id: string): HTMLElement | null };
    const found = root.getElementById?.(targetId) ?? host.ownerDocument.getElementById(targetId);
    return found as OverlayHostElement | null;
  }
  const direct = host.closest(selector);
  if (direct !== null) return direct as OverlayHostElement;
  const portal = host.closest<HTMLElement>("[data-portal]");
  const portalHost = portal === null ? undefined : portalHostOf(portal);
  if (portalHost !== undefined && portalHost.matches(selector)) {
    return portalHost as OverlayHostElement;
  }
  return null;
}

function hasNativeInteractiveChild(host: HTMLElement): boolean {
  return host.querySelector("button, a[href], [role='button']") !== null;
}

function wireActivation(host: HTMLElement, onActivate: (event: Event) => void): () => void {
  const ownRole = !hasNativeInteractiveChild(host);
  if (ownRole) {
    if (!host.hasAttribute("role")) host.setAttribute("role", "button");
    if (!host.hasAttribute("tabindex")) host.setAttribute("tabindex", "0");
  }
  const onClick = (event: Event): void => {
    if (host.hasAttribute("disabled")) return;
    onActivate(event);
  };
  const onKeyDown = (event: Event): void => {
    const keyEvent = event as KeyboardEvent;
    if (!ownRole || host.hasAttribute("disabled")) return;
    if (keyEvent.key === "Enter" || keyEvent.key === " ") {
      keyEvent.preventDefault();
      onActivate(event);
    }
  };
  host.addEventListener("click", onClick);
  host.addEventListener("keydown", onKeyDown);
  return () => {
    host.removeEventListener("click", onClick);
    host.removeEventListener("keydown", onKeyDown);
  };
}

export interface DefineOverlayTriggerOptions {
  readonly tag: string;
  readonly targetSelector: string;
  /** Toggle on press instead of unconditionally opening (e.g. popover). */
  readonly toggle?: boolean;
  /** Pass this trigger as `target.anchor` when opening if no anchor is set. */
  readonly anchorSelf?: boolean;
}

function escapeAttr(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

function renderCompanionTag(
  tag: string,
  props: Record<string, unknown> = {},
  options: { hydrate?: boolean } = {},
): string {
  const attrs: string[] = [];
  if (options.hydrate) attrs.push("hydrate");
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false || value === null) continue;
    attrs.push(value === true ? key : `${key}="${escapeAttr(String(value))}"`);
  }
  const head = attrs.length === 0 ? `<${tag}>` : `<${tag} ${attrs.join(" ")}>`;
  return `${head}</${tag}>`;
}

/** Public constructor shape for overlay trigger/close companion elements. */
export interface OverlayCompanionElementConstructor {
  new (...args: unknown[]): HTMLElement;
  readonly tag: string;
  render(props?: Record<string, unknown>, options?: { hydrate?: boolean }): string;
}

/** Creates and registers a declarative `<bevelo-*-trigger>` custom element. */
export function defineOverlayTriggerElement(
  options: DefineOverlayTriggerOptions,
): OverlayCompanionElementConstructor {
  class OverlayTriggerElement extends elementBase() {
    static readonly tag = options.tag;
    static render(props: Record<string, unknown> = {}, renderOpts: { hydrate?: boolean } = {}): string {
      return renderCompanionTag(options.tag, props, renderOpts);
    }
    static get observedAttributes(): readonly string[] {
      return ["for"];
    }
    private stopActivation: (() => void) | undefined;
    private stopTargetSub: (() => void) | undefined;
    private trackedTarget: OverlayHostElement | null = null;
    private readonly syncAria = (): void => {
      const target = resolveOverlayTarget(this, options.targetSelector);
      if (target !== this.trackedTarget) {
        this.trackedTarget?.removeEventListener("bevelo-open-change", this.syncAria);
        this.stopTargetSub?.();
        this.stopTargetSub = undefined;
        this.trackedTarget = target;
        this.trackedTarget?.addEventListener("bevelo-open-change", this.syncAria);
        if (target?.instance?.subscribe !== undefined) {
          this.stopTargetSub = target.instance.subscribe(this.syncAria);
        }
      } else if (this.stopTargetSub === undefined && target?.instance?.subscribe !== undefined) {
        this.stopTargetSub = target.instance.subscribe(this.syncAria);
      }
      const isOpen = target?.instance?.api?.isOpen?.() ?? target?.open === true;
      this.setAttribute("aria-expanded", String(isOpen));
      this.setAttribute("data-state", isOpen ? "open" : "closed");
      const targetId = target?.id ?? this.getAttribute("for") ?? "";
      if (targetId !== "") this.setAttribute("aria-controls", targetId);
    };

    connectedCallback(): void {
      if (!this.hasAttribute("style")) this.style.display = "contents";
      this.stopActivation = wireActivation(this, () => {
        const target = resolveOverlayTarget(this, options.targetSelector);
        if (target === null) return;
        const api = target.instance?.api;
        if (api === undefined) return;
        if (options.anchorSelf && target.anchor === undefined) {
          target.anchor = () => this;
        }
        if (options.toggle && api.toggle !== undefined) {
          api.toggle();
        } else {
          api.open?.();
        }
        this.syncAria();
      });
      this.syncAria();
      queueMicrotask(() => {
        if (this.isConnected) this.syncAria();
      });
    }

    attributeChangedCallback(): void {
      this.syncAria();
    }

    disconnectedCallback(): void {
      this.stopActivation?.();
      this.stopActivation = undefined;
      this.stopTargetSub?.();
      this.stopTargetSub = undefined;
      this.trackedTarget?.removeEventListener("bevelo-open-change", this.syncAria);
      this.trackedTarget = null;
    }
  }

  registerElement(options.tag, OverlayTriggerElement);
  return OverlayTriggerElement as unknown as OverlayCompanionElementConstructor;
}

export interface DefineOverlayCloseOptions {
  readonly tag: string;
  readonly targetSelector: string;
}

/** Creates and registers a declarative `<bevelo-*-close>` custom element with `action` + `waitUntil`. */
export function defineOverlayCloseElement(
  options: DefineOverlayCloseOptions,
): OverlayCompanionElementConstructor {
  class OverlayCloseElement extends elementBase() {
    static readonly tag = options.tag;
    static render(props: Record<string, unknown> = {}, renderOpts: { hydrate?: boolean } = {}): string {
      return renderCompanionTag(options.tag, props, renderOpts);
    }
    private stopActivation: (() => void) | undefined;

    private closeTarget(target: OverlayHostElement, action: string): void {
      if (action === "confirm") {
        target.instance?.emit?.("onConfirm");
      } else if (action === "cancel") {
        target.instance?.emit?.("onCancel");
      }
      if (closeOverlayWithValue(target, this.getAttribute("value") ?? "")) return;
      target.instance?.api?.close?.("close-press");
    }

    connectedCallback(): void {
      if (!this.hasAttribute("style")) this.style.display = "contents";
      this.stopActivation = wireActivation(this, () => {
        const target = resolveOverlayTarget(this, options.targetSelector);
        if (target === null) return;
        const action = this.getAttribute("action") ?? "";
        if (action === "") {
          this.closeTarget(target, "");
          return;
        }
        const pending: Promise<unknown>[] = [];
        const detail: OverlayActionDetail = {
          action,
          value: this.getAttribute("value") ?? "",
          waitUntil(promise) {
            pending.push(Promise.resolve(promise));
          },
        };
        const event = new CustomEvent("bevelo-action", {
          bubbles: true,
          composed: true,
          cancelable: true,
          detail,
        });
        this.dispatchEvent(event);
        if (pending.length > 0) {
          this.setAttribute("data-pending", "");
          this.setAttribute("aria-busy", "true");
          void Promise.all(pending).then(
            () => {
              this.removeAttribute("data-pending");
              this.removeAttribute("aria-busy");
              if (!event.defaultPrevented) {
                this.closeTarget(target, action);
              }
            },
            () => {
              this.removeAttribute("data-pending");
              this.removeAttribute("aria-busy");
            },
          );
          return;
        }
        if (!event.defaultPrevented) {
          this.closeTarget(target, action);
        }
      });
    }

    disconnectedCallback(): void {
      this.stopActivation?.();
      this.stopActivation = undefined;
    }
  }

  registerElement(options.tag, OverlayCloseElement);
  return OverlayCloseElement as unknown as OverlayCompanionElementConstructor;
}
