// One id contract, every component that owns ids: a host `id` wins, a generated
// id follows the kit's format (`ui-kit-<component>-<n>`), and allocation is lazy
// so a host that passes an id consumes no counter value.
//
// This file exists because that contract was true for nine components, absent for
// six, and implemented four different ways. It is the test that would have caught
// the drift.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { autocomplete } from "../src/components/autocomplete";
import { combobox } from "../src/components/combobox";
import { command } from "../src/components/command";
import { dialog } from "../src/components/dialog";
import { listbox } from "../src/components/listbox";
import { navigationMenu } from "../src/components/navigation-menu";
import { scrollArea } from "../src/components/scroll-area";
import { select } from "../src/components/select";
import { tooltip } from "../src/components/tooltip";
import { triggerMenu } from "../src/components/trigger-menu";
import { createInstanceId, instanceIdFor, lazyInstanceId } from "../src/id";

// Every instance is disposed, so a portalled panel cannot outlive its test and
// answer the next test's query.
const created: { dispose(): void }[] = [];

afterEach(() => {
  for (const instance of created.splice(0)) {
    instance.dispose();
  }
  document.body.innerHTML = "";
});

function track<Instance extends { dispose(): void }>(instance: Instance): Instance {
  created.push(instance);
  return instance;
}

function append(element: HTMLElement): HTMLElement {
  document.body.append(element);
  return element;
}

describe("id helper", () => {
  it("gives every call the next number in its own sequence", () => {
    const first = createInstanceId("probe");
    const second = createInstanceId("probe");
    const other = createInstanceId("other-probe");
    expect(first).toMatch(/^ui-kit-probe-\d+$/);
    expect(second).not.toBe(first);
    expect(other).toMatch(/^ui-kit-other-probe-\d+$/);
  });

  it("allocates a lazy id once, and only when asked", () => {
    const before = createInstanceId("lazy-probe");
    const lazy = lazyInstanceId("lazy-probe");
    // Nothing allocated yet: the next generated id is still "before + 1".
    const after = createInstanceId("lazy-probe");
    expect(Number(after.split("-").at(-1))).toBe(Number(before.split("-").at(-1)) + 1);
    expect(lazy()).toMatch(/^ui-kit-lazy-probe-\d+$/);
    expect(lazy()).toBe(lazy());
  });

  it("prefers the host's id", () => {
    const lazy = lazyInstanceId("host-probe");
    expect(instanceIdFor("mine", lazy)).toBe("mine");
    expect(instanceIdFor("", lazy)).toMatch(/^ui-kit-host-probe-\d+$/);
    expect(instanceIdFor(undefined, lazy)).toMatch(/^ui-kit-host-probe-\d+$/);
  });
});

describe("components take the host's id", () => {
  it("dialog names its panel and derives the description id from it", () => {
    const instance = track(
      dialog({ id: "settings", description: "Saved on this device." }),
    );
    const panel = append(instance.element);
    expect(panel.id).toBe("settings");
    expect(panel.getAttribute("aria-describedby")).toBe("settings-description");
    expect(panel.querySelector("[data-part=description]")?.id).toBe("settings-description");
  });

  it("tooltip names its bubble", () => {
    const instance = track(tooltip({ id: "save-hint", label: "Saves the draft" }));
    const bubble = append(instance.element);
    expect(bubble.id).toBe("save-hint");
  });

  it("scroll-area names its viewport", () => {
    const instance = track(scrollArea({ id: "list" }));
    const root = append(instance.element);
    expect(root.querySelector("[data-viewport]")?.id).toBe("list");
  });

  it("autocomplete derives its field, popup and listbox ids from the host's id", () => {
    const instance = track(autocomplete({ id: "fruit", options: ["Apple"] }));
    const root = append(instance.element);
    const input = root.querySelector("input")!;
    expect(input.id).toBe("fruit-input");
    expect(input.getAttribute("aria-controls")).toBe("fruit-popup");
    instance.api.open();
    expect(document.getElementById("fruit-listbox")?.getAttribute("role")).toBe("listbox");
  });

  it("command derives its field and listbox ids from the host's id", () => {
    const instance = track(
      command({
        id: "palette",
        groups: [{ id: "file", label: "File", items: [{ id: "save", label: "Save" }] }],
      }),
    );
    const root = append(instance.element);
    expect(root.querySelector("input")?.id).toBe("palette-input");
    instance.api.open();
    expect(document.getElementById("palette-listbox")?.getAttribute("role")).toBe("listbox");
    // Group labels are referenced by the group element, so they need ids too.
    expect(instance.element.ownerDocument.getElementById("palette-group-0")).not.toBeNull();
  });

  it("navigation-menu derives button and panel ids from the host's id", () => {
    const instance = track(
      navigationMenu({
        id: "bar",
        items: [{ id: "learn", label: "Learn", content: [{ tag: "p", children: ["Docs"] }] }],
      }),
    );
    const root = append(instance.element);
    const button = root.querySelector("button")!;
    expect(button.id).toBe("bar-learn");
    expect(button.getAttribute("aria-controls")).toBe("bar-learn-panel");
    expect(document.getElementById("bar-learn-panel")).not.toBeNull();
  });

  it("trigger-menu names its button", () => {
    const instance = track(triggerMenu({ id: "actions-trigger", triggerLabel: "Actions" }));
    const root = append(instance.element);
    expect(root.querySelector("button")?.id).toBe("actions-trigger");
  });

  it("select derives its listbox and option ids from the host's id", () => {
    const instance = track(select({ id: "pick", options: [{ value: "a", label: "A" }] }));
    append(instance.element);
    instance.api.open();
    // The panel is portalled into the layer root, so it is not a descendant.
    const panel = document.getElementById("pick-listbox");
    expect(panel?.getAttribute("role")).toBe("listbox");
    expect(panel?.querySelector("[role=option]")?.id).toBe("pick-option-0");
  });

  it("listbox derives its option ids from the host's id", () => {
    const instance = track(listbox({ id: "fruit", options: [{ value: "a", label: "A" }] }));
    const root = append(instance.element);
    expect(root.querySelector("[role=option]")?.id).toBe("fruit-option-0");
  });

  it("combobox derives its listbox and option ids from the host's id", () => {
    const instance = track(combobox({ id: "search", options: [{ value: "a", label: "A" }] }));
    const root = append(instance.element);
    // Closed: the listbox does not exist, so the input must not reference it.
    expect(root.querySelector("input")?.getAttribute("aria-controls")).toBeNull();
    instance.api.open();
    expect(document.getElementById("search-listbox")?.getAttribute("role")).toBe("listbox");
    expect(document.getElementById("search-option-0")?.getAttribute("role")).toBe("option");
  });

  it("generates the kit's format when the host passes no id", () => {
    const panel = append(track(dialog()).element);
    expect(panel.id).toMatch(/^ui-kit-dialog-\d+$/);
  });
});
