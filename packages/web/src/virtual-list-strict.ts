// Strict virtual-list proof as a Web Component: the custom element is the
// scroller, the shared binding reports plain measurements, and the DOM-free
// primitive owns only windowing. The element patches its own light DOM with
// keyed rows, so scrolling does not recreate rows that stay in the window.
//
// @experimental — proof adapter; the shape may change in any minor release.

import { createVirtualListBinding } from "@bevelo/core/bindings/virtual-list";
import { virtualListPrimitive } from "@bevelo/core/primitives/virtual-list";
import type {
  PrimitiveVirtualListApi,
  PrimitiveVirtualListOptions,
  PrimitiveVirtualListState,
  VirtualListAlign,
} from "@bevelo/core/primitives/virtual-list";
import type { AttrValue } from "@bevelo/core/description";
import { elementBase, hasElementRegistry, registerElement } from "./runtime/index";

type Instance = ReturnType<typeof virtualListPrimitive>;
type Binding = ReturnType<typeof createVirtualListBinding>;

function cleanAttrs(part: { readonly attrs: Record<string, AttrValue> } | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(part?.attrs ?? {})) {
    if (value === undefined || value === false) continue;
    out[key] = value === true ? "" : String(value);
  }
  return out;
}

function writeAttrs(element: HTMLElement, next: Record<string, string>, owned: Set<string>): void {
  for (const key of [...owned]) {
    if (!(key in next)) {
      element.removeAttribute(key);
      owned.delete(key);
    }
  }
  for (const [key, value] of Object.entries(next)) {
    if (element.getAttribute(key) !== value) element.setAttribute(key, value);
    owned.add(key);
  }
}

/** The strict proof element. Row text is deliberately minimal; the proof is the
 * measurement/state/effect boundary, not a content templating system. */
export class StrictVirtualListElement extends elementBase() {
  static readonly tag = "bevelo-strict-virtual-list";
  static get observedAttributes(): readonly string[] {
    return ["count", "item-size", "overscan", "height", "label"];
  }

  private instance: Instance | undefined;
  private binding: Binding | undefined;
  private unsubscribe: (() => void) | undefined;
  private readonly rows = new Map<number, HTMLElement>();
  private readonly rootOwned = new Set<string>();
  private readonly rowOwned = new Map<number, Set<string>>();
  private readonly spacerOwned = new Set<string>();
  private spacer: HTMLElement | undefined;

  get api(): PrimitiveVirtualListApi {
    if (this.instance === undefined) throw new Error("bevelo-strict-virtual-list is not connected");
    return this.instance.api;
  }

  get count(): number { return this.numberOption("count", 0); }
  set count(value: number) { this.reflectNumber("count", value); }
  get itemSize(): number { return this.numberOption("item-size", 32); }
  set itemSize(value: number) { this.reflectNumber("item-size", value); }
  get overscan(): number { return this.numberOption("overscan", 3); }
  set overscan(value: number) { this.reflectNumber("overscan", value); }
  get height(): number { return this.numberOption("height", 300); }
  set height(value: number) { this.reflectNumber("height", value); }
  get label(): string { return this.getAttribute("label") ?? ""; }
  set label(value: string) { this.setAttribute("label", value); }

  connectedCallback(): void {
    if (this.instance !== undefined) return;
    this.instance = virtualListPrimitive(this.options());
    this.binding = createVirtualListBinding(this.instance.api, this.instance.options);
    this.unsubscribe = this.instance.subscribe(() => this.renderRows());
    this.binding.attach(this);
    this.renderRows();
    this.binding.measure();
  }

  disconnectedCallback(): void {
    this.unsubscribe?.();
    this.binding?.dispose();
    this.instance?.dispose();
    this.unsubscribe = undefined;
    this.binding = undefined;
    this.instance = undefined;
  }

  attributeChangedCallback(): void {
    if (this.instance === undefined) return;
    this.instance.update(this.options());
    this.binding?.measure();
  }

  scrollToIndex(index: number, align?: VirtualListAlign): void {
    this.binding?.scrollToIndex(index, align);
  }

  private numberOption(attribute: string, fallback: number): number {
    const raw = this.getAttribute(attribute);
    if (raw === null) return fallback;
    const value = Number(raw);
    return Number.isFinite(value) ? value : fallback;
  }

  private reflectNumber(attribute: string, value: number): void {
    if (!Number.isFinite(value)) {
      this.removeAttribute(attribute);
      return;
    }
    this.setAttribute(attribute, String(value));
  }

  private options(): PrimitiveVirtualListOptions {
    return {
      count: this.count,
      itemSize: this.itemSize,
      overscan: this.overscan,
      height: this.height,
      label: this.label,
    };
  }

  private renderRows(): void {
    const instance = this.instance;
    if (instance === undefined) return;
    writeAttrs(this, cleanAttrs(instance.part("root")), this.rootOwned);
    const state: PrimitiveVirtualListState = instance.get();

    if (this.spacer === undefined) {
      this.spacer = this.ownerDocument.createElement("div");
    }
    const spacer = this.spacer;
    writeAttrs(spacer, cleanAttrs(instance.part("spacer")), this.spacerOwned);
    if (spacer.parentNode !== this) this.append(spacer);

    const wanted = new Set<number>();
    for (let index = state.start; index < state.end; index += 1) {
      wanted.add(index);
      let row = this.rows.get(index);
      if (row === undefined) {
        row = this.ownerDocument.createElement("div");
        row.textContent = `Row ${index}`;
        this.rows.set(index, row);
        this.rowOwned.set(index, new Set());
      }
      writeAttrs(row, cleanAttrs(instance.part("row", { index })), this.rowOwned.get(index) ?? new Set());
      // Insertion moves an existing keyed node without recreating it; iterating in
      // ascending order leaves the row range before the spacer in document order.
      this.insertBefore(row, spacer);
    }
    for (const [index, row] of [...this.rows]) {
      if (!wanted.has(index)) {
        row.remove();
        this.rows.delete(index);
        this.rowOwned.delete(index);
      }
    }
  }
}

if (hasElementRegistry()) {
  registerElement(StrictVirtualListElement.tag, StrictVirtualListElement);
}

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-strict-virtual-list": StrictVirtualListElement;
  }
}
