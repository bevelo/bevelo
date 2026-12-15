// Strict multi-container sortable as a Web Component. The custom element
// is the board root; containers and rows are host light-DOM markup. The shared
// binding owns measurement, input and effects, and the primitive owns board
// state plus part contracts.
//
// @experimental — may change in any minor release.

import {
  bindSortableBoard,
  syncSortableBoardParts,
} from "@bevelo/core/bindings/sortable-board";
import { sortableBoardStrictPrimitive } from "@bevelo/core/primitives/sortable-board-strict";
import type { PrimitiveSortableBoardCommit, PrimitiveSortableBoardContainerInput } from "@bevelo/core/primitives/sortable-board-strict";
import type { PreviewStrategy } from "@bevelo/dnd/dom";
import { elementBase, hasElementRegistry, registerElement } from "./runtime/index";

type Instance = ReturnType<typeof sortableBoardStrictPrimitive>;

function booleanAttribute(element: HTMLElement, name: string): boolean {
  return element.hasAttribute(name);
}

/** A host-composed strict board custom element. */
export class StrictSortableBoardElement extends elementBase() {
  static readonly tag = "bevelo-strict-sortable-board";
  static get observedAttributes(): readonly string[] {
    return [
      "label",
      "board-id",
      "multi-select",
      "handle-only",
      "disabled",
      "drag-overlay",
      "activation-distance",
      "settle-duration-ms",
      "activation-delay-ms",
      "hysteresis",
      "container-flow",
      "drop-outside",
    ];
  }

  private instance: Instance | undefined;
  private unbind: (() => void) | undefined;
  private projection: ReturnType<typeof syncSortableBoardParts> | undefined;
  private controlledContainers: readonly PrimitiveSortableBoardContainerInput[] | undefined;
  private controlledSelectedIds: readonly string[] | undefined;
  private controlledDisabledIds: readonly string[] | undefined;
  private controlledItemLabel: ((id: string) => string) | undefined;
  private controlledPreview: PreviewStrategy | undefined;

  /** The committed board. Assigning it is the controlled-input channel. */
  get containers(): readonly PrimitiveSortableBoardContainerInput[] {
    return this.instance?.api.value() ?? this.controlledContainers ?? [];
  }
  set containers(value: readonly PrimitiveSortableBoardContainerInput[]) {
    this.controlledContainers = value.map((container) => ({ id: container.id, items: [...container.items] }));
    this.instance?.update(this.options());
  }

  /** Selection facts for multi-select dragging. */
  get selectedIds(): readonly string[] {
    return this.controlledSelectedIds ?? [];
  }
  set selectedIds(value: readonly string[]) {
    this.controlledSelectedIds = [...value];
    this.instance?.update(this.options());
  }

  /** Rows that render and take part in geometry but cannot start a drag. */
  get disabledIds(): readonly string[] {
    return this.controlledDisabledIds ?? [];
  }
  set disabledIds(value: readonly string[]) {
    this.controlledDisabledIds = [...value];
    this.instance?.update(this.options());
  }

  /** Resolves a row's accessible name in announcements. */
  get itemLabel(): ((id: string) => string) | undefined {
    return this.controlledItemLabel;
  }
  set itemLabel(value: ((id: string) => string) | undefined) {
    this.controlledItemLabel = value;
    this.instance?.update(this.options());
  }

  /** What follows the pointer during a drag. */
  get preview(): PreviewStrategy | undefined {
    return this.controlledPreview;
  }
  set preview(value: PreviewStrategy | undefined) {
    this.controlledPreview = value;
    this.instance?.update(this.options());
  }

  get label(): string { return this.getAttribute("label") ?? ""; }
  set label(value: string) { this.setAttribute("label", value); }
  get multiSelect(): boolean { return booleanAttribute(this, "multi-select"); }
  set multiSelect(value: boolean) { this.toggleAttribute("multi-select", value); }
  get handleOnly(): boolean { return booleanAttribute(this, "handle-only"); }
  set handleOnly(value: boolean) { this.toggleAttribute("handle-only", value); }
  get disabled(): boolean { return booleanAttribute(this, "disabled"); }
  set disabled(value: boolean) { this.toggleAttribute("disabled", value); }

  connectedCallback(): void {
    if (this.instance !== undefined) return;
    const initial = this.controlledContainers ?? this.readLightDomBoard();
    this.controlledContainers = initial;
    this.instance = sortableBoardStrictPrimitive(this.options(initial));
    this.ensureUtilityParts();
    this.projection = syncSortableBoardParts(this, this.instance);
    this.projection.sync();
    this.unbind = bindSortableBoard(this, this.instance);
  }

  disconnectedCallback(): void {
    this.unbind?.();
    this.projection?.dispose();
    this.instance?.dispose();
    this.unbind = undefined;
    this.projection = undefined;
    this.instance = undefined;
  }

  attributeChangedCallback(): void {
    this.instance?.update(this.options());
    this.projection?.sync();
  }

  /** Re-reads host light DOM as the controlled board after a host reorders rows. */
  syncContainersFromDom(): void {
    this.containers = this.readLightDomBoard();
  }

  private containerFlowOption(): "horizontal" | "vertical" | undefined {
    const value = this.getAttribute("container-flow");
    return value === "horizontal" || value === "vertical" ? value : undefined;
  }

  private dropOutsideOption(): "cancel" | "nearest" | undefined {
    const value = this.getAttribute("drop-outside");
    return value === "cancel" || value === "nearest" ? value : undefined;
  }

  private numberAttribute(name: string, fallback: number): number {
    const raw = this.getAttribute(name);
    if (raw === null) return fallback;
    const value = Number(raw);
    return Number.isFinite(value) ? value : fallback;
  }

  private options(initial = this.controlledContainers) {
    return {
      containers: initial ?? [],
      onBoardChange: (containers: readonly PrimitiveSortableBoardContainerInput[]) => {
        this.dispatchEvent(new CustomEvent("board-change", {
          detail: containers.map((container) => ({ id: container.id, items: [...container.items] })),
          bubbles: true,
          composed: true,
        }));
      },
      onBoardCommit: (change: PrimitiveSortableBoardCommit) => {
        this.dispatchEvent(new CustomEvent("board-commit", {
          detail: {
            containers: change.containers.map((container) => ({ id: container.id, items: [...container.items] })),
            activeIds: [...change.activeIds],
          },
          bubbles: true,
          composed: true,
        }));
      },
      onSelectionChange: (ids: string[]) => {
        this.dispatchEvent(new CustomEvent("selection-change", {
          detail: [...ids],
          bubbles: true,
          composed: true,
        }));
      },
      multiSelect: this.multiSelect,
      selectedIds: this.selectedIds,
      activationDistance: this.numberAttribute("activation-distance", 4),
      settleDurationMs: this.numberAttribute("settle-duration-ms", 0),
      activationDelayMs: this.numberAttribute("activation-delay-ms", 0),
      ...(this.controlledItemLabel === undefined ? {} : { itemLabel: this.controlledItemLabel }),
      ...(this.controlledDisabledIds === undefined ? {} : { disabledIds: this.controlledDisabledIds }),
      ...(this.getAttribute("hysteresis") === null ? {} : { hysteresis: this.numberAttribute("hysteresis", 8) }),
      ...(this.controlledPreview === undefined ? {} : { preview: this.controlledPreview }),
      ...(this.containerFlowOption() === undefined ? {} : { containerFlow: this.containerFlowOption() }),
      ...(this.dropOutsideOption() === undefined ? {} : { dropOutside: this.dropOutsideOption() }),
      handleOnly: this.handleOnly,
      dragOverlay: this.getAttribute("drag-overlay") !== "false",
      disabled: this.disabled,
      label: this.label,
      id: this.getAttribute("board-id") ?? "",
    };
  }

  private readLightDomBoard(): readonly PrimitiveSortableBoardContainerInput[] {
    return [...this.querySelectorAll<HTMLElement>("[data-container-id]")].map((container) => ({
      id: container.getAttribute("data-container-id") ?? "",
      items: [...container.querySelectorAll<HTMLElement>("[data-id]")]
        .filter((row) => row.closest("[data-container-id]") === container)
        .map((row) => row.getAttribute("data-id") ?? "")
        .filter((id) => id !== ""),
    })).filter((container) => container.id !== "");
  }

  private ensureUtilityParts(): void {
    if (this.querySelector(':scope > [data-part="instructions"]') === null) {
      const instructions = this.ownerDocument.createElement("div");
      instructions.setAttribute("data-part", "instructions");
      this.prepend(instructions);
    }
    if (this.querySelector(':scope > [data-part="announcer"]') === null) {
      const announcer = this.ownerDocument.createElement("div");
      announcer.setAttribute("data-part", "announcer");
      const instructions = this.querySelector(':scope > [data-part="instructions"]');
      if (instructions === null) this.prepend(announcer);
      else instructions.after(announcer);
    }
  }
}

if (hasElementRegistry()) {
  registerElement(StrictSortableBoardElement.tag, StrictSortableBoardElement);
}

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-strict-sortable-board": StrictSortableBoardElement;
  }
}
