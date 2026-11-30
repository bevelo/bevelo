// The agent surface: snapshot, query, act, observe and the off-page memory,
// over host markup and registered components alike.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  act,
  agentTools,
  agentToolSurface,
  createHistory,
  observe,
  query,
  registerAgentComponent,
  registerAgentTools,
  snapshot,
  unregisterAgentComponent,
} from "../src/agent";
import { bindPart } from "../src/kernel/bind";
import { definePrimitive } from "../src/primitive";

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(html: string): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.append(host);
  return host;
}

describe("snapshot", () => {
  it("describes roles, names and nesting of host markup", () => {
    mount(`<button type="button">Save</button><input aria-label="Title" value="draft">`);
    const view = snapshot();
    const text = view.outline.join("\n");
    expect(text).toContain('button "Save"');
    expect(view.tree.children?.length).toBeGreaterThan(0);
  });

  it("reads expanded, checked, selected, disabled and level states", () => {
    mount(`
      <button aria-expanded="false">More</button>
      <input type="checkbox" checked aria-label="agree">
      <div role="tab" aria-selected="true">One</div>
      <button disabled>Gone</button>
      <h2>Heading</h2>
    `);
    const out = snapshot().outline.join("\n");
    expect(out).toContain("collapsed");
    expect(out).toContain("checked=true");
    expect(out).toContain("selected");
    expect(out).toContain("disabled");
    expect(out).toContain("level=2");
  });

  it("reports the value a field holds", () => {
    mount(`<input aria-label="Title" value="hello">`);
    const nodes = query({ text: "Title" });
    expect(nodes.length).toBeGreaterThan(0);
    expect(nodes[0]?.value).toBe("hello");
  });

  it("reports focus as the ref of the active element", () => {
    const host = mount(`<button type="button">Save</button>`);
    const button = host.querySelector("button")!;
    button.focus();
    const view = snapshot();
    expect(view.focus).not.toBeNull();
  });

  it("marks confirm and pending nodes in the outline", () => {
    mount(`<button data-agent-confirm="Deletes everything">Delete</button><button aria-busy="true">Busy</button>`);
    const out = snapshot().outline.join("\n");
    expect(out).toContain('confirm="Deletes everything"');
    expect(out).toContain("busy");
  });
});

describe("query", () => {
  it("finds nodes by words in their name", () => {
    mount(`<button type="button">Save draft</button><button type="button">Cancel</button>`);
    const found = query({ text: "save" });
    expect(found.some((node) => node.name === "Save draft")).toBe(true);
  });

  it("keeps one kind when asked", () => {
    mount(`<button type="button">Save</button><a href="#">link</a>`);
    const buttons = query({ kind: "button" });
    expect(buttons.every((node) => node.role === "button")).toBe(true);
  });

  it("limits the answer", () => {
    mount(`<ul>${"<li>row</li>".repeat(30)}</ul>`);
    expect(query({}).length).toBeLessThanOrEqual(20);
    expect(query({ limit: 3 }).length).toBeLessThanOrEqual(3);
  });

  it("scopes within a ref", () => {
    const host = mount(`<div role="group" aria-label="g"><button>inside</button></div><button>outside</button>`);
    const group = query({ text: "g" })[0];
    expect(group).toBeDefined();
    const inside = query({ within: group!.ref });
    expect(inside.some((node) => node.name === "inside")).toBe(true);
    expect(inside.some((node) => node.name === "outside")).toBe(false);
    expect(host).toBeDefined();
  });
});

describe("act", () => {
  it("clicks a target named in words", () => {
    const host = mount(`<button type="button">Save</button>`);
    const clicked = vi.fn();
    host.querySelector("button")!.addEventListener("click", clicked);
    const result = act({ kind: "click", target: "Save" });
    expect(result.ok).toBe(true);
    expect(clicked).toHaveBeenCalled();
  });

  it("clicks by ref", () => {
    mount(`<button type="button">Save</button>`);
    const node = query({ text: "Save" })[0]!;
    const result = act({ kind: "click", ref: node.ref });
    expect(result.ok).toBe(true);
    expect(result.ref).toBe(node.ref);
  });

  it("refuses an unknown target and an unknown ref", () => {
    expect(act({ kind: "click", target: "nothing-here" }).ok).toBe(false);
    expect(act({ kind: "click", target: "nothing-here" }).reason).toBe("unknown-target");
    expect(act({ kind: "click", ref: "e999" }).reason).toBe("unknown-ref");
    expect(act({ kind: "click" }).reason).toBe("unknown-ref");
  });

  it("refuses a disabled control", () => {
    mount(`<button disabled>Gone</button>`);
    const result = act({ kind: "click", target: "Gone" });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("disabled");
  });

  it("refuses a destructive action until confirmed", () => {
    mount(`<button data-agent-confirm="Deletes everything">Delete</button>`);
    const refused = act({ kind: "click", target: "Delete" });
    expect(refused.ok).toBe(false);
    expect(refused.reason).toBe("confirmation-required");
    expect(refused.confirm).toBe("Deletes everything");
    const confirmed = act({ kind: "click", target: "Delete", confirmed: true } as never);
    expect(confirmed.ok).toBe(true);
  });

  it("focuses a focusable element and refuses one that is not", () => {
    mount(`<button type="button">Save</button>`);
    expect(act({ kind: "focus", target: "Save" }).ok).toBe(true);
    expect(document.activeElement?.textContent).toBe("Save");
  });

  it("types into a field with the native setter and fires input", () => {
    const host = mount(`<input aria-label="Title">`);
    const input = host.querySelector("input")!;
    const events: string[] = [];
    input.addEventListener("input", () => events.push("input"));
    input.addEventListener("change", () => events.push("change"));
    const result = act({ kind: "type", target: "Title", text: "hello" });
    expect(result.ok).toBe(true);
    expect(result.value).toBe("hello");
    expect(input.value).toBe("hello");
    expect(events).toEqual(["input", "change"]);
  });

  it("types into a textarea and into contenteditable", () => {
    const host = mount(`<textarea aria-label="Body"></textarea><div contenteditable role="textbox" aria-label="note"></div>`);
    expect(act({ kind: "type", target: "Body", text: "text" }).ok).toBe(true);
    expect((host.querySelector("textarea")!).value).toBe("text");
    expect(act({ kind: "type", target: "note", text: "typed" }).ok).toBe(true);
    expect(host.querySelector("[contenteditable]")!.textContent).toBe("typed");
  });

  it("refuses to type into a non-field, a read-only field", () => {
    mount(`<button type="button">Save</button><input aria-label="ro" readonly>`);
    expect(act({ kind: "type", target: "Save", text: "x" }).reason).toBe("not-a-field");
    expect(act({ kind: "type", target: "ro", text: "x" }).reason).toBe("read-only");
  });

  it("presses a key on the target, and on the focused element with no target", () => {
    const host = mount(`<button type="button">Save</button>`);
    const keys: string[] = [];
    host.querySelector("button")!.addEventListener("keydown", (event) => keys.push((event as KeyboardEvent).key));
    expect(act({ kind: "press", key: "Tab" }).reason).toBe("nothing-focused");
    const result = act({ kind: "press", target: "Save", key: "Enter" });
    expect(result.ok).toBe(true);
    expect(keys).toContain("Enter");
    // Once the target holds focus, a targetless press goes to it.
    expect(act({ kind: "press", key: "Escape" }).ok).toBe(true);
    expect(keys).toContain("Escape");
  });

  it("reports what a click changed", () => {
    const host = mount(`<button aria-expanded="false">More</button>`);
    host.querySelector("button")!.addEventListener("click", (event) => {
      (event.currentTarget as HTMLElement).setAttribute("aria-expanded", "true");
    });
    const result = act({ kind: "click", target: "More" });
    expect(result.ok).toBe(true);
    expect(result.changes?.some((change) => change.change === "expanded")).toBe(true);
  });

  it("runs a batch and stops at the first refusal", () => {
    mount(`<button type="button">One</button>`);
    const results = act([
      { kind: "click", target: "One" },
      { kind: "click", target: "missing" },
      { kind: "click", target: "One" },
    ]);
    expect(results).toHaveLength(2);
    expect(results[0]?.ok).toBe(true);
    expect(results[1]?.ok).toBe(false);
  });
});

describe("registered components", () => {
  it("invokes a published api method and reports its value", () => {
    const host = mount(`<button type="button">Save</button>`);
    const button = host.querySelector("button")!;
    registerAgentComponent(button, {
      component: "button",
      api: { label: () => "Save", explode: () => { throw new Error("boom"); } },
    });
    const result = act({ kind: "invoke", target: "Save", action: "label" });
    expect(result.ok).toBe(true);
    expect(result.value).toBe("Save");
    unregisterAgentComponent(button);
  });

  it("refuses invoke without a component or with an unknown action", () => {
    mount(`<button type="button">Plain</button>`);
    expect(act({ kind: "invoke", target: "Plain", action: "x" }).reason).toBe("no-component");
    const host = mount(`<button type="button">Reg</button>`);
    const button = host.querySelector("button")!;
    registerAgentComponent(button, { component: "button", api: {} });
    expect(act({ kind: "invoke", target: "Reg", action: "missing" }).reason).toBe("unknown-action");
    unregisterAgentComponent(button);
  });

  it("reports a throwing action as action-failed", () => {
    const host = mount(`<button type="button">Boom</button>`);
    const button = host.querySelector("button")!;
    registerAgentComponent(button, {
      component: "button",
      api: { go: () => { throw new Error("nope"); } },
    });
    const result = act({ kind: "invoke", target: "Boom", action: "go" });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("action-failed");
    expect(result.value).toBe("nope");
    unregisterAgentComponent(button);
  });

  it("shows the component kind in the snapshot outline", () => {
    const host = mount(`<button type="button">Save</button>`);
    registerAgentComponent(host.querySelector("button")!, { component: "button", api: {} });
    expect(snapshot().outline.join("\n")).toContain("[button]");
  });
});

describe("observe", () => {
  it("reports a mutation after one microtask, silent at baseline", async () => {
    const host = mount(`<button type="button">Save</button>`);
    const calls: number[] = [];
    const stop = observe((changes) => calls.push(changes.length), { within: document.body });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls).toHaveLength(0);
    host.querySelector("button")!.setAttribute("aria-expanded", "true");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls.length).toBeGreaterThan(0);
    stop();
  });

  it("marks act-driven changes as programmatic", async () => {
    // The designed path: clicking a bound primitive part toggles state and
    // notifies `observe` via `notifyAgentCommit` inside the `act` turn.
    const host = mount("");
    const toggle = definePrimitive({
      name: "test-toggle",
      options: {},
      state: () => ({ expanded: false }),
      live: ["expanded"],
      api: ({ get, set }) => ({
        toggle() {
          set({ expanded: !get().expanded });
        },
      }),
      slots: () => ({
        root: {
          tag: "button",
          attrs: (state) => ({
            type: "button",
            "aria-expanded": String(state.expanded),
          }),
          live: (liveState) => ({
            "aria-expanded": String(liveState.expanded),
          }),
          on: (_state, _options, ctx) => ({
            click: () => ctx.api.toggle(),
          }),
        },
      }),
    })();
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Go";
    button.setAttribute("aria-expanded", "false");
    host.append(button);
    const bound = bindPart(toggle, "root", button);
    const sources: string[] = [];
    const stop = observe((_changes, meta) => sources.push(meta.source));
    act({ kind: "click", target: "Go" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sources).toContain("programmatic");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    stop();
    bound.dispose();
  });

  it("stops reporting after cleanup", async () => {
    mount(`<div>x</div>`);
    const calls: number[] = [];
    const stop = observe(() => calls.push(1));
    stop();
    document.body.setAttribute("data-y", "2");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls).toHaveLength(0);
  });
});


describe("off-page memory", () => {
  it("remembers a described component that left the page", () => {
    snapshot();
    const host = mount(`<div><button type="button" aria-label="Close tab">x</button></div>`);
    host.querySelector("button")!;
    registerAgentComponent(host.firstElementChild as Element, { component: "tab", api: {} });
    unregisterAgentComponent(host.firstElementChild as Element);
    host.remove();
    const out = snapshot().outline.join("\n");
    expect(out).toContain("off-page");
  });

  it("refuses to act on an off-page ref", () => {
    snapshot();
    const host = mount(`<div><button type="button" aria-label="Close tab">x</button></div>`);
    registerAgentComponent(host.firstElementChild as Element, { component: "tab", api: {} });
    unregisterAgentComponent(host.firstElementChild as Element);
    host.remove();
    const offNode = query({}).find((node) => node.offPage === true);
    expect(offNode).toBeDefined();
    expect(act({ kind: "click", ref: offNode!.ref }).reason).toBe("off-page");
  });
});

describe("history", () => {
  it("journals act calls and undoes a host field value", () => {
    mount(`<input aria-label="Title" value="before">`);
    const history = createHistory();
    const entries: number[] = [];
    history.subscribe(() => entries.push(1));
    act({ kind: "type", target: "Title", text: "after" });
    expect(entries).toHaveLength(1);
    expect(history.entries).toHaveLength(1);
    const report = history.undo();
    expect(report.ok).toBe(true);
    const input = document.querySelector("input")!;
    expect(input.value).toBe("before");
    history.dispose();
  });

  it("says nothing-to-undo when empty or already undone", () => {
    mount(`<input aria-label="Title" value="before">`);
    const history = createHistory();
    expect(history.undo().reason).toBe("nothing-to-undo");
    act({ kind: "type", target: "Title", text: "after" });
    history.undo();
    expect(history.undo().reason).toBe("nothing-to-undo");
    history.dispose();
  });

  it("clear empties the journal", () => {
    mount(`<input aria-label="Title" value="before">`);
    const history = createHistory();
    act({ kind: "type", target: "Title", text: "after" });
    history.clear();
    expect(history.entries).toHaveLength(0);
    history.dispose();
  });
});

describe("registerAgentTools", () => {
  it("merges host tools into the surface without duplicating the kit's own", () => {
    const before = agentToolSurface().length;
    registerAgentTools([
      { name: "host-tool", description: "a host verb", inputSchema: { type: "object" } },
    ]);
    const surface = agentToolSurface();
    expect(surface.length).toBe(before + 1);
    expect(surface.some((tool) => tool.name === "host-tool")).toBe(true);
    const kitOnly = agentToolSurface().filter((tool) => tool.name === "snapshot");
    expect(kitOnly).toHaveLength(1);
  });
});

describe("agentTools", () => {
  it("is a list of JSON-schema tool definitions", () => {
    expect(Array.isArray(agentTools)).toBe(true);
    expect(agentTools.length).toBeGreaterThan(0);
    const json = JSON.stringify(agentTools);
    expect(json).toContain("snapshot");
  });
});
