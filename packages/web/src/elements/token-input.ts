// <bevelo-token-input> — strict custom element: chips for the entered tokens, an
// editor that commits new ones, and a suggestion listbox. Form-associated:
// each token's label is one entry under the host's `name`.
//
// <bevelo-token-input-root> is the composed form: mixed text and token
// segments over the host's markup. The host writes the editor and, where the
// segments should show, a container:
//
//   <bevelo-token-input-root label="Prompt" name="prompt">
//     <div data-part="segments"></div>
//     <input data-part="input-editor" aria-label="Prompt">
//   </bevelo-token-input-root>
//
// The element renders each text segment as a `data-part="input-text"` span and
// each token as a `data-part="input-token"` span holding its label and a
// `data-part="input-token-remove"` button, or what `renderToken(token, index)`
// returns. Core's segment store owns the value, the undo stack and the editor
// keys. Form-associated: the segments and the editor's text are submitted as
// one text under `name`, written by `codec` when one is set.
//
// @stable — follows semver.

import { tokenInputPrimitive } from "@bevelo/core/primitives/token-input";
import { createTokenSegments, segmentsToText } from "@bevelo/core";
import type {
  SegmentToken,
  TokenSegmentCodec,
  TokenSegments,
  TokenSegmentsChangeReason,
  TokenSegmentsInsertOptions,
  TokenSegmentsStore,
} from "@bevelo/core";
import type { PrimitiveToken, PrimitiveTokenInputApi } from "@bevelo/core";
import { reportEvent } from "../runtime/events";
import { elementBase, registerElement } from "../runtime/index";
import { asChildren, defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";
import type { StrictTreeChild } from "../strict/element";

const tokenValues = (tokens: readonly PrimitiveToken[]) =>
  tokens.map((token) => ({ id: token.id, type: "token", value: token.id, label: token.label }));

const readOnlyOf = (host: HTMLElement): boolean => host.hasAttribute("read-only");

export const UiTokenInputElement = defineStrictElement(tokenInputPrimitive, {
  tag: "bevelo-token-input",
  form: formField("tokens"),
  bindings: {
    // Not a primitive option: the element refuses every add and remove itself.
    readOnly: "boolean",
  },
  events: {
    onChange: "bevelo-change",
    onInput: "bevelo-input",
  },
  // `renderToken(token, index)` returns a chip's content (nodes, text or a
  // description list) in place of the token's label.
  properties: ["renderToken"],
  extendApi: (api: PrimitiveTokenInputApi, host) => ({
    ...api,
    getValue: () => tokenValues(api.tokens()),
    getLabel: () => api.tokens().map((token) => token.label).join(", "),
    removeToken: (id: string) => api.remove(id),
    focus: () => host.querySelector<HTMLElement>("[data-part='input-editor']")?.focus(),
  }),
  // Enter in an empty editor dispatches `bevelo-submit` with the tokens. A
  // read-only element stops, before the primitive sees them, the keys and
  // presses that would add or remove a token.
  bind: (host, instance) => {
    const editorOf = (target: EventTarget | null): HTMLInputElement | undefined =>
      target instanceof HTMLInputElement && target.getAttribute("data-part") === "input-editor" ? target : undefined;
    const keydown = (event: KeyboardEvent): void => {
      if (readOnlyOf(host) && (event.key === "Enter" || event.key === "Backspace" || event.key === "Delete")) {
        event.stopPropagation();
        event.preventDefault();
      }
      const editor = editorOf(event.target);
      if (editor === undefined || event.key !== "Enter" || event.isComposing || editor.value !== "") return;
      reportEvent(host, "bevelo-submit", [tokenValues((instance.api as PrimitiveTokenInputApi).tokens())]);
    };
    const press = (event: Event): void => {
      if (!readOnlyOf(host) || !(event.target instanceof Element)) return;
      if (event.target.closest("[data-part='option'], [data-part='input-token-remove']") === null) return;
      event.stopPropagation();
      event.preventDefault();
    };
    host.addEventListener("keydown", keydown, true);
    host.addEventListener("click", press, true);
    host.addEventListener("pointerdown", press, true);
    return () => {
      host.removeEventListener("keydown", keydown, true);
      host.removeEventListener("click", press, true);
      host.removeEventListener("pointerdown", press, true);
    };
  },
  compose: ({ part, instance, options, host }) => {
    const readOnly = options.readOnly === true;
    const renderToken = (host as unknown as { renderToken?: unknown } | undefined)?.renderToken;
    const content = (token: PrimitiveToken, index: number): StrictTreeChild[] =>
      typeof renderToken === "function"
        ? asChildren((renderToken as (token: PrimitiveToken, index: number) => unknown)(token, index))
        : [token.label];
    const tokens = (options.tokens ?? []) as readonly PrimitiveToken[];
    const chips = tokens.map((token, index) =>
      part(
        "input-token",
        [
          { tag: "span", key: "label", attrs: { "data-token-label": "" }, children: content(token, index) },
          part("input-token-remove", ["×"], { ...(readOnly ? { disabled: true as const } : {}) }, { index }),
        ],
        { key: token.id },
        { index },
      ),
    );
    const visible = (instance.api as { visibleOptions(): readonly string[] }).visibleOptions();
    const suggestions = visible.map((option, index) => part("option", [option], { key: option }, { index }));
    return [part("root", [part("chips", chips), part("input-editor", [], { ...(readOnly ? { readonly: true as const } : {}) }), part("listbox", suggestions)])];
  },
});

/** `bevelo-change` detail on the composed root: the next segments, why, and the tokens taken out. */
export interface TokenInputRootChangeDetail {
  readonly value: TokenSegments;
  readonly reason: TokenSegmentsChangeReason;
  readonly removed: readonly SegmentToken[];
}

/** Events `<bevelo-token-input-root>` dispatches. */
export interface TokenInputRootEventMap {
  "bevelo-change": CustomEvent<TokenInputRootChangeDetail>;
  /** Enter in the editor: the segments and the editor's text. */
  "bevelo-submit": CustomEvent<{ readonly value: TokenSegments }>;
}

/** The composed root's `api`. */
export interface TokenInputRootApi {
  getValue(): TokenSegments;
  getLabel(): string;
  insert(segment: SegmentToken | string, options?: TokenSegmentsInsertOptions): void;
  updateToken(id: string, patch: Partial<SegmentToken>): void;
  removeToken(id: string): void;
  undo(): void;
  clear(): void;
  focus(): void;
}

const emit = (host: HTMLElement, name: string, detail: unknown): void => {
  host.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
};

const contentNodes = (doc: Document, content: unknown): Node[] =>
  (Array.isArray(content) ? content : [content]).flatMap((entry): Node[] =>
    entry instanceof Node ? [entry] : entry === null || entry === undefined || entry === false ? [] : [doc.createTextNode(String(entry))],
  );

/**
 * The composed token input. Attributes: `label`, `disabled`, `read-only` and
 * `name` (form submission). Properties: `value` controls the segments,
 * `defaultValue` seeds them, `codec` writes the submitted text and
 * `renderToken(token, index)` returns a token's content (nodes or text).
 */
export class UiTokenInputRootElement extends elementBase() {
  static readonly tag = "bevelo-token-input-root";
  static readonly formAssociated = true;
  static get observedAttributes(): readonly string[] {
    return ["label", "disabled", "read-only"];
  }

  #value: TokenSegments | undefined;
  defaultValue: TokenSegments | undefined = undefined;
  codec: TokenSegmentCodec | undefined = undefined;
  #renderToken: ((token: SegmentToken, index: number) => unknown) | undefined;
  #store: TokenSegmentsStore | undefined;
  readonly #internals: ElementInternals | undefined;
  #cleanup: (() => void) | undefined;

  constructor() {
    super();
    this.#internals = typeof this.attachInternals === "function" ? this.attachInternals() : undefined;
  }

  /** The controlled segments; left undefined, the element keeps its own. */
  get value(): TokenSegments | undefined {
    return this.#value;
  }
  set value(next: TokenSegments | undefined) {
    this.#value = next;
    if (this.isConnected) this.#sync();
  }

  get renderToken(): ((token: SegmentToken, index: number) => unknown) | undefined {
    return this.#renderToken;
  }
  set renderToken(next: ((token: SegmentToken, index: number) => unknown) | undefined) {
    this.#renderToken = next;
    if (this.isConnected) this.#sync();
  }

  get api(): TokenInputRootApi {
    const store = this.#connected();
    return {
      getValue: store.value,
      getLabel: store.label,
      insert: store.insert,
      updateToken: store.updateToken,
      removeToken: store.removeToken,
      undo: store.undo,
      clear: store.clear,
      focus: () => this.#editor()?.focus(),
    };
  }

  #connected(): TokenSegmentsStore {
    if (this.#store === undefined) throw new Error("bevelo-token-input-root is not connected");
    return this.#store;
  }

  #flag(name: string): boolean {
    return this.hasAttribute(name) && this.getAttribute(name) !== "false";
  }

  #editor(): HTMLInputElement | null {
    return this.querySelector<HTMLInputElement>("input[data-part='input-editor']");
  }

  connectedCallback(): void {
    if (this.#store === undefined) {
      this.#store = createTokenSegments({
        defaultValue: this.defaultValue,
        editor: () => this.#editor(),
        read: () => ({
          value: this.#value,
          disabled: this.#flag("disabled"),
          readOnly: this.#flag("read-only"),
          onChange: (value, details) => emit(this, "bevelo-change", { value, ...details }),
        }),
      });
    }
    const store = this.#store;
    const unsubscribe = store.subscribe(() => this.#sync());
    const onKeydown = (event: KeyboardEvent): void => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement) || target.getAttribute("data-part") !== "input-editor") return;
      const action = store.key(event);
      if (action === undefined) return;
      event.preventDefault();
      if (action.type === "submit") emit(this, "bevelo-submit", { value: store.submitValue() });
    };
    const onClick = (event: MouseEvent): void => {
      const remove = (event.target as Element).closest?.("[data-part='input-token-remove']");
      const id = remove?.closest<HTMLElement>("[data-part='input-token']")?.dataset["tokenId"];
      if (remove === null || remove === undefined || id === undefined || !this.contains(remove)) return;
      store.removeToken(id);
      this.#editor()?.focus();
    };
    const onInput = (): void => this.#writeForm();
    this.addEventListener("keydown", onKeydown);
    this.addEventListener("click", onClick);
    this.addEventListener("input", onInput);
    this.#cleanup = () => {
      unsubscribe();
      this.removeEventListener("keydown", onKeydown);
      this.removeEventListener("click", onClick);
      this.removeEventListener("input", onInput);
    };
    this.#sync();
  }

  disconnectedCallback(): void {
    this.#cleanup?.();
    this.#cleanup = undefined;
  }

  attributeChangedCallback(): void {
    if (this.isConnected && this.#store !== undefined) this.#sync();
  }

  #segmentsHost(): HTMLElement {
    const given = this.querySelector<HTMLElement>("[data-part='segments']");
    if (given !== null) return given;
    const made = this.ownerDocument.createElement("span");
    made.setAttribute("data-part", "segments");
    this.prepend(made);
    return made;
  }

  #sync(): void {
    const store = this.#store;
    if (store === undefined) return;
    const doc = this.ownerDocument;
    const disabled = this.#flag("disabled");
    const readOnly = this.#flag("read-only");
    this.setAttribute("role", "group");
    this.setAttribute("data-slot", "token-input");
    const label = this.getAttribute("label");
    if (label) this.setAttribute("aria-label", label);
    else this.removeAttribute("aria-label");
    this.toggleAttribute("data-disabled", disabled);
    this.toggleAttribute("data-readonly", readOnly);
    if (disabled) this.setAttribute("aria-disabled", "true");
    else this.removeAttribute("aria-disabled");
    if (readOnly) this.setAttribute("aria-readonly", "true");
    else this.removeAttribute("aria-readonly");
    const editor = this.#editor();
    if (editor !== null) {
      editor.disabled = disabled;
      editor.readOnly = readOnly;
    }
    const nodes = store.value().map((segment, index) => {
      const span = doc.createElement("span");
      if (typeof segment === "string") {
        span.setAttribute("data-part", "input-text");
        span.textContent = segment;
        return span;
      }
      span.setAttribute("data-part", "input-token");
      span.setAttribute("data-token-type", segment.type);
      if (segment.id !== undefined) span.dataset["tokenId"] = segment.id;
      span.toggleAttribute("data-pending", segment.status === "pending");
      span.toggleAttribute("data-error", segment.status === "error");
      if (this.#renderToken !== undefined) {
        span.append(...contentNodes(doc, this.#renderToken(segment, index)));
      } else {
        const remove = doc.createElement("button");
        remove.type = "button";
        remove.setAttribute("data-part", "input-token-remove");
        remove.textContent = "×";
        span.append(segment.label, remove);
      }
      for (const remove of span.querySelectorAll<HTMLButtonElement>("[data-part='input-token-remove']")) {
        if (!remove.hasAttribute("aria-label")) remove.setAttribute("aria-label", `Remove ${segment.label}`);
        remove.disabled = disabled || readOnly;
      }
      return span;
    });
    this.#segmentsHost().replaceChildren(...nodes);
    this.#writeForm();
  }

  #writeForm(): void {
    const name = this.getAttribute("name");
    if (name === null || this.#store === undefined || this.#internals?.setFormValue === undefined) return;
    this.#internals.setFormValue(segmentsToText(this.#store.submitValue(), this.codec ?? ""));
  }

  addEventListener<Name extends keyof TokenInputRootEventMap>(
    type: Name,
    listener: (this: this, event: TokenInputRootEventMap[Name]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener<Name extends keyof HTMLElementEventMap>(
    type: Name,
    listener: (this: this, event: HTMLElementEventMap[Name]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: unknown, options?: boolean | AddEventListenerOptions): void {
    super.addEventListener(type, listener as EventListenerOrEventListenerObject, options);
  }
}

registerElement(UiTokenInputRootElement.tag, UiTokenInputRootElement as unknown as CustomElementConstructor);

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-token-input": InstanceType<typeof UiTokenInputElement>;
    "bevelo-token-input-root": UiTokenInputRootElement;
  }
}
