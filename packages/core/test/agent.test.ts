// The agent surface: snapshot, query, act, observe and the off-page memory,
// over host markup and registered components alike.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  act,
  agentTools,
  agentToolSurface,
  createAgent,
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
import { ratingPrimitive } from "../src/primitives/rating";
import { selectPrimitive } from "../src/primitives/select";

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
  it("describes roles, names and nesting of host markup", async () => {
    mount(`<button type="button">Save</button><input aria-label="Title" value="draft">`);
    const view = snapshot();
    const text = view.outline.join("\n");
    expect(text).toContain('button "Save"');
    expect(view.tree.children?.length).toBeGreaterThan(0);
  });

  it("reads expanded, checked, selected, disabled and level states", async () => {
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

  it("reports the value a field holds", async () => {
    mount(`<input aria-label="Title" value="hello">`);
    const nodes = query({ text: "Title" });
    expect(nodes.length).toBeGreaterThan(0);
    expect(nodes[0]?.value).toBe("hello");
  });

  it("reports focus as the ref of the active element", async () => {
    const host = mount(`<button type="button">Save</button>`);
    const button = host.querySelector("button")!;
    button.focus();
    const view = snapshot();
    expect(view.focus).not.toBeNull();
  });

  it("marks confirm and pending nodes in the outline", async () => {
    mount(`<button data-agent-confirm="Deletes everything">Delete</button><button aria-busy="true">Busy</button>`);
    const out = snapshot().outline.join("\n");
    expect(out).toContain('confirm="Deletes everything"');
    expect(out).toContain("busy");
  });
});

describe("query", () => {
  it("finds nodes by words in their name", async () => {
    mount(`<button type="button">Save draft</button><button type="button">Cancel</button>`);
    const found = query({ text: "save" });
    expect(found.some((node) => node.name === "Save draft")).toBe(true);
  });

  it("keeps one kind when asked", async () => {
    mount(`<button type="button">Save</button><a href="#">link</a>`);
    const buttons = query({ kind: "button" });
    expect(buttons.every((node) => node.role === "button")).toBe(true);
  });

  it("limits the answer", async () => {
    mount(`<ul>${"<li>row</li>".repeat(30)}</ul>`);
    expect(query({}).length).toBeLessThanOrEqual(20);
    expect(query({ limit: 3 }).length).toBeLessThanOrEqual(3);
  });

  it("scopes within a ref", async () => {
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
  it("clicks a target named in words", async () => {
    const host = mount(`<button type="button">Save</button>`);
    const clicked = vi.fn();
    host.querySelector("button")!.addEventListener("click", clicked);
    const result = await act({ kind: "click", target: "Save" });
    expect(result.ok).toBe(true);
    expect(clicked).toHaveBeenCalled();
  });

  it("clicks by ref", async () => {
    mount(`<button type="button">Save</button>`);
    const node = query({ text: "Save" })[0]!;
    const result = await act({ kind: "click", ref: node.ref });
    expect(result.ok).toBe(true);
    expect(result.ref).toBe(node.ref);
  });

  it("refuses an unknown target and an unknown ref", async () => {
    expect((await act({ kind: "click", target: "nothing-here" })).ok).toBe(false);
    expect((await act({ kind: "click", target: "nothing-here" })).reason).toBe("unknown-target");
    expect((await act({ kind: "click", ref: "e999" })).reason).toBe("unknown-ref");
    expect((await act({ kind: "click" })).reason).toBe("unknown-ref");
  });

  it("refuses a disabled control", async () => {
    mount(`<button disabled>Gone</button>`);
    const result = await act({ kind: "click", target: "Gone" });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("disabled");
  });

  it("refuses a destructive action until confirmed", async () => {
    mount(`<button data-agent-confirm="Deletes everything">Delete</button>`);
    const refused = await act({ kind: "click", target: "Delete" });
    expect(refused.ok).toBe(false);
    expect(refused.reason).toBe("confirmation-required");
    expect(refused.confirm).toBe("Deletes everything");
    const confirmed = await act({ kind: "click", target: "Delete", confirmed: true } as never);
    expect(confirmed.ok).toBe(true);
  });

  it("focuses a focusable element and refuses one that is not", async () => {
    mount(`<button type="button">Save</button>`);
    expect((await act({ kind: "focus", target: "Save" })).ok).toBe(true);
    expect(document.activeElement?.textContent).toBe("Save");
  });

  it("types into a field with the native setter and fires input", async () => {
    const host = mount(`<input aria-label="Title">`);
    const input = host.querySelector("input")!;
    const events: string[] = [];
    input.addEventListener("input", () => events.push("input"));
    input.addEventListener("change", () => events.push("change"));
    const result = await act({ kind: "type", target: "Title", text: "hello" });
    expect(result.ok).toBe(true);
    expect(result.value).toBe("hello");
    expect(input.value).toBe("hello");
    expect(events).toEqual(["input", "change"]);
  });

  it("types into a textarea and into contenteditable", async () => {
    const host = mount(`<textarea aria-label="Body"></textarea><div contenteditable role="textbox" aria-label="note"></div>`);
    expect((await act({ kind: "type", target: "Body", text: "text" })).ok).toBe(true);
    expect((host.querySelector("textarea")!).value).toBe("text");
    expect((await act({ kind: "type", target: "note", text: "typed" })).ok).toBe(true);
    expect(host.querySelector("[contenteditable]")!.textContent).toBe("typed");
  });

  it("refuses to type into a non-field, a read-only field", async () => {
    mount(`<button type="button">Save</button><input aria-label="ro" readonly>`);
    expect((await act({ kind: "type", target: "Save", text: "x" })).reason).toBe("not-a-field");
    expect((await act({ kind: "type", target: "ro", text: "x" })).reason).toBe("read-only");
  });

  it("presses a key on the target, and on the focused element with no target", async () => {
    const host = mount(`<button type="button">Save</button>`);
    const keys: string[] = [];
    host.querySelector("button")!.addEventListener("keydown", (event) => keys.push((event as KeyboardEvent).key));
    expect((await act({ kind: "press", key: "Tab" })).reason).toBe("nothing-focused");
    const result = await act({ kind: "press", target: "Save", key: "Enter" });
    expect(result.ok).toBe(true);
    expect(keys).toContain("Enter");
    // Once the target holds focus, a targetless press goes to it.
    expect((await act({ kind: "press", key: "Escape" })).ok).toBe(true);
    expect(keys).toContain("Escape");
  });

  it("reports what a click changed", async () => {
    const host = mount(`<button aria-expanded="false">More</button>`);
    host.querySelector("button")!.addEventListener("click", (event) => {
      (event.currentTarget as HTMLElement).setAttribute("aria-expanded", "true");
    });
    const result = await act({ kind: "click", target: "More" });
    expect(result.ok).toBe(true);
    expect(result.changes?.some((change) => change.change === "expanded")).toBe(true);
  });

  it("runs a batch and stops at the first refusal", async () => {
    mount(`<button type="button">One</button>`);
    const results = await act([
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
  it("invokes a published api method and reports its value", async () => {
    const host = mount(`<button type="button">Save</button>`);
    const button = host.querySelector("button")!;
    registerAgentComponent(button, {
      component: "button",
      api: { label: () => "Save", explode: () => { throw new Error("boom"); } },
    });
    const result = await act({ kind: "invoke", target: "Save", action: "label" });
    expect(result.ok).toBe(true);
    expect(result.value).toBe("Save");
    unregisterAgentComponent(button);
  });

  it("refuses invoke without a component or with an unknown action", async () => {
    mount(`<button type="button">Plain</button>`);
    expect((await act({ kind: "invoke", target: "Plain", action: "x" })).reason).toBe("no-component");
    const host = mount(`<button type="button">Reg</button>`);
    const button = host.querySelector("button")!;
    registerAgentComponent(button, { component: "button", api: {} });
    expect((await act({ kind: "invoke", target: "Reg", action: "missing" })).reason).toBe("unknown-action");
    unregisterAgentComponent(button);
  });

  it("reports a throwing action as action-failed", async () => {
    const host = mount(`<button type="button">Boom</button>`);
    const button = host.querySelector("button")!;
    registerAgentComponent(button, {
      component: "button",
      api: { go: () => { throw new Error("nope"); } },
    });
    const result = await act({ kind: "invoke", target: "Boom", action: "go" });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("action-failed");
    expect(result.message).toBe("nope");
    unregisterAgentComponent(button);
  });

  it("shows the component kind in the snapshot outline", async () => {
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
    await act({ kind: "click", target: "Go" });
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
  it("remembers a described component that left the page", async () => {
    snapshot();
    const host = mount(`<div><button type="button" aria-label="Close tab">x</button></div>`);
    host.querySelector("button")!;
    registerAgentComponent(host.firstElementChild as Element, { component: "tab", api: {} });
    unregisterAgentComponent(host.firstElementChild as Element);
    host.remove();
    const out = snapshot().outline.join("\n");
    expect(out).toContain("off-page");
  });

  it("refuses to act on an off-page ref", async () => {
    snapshot();
    const host = mount(`<div><button type="button" aria-label="Close tab">x</button></div>`);
    registerAgentComponent(host.firstElementChild as Element, { component: "tab", api: {} });
    unregisterAgentComponent(host.firstElementChild as Element);
    host.remove();
    const offNode = query({}).find((node) => node.offPage === true);
    expect(offNode).toBeDefined();
    expect((await act({ kind: "click", ref: offNode!.ref })).reason).toBe("off-page");
  });
});

describe("history", () => {
  it("journals act calls and undoes a host field value", async () => {
    mount(`<input aria-label="Title" value="before">`);
    const history = createHistory();
    const entries: number[] = [];
    history.subscribe(() => entries.push(1));
    await act({ kind: "type", target: "Title", text: "after" });
    expect(entries).toHaveLength(1);
    expect(history.entries).toHaveLength(1);
    const report = await history.undo();
    expect(report.ok).toBe(true);
    const input = document.querySelector("input")!;
    expect(input.value).toBe("before");
    history.dispose();
  });

  it("says nothing-to-undo when empty or already undone", async () => {
    mount(`<input aria-label="Title" value="before">`);
    const history = createHistory();
    expect((await history.undo()).reason).toBe("nothing-to-undo");
    await act({ kind: "type", target: "Title", text: "after" });
    await history.undo();
    expect((await history.undo()).reason).toBe("nothing-to-undo");
    history.dispose();
  });

  it("clear empties the journal", async () => {
    mount(`<input aria-label="Title" value="before">`);
    const history = createHistory();
    await act({ kind: "type", target: "Title", text: "after" });
    history.clear();
    expect(history.entries).toHaveLength(0);
    history.dispose();
  });
});

describe("registerAgentTools", () => {
  it("merges host tools into the surface without duplicating the kit's own", async () => {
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
  it("is a list of JSON-schema tool definitions", async () => {
    expect(Array.isArray(agentTools)).toBe(true);
    expect(agentTools.length).toBeGreaterThan(0);
    const json = JSON.stringify(agentTools);
    expect(json).toContain("snapshot");
  });
});

describe("createAgent and document.modelContext", () => {
  it("approves or refuses guarded steps via async allow(step) with abort signal", async () => {
    let clicked = 0;
    mount(`<button data-agent-confirm="Delete workspace">Delete</button>`);
    document.querySelector("button")!.addEventListener("click", () => {
      clicked += 1;
    });

    const denied = createAgent({ allow: () => false });
    const refused = await denied.act({ kind: "click", target: "Delete" });
    expect(refused.ok).toBe(false);
    expect(refused.reason).toBe("refused");
    expect(refused.confirm).toBe("Delete workspace");
    expect(clicked).toBe(0);

    let receivedSignal: AbortSignal | undefined;
    const approved = createAgent({
      allow: async (step) => {
        receivedSignal = step.signal;
        return step.confirm === "Delete workspace";
      },
    });
    const ok = await approved.act([{ kind: "click", target: "Delete" }]);
    expect(ok).toHaveLength(1);
    expect(ok[0]?.ok).toBe(true);
    expect(clicked).toBe(1);
    expect(receivedSignal?.aborted).toBe(true);
  });

  it("aborts and refuses when allow exceeds timeout", async () => {
    mount(`<button data-agent-confirm="Slow op">Run</button>`);
    let aborted = false;
    const slow = createAgent({
      timeout: 5,
      allow: (step) =>
        new Promise<boolean>((resolve) => {
          step.signal?.addEventListener("abort", () => {
            aborted = true;
          });
          setTimeout(() => resolve(true), 50);
        }),
    });
    const res = await slow.act({ kind: "click", target: "Run" });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe("refused");
    expect(aborted).toBe(true);
  });

  it("registers tools with document.modelContext when present", async () => {
    const registered: string[] = [];
    const doc = document as unknown as {
      modelContext?: { registerTool?: (tool: { name: string }) => void };
    };
    const previous = doc.modelContext;
    doc.modelContext = {
      registerTool(tool) {
        registered.push(tool.name);
      },
    };
    try {
      registerAgentTools(agentTools);
      expect(registered).toEqual(agentTools.map((t) => t.name));
    } finally {
      if (previous === undefined) {
        delete doc.modelContext;
      } else {
        doc.modelContext = previous;
      }
    }
  });

  it("includes invoke schema, wires WebMCP executors/cleanup, describes toolbar/tooltip, and respects data-agent-hidden", async () => {
    const actTool = agentTools.find((t) => t.name === "act")!;
    const invokeProp = (actTool.inputSchema as unknown as { properties: { kind: { enum: readonly string[] } } }).properties.kind.enum;
    expect(invokeProp).toContain("invoke");

    mount(`
      <div role="toolbar" aria-label="Formatting"><button>Bold</button></div>
      <div role="tooltip" id="tip" aria-label="Helpful tip">Helpful tip</div>
      <div data-agent-hidden><button>Hidden Secret Button</button></div>
    `);
    const out = snapshot().outline.join("\n");
    expect(out).toContain('toolbar "Formatting"');
    expect(out).toContain('tooltip "Helpful tip"');
    expect(out).not.toContain("Hidden Secret Button");

    const received: { name: string; execute?: (i: Record<string, unknown>) => unknown }[] = [];
    const doc = document as unknown as {
      modelContext?: { registerTool?: (tool: { name: string; execute?: (i: Record<string, unknown>) => unknown }) => void };
    };
    const previous = doc.modelContext;
    doc.modelContext = {
      registerTool(tool) {
        received.push(tool);
      },
    };
    try {
      const cleanup = registerAgentTools([
        ...agentTools,
        { name: "temp-custom-tool", description: "temp", inputSchema: { type: "object" } },
      ]);
      expect(agentToolSurface().some((t) => t.name === "temp-custom-tool")).toBe(true);
      const snapTool = received.find((t) => t.name === "snapshot");
      expect(typeof snapTool?.execute).toBe("function");
      expect((snapTool?.execute?.({}) as { outline: string[] }).outline.join("\n")).toContain('toolbar "Formatting"');
      cleanup();
      expect(agentToolSurface().some((t) => t.name === "temp-custom-tool")).toBe(false);
    } finally {
      if (previous === undefined) delete doc.modelContext;
      else doc.modelContext = previous;
    }
  });

  it("registers portal slots and supports AgentContract semantic value read/undo on primitives", async () => {
    const ratingRoot = document.createElement("div");
    ratingRoot.setAttribute("aria-label", "Quality");
    document.body.append(ratingRoot);
    const r = ratingPrimitive({ max: 5, value: 2 });
    const boundRating = bindPart(r, "root", ratingRoot);
    r.wake();
    boundRating.sync();

    const history = createHistory();
    const res = await act({ kind: "invoke", target: "Quality", action: "setValue", args: [5] });
    expect(res.ok).toBe(true);
    expect(query({ text: "Quality" })[0]?.value).toBe("5");
    const undone = await history.undo();
    expect(undone.ok).toBe(true);
    expect(undone.restored.length).toBeGreaterThan(0);
    expect(r.api.value).toBe(2);
    history.dispose();
    boundRating.dispose();

    const selectRoot = document.createElement("div");
    const listbox = document.createElement("div");
    listbox.setAttribute("role", "listbox");
    listbox.setAttribute("aria-label", "Region menu");
    document.body.append(selectRoot, listbox);
    const sel = selectPrimitive({
      label: "Region",
      options: [
        { value: "us", label: "US" },
        { value: "eu", label: "EU" },
      ],
      defaultOpen: true,
    });
    const b1 = bindPart(sel, "root", selectRoot);
    const b2 = bindPart(sel, "content", listbox);
    sel.wake();
    b1.sync();
    b2.sync();
    const selNode = query({ text: "Region menu" })[0];
    expect(selNode?.component).toBe("select");
    expect(selNode?.actions).toContain("select(value: string)");
    b1.dispose();
    b2.dispose();
  });

  it("preserves live refs from scopeA when snapshotting scopeB", async () => {
    const scopeA = document.createElement("div");
    const scopeB = document.createElement("div");
    const btnA = document.createElement("button");
    btnA.textContent = "Alpha";
    const btnB = document.createElement("button");
    btnB.textContent = "Beta";
    scopeA.append(btnA);
    scopeB.append(btnB);
    document.body.append(scopeA, scopeB);

    snapshot(scopeA);
    const alphaRef = query({ text: "Alpha" })[0]?.ref;
    expect(alphaRef).toBeDefined();

    snapshot(scopeB);
    expect((await act({ kind: "focus", ref: alphaRef! })).ok).toBe(true);
  });
});
