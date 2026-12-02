// <bevelo-inline-command> — a command list the host writes in light DOM: a
// search field, rows, groups and pages, filtered and highlighted in place. It
// is the web form of the other adapters' inline `<Command>`: no dialog, no
// primitive instance.
//
// The host writes the markup; the element reads it and writes state back:
//
//   <bevelo-inline-command label="Commands">
//     <input data-part="input">
//     <div data-part="status"></div>
//     <div data-part="empty">No results</div>
//     <div data-part="list">
//       <div data-command-page>                          the root page
//         <div data-part="group">
//           <div data-part="option" data-value="theme" data-page="theme">Change theme…</div>
//         </div>
//       </div>
//       <div data-command-page="theme"> ...rows... </div>
//     </div>
//   </bevelo-inline-command>
//
// A row's value is `data-value`, else its label; its label is `data-label`,
// else its text without aria-hidden parts; `data-keywords` (comma-separated)
// and `data-disabled` refine it; `data-page` pushes a page when it runs.
// core's command-logic decides the filter, the highlight and the keys.
//
// Events: `bevelo-run` ({ value, waitUntil }), `bevelo-highlight`
// ({ value, index }), `bevelo-input` ({ query }), `bevelo-pages-change`
// ({ pages, page }). Passing a promise to `waitUntil` marks the row
// `data-pending` until it settles, and `data-error` when it rejects.
//
// @stable — follows semver.

import {
  commandEntryMatches,
  commandHighlighted,
  commandKeyAction,
  commandRunnable,
  commandTextSegments,
  resolveCommandFilter,
} from "@bevelo/core";
import type { CommandEntry, CommandFilterMode } from "@bevelo/core";
import { elementBase, registerElement } from "../runtime/index";

/** What `bevelo-run` carries. */
export interface InlineCommandRunDetail {
  readonly value: string;
  /** Marks the row pending until the promise settles. */
  readonly waitUntil: (work: Promise<unknown>) => void;
}

/** The element's events. */
export interface InlineCommandEventMap {
  "bevelo-run": CustomEvent<InlineCommandRunDetail>;
  "bevelo-highlight": CustomEvent<{ readonly value: string | undefined; readonly index: number }>;
  "bevelo-input": CustomEvent<{ readonly query: string }>;
  "bevelo-pages-change": CustomEvent<{ readonly pages: readonly string[]; readonly page: string | undefined }>;
}

/** The element's `api`: the same methods the other adapters' `Command` controller carries for the inline list. */
export interface InlineCommandApi {
  query(): string;
  setQuery(query: string): void;
  activeId(): string | undefined;
  /** Runs a row by value, the highlighted row when none is given. False when there is nothing to run. */
  run(id?: string): boolean;
  count(): number;
  push(page: string): void;
  pop(): void;
  /** Highlights a row by value; `null` clears the request. */
  setValue(value: string | null): void;
  focus(): void;
}

interface Row extends CommandEntry {
  readonly element: HTMLElement;
  readonly page: string | undefined;
}

function visibleText(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? "";
  if (node instanceof Element && node.getAttribute("aria-hidden") === "true") return "";
  let text = "";
  for (const child of node.childNodes) text += visibleText(child);
  return text;
}

/** Fires an event that bubbles out of the element. */
function emit(host: HTMLElement, name: string, detail: unknown): void {
  host.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
}

export class UiInlineCommandElement extends elementBase() {
  static readonly tag = "bevelo-inline-command";
  static get observedAttributes(): readonly string[] {
    return ["label", "status", "highlight-matches"];
  }

  #query = "";
  #requested: string | undefined;
  #pages: readonly string[] = [];
  #filter: CommandFilterMode | undefined;
  #observer: MutationObserver | undefined;
  #syncing = false;
  /** Each row's text, read the first time the element sees the row. */
  readonly #labels = new WeakMap<HTMLElement, string>();

  /** How rows are matched: a predicate, `"contains"`, `"startsWith"`, or `false` to keep every row. */
  get filter(): CommandFilterMode | undefined {
    return this.#filter;
  }
  set filter(value: CommandFilterMode | undefined) {
    this.#filter = value;
    this.sync();
  }

  /** The page stack; the last entry is the page on screen. */
  get pages(): readonly string[] {
    return this.#pages;
  }
  set pages(value: readonly string[]) {
    this.#pages = [...value];
    this.sync();
  }

  /** The loading status (`"loading"`, `"idle"`, ...), mirrored as `data-status` on the status and empty parts. */
  get status(): string {
    return this.getAttribute("status") ?? "idle";
  }
  set status(value: string) {
    this.setAttribute("status", value);
  }

  get api(): InlineCommandApi {
    return {
      query: () => this.#query,
      setQuery: (query) => this.#setQuery(query),
      activeId: () => this.#highlighted(),
      run: (id) => this.#run(id),
      count: () => this.#runnable().length,
      push: (page) => this.#setPages([...this.#pages, page]),
      pop: () => this.#setPages(this.#pages.slice(0, -1)),
      setValue: (value) => this.#highlight(value ?? undefined),
      focus: () => this.querySelector<HTMLInputElement>("[data-part='input']")?.focus(),
    };
  }

  connectedCallback(): void {
    this.setAttribute("role", "region");
    if (!this.hasAttribute("aria-label")) this.setAttribute("aria-label", this.getAttribute("label") ?? "Command");
    this.setAttribute("data-slot", "command");
    this.addEventListener("input", this.#onInput);
    this.addEventListener("keydown", this.#onKeydown);
    this.addEventListener("click", this.#onClick);
    this.addEventListener("pointermove", this.#onPointerMove);
    this.#observer = new MutationObserver(() => {
      if (!this.#syncing) this.sync();
    });
    this.#observer.observe(this, { childList: true, subtree: true });
    this.sync();
  }

  disconnectedCallback(): void {
    this.removeEventListener("input", this.#onInput);
    this.removeEventListener("keydown", this.#onKeydown);
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("pointermove", this.#onPointerMove);
    this.#observer?.disconnect();
  }

  attributeChangedCallback(name: string): void {
    if (name === "label") this.setAttribute("aria-label", this.getAttribute("label") ?? "Command");
    if (this.isConnected) this.sync();
  }

  #page(): string | undefined {
    return this.#pages[this.#pages.length - 1];
  }

  /** The rows on the current page, in document order. */
  #rows(): Row[] {
    const page = this.#page() ?? "";
    const rows: Row[] = [];
    for (const element of this.querySelectorAll<HTMLElement>("[data-part='option']")) {
      const holder = element.closest<HTMLElement>("[data-command-page]");
      if (holder !== null && (holder.getAttribute("data-command-page") ?? "") !== page) continue;
      let text = this.#labels.get(element);
      if (text === undefined) {
        text = visibleText(element).trim();
        this.#labels.set(element, text);
      }
      const label = element.dataset["label"] ?? text;
      const keywords = element.dataset["keywords"]?.split(",").map((keyword) => keyword.trim());
      rows.push({
        element,
        value: element.dataset["value"] ?? label,
        label,
        keywords,
        disabled: element.hasAttribute("data-disabled") || element.getAttribute("aria-disabled") === "true",
        page: element.dataset["page"],
      });
    }
    return rows;
  }

  #runnable(): Row[] {
    return commandRunnable(this.#rows(), this.#query, resolveCommandFilter(this.#filter));
  }

  #highlighted(): string | undefined {
    return commandHighlighted(this.#runnable(), this.#requested);
  }

  /** Writes the query, the pages, the filter and the highlight onto the host's markup. */
  sync(): void {
    if (!this.isConnected) return;
    this.#syncing = true;
    const filter = resolveCommandFilter(this.#filter);
    const page = this.#page() ?? "";
    for (const holder of this.querySelectorAll<HTMLElement>("[data-command-page]")) {
      holder.hidden = (holder.getAttribute("data-command-page") ?? "") !== page;
    }
    const rows = this.#rows();
    const runnable = commandRunnable(rows, this.#query, filter);
    const highlighted = commandHighlighted(runnable, this.#requested);
    const marks = this.hasAttribute("highlight-matches");
    // Rows on a page off screen keep no highlight from when they were on it.
    for (const element of this.querySelectorAll<HTMLElement>("[data-highlighted]")) {
      element.removeAttribute("data-highlighted");
      element.removeAttribute("data-active");
      element.setAttribute("aria-selected", "false");
    }
    for (const row of rows) {
      const element = row.element;
      element.setAttribute("role", "option");
      element.tabIndex = -1;
      element.hidden = !commandEntryMatches(row, this.#query, filter);
      const active = row.value === highlighted;
      element.setAttribute("aria-selected", active ? "true" : "false");
      element.toggleAttribute("data-highlighted", active);
      element.toggleAttribute("data-active", active);
      if (row.disabled) element.setAttribute("aria-disabled", "true");
      if (marks) {
        const label = element.querySelector<HTMLElement>("[data-part='option-label']");
        if (label !== null) {
          label.replaceChildren(
            ...commandTextSegments(row.label, this.#query).map((segment) => {
              if (!segment.match) return document.createTextNode(segment.text);
              const mark = document.createElement("mark");
              mark.setAttribute("data-match", "");
              mark.textContent = segment.text;
              return mark;
            }),
          );
        }
      }
    }
    for (const group of this.querySelectorAll<HTMLElement>("[data-part='group']")) {
      group.setAttribute("role", "group");
      group.hidden =
        this.#query !== "" &&
        !rows.some((row) => group.contains(row.element) && commandEntryMatches(row, this.#query, filter));
    }
    const empty = !rows.some((row) => commandEntryMatches(row, this.#query, filter));
    const status = this.status;
    for (const part of this.querySelectorAll<HTMLElement>("[data-part='empty'], [data-part='status']")) {
      part.dataset["status"] = status;
      part.dataset["count"] = String(runnable.length);
      part.toggleAttribute("data-loading", status === "loading");
      part.toggleAttribute("data-empty", empty);
      if (part.dataset["part"] === "status") {
        part.setAttribute("role", "status");
        part.setAttribute("aria-live", "polite");
      } else {
        part.hidden = !empty;
      }
    }
    const field = this.querySelector<HTMLInputElement>("[data-part='input']");
    if (field !== null) {
      field.setAttribute("role", "combobox");
      field.setAttribute("aria-expanded", "true");
      if (field.value !== this.#query) field.value = this.#query;
    }
    this.#observer?.takeRecords();
    this.#syncing = false;
  }

  #setQuery(query: string): void {
    this.#query = query;
    emit(this, "bevelo-input", { query });
    this.sync();
  }

  #highlight(value: string | undefined): void {
    this.#requested = value;
    const index = value === undefined ? -1 : this.#runnable().findIndex((row) => row.value === value);
    emit(this, "bevelo-highlight", { value, index });
    this.sync();
  }

  #setPages(next: readonly string[]): void {
    this.#pages = [...next];
    emit(this, "bevelo-pages-change", { pages: [...next], page: next[next.length - 1] });
    this.sync();
  }

  #choose(row: Row): void {
    if (row.disabled === true) return;
    if (row.page !== undefined) this.#setPages([...this.#pages, row.page]);
    const element = row.element;
    emit(this, "bevelo-run", {
      value: row.value,
      waitUntil: (work: Promise<unknown>) => {
        element.setAttribute("data-pending", "");
        element.removeAttribute("data-error");
        work.then(
          () => element.removeAttribute("data-pending"),
          () => {
            element.removeAttribute("data-pending");
            element.setAttribute("data-error", "");
          },
        );
      },
    } satisfies InlineCommandRunDetail);
  }

  #run(id?: string): boolean {
    const target = id ?? this.#highlighted();
    if (target === undefined) return false;
    const row = this.#rows().find((candidate) => candidate.value === target);
    if (row === undefined) emit(this, "bevelo-run", { value: target, waitUntil: () => {} });
    else this.#choose(row);
    return true;
  }

  readonly #onInput = (event: Event): void => {
    const field = event.target;
    if (field instanceof HTMLInputElement && field.dataset["part"] === "input") this.#setQuery(field.value);
  };

  readonly #onKeydown = (event: KeyboardEvent): void => {
    const action = commandKeyAction(this.#runnable(), this.#highlighted(), event.key);
    if (action === undefined) return;
    event.preventDefault();
    if (action.kind === "highlight") this.#highlight(action.entry.value);
    else this.#choose(action.entry);
  };

  readonly #onClick = (event: Event): void => {
    const element = (event.target as Element | null)?.closest<HTMLElement>("[data-part='option']");
    if (element === null || element === undefined) return;
    const row = this.#rows().find((candidate) => candidate.element === element);
    if (row !== undefined) this.#choose(row);
  };

  readonly #onPointerMove = (event: Event): void => {
    const element = (event.target as Element | null)?.closest<HTMLElement>("[data-part='option']");
    if (element === null || element === undefined) return;
    const row = this.#rows().find((candidate) => candidate.element === element);
    if (row !== undefined && row.disabled !== true && row.value !== this.#highlighted()) this.#highlight(row.value);
  };
}

registerElement(UiInlineCommandElement.tag, UiInlineCommandElement as unknown as CustomElementConstructor);

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-inline-command": UiInlineCommandElement;
  }
}
