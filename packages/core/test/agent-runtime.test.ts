// The live feed around snapshot/act: observe hears commits, history journals
// them and takes them back, registerAgentTools widens the tool surface. These
// tests use real components for the same reason agent.test.ts does — acting
// must go through the events a user produces.

import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  act,
  agentToolSurface,
  createHistory,
  observe,
  registerAgentTools,
  resetAgentRefs,
  snapshot,
} from "../src/agent";
import type { AgentChange, AgentHistory, ObserveMeta } from "../src/agent";
import { checkbox } from "../src/components/checkbox";
import { numberInput } from "../src/components/number-input";
import { radio } from "../src/components/radio";
import { rating } from "../src/components/rating";
import { input } from "../src/components/input";
import { slider } from "../src/components/slider";
import { flush } from "../src/signal";
import type { Cleanup } from "../src/signal";

const instances: { dispose(): void }[] = [];
const cleanups: Cleanup[] = [];
const histories: AgentHistory[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) {
    cleanup();
  }
  for (const history of histories.splice(0)) {
    history.dispose();
  }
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

function history(options?: { within?: Element | Document }): AgentHistory {
  const created = createHistory(options);
  histories.push(created);
  return created;
}

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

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

function checkboxState(): boolean | "mixed" | undefined {
  return find(snapshot().tree, "checkbox", "Notifications")?.states?.checked;
}

describe("observe", () => {
  it("stays silent on subscribe, then reports an act as programmatic", async () => {
    mount(checkbox({ label: "Notifications" }));
    const seen: { changes: readonly AgentChange[]; meta: ObserveMeta }[] = [];
    cleanups.push(
      observe((changes, meta) => {
        seen.push({ changes, meta });
      }),
    );
    await tick();
    expect(seen).toEqual([]);

    const node = find(snapshot().tree, "checkbox");
    act({ kind: "click", ref: node!.ref });
    await tick();

    expect(seen).toHaveLength(1);
    expect(seen[0]!.meta.source).toBe("programmatic");
    expect(seen[0]!.changes.some((c) => c.change === "checked")).toBe(true);
  });

  it("reports host markup changes the kit did not render", async () => {
    const host = document.createElement("button");
    host.setAttribute("aria-label", "Host action");
    host.setAttribute("aria-pressed", "false");
    host.textContent = "idle";
    document.body.append(host);

    const seen: { changes: readonly AgentChange[]; meta: ObserveMeta }[] = [];
    cleanups.push(
      observe((changes, meta) => {
        seen.push({ changes, meta });
      }),
    );
    await tick();
    expect(seen).toEqual([]);

    host.textContent = "live";
    await tick();

    // Text is not part of the fingerprint: only role/name/value/state moves
    // count, so a status line changing its words reports nothing.
    expect(seen).toEqual([]);

    host.setAttribute("aria-pressed", "true");
    await tick();

    expect(seen).toHaveLength(1);
    expect(seen[0]!.changes.some((c) => c.change === "pressed")).toBe(true);
    // No trusted input has happened in this document, so the source is "none".
    expect(seen[0]!.meta.source).toBe("none");
  });

  it("scopes to within and stops after cleanup", async () => {
    const inside = document.createElement("button");
    inside.setAttribute("aria-label", "Inside");
    inside.setAttribute("aria-pressed", "false");
    const outside = document.createElement("button");
    outside.setAttribute("aria-label", "Outside");
    outside.setAttribute("aria-pressed", "false");
    document.body.append(inside, outside);

    const seen: AgentChange[][] = [];
    cleanups.push(
      observe(
        (changes) => {
          seen.push([...changes]);
        },
        { within: inside },
      ),
    );
    await tick();

    outside.setAttribute("aria-pressed", "true");
    inside.setAttribute("aria-pressed", "true");
    await tick();

    expect(seen).toHaveLength(1);
    expect(seen[0]!.every((c) => c.name === "Inside")).toBe(true);
  });
});

describe("createHistory", () => {
  it("journals an act and undo takes the checked state back", () => {
    mount(checkbox({ label: "Notifications", defaultChecked: true }));
    const journal = history();
    const node = find(snapshot().tree, "checkbox");

    act({ kind: "click", ref: node!.ref });
    expect(checkboxState()).toBe(false);
    expect(journal.entries).toHaveLength(1);
    expect(journal.entries[0]!.undoable).toBe(true);
    expect(journal.entries[0]!.source).toBe("programmatic");

    const report = journal.undo();
    expect(report.ok).toBe(true);
    expect(report.restored.some((c) => c.change === "checked")).toBe(true);
    expect(checkboxState()).toBe(true);
    expect(journal.undo()).toMatchObject({ ok: false, reason: "nothing-to-undo" });
  });

  it("notifies subscribers and honours clear", () => {
    mount(checkbox({ label: "Notifications" }));
    const journal = history();
    const heard: string[] = [];
    journal.subscribe((entry) => {
      heard.push(entry.action.kind);
    });

    const node = find(snapshot().tree, "checkbox");
    act({ kind: "click", ref: node!.ref });
    expect(heard).toEqual(["click"]);

    journal.clear();
    expect(journal.entries).toHaveLength(0);
  });

  it("restores a host field's value but skips kit component values", () => {
    const host = document.createElement("input");
    host.setAttribute("aria-label", "Host field");
    document.body.append(host);

    const journal = history();
    const node = find(snapshot().tree, "textbox", "Host field");
    expect(node).toBeDefined();
    act({ kind: "type", ref: node!.ref, text: "agent" });
    expect(host.value).toBe("agent");

    const report = journal.undo();
    expect(report.restored.some((c) => c.change === "value")).toBe(true);
    expect(host.value).toBe("");
  });

  it("marks a kit component's value change as not undoable", () => {
    mount(input({ label: "Email" }));
    const journal = history();
    const node = find(snapshot().tree, "textbox", "Email");
    act({ kind: "type", ref: node!.ref, text: "a@b.c" });

    // The value lives in the component's state, not in host DOM: undo cannot
    // take it back until the component opts into AgentContract, so the entry
    // is journaled but honestly not undoable.
    expect(journal.entries).toHaveLength(1);
    expect(journal.entries[0]!.undoable).toBe(false);
    expect(journal.undo()).toMatchObject({ ok: false, reason: "nothing-to-undo" });
  });

  it("restores an uncontrolled slider's value through its AgentContract", () => {
    const instance = mount(slider({ label: "Volume", defaultValue: 30 }));
    const journal = history();
    const node = find(snapshot().tree, "slider", "Volume");
    act({ kind: "press", ref: node!.ref, key: "ArrowRight" });
    expect(instance.api.value).toBe(31);

    const report = journal.undo();
    expect(report.restored.some((c) => c.change === "value")).toBe(true);
    expect(instance.api.value).toBe(30);
  });

  it("restores a controlled slider when the host honours onChange", () => {
    const reports: number[] = [];
    const props = {
      label: "Volume",
      value: 30,
      onChange: (value: number) => {
        reports.push(value);
        instance.update({ ...props, value });
      },
    };
    const instance = mount(slider(props));
    const journal = history();
    const node = find(snapshot().tree, "slider", "Volume");
    act({ kind: "press", ref: node!.ref, key: "ArrowRight" });
    expect(instance.api.value).toBe(31);

    const report = journal.undo();
    flush();
    expect(report.restored.some((c) => c.change === "value")).toBe(true);
    expect(reports).toContain(30);
    expect(instance.api.value).toBe(30);
  });

  it("skips a contract restore when the value drifted since the action", () => {
    const instance = mount(slider({ label: "Volume", defaultValue: 30 }));
    const journal = history();
    const node = find(snapshot().tree, "slider", "Volume");
    act({ kind: "press", ref: node!.ref, key: "ArrowRight" });
    instance.api.setValue(50);

    const report = journal.undo();
    expect(report.restored).toHaveLength(0);
    expect(report.skipped.some((s) => s.reason === "state-moved")).toBe(true);
    expect(instance.api.value).toBe(50);
  });

  it("restores an uncontrolled rating through its AgentContract", () => {
    const instance = mount(rating({ label: "Score" }));
    const journal = history();
    const node = find(snapshot().tree, "slider", "Score");
    act({ kind: "press", ref: node!.ref, key: "ArrowRight" });
    expect(instance.api.value).toBe(1);

    const report = journal.undo();
    expect(report.restored.some((c) => c.change === "value")).toBe(true);
    expect(instance.api.value).toBe(0);
  });

  it("restores a controlled rating when the host honours onChange", () => {
    const reports: number[] = [];
    const props = {
      label: "Score",
      value: 3,
      onChange: (value: number) => {
        reports.push(value);
        instance.update({ ...props, value });
      },
    };
    const instance = mount(rating(props));
    const journal = history();
    const node = find(snapshot().tree, "slider", "Score");
    act({ kind: "press", ref: node!.ref, key: "ArrowRight" });
    expect(instance.api.value).toBe(4);

    const report = journal.undo();
    flush();
    expect(report.restored.some((c) => c.change === "value")).toBe(true);
    expect(reports).toContain(3);
    expect(instance.api.value).toBe(3);
  });

  it("restores an uncontrolled number input through its AgentContract", () => {
    const instance = mount(numberInput({ label: "Amount", defaultValue: 30 }));
    const journal = history();
    const node = find(snapshot().tree, "spinbutton", "Amount");
    act({ kind: "press", ref: node!.ref, key: "ArrowUp" });
    expect(instance.api.value()).toBe(31);

    const report = journal.undo();
    expect(report.restored.some((c) => c.change === "value")).toBe(true);
    expect(instance.api.value()).toBe(30);
  });

  it("restores a controlled number input when the host honours onChange", () => {
    const reports: (number | undefined)[] = [];
    const props = {
      label: "Amount",
      value: 30,
      onChange: (value: number | undefined) => {
        reports.push(value);
        instance.update({ ...props, value });
      },
    };
    const instance = mount(numberInput(props));
    const journal = history();
    const node = find(snapshot().tree, "spinbutton", "Amount");
    act({ kind: "press", ref: node!.ref, key: "ArrowUp" });
    expect(instance.api.value()).toBe(31);

    const report = journal.undo();
    flush();
    expect(report.restored.some((c) => c.change === "value")).toBe(true);
    expect(reports).toContain(30);
    expect(instance.api.value()).toBe(30);
  });

  it("skips a number-input restore when the text drifted since the action", () => {
    const instance = mount(numberInput({ label: "Amount", defaultValue: 30 }));
    const journal = history();
    const node = find(snapshot().tree, "spinbutton", "Amount");
    act({ kind: "press", ref: node!.ref, key: "ArrowUp" });
    instance.api.setValue(50);

    const report = journal.undo();
    expect(report.restored).toHaveLength(0);
    expect(report.skipped.some((s) => s.reason === "state-moved")).toBe(true);
    expect(instance.api.value()).toBe(50);
  });

  it("stops recording after dispose", () => {
    mount(checkbox({ label: "Notifications" }));
    const journal = history();
    journal.dispose();
    histories.splice(histories.indexOf(journal), 1);

    const node = find(snapshot().tree, "checkbox");
    act({ kind: "click", ref: node!.ref });
    expect(journal.entries).toHaveLength(0);
  });
});

describe("registerAgentTools", () => {
  it("merges host tools into the surface", () => {
    const before = agentToolSurface().length;
    registerAgentTools([
      {
        name: "host-tool",
        description: "A tool the host provides",
        inputSchema: { type: "object", properties: {} },
      },
    ]);
    const surface = agentToolSurface();
    expect(surface.length).toBe(before + 1);
    expect(surface.at(-1)).toMatchObject({ name: "host-tool" });
  });
});

describe("snapshot enrichment", () => {
  const html = (markup: string): HTMLElement => {
    const host = document.createElement("div");
    host.innerHTML = markup;
    document.body.append(host);
    flush();
    return host;
  };

  it("flattens a radiogroup's radios into items", () => {
    const instance = mount(
      radio({
        label: "Flavour",
        items: [
          { value: "a", label: "Alpha" },
          { value: "b", label: "Bravo" },
          { value: "c", label: "Charlie" },
        ],
      }),
    );
    const group = find(snapshot().tree, "radiogroup", "Flavour");
    expect(group?.items).toHaveLength(3);
    expect(group?.items?.map((item) => item.name)).toEqual([
      "Alpha",
      "Bravo",
      "Charlie",
    ]);
    const radios = (group?.children ?? []).filter((child) => child.role === "radio");
    expect(group?.items?.map((item) => item.ref)).toEqual(radios.map((child) => child.ref));
    instance.dispose();
  });

  it("lists a dialog's buttons and surfaces its alert as error", () => {
    html(
      `<div role="dialog" aria-label="Confirm">` +
        `<button>Delete</button><button>Cancel</button>` +
        `<p role="alert">Name required</p></div>`,
    );
    const dialog = find(snapshot().tree, "dialog", "Confirm");
    expect(dialog?.buttons?.map((button) => button.name)).toEqual(["Delete", "Cancel"]);
    expect(dialog?.error).toBe("Name required");
  });

  it("marks ancestors pending while a descendant is aria-busy", () => {
    html(
      `<div role="form" aria-label="Details">` +
        `<button aria-busy="true">Save</button><span>quiet</span></div>`,
    );
    const form = find(snapshot().tree, "form", "Details");
    expect(form?.pending).toBe(true);
    const save = find(snapshot().tree, "button", "Save");
    expect(save?.states?.busy).toBe(true);
    expect(save?.pending).toBeUndefined();
  });

  it("names the row a control sits in", () => {
    html(
      `<div role="list" aria-label="Members"><div role="listitem">` +
        `<span>Ada</span><button aria-label="Actions">…</button>` +
        `</div></div>`,
    );
    const button = find(snapshot().tree, "button", "Actions");
    expect(button?.row).toContain("Ada");
  });
});
