// What a model operating the kit through snapshot, query and act can rely on:
// results read after the UI commits, actions published with signatures and
// checked against them, targets that say when they are ambiguous, text in the
// outline, shortcut and secret handling, and the confirmation gate.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  act,
  query,
  registerAgentComponent,
  snapshot,
  unregisterAgentComponent,
  type AgentComponentInfo,
} from "../src/agent";
import { accessibleName } from "../src/a11y";
import { bindPart } from "../src/kernel/bind";
import { definePrimitive } from "../src/primitive";
import { alertDialogPrimitive } from "../src/primitives/dialog";
import { menuPrimitive } from "../src/primitives/menu";

const registered: Element[] = [];

afterEach(() => {
  for (const element of registered.splice(0)) {
    unregisterAgentComponent(element);
  }
  document.body.innerHTML = "";
});

function mount(html: string): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.append(host);
  return host;
}

function register(element: Element, info: AgentComponentInfo): void {
  registerAgentComponent(element, info);
  registered.push(element);
}

describe("act reads changes after the UI commits", () => {
  it("reports a state a framework commits in a microtask", async () => {
    const host = mount(`<button type="button" aria-expanded="false">More</button>`);
    const button = host.querySelector("button")!;
    button.addEventListener("click", () => {
      queueMicrotask(() => button.setAttribute("aria-expanded", "true"));
    });
    const result = await act({ kind: "click", target: "More" });
    expect(result.changes).toContainEqual(
      expect.objectContaining({ change: "expanded", from: false, to: true }),
    );
  });

  it("reports a state a framework commits on the next frame", async () => {
    const host = mount(`<div role="radio" aria-checked="false" tabindex="0">Express</div>`);
    const radio = host.firstElementChild!;
    radio.addEventListener("click", () => {
      requestAnimationFrame(() => radio.setAttribute("aria-checked", "true"));
    });
    const result = await act({ kind: "click", target: "Express" });
    expect(result.changes).toContainEqual(expect.objectContaining({ change: "checked", to: true }));
  });

  it("reports a status line's new text", async () => {
    const host = mount(`<button type="button">Save</button><p>nothing chosen</p>`);
    host.querySelector("button")!.addEventListener("click", () => {
      queueMicrotask(() => {
        host.querySelector("p")!.textContent = "chosen: save";
      });
    });
    const result = await act({ kind: "click", target: "Save" });
    expect(result.changes).toContainEqual(
      expect.objectContaining({ role: "paragraph", change: "text", from: "nothing chosen", to: "chosen: save" }),
    );
  });

  it("diffs a row a framework re-created instead of reporting it gone and new", async () => {
    const host = mount(
      `<button type="button">Expand docs</button><ul role="tree" aria-label="Files">` +
        `<li role="treeitem" aria-expanded="false">docs</li><li role="treeitem">readme.md</li></ul>`,
    );
    host.querySelector("button")!.addEventListener("click", () => {
      queueMicrotask(() => {
        host.querySelector("ul")!.innerHTML =
          `<li role="treeitem" aria-expanded="true">docs</li><li role="treeitem">guide.md</li><li role="treeitem">readme.md</li>`;
      });
    });
    const result = await act({ kind: "click", target: "Expand docs" });
    expect(result.changes).toContainEqual(
      expect.objectContaining({ name: "docs", change: "expanded", from: false, to: true }),
    );
    expect(result.changes).toContainEqual(expect.objectContaining({ name: "guide.md", change: "added" }));
    expect(result.changes?.filter((change) => change.change === "removed")).toEqual([]);
  });

  it("runs calls one at a time in the order they were made", async () => {
    const host = mount(`<button type="button" aria-pressed="false">Mute</button>`);
    const button = host.querySelector("button")!;
    button.addEventListener("click", () => {
      queueMicrotask(() =>
        button.setAttribute("aria-pressed", button.getAttribute("aria-pressed") === "true" ? "false" : "true"),
      );
    });
    const [first, second] = await Promise.all([
      act({ kind: "click", target: "Mute" }),
      act({ kind: "click", target: "Mute" }),
    ]);
    expect(first.changes).toContainEqual(expect.objectContaining({ change: "pressed", from: false, to: true }));
    expect(second.changes).toContainEqual(expect.objectContaining({ change: "pressed", from: true, to: false }));
  });
});

describe("published actions", () => {
  const pager = definePrimitive<
    Record<string, never>,
    { page: number },
    {
      goTo(page: number): void;
      jump(when: { year: number; month: number; day: number }): void;
      pick(channel: "red" | "green"): void;
      range(): { start: number; end: number };
      handleClick(event: unknown): void;
    }
  >({
    name: "test-pager",
    state: () => ({ page: 1 }),
    agent: {
      actions: {
        goTo: { args: { page: "number" } },
        jump: { args: { when: "date" } },
        pick: { args: { channel: ["red", "green"] } },
        range: {},
      },
    },
    api: ({ get, set }) => ({
      goTo(page) {
        if (page >= 1 && page <= 5) {
          set({ page });
        }
      },
      jump(when) {
        set({ page: when.day });
      },
      pick() {},
      range: () => ({ start: 0, end: get().page }),
      handleClick() {},
    }),
    slots: () => ({
      root: {
        tag: "nav",
        role: "navigation",
        attrs: (state) => ({ "aria-label": "Pages", "data-page": String(state.page) }),
      },
    }),
  });

  function mountPager() {
    const instance = pager();
    const nav = document.createElement("nav");
    nav.setAttribute("aria-label", "Pages");
    nav.innerHTML = `<p>page 1</p>`;
    document.body.append(nav);
    instance.subscribe(() => {
      nav.querySelector("p")!.textContent = `page ${String(instance.get().page)}`;
    });
    const bound = bindPart(instance, "root", nav);
    return { instance, nav, bound };
  }

  it("publishes only declared methods, as signatures", () => {
    const { bound } = mountPager();
    const node = snapshot().tree;
    expect(node?.actions).toEqual([
      "goTo(page: number)",
      'jump(when: date)',
      'pick(channel: "red" | "green")',
      "range()",
    ]);
    expect(snapshot().outline.join("\n")).toContain("actions=goTo(page: number); jump(when: date)");
    bound.dispose();
  });

  it("refuses an undeclared method and names the ones it offers", async () => {
    const { bound } = mountPager();
    const result = await act({ kind: "invoke", target: "Pages", action: "handleClick" });
    expect(result.reason).toBe("unknown-action");
    expect(result.message).toContain("goTo(page: number)");
    bound.dispose();
  });

  it("checks arguments against the signature instead of throwing inside the method", async () => {
    const { bound } = mountPager();
    const missing = await act({ kind: "invoke", target: "Pages", action: "goTo" });
    expect(missing.reason).toBe("invalid-args");
    expect(missing.message).toContain("goTo(page: number)");
    const wrong = await act({ kind: "invoke", target: "Pages", action: "pick", args: ["hue"] });
    expect(wrong.reason).toBe("invalid-args");
    expect(wrong.message).toContain('"red"');
    bound.dispose();
  });

  it("takes one bare argument as the argument, coerces numbers, and parses an ISO date", async () => {
    const { bound } = mountPager();
    const bare = await act({ kind: "invoke", target: "Pages", action: "goTo", args: "3" as never });
    expect(bare.ok).toBe(true);
    expect(bare.changes).toContainEqual(expect.objectContaining({ change: "text", to: "page 3" }));
    const dated = await act({ kind: "invoke", target: "Pages", action: "jump", args: ["2027-03-04"] });
    expect(dated.ok).toBe(true);
    expect(dated.changes).toContainEqual(expect.objectContaining({ change: "text", to: "page 4" }));
    const impossible = await act({ kind: "invoke", target: "Pages", action: "jump", args: ["2027-02-30"] });
    expect(impossible.reason).toBe("invalid-args");
    bound.dispose();
  });

  it("refuses a call that changed nothing as no-effect", async () => {
    const { bound } = mountPager();
    const result = await act({ kind: "invoke", target: "Pages", action: "goTo", args: [99] });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("no-effect");
    bound.dispose();
  });

  it("returns what a read answered as value", async () => {
    const { bound } = mountPager();
    const result = await act({ kind: "invoke", target: "Pages", action: "range" });
    expect(result).toMatchObject({ ok: true, value: '{"start":0,"end":1}' });
    bound.dispose();
  });

  it("accepts a copied signature as the action name", async () => {
    const { bound } = mountPager();
    const result = await act({ kind: "invoke", target: "Pages", action: "goTo(page: number)", args: [2] });
    expect(result.ok).toBe(true);
    bound.dispose();
  });
});

describe("targets", () => {
  it("answers ambiguous with the candidates when a name matches several nodes", async () => {
    mount(`<h2>Returns</h2><button type="button">Returns</button>`);
    const result = await act({ kind: "click", target: "Returns" });
    expect(result.reason).toBe("ambiguous");
    expect(result.candidates?.map((candidate) => candidate.role).sort()).toEqual(["button", "heading"]);
    expect(result.candidates?.every((candidate) => /^n\d+$/u.test(candidate.ref))).toBe(true);
  });

  it("suggests close names for a target that names nothing", async () => {
    mount(`<button type="button">Save draft</button><button type="button">Publish</button>`);
    const result = await act({ kind: "click", target: "Save file" });
    expect(result.reason).toBe("unknown-target");
    expect(result.suggestions?.[0]).toBe("Save draft");
  });

  it("says what is disabled and by what", async () => {
    mount(`<fieldset disabled aria-label="Billing"><button type="button">Pay</button></fieldset>`);
    const result = await act({ kind: "click", target: "Pay" });
    expect(result.reason).toBe("disabled");
    expect(result.message).toContain('button "Pay"');
    expect(result.message).toContain("Billing");
  });
});

describe("the outline", () => {
  it("carries a leaf's text, clipped", () => {
    mount(`<p>slide 1 of 4</p><p>${"word ".repeat(40)}</p>`);
    const outline = snapshot().outline.join("\n");
    expect(outline).toContain('paragraph "" text="slide 1 of 4"');
    expect(outline).toMatch(/text="(word ){15}[^"]*…"/u);
  });

  it("separates the text of blocks and of boxes the page lays out apart", () => {
    mount(
      `<ol><li><div>Release scheduled</div><span style="display:block">complete</span><span>08:40</span></li></ol>`,
    );
    expect(query({ kind: "listitem" })[0]?.text).toBe("Release scheduled complete 08:40");
  });

  it("names a link without gluing a description laid out on its own line to its title", () => {
    const host = mount(
      `<a href="#"><span style="display:block">Tabs</span><span style="display:block">One panel at a time.</span></a>`,
    );
    expect(accessibleName(host.querySelector("a")!)).toBe("Tabs One panel at a time.");
  });

  it("puts the component only on its own node, not on what it contains", () => {
    const host = mount(`<div role="dialog" aria-label="Settings"><p>Applies to this document.</p></div>`);
    register(host.firstElementChild!, { component: "dialog", api: { close: () => undefined } });
    const outline = snapshot().outline;
    expect(outline[0]).toContain('dialog "Settings" [dialog]');
    expect(outline[1]).not.toContain("[dialog]");
  });

  it("reads each box's own value, not the component's whole value", () => {
    const host = mount(
      `<div role="group" aria-label="Code"><input aria-label="Digit 1" value="7"><input aria-label="Digit 2" value="1"></div>`,
    );
    register(host.firstElementChild!, {
      component: "otp-input",
      api: {},
      agent: { state: () => "71", restore: () => true },
    });
    const outline = snapshot().outline.join("\n");
    expect(outline).toContain('textbox "Digit 1" value="7"');
    expect(outline).toContain('textbox "Digit 2" value="1"');
    expect(outline).toContain('group "Code" [otp-input] value="71"');
  });

  it("reads what a combobox's input shows over its committed value", () => {
    const host = mount(`<input role="combobox" aria-label="Fruit" aria-expanded="false" value="cher">`);
    register(host.firstElementChild!, {
      component: "combobox",
      api: {},
      agent: { state: () => "banana", restore: () => true },
    });
    expect(snapshot().outline.join("\n")).toContain('combobox "Fruit" [combobox] value="cher"');
  });

  it("states orientation, current and required", () => {
    mount(
      `<div role="scrollbar" aria-label="Rows" aria-orientation="vertical" aria-valuenow="0" aria-controls="x"></div>` +
        `<button type="button" aria-current="page">1</button><input aria-label="Email" required>`,
    );
    const outline = snapshot().outline.join("\n");
    expect(outline).toMatch(/scrollbar "Rows".* vertical/u);
    expect(outline).toContain('button "1" current=page');
    expect(outline).toMatch(/textbox "Email".* required/u);
  });

  it("names an item by its label and lists its keys from aria-keyshortcuts", async () => {
    mount(
      `<div role="menu" aria-label="Edit"><div role="menuitem" tabindex="-1" data-value="rename" aria-keyshortcuts="F2">Rename<kbd aria-hidden="true">F2</kbd></div></div>`,
    );
    const outline = snapshot().outline.join("\n");
    expect(outline).toContain('menuitem "Rename" key="rename" keys="F2"');
    expect((await act({ kind: "click", target: "Rename" })).ok).toBe(true);
  });
});

describe("secrets", () => {
  it("redacts a password while it is revealed, and in what act returns", async () => {
    const host = mount(`<input type="password" aria-label="Password">`);
    const input = host.querySelector("input")!;
    const typed = await act({ kind: "type", target: "Password", text: "hunter22" });
    expect(typed.value).toBe("[redacted]");
    expect(JSON.stringify(typed.changes)).not.toContain("hunter22");
    input.type = "text";
    expect(JSON.stringify(snapshot())).not.toContain("hunter22");
    expect(snapshot().outline.join("\n")).toContain('value="[redacted]"');
  });
});

describe("typing into a segmented field", () => {
  it("types the keys into a field that edits itself on keydown", async () => {
    const host = mount(`<input aria-label="month" readonly value="">`);
    const input = host.querySelector("input")!;
    input.addEventListener("keydown", (event) => {
      if (/^\d$/u.test(event.key)) {
        input.value = (input.value + event.key).slice(-2);
      }
    });
    const result = await act({ kind: "type", target: "month", text: "03" });
    expect(result.ok).toBe(true);
    expect(result.changes).toContainEqual(expect.objectContaining({ change: "value", to: "03" }));
  });

  it("still refuses a field nothing edits as read-only", async () => {
    mount(`<input aria-label="ro" readonly value="fixed">`);
    expect((await act({ kind: "type", target: "ro", text: "x" })).reason).toBe("read-only");
  });
});

describe("the confirm gate", () => {
  it("asks for approval on an alert dialog's confirm, worded by the dialog", async () => {
    const instance = alertDialogPrimitive({ open: true, label: "Delete project", confirmLabel: "Delete" });
    expect(instance.part("confirm")?.attrs["data-agent-confirm"]).toBe("");
    mount(
      `<div role="alertdialog" aria-label="Delete project" aria-describedby="d"><p id="d">Removed for everyone.</p>` +
        `<button type="button">Keep</button><button type="button" data-agent-confirm="">Delete</button></div>`,
    );
    const onDelete = vi.fn();
    document.querySelector("[data-agent-confirm]")!.addEventListener("click", onDelete);
    const refused = await act({ kind: "click", target: "Delete" });
    expect(refused).toMatchObject({
      ok: false,
      reason: "confirmation-required",
      confirm: "Delete: Delete project. Removed for everyone.",
    });
    expect(onDelete).not.toHaveBeenCalled();
    expect((await act({ kind: "click", target: "Delete", confirmed: true })).ok).toBe(true);
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it("gates a destructive menu item, clicked or invoked by key", async () => {
    const instance = menuPrimitive({
      open: true,
      label: "File",
      items: [
        { id: "rename", label: "Rename", shortcut: "F2" },
        { id: "delete", label: "Delete", shortcut: "Del", confirm: "Deletes the file" },
      ],
    });
    const rename = instance.part("item", { index: 0 })?.attrs ?? {};
    const remove = instance.part("item", { index: 1 })?.attrs ?? {};
    expect(rename["aria-keyshortcuts"]).toBe("F2");
    expect(remove["aria-keyshortcuts"]).toBe("Delete");
    expect(remove["data-agent-confirm"]).toBe("Deletes the file");
    expect(instance.part("shortcut", { index: 0 })?.attrs["aria-hidden"]).toBe("true");

    const panel = document.createElement("div");
    panel.setAttribute("role", "menu");
    panel.setAttribute("aria-label", "File");
    document.body.append(panel);
    const bound = bindPart(instance, "root", panel);
    const refused = await act({ kind: "invoke", target: "File", action: "activateItem", args: ["delete"] });
    expect(refused).toMatchObject({ ok: false, reason: "confirmation-required", confirm: "Deletes the file" });
    bound.dispose();
  });
});
