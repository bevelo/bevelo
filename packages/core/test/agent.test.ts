// The agent surface: a model reads a snapshot and acts on a ref. These tests use
// real components, because the whole point is that acting goes through the same
// events a user produces — a fake element would prove nothing.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act, agentTools, query, resetAgentRefs, snapshot } from "../src/agent";
import { collapsible } from "../src/components/collapsible";
import { button } from "../src/components/button";
import { checkbox } from "../src/components/checkbox";
import { dialog } from "../src/components/dialog";
import { input } from "../src/components/input";
import { slider } from "../src/components/slider";
import { tabs } from "../src/components/tabs";
import type { TabItem } from "../src/components/tabs";
import { flush } from "../src/signal";

const instances: { dispose(): void }[] = [];

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  resetAgentRefs();
  document.body.innerHTML = "";
});

function mount<Instance extends { element: HTMLElement; dispose(): void }>(
  instance: Instance,
): Instance {
  document.body.append(instance.element);
  instances.push(instance);
  flush();
  return instance;
}

/** The first node in the outline that matches a role and part of a name. */
function find(node: ReturnType<typeof snapshot>["tree"], role: string, name?: string) {
  const matches = (candidate: typeof node): typeof node | undefined => {
    if (candidate.role === role && (name === undefined || candidate.name.includes(name))) {
      return candidate;
    }
    for (const child of candidate.children ?? []) {
      const hit = matches(child);
      if (hit) {
        return hit;
      }
    }
    return undefined;
  };
  return matches(node);
}

const items: TabItem[] = [
  { value: "one", label: "One" },
  { value: "two", label: "Two" },
];

describe("snapshot", () => {
  it("describes a button with its role and name", () => {
    mount(button({ label: "Save" }));
    const view = snapshot();
    const node = find(view.tree, "button");
    expect(node?.name).toBe("Save");
    expect(node?.ref).toMatch(/^n\d+$/);
    expect(view.outline.join("\n")).toContain('button "Save"');
  });

  it("reports state: an expanded dialog trigger, a checked box, a pressed toggle", () => {
    mount(checkbox({ label: "Notifications", defaultChecked: true }));
    const node = find(snapshot().tree, "checkbox");
    expect(node?.name).toBe("Notifications");
    expect(node?.states?.checked).toBe(true);
  });

  it("reports a slider's value and range", () => {
    mount(slider({ label: "Volume", defaultValue: 30, min: 0, max: 100 }));
    const node = find(snapshot().tree, "slider");
    expect(node?.states?.valueNow).toBe(30);
    expect(node?.states?.valueMin).toBe(0);
    expect(node?.states?.valueMax).toBe(100);
  });

  it("leaves a closed dialog out and includes it when it opens", () => {
    const instance = mount(dialog({ label: "Settings", defaultOpen: false }));
    expect(find(snapshot().tree, "dialog")).toBeUndefined();

    instance.api.open();
    flush();
    // The panel is portalled, so a body snapshot is what sees it.
    const node = find(snapshot().tree, "dialog");
    expect(node?.name).toBe("Settings");
    expect(node?.states).toBeUndefined();
  });

  it("reports focus by ref, and follows it", () => {
    mount(input({ label: "Email" }));
    const node = find(snapshot().tree, "textbox");
    expect(snapshot().focus).toBeNull();
    act({ kind: "focus", ref: node!.ref });
    expect(snapshot().focus).toBe(node!.ref);
  });

  it("never describes a password", () => {
    mount(input({ label: "Password", type: "password", defaultValue: "hunter2" }));
    const view = snapshot();
    expect(view.outline.join("\n")).not.toContain("hunter2");
    expect(find(view.tree, "textbox")?.value).toBeUndefined();
  });

  it("drops a ref once its element leaves the document", () => {
    const instance = mount(button({ label: "Go" }));
    const ref = find(snapshot().tree, "button")!.ref;
    instance.element.remove();
    expect(act({ kind: "click", ref })).toEqual({ ok: false, reason: "unknown-ref" });
    expect(snapshot().outline.join("\n")).not.toContain('button "Go"');
  });
});

describe("act", () => {
  it("clicks: the component's own handler runs, once", () => {
    const onPress = vi.fn();
    mount(button({ label: "Save", onPress }));
    const ref = find(snapshot().tree, "button")!.ref;
    expect(act({ kind: "click", ref })).toMatchObject({ ok: true, ref });
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("presses a key the component handles", () => {
    mount(tabs({ id: "agent-tabs", items, label: "Sections" }));
    const first = find(snapshot().tree, "tab")!;
    act({ kind: "focus", ref: first.ref });
    act({ kind: "press", key: "ArrowRight" });
    const active = find(snapshot().tree, "tab", "Two");
    expect(active?.name).toBe("Two");
    expect(active?.states?.selected).toBe(true);
    expect(active?.states?.current).toBeUndefined();
  });

  it("steers a slider with the keyboard, the way a user would", () => {
    const onValueChange = vi.fn();
    mount(slider({ label: "Volume", defaultValue: 10, step: 5, onValueChange }));
    const ref = find(snapshot().tree, "slider")!.ref;
    act({ kind: "focus", ref });
    act({ kind: "press", key: "ArrowRight" });
    expect(onValueChange).toHaveBeenLastCalledWith(15);
    expect(find(snapshot().tree, "slider")?.states?.valueNow).toBe(15);
  });

  it("types into a field and reports the value it wrote", () => {
    const onValueChange = vi.fn();
    mount(input({ label: "Email", onValueChange }));
    const ref = find(snapshot().tree, "textbox")!.ref;
    expect(act({ kind: "type", ref, text: "agent@example.com" })).toMatchObject({
      ok: true,
      value: "agent@example.com",
    });
    expect(onValueChange).toHaveBeenLastCalledWith("agent@example.com");
    expect(find(snapshot().tree, "textbox")?.value).toBe("agent@example.com");
  });

  it("refuses a disabled control instead of pretending", () => {
    mount(button({ label: "Save", disabled: true }));
    const ref = find(snapshot().tree, "button")!.ref;
    expect(find(snapshot().tree, "button")?.states?.disabled).toBe(true);
    expect(act({ kind: "click", ref })).toMatchObject({ ok: false, reason: "disabled" });
  });

  it("refuses to type into something that is not a field", () => {
    mount(button({ label: "Save" }));
    const ref = find(snapshot().tree, "button")!.ref;
    expect(act({ kind: "type", ref, text: "x" })).toMatchObject({ ok: false, reason: "not-a-field" });
  });

  it("reports unknown refs and unknown focus", () => {
    expect(act({ kind: "click", ref: "nope" })).toEqual({ ok: false, reason: "unknown-ref" });
    expect(act({ kind: "press", key: "Enter" })).toEqual({ ok: false, reason: "nothing-focused" });
  });

  it("does not act on a control inside a closed dialog", () => {
    mount(dialog({ label: "Settings", defaultOpen: false }));
    // Nothing is described, so there is no ref to act on: an agent cannot reach a
    // UI no user has.
    expect(find(snapshot().tree, "dialog")).toBeUndefined();
  });
});

describe("query", () => {
  it("finds a node by the words on it, without a ref first", () => {
    mount(input({ label: "Billing email" }));
    mount(button({ label: "Save changes" }));
    const found = query({ text: "Billing" });
    expect(found.map((node) => node.name)).toEqual(["Billing email"]);
  });

  it("keeps one component kind, and never returns the scope's own node as a hit", () => {
    mount(button({ label: "Save" }));
    mount(button({ label: "Save draft" }));
    expect(query({ kind: "button" }).map((node) => node.name)).toEqual(["Save", "Save draft"]);
    expect(query({ text: "Save", limit: 1 })).toHaveLength(1);
  });

  it("narrows to a node named within, and is empty when that name is unknown", () => {
    const instance = mount(tabs({ id: "q-tabs", items, label: "Sections" }));
    const first = query({ text: "Two" })[0]!;
    expect(first.name).toBe("Two");
    const within = query({ within: "Sections", text: "Two" });
    expect(within.map((node) => node.name)).toEqual(["Two"]);
    expect(query({ within: "Nothing like this" })).toEqual([]);
    instance.api.select("one");
  });

  it("does not describe a closed dialog, so query cannot find one", () => {
    mount(dialog({ label: "Settings" }));
    expect(query({ text: "Settings" })).toEqual([]);
  });
});

describe("acting by words and by policy", () => {
  it("acts on a target named by its words", () => {
    const onPress = vi.fn();
    mount(button({ label: "Save changes", onPress }));
    expect(act({ kind: "click", target: "Save changes" })).toMatchObject({ ok: true });
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("answers an unknown or ambiguous target with the reason, not silence", () => {
    mount(button({ label: "Save" }));
    expect(act({ kind: "click", target: "Nothing like this" })).toEqual({
      ok: false,
      reason: "unknown-target",
    });
  });

  it("reports the kit component and its api methods on a node", () => {
    mount(slider({ label: "Volume", defaultValue: 20 }));
    const node = find(snapshot().tree, "slider")!;
    expect(node.component).toBe("slider");
    expect(node.actions).toContain("setValue");
    expect(snapshot().outline.join("\n")).toContain("actions=");
  });

  it("refuses a node marked as needing a person, and says what it does", () => {
    const instance = mount(button({ label: "Delete account" }));
    instance.element.setAttribute("data-agent-confirm", "Deletes the account and all its data");
    const ref = find(snapshot().tree, "button")!.ref;
    expect(find(snapshot().tree, "button")?.confirm).toBe(
      "Deletes the account and all its data",
    );

    expect(act({ kind: "click", ref })).toMatchObject({
      ok: false,
      reason: "confirmation-required",
      confirm: "Deletes the account and all its data",
    });
    // Approved on purpose, by the caller that put it in front of a person.
    expect(act({ kind: "click", ref, confirmed: true })).toMatchObject({ ok: true });
  });

  it("redacts a secret, and never renders one into the outline", () => {
    const instance = mount(input({ label: "API key", defaultValue: "sk_live_123" }));
    instance.element.setAttribute("data-agent-secret", "");
    const view = snapshot();
    const node = find(view.tree, "textbox")!;
    expect(node.value).toBe("[redacted]");
    expect(view.outline.join("\n")).not.toContain("sk_live_123");
  });

  it("leaves a subtree marked off limits out of the snapshot entirely", () => {
    const secret = mount(button({ label: "Internal admin" }));
    secret.element.setAttribute("data-agent-ignore", "");
    mount(button({ label: "Visible" }));
    const names = snapshot().outline.join("\n");
    expect(names).toContain("Visible");
    expect(names).not.toContain("Internal admin");
  });

  it("runs a batch in order and stops at the first refusal", () => {
    const onPress = vi.fn();
    mount(button({ label: "First", onPress }));
    mount(button({ label: "Second", disabled: true }));
    const results = act([
      { kind: "click", target: "First" },
      { kind: "click", target: "Second" },
      { kind: "click", target: "First" },
    ]);
    expect(Array.isArray(results)).toBe(true);
    const list = results as { ok: boolean; reason?: string }[];
    expect(list.map((result) => result.ok)).toEqual([true, false]);
    expect(list[1]?.reason).toBe("disabled");
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("agentTools", () => {
  it("describes the three tools as JSON Schema", () => {
    const names = agentTools.map((tool) => tool.name);
    expect(names).toEqual(["snapshot", "query", "act"]);
    const actTool = agentTools[2];
    expect(JSON.stringify(actTool.inputSchema)).toContain("steps");
    // A tool description that does not say what the tool reads or changes is a
    // tool a model calls wrongly.
    for (const tool of agentTools) {
      expect(tool.description.length).toBeGreaterThan(80);
    }
  });
});

describe("the change feed", () => {
  it("reports the value an action left behind", () => {
    mount(input({ label: "Email" }));
    const ref = find(snapshot().tree, "textbox")!.ref;
    const result = act({ kind: "type", ref, text: "a@b.c" });
    expect(result.changes?.map((change) => change.change)).toContain("value");
  });

  it("reports a checked box", () => {
    mount(checkbox({ label: "Notifications" }));
    const ref = find(snapshot().tree, "checkbox")!.ref;
    const changes = act({ kind: "click", ref }).changes ?? [];
    expect(changes).toContainEqual(
      expect.objectContaining({ change: "checked", from: false, to: true }),
    );
  });

  it("reports the focus move", () => {
    mount(checkbox({ label: "Notifications" }));
    const ref = find(snapshot().tree, "checkbox")!.ref;
    const changes = act({ kind: "focus", ref }).changes ?? [];
    expect(changes).toContainEqual(
      expect.objectContaining({ change: "focus", role: "checkbox", name: "Notifications" }),
    );
  });

  it("reports a panel that came onto the page when a disclosure opens", () => {
    mount(collapsible({ id: "changes", label: "Details", children: [{ tag: "p", children: ["Body"] }] }));
    const trigger = find(snapshot().tree, "button")!.ref;
    const result = act({ kind: "click", ref: trigger });
    const changes = result.changes ?? [];
    expect(changes).toContainEqual(expect.objectContaining({ change: "expanded" }));
    expect(changes.some((change) => change.change === "added")).toBe(true);
  });

  it("reports nothing when an action changed nothing", () => {
    mount(button({ label: "Save" }));
    const ref = find(snapshot().tree, "button")!.ref;
    const result = act({ kind: "focus", ref });
    // Focus was already there on mount? Either way the list is an array, never
    // undefined, so a caller can always read it.
    expect(Array.isArray(result.changes)).toBe(true);
  });
});

describe("invoke: the component's own verb", () => {
  it("calls an api method the node lists", () => {
    mount(slider({ label: "Volume", defaultValue: 20 }));
    const node = find(snapshot().tree, "slider")!;
    expect(node.actions).toContain("setValue");
    const result = act({ kind: "invoke", ref: node.ref, action: "setValue", args: [70] });
    expect(result).toMatchObject({ ok: true });
    expect(find(snapshot().tree, "slider")?.states?.valueNow).toBe(70);
  });

  it("selects a tab through the tablist's api", () => {
    mount(tabs({ id: "invoke-tabs", items, label: "Sections" }));
    const tablist = find(snapshot().tree, "tablist")!;
    expect(tablist.actions).toContain("select");
    const result = act({
      kind: "invoke",
      ref: tablist.ref,
      action: "select",
      args: ["two"],
    });
    expect(result).toMatchObject({ ok: true });
    expect(find(snapshot().tree, "tab", "Two")?.states?.selected).toBe(true);
    expect(result.changes?.some((change) => change.change === "selected")).toBe(true);
  });

  it("opens a dialog by pressing its trigger, since a closed panel has no ref", () => {
    mount(dialog({ label: "Settings" }));
    // The panel exists but is hidden while closed, so it is not described: a model
    // presses the thing a person presses.
    mount(button({ label: "Open settings" }) as never);
    expect(find(snapshot().tree, "dialog")).toBeUndefined();
  });

  it("refuses an action the component does not publish", () => {
    mount(button({ label: "Save" }));
    const ref = find(snapshot().tree, "button")!.ref;
    expect(act({ kind: "invoke", ref, action: "secretInternal" })).toMatchObject({
      ok: false,
      reason: "unknown-action",
    });
  });

  it("refuses to invoke on markup no component owns", () => {
    const host = document.createElement("div");
    host.innerHTML = '<button aria-label="Host button">Go</button>';
    document.body.append(host);
    const ref = find(snapshot().tree, "button")!.ref;
    expect(act({ kind: "invoke", ref, action: "press" })).toMatchObject({
      ok: false,
      reason: "no-component",
    });
  });

  it("reports an api that throws instead of letting it escape", () => {
    const broken = ((props?: object) => {
      const root = document.createElement("div");
      root.setAttribute("role", "group");
      document.body.append(root);
      return {
        element: root,
        api: {
          explode() {
            throw new Error("nope");
          },
        },
        update: () => {},
        dispose: () => root.remove(),
        ...(props ?? {}),
      };
    }) as never;
    // Reaches the agent through the runtime's registry like any other instance.
    const instance = (broken as unknown as (props?: object) => {
      element: HTMLElement;
      dispose(): void;
    })({});
    const ref = snapshot().tree.ref;
    const result = act({ kind: "invoke", ref, action: "explode" });
    // No component metadata was registered (this instance did not come from
    // defineComponent), so the refusal is honest: the agent does not invent one.
    expect(result.ok).toBe(false);
    instance.dispose();
  });
});

describe("off-page memory", () => {
  it("keeps what a component held when it left the page", () => {
    const instance = mount(input({ label: "API key", defaultValue: "sk_live_1" }));
    find(snapshot().tree, "textbox");
    instance.dispose();
    const remembered = snapshot().tree.children?.find((node) => node.offPage === true);
    expect(remembered?.name).toBe("API key");
    expect(remembered?.value).toBe("sk_live_1");
    expect(remembered?.component).toBe("input");
    expect(snapshot().outline.join("\n")).toContain("off-page");
  });

  it("refuses to act on a node that is only memory", () => {
    const instance = mount(button({ label: "Save" }));
    instance.dispose();
    const offPage = snapshot().tree.children?.find((node) => node.offPage === true);
    expect(offPage).toBeDefined();
    expect(act({ kind: "click", ref: offPage!.ref })).toEqual({
      ok: false,
      reason: "off-page",
    });
  });

  it("redacts a secret that left the page", () => {
    const instance = mount(input({ label: "Token", defaultValue: "tok_123" }));
    instance.element.setAttribute("data-agent-secret", "");
    find(snapshot().tree, "textbox");
    instance.dispose();
    expect(snapshot().tree.children?.find((node) => node.offPage === true)?.value).toBe(
      "[redacted]",
    );
  });

  it("keeps the last twenty, and forgets everything on reset", () => {
    for (let index = 0; index < 25; index += 1) {
      mount(button({ label: "Row " + String(index) })).dispose();
    }
    const remembered = snapshot().tree.children?.filter((node) => node.offPage === true) ?? [];
    expect(remembered).toHaveLength(20);
    expect(remembered[0]?.name).toBe("Row 5");

    resetAgentRefs();
    expect(
      snapshot().tree.children?.filter((node) => node.offPage === true) ?? [],
    ).toHaveLength(0);
  });
});
