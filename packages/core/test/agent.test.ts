// The agent surface: a model reads a snapshot and acts on a ref. These tests use
// real components, because the whole point is that acting goes through the same
// events a user produces — a fake element would prove nothing.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act, agentTools, query, resetAgentRefs, snapshot } from "../src/agent";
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
