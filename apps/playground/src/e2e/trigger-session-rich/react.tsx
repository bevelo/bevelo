import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuEmpty,
  TriggerMenuItem,
  TriggerMenuList,
  TriggerMenuStatus,
} from "@bevelo/react/trigger-menu";
import type { TriggerDefinition } from "@bevelo/core";
import { diffText } from "@bevelo/core/trigger-session";
import type { TextOffsetRange, TriggerEditorChange, TriggerSessionEditor } from "@bevelo/core/trigger-session";
import { fixtureTriggers } from "../../../../../e2e/conformance/fixtures/trigger-menu";

function textOf(element: HTMLElement): string {
  return element.textContent ?? "";
}

function isText(node: Node): node is Text {
  return node.nodeType === 3;
}

function positionAt(root: HTMLElement, offset: number): { readonly node: Node; readonly offset: number } {
  const ownerDocument = root.ownerDocument;
  const walker = ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let remaining = offset;
  let last: Text | null = null;
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (!isText(node)) continue;
    if (remaining <= node.data.length) return { node, offset: remaining };
    remaining -= node.data.length;
    last = node;
  }
  if (last !== null) return { node: last, offset: last.data.length };
  return { node: root, offset: 0 };
}

function selectionOffset(element: HTMLElement): number | null {
  if (element.ownerDocument.activeElement !== element) return null;
  const selection = element.ownerDocument.getSelection();
  if (selection === null || selection.rangeCount === 0 || !selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!element.contains(range.startContainer)) return null;
  const before = range.cloneRange();
  before.selectNodeContents(element);
  before.setEnd(range.startContainer, range.startOffset);
  return before.toString().length;
}

function setSelectionOffsets(element: HTMLElement, start: number, end: number): void {
  const selection = element.ownerDocument.getSelection();
  if (selection === null) return;
  const first = positionAt(element, start);
  const last = positionAt(element, end);
  const range = element.ownerDocument.createRange();
  range.setStart(first.node, first.offset);
  range.setEnd(last.node, last.offset);
  selection.removeAllRanges();
  selection.addRange(range);
}

/**
 * The host editor for one plaintext inline block. It is deliberately local to
 * this pilot: verdeln-style rich editors own their document model, while this
 * proves the operations Bevelo's trigger session needs from such an editor.
 */
function createInlineEditorAdapter(
  element: HTMLElement,
  onReplacement: () => void,
): TriggerSessionEditor {
  const listeners = new Set<(change: TriggerEditorChange) => void>();
  let previous = textOf(element);
  let composing = false;
  let programmatic = false;
  let lastSelection = "";

  const emit = (change: TriggerEditorChange): void => {
    for (const listener of Array.from(listeners)) listener(change);
  };

  const caret = (): number | null => selectionOffset(element);

  function noteSelection(): void {
    const at = caret();
    const key = at === null ? "none" : String(at);
    if (key === lastSelection) return;
    lastSelection = key;
    emit({ type: "selection" });
  }

  function readInput(event: Event, user: boolean): void {
    if (event instanceof InputEvent && event.isComposing !== true) composing = false;
    if (composing) return;
    const value = textOf(element);
    const { range, inserted } = diffText(previous, value);
    previous = value;
    emit({ type: "input", range, inserted, user });
    noteSelection();
  }

  function onInput(event: Event): void {
    readInput(event, !programmatic && event.isTrusted);
  }

  function onCompositionStart(): void {
    composing = true;
    previous = textOf(element);
  }

  function onCompositionEnd(): void {
    composing = false;
    const value = textOf(element);
    const { range, inserted } = diffText(previous, value);
    previous = value;
    if (range.start !== range.end || inserted !== "") {
      emit({ type: "input", range, inserted, user: true });
    }
  }

  function onBlur(): void {
    composing = false;
    lastSelection = "";
    emit({ type: "selection" });
  }

  function attach(): void {
    element.addEventListener("input", onInput);
    element.addEventListener("compositionstart", onCompositionStart);
    element.addEventListener("compositionend", onCompositionEnd);
    element.addEventListener("blur", onBlur);
    element.ownerDocument.addEventListener("selectionchange", noteSelection);
  }

  function detach(): void {
    element.removeEventListener("input", onInput);
    element.removeEventListener("compositionstart", onCompositionStart);
    element.removeEventListener("compositionend", onCompositionEnd);
    element.removeEventListener("blur", onBlur);
    element.ownerDocument.removeEventListener("selectionchange", noteSelection);
  }

  return {
    element,
    textBefore(length) {
      const at = caret();
      if (at === null) return null;
      const offset = Math.max(0, at - length);
      return { text: textOf(element).slice(offset, at), offset };
    },
    caret,
    rectAt(offset) {
      const position = positionAt(element, offset);
      const range = element.ownerDocument.createRange();
      range.setStart(position.node, position.offset);
      range.collapse(true);
      const rect = range.getClientRects()[0] ?? range.getBoundingClientRect();
      return rect === undefined ? null : { x: rect.x, y: rect.y, height: rect.height };
    },
    replace(range: TextOffsetRange, replacement: string) {
      programmatic = true;
      try {
        if (element.ownerDocument.activeElement !== element) element.focus({ preventScroll: true });
        setSelectionOffsets(element, range.start, range.end);
        let inserted = false;
        try {
          inserted =
            replacement === "" && range.start !== range.end
              ? element.ownerDocument.execCommand("delete", false)
              : element.ownerDocument.execCommand("insertText", false, replacement);
        } catch {
          inserted = false;
        }
        if (!inserted) {
          const before = textOf(element);
          element.textContent = before.slice(0, range.start) + replacement + before.slice(range.end);
          setSelectionOffsets(element, range.start + replacement.length, range.start + replacement.length);
          element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: replacement }));
        }
      } finally {
        programmatic = false;
      }
      previous = textOf(element);
      noteSelection();
      onReplacement();
    },
    subscribe(listener) {
      if (listeners.size === 0) attach();
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) detach();
      };
    },
    composing: () => composing,
    submit: () => {},
    focus: () => element.focus(),
  };
}

function inlineText(element: HTMLElement | null): string {
  return element === null ? "" : textOf(element);
}

function Fixture(): React.ReactElement {
  const [element, setElement] = React.useState<HTMLElement | null>(null);
  const [replacements, setReplacements] = React.useState(0);
  const [action, setAction] = React.useState("");
  const [open, setOpen] = React.useState("");
  const [blocks, setBlocks] = React.useState<readonly string[]>([]);
  const [commits, setCommits] = React.useState(0);
  const [, forceText] = React.useState(0);

  const editor = React.useMemo(() => {
    if (element === null) return undefined;
    return createInlineEditorAdapter(element, () => setReplacements((count) => count + 1));
  }, [element]);

  React.useEffect(() => {
    if (element === null) return;
    const update = (): void => forceText((count) => count + 1);
    element.addEventListener("input", update);
    element.ownerDocument.addEventListener("selectionchange", update);
    return () => {
      element.removeEventListener("input", update);
      element.ownerDocument.removeEventListener("selectionchange", update);
    };
  }, [element]);

  const triggers = React.useMemo<readonly TriggerDefinition[]>(() => {
    const base = fixtureTriggers();
    const mention = base.find((trigger) => trigger.char === "@");
    const channel = base.find((trigger) => trigger.char === "#");
    return [
      {
        char: "/",
        boundary: "start",
        type: "command",
        items: [
          { value: "heading", label: "Heading 1" },
          { value: "todo", label: "To-do" },
        ],
      },
      ...(mention === undefined ? [] : [mention]),
      ...(channel === undefined ? [] : [channel]),
    ];
  }, []);

  return (
    <div className="fixture e2e-trigger-rich-fixture">
      <button>Before</button>
      <TriggerMenu
        editor={editor}
        triggers={triggers}
        onOpenChange={(next, details) => setOpen(`${String(next)}:${details.reason}`)}
        onSelect={(value, details) => {
          setAction(`select:${value}`);
          if (value === "heading" || value === "todo") {
            details.insert("");
            const inserted = value;
            window.setTimeout(() => {
              setBlocks((current) => [...current, inserted]);
              setCommits((count) => count + 1);
            }, 60);
          }
        }}
      >
        <div
          ref={setElement}
          className="e2e-rich-inline-editor"
          contentEditable="plaintext-only"
          role="textbox"
          aria-label="Message"
          aria-multiline="false"
          suppressContentEditableWarning
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.isDefaultPrevented()) event.preventDefault();
          }}
        />
        <TriggerMenuContent className="e2e-trigger-popup e2e-rich-trigger-popup">
          <TriggerMenuStatus className="e2e-trigger-status">
            {(state) => (state.loading ? "Loading…" : null)}
          </TriggerMenuStatus>
          <TriggerMenuEmpty className="e2e-trigger-empty">
            {(state) => (state.empty ? "No matches" : null)}
          </TriggerMenuEmpty>
          <TriggerMenuList>
            {(state) =>
              state.items.map((item) => (
                <TriggerMenuItem key={item.value} value={item.value} disabled={item.disabled} className="e2e-trigger-item">
                  {item.label}
                </TriggerMenuItem>
              ))
            }
          </TriggerMenuList>
        </TriggerMenuContent>
      </TriggerMenu>
      <button>After</button>
      <section aria-label="Inserted blocks" className="e2e-inserted-blocks">
        {blocks.map((block, index) => (
          <div key={`${block}-${index}`} data-block={block}>
            {block === "heading" ? "Heading block" : "To-do block"}
          </div>
        ))}
      </section>
      <output role="status" aria-label="Last action">{action}</output>
      <output role="status" aria-label="Open">{open}</output>
      <output role="status" aria-label="Editor text">{inlineText(element)}</output>
      <output role="status" aria-label="Replacements">{replacements}</output>
      <output role="status" aria-label="Commits">{commits}</output>
    </div>
  );
}

function mount(root: HTMLElement): void {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>,
  );
}

export { Fixture, mount };
