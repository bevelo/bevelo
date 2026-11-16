import { describe, expect, it } from "vite-plus/test";
import { tabbableKeys } from "../../src/foundation/focus/candidates";
import { bindFocusWithin, readFocusCandidates } from "../../src/foundation/focus/dom";

function mount(html: string): HTMLElement {
  document.body.innerHTML = html;
  const root = document.getElementById("root");
  if (root === null) {
    throw new Error("the fixture has no root");
  }
  return root;
}

describe("readFocusCandidates", () => {
  it("reads the tab index, disabled, inert and radio facts a focus order needs", () => {
    const root = mount(`<div id="root">
      <button id="go">go</button>
      <div id="plain"></div>
      <span id="later" tabindex="2"></span>
      <span id="script" tabindex="-1"></span>
      <button id="off" disabled>off</button>
      <div id="inert" inert><button id="buried">y</button></div>
      <input id="text" type="text">
      <input id="untyped">
      <input id="secret" type="hidden">
      <input id="first" type="radio" name="size" checked>
      <input id="second" type="radio" name="size">
      <input id="lonely" type="radio">
      <input id="blank" type="radio" name="">
      <span id="weird" tabindex="not a number"></span>
      <a id="link" href="#">link</a>
      <div id="editable" contenteditable="true"></div>
    </div>`);
    const candidates = new Map(readFocusCandidates(root).map((candidate) => [candidate.key, candidate]));

    expect(candidates.get("go")).toEqual({ key: "go", tabIndex: 0 });
    expect(candidates.get("plain")).toBeUndefined();
    expect(candidates.get("secret")).toBeUndefined();
    expect(candidates.get("later")).toEqual({ key: "later", tabIndex: 2 });
    expect(candidates.get("script")).toEqual({ key: "script", tabIndex: -1 });
    expect(candidates.get("off")).toEqual({ key: "off", tabIndex: 0, disabled: true });
    expect(candidates.get("buried")).toEqual({ key: "buried", tabIndex: 0, inert: true });
    expect(candidates.get("first")).toEqual({
      key: "first",
      tabIndex: 0,
      radioGroup: "size",
      checked: true,
    });
    expect(candidates.get("second")).toEqual({ key: "second", tabIndex: 0, radioGroup: "size" });
    // A radio with no name is a group of one, which the browser never makes a
    // "one stop per group" case: it is just a stop.
    expect(candidates.get("lonely")).toEqual({ key: "lonely", tabIndex: 0 });
    expect(candidates.get("blank")).toEqual({ key: "blank", tabIndex: 0 });
    // An author wrote a tabindex to make the part focusable; a value that is not
    // a number cannot make it less focusable than no attribute at all.
    expect(candidates.get("weird")).toEqual({ key: "weird", tabIndex: 0 });
    expect(candidates.get("untyped")).toEqual({ key: "untyped", tabIndex: 0 });
    expect(candidates.get("link")).toEqual({ key: "link", tabIndex: 0 });
    // A contenteditable part has no tabindex attribute and is still a stop.
    expect(candidates.get("editable")).toEqual({ key: "editable", tabIndex: 0 });
  });

  it("orders the stops the way a browser would", () => {
    const root = mount(`<div id="root">
      <button id="go">go</button>
      <span id="later" tabindex="2"></span>
      <button id="off" disabled>off</button>
      <input id="first" type="radio" name="size" checked>
      <input id="second" type="radio" name="size">
    </div>`);
    expect(tabbableKeys(readFocusCandidates(root))).toEqual(["later", "go", "first"]);
  });

  it("marks what it cannot see through as hidden, and takes a visibility answer", () => {
    const root = mount(`<div id="root">
      <button id="shown">shown</button>
      <div id="gone" style="display:none"><button id="inside">inside</button></div>
      <button id="marked" data-hidden>marked</button>
    </div>`);
    const guessed = new Map(readFocusCandidates(root).map((candidate) => [candidate.key, candidate]));
    expect(guessed.get("shown")).toEqual({ key: "shown", tabIndex: 0 });
    expect(guessed.get("gone")).toBeUndefined();
    // A child's own computed display is not its ancestor's, so the default read
    // cannot see through a hidden wrapper: that is what the option is for.
    expect(guessed.get("inside")).toEqual({ key: "inside", tabIndex: 0 });

    const told = readFocusCandidates(root, {
      visible: (element) => !element.hasAttribute("data-hidden"),
    });
    expect(told.map((candidate) => candidate.key)).toEqual(["shown", "inside", "marked"]);
    expect(told.find((candidate) => candidate.key === "marked")?.hidden).toBe(true);
  });

  it("takes the browser's own visibility answer where the document has one", () => {
    const root = mount(`<div id="root"><button id="a">a</button><button id="b">b</button></div>`);
    const a = document.getElementById("a");
    const b = document.getElementById("b");
    if (a === null || b === null) {
      throw new Error("the fixture is incomplete");
    }
    Object.defineProperty(a, "checkVisibility", { value: () => false });
    Object.defineProperty(b, "checkVisibility", { value: () => true });
    const candidates = new Map(readFocusCandidates(root).map((candidate) => [candidate.key, candidate]));
    expect(candidates.get("a")?.hidden).toBe(true);
    expect(candidates.get("b")?.hidden).toBeUndefined();
  });

  it("takes a key per element, and falls back to the element's index", () => {
    const root = mount(`<div id="root"><button>A</button><button>B</button></div>`);
    expect(readFocusCandidates(root).map((candidate) => candidate.key)).toEqual(["0", "1"]);
    expect(
      readFocusCandidates(root, { key: (element) => element.textContent ?? "" }).map(
        (candidate) => candidate.key,
      ),
    ).toEqual(["A", "B"]);
  });

  it("answers nothing for a subtree with no focusable part", () => {
    const root = mount(`<div id="root"><p>text</p></div>`);
    expect(readFocusCandidates(root)).toEqual([]);
  });
});

describe("bindFocusWithin", () => {
  const fixture = (): { root: HTMLElement; a: HTMLElement; b: HTMLElement; out: HTMLElement } => {
    const root = mount(`<div id="root"><button id="a">a</button><button id="b">b</button></div>
      <button id="out">out</button>`);
    const a = document.getElementById("a");
    const b = document.getElementById("b");
    const out = document.getElementById("out");
    if (a === null || b === null || out === null) {
      throw new Error("the fixture is incomplete");
    }
    return { root, a, b, out };
  };

  it("announces the region once when focus enters it", () => {
    const { root, a, b } = fixture();
    const messages: string[] = [];
    const stop = bindFocusWithin(root, {
      label: () => "Details",
      role: () => "dialog",
      announce: (message) => messages.push(message),
    });
    a.focus();
    expect(messages).toEqual(["dialog, Details"]);
    b.focus();
    expect(messages).toEqual(["dialog, Details"]);
    stop();
  });

  it("announces a region with no role by its name alone", () => {
    const { root, a } = fixture();
    const messages: string[] = [];
    const stop = bindFocusWithin(root, { label: () => "Shipping", announce: (m) => messages.push(m) });
    a.focus();
    expect(messages).toEqual(["Shipping"]);
    stop();
  });

  it("stays silent for a region with no name", () => {
    const { root, a } = fixture();
    const messages: string[] = [];
    const stop = bindFocusWithin(root, { label: () => undefined, announce: (m) => messages.push(m) });
    a.focus();
    expect(messages).toEqual([]);
    stop();
  });

  it("announces again after focus leaves and comes back", async () => {
    const { root, a, out } = fixture();
    const messages: string[] = [];
    const stop = bindFocusWithin(root, { label: () => "Details", announce: (m) => messages.push(m) });
    a.focus();
    out.focus();
    a.focus();
    expect(messages).toEqual(["Details", "Details"]);

    // Focus dropped to the page with nothing taking it: the leave is resolved
    // on a microtask, and the next entry is a real one.
    a.blur();
    await Promise.resolve();
    a.focus();
    expect(messages).toEqual(["Details", "Details", "Details"]);
    stop();
  });

  it("resolves a focusout with no related target from the document", async () => {
    const { root, a } = fixture();
    const messages: string[] = [];
    const stop = bindFocusWithin(root, { label: () => "Details", announce: (m) => messages.push(m) });
    a.focus();
    expect(messages).toEqual(["Details"]);

    // A synthetic focusout reports no related target while focus is still
    // inside: the document says so on the microtask, and nothing is announced.
    a.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
    await Promise.resolve();
    a.blur();
    a.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
    await Promise.resolve();
    a.focus();
    expect(messages).toEqual(["Details", "Details"]);
    stop();
  });

  it("stops listening when its cleanup runs", () => {
    const { root, a } = fixture();
    const messages: string[] = [];
    const stop = bindFocusWithin(root, { label: () => "Details", announce: (m) => messages.push(m) });
    stop();
    a.focus();
    expect(messages).toEqual([]);
  });
});
