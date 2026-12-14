// One polite live region and one instructions node per document, shared by every
// coordinator in it and removed when the last one releases.

import { keyboardInstructions } from "../pure/a11y";

/** The `id` of the instructions node handles point `aria-describedby` at. */
export const INSTRUCTIONS_ID = "bevelo-dnd-instructions";

const HIDDEN =
  "position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0";

interface Shared {
  readonly region: HTMLElement;
  readonly instructions: HTMLElement;
  users: number;
}

const shared = /* @__PURE__ */ new WeakMap<Document, Shared>();

function hiddenNode(doc: Document): HTMLElement {
  const node = doc.createElement("div");
  node.setAttribute("style", HIDDEN);
  doc.body.append(node);
  return node;
}

/** What a coordinator holds: `say` writes one message; `release` drops its share. */
export interface LiveRegion {
  say(message: string): void;
  release(): void;
}

/** Joins the document's region, creating it with the first user. */
export function joinLiveRegion(doc: Document): LiveRegion {
  let entry = shared.get(doc);
  if (entry === undefined) {
    const region = hiddenNode(doc);
    region.setAttribute("aria-live", "polite");
    region.setAttribute("aria-atomic", "true");
    region.setAttribute("data-dnd-live", "");
    const instructions = hiddenNode(doc);
    instructions.id = INSTRUCTIONS_ID;
    instructions.textContent = keyboardInstructions;
    entry = { region, instructions, users: 0 };
    shared.set(doc, entry);
  }
  entry.users += 1;
  const current = entry;
  let live = true;
  return {
    say(message) {
      // A region ignores a write that equals its text; a zero-width space makes a repeat a change.
      current.region.textContent = current.region.textContent === message ? message + "​" : message;
    },
    release() {
      if (!live) return;
      live = false;
      current.users -= 1;
      if (current.users > 0) return;
      current.region.remove();
      current.instructions.remove();
      shared.delete(doc);
    },
  };
}
