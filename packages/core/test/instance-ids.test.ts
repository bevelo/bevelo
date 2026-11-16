// One id contract, every component that owns ids: a host `id` wins, a generated
// id follows the kit's format (`ui-kit-<component>-<n>`, or `-<seed>` when the
// adapter seeded the pass), and allocation is lazy so a host that passes an id
// consumes no counter value.
//
// This file exists because that contract was true for nine components, absent for
// six, and implemented four different ways. It is the test that would have caught
// the drift.
//
// The last two blocks are the other half of it: a description is a function of
// its props (not of what was rendered before it), and a seeded pass is unique in
// the document while still being identical on the server and the client. Both
// were false while ids came from one module-level counter.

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
import { createIdSequence, createInstanceId, instanceIdFor, lazyInstanceId, withIdSequence } from "../src/id";
import { childrenToMarkup, toMarkup } from "../src/markup";
import type { Description } from "../src/render";
import type { IdOptions } from "../src/id";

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

/** Every id attribute in a description, in tree order. */
function idsIn(description: Description, into: string[] = []): string[] {
  const id = description.attrs?.["id"];
  if (typeof id === "string" && id !== "") {
    into.push(id);
  }
  for (const child of description.children ?? []) {
    if (typeof child === "object" && child !== null) {
      idsIn(child, into);
    }
  }
  return into;
}

/** The ids of a markup string, in document order. */
function idsInMarkup(markup: string): string[] {
  return [...markup.matchAll(/ id="([^"]*)"/gu)].map((match) => match[1] as string);
}

/** Every id in a live element, in document order. */
function idsInElement(element: HTMLElement): string[] {
  return [...element.querySelectorAll("[id]")].map((node) => node.id);
}

/**
 * A page of two scroll areas under one root, described in a given order.
 *
 * A core "page" is a host's own composition — core has no page renderer — so the
 * root here is a plain element and the two components are its children, which is
 * the shape `childrenToMarkup` serialises and the shape a host describes.
 */
function page(order: "notes-then-archive" | "archive-then-notes", options: IdOptions = {}) {
  const notes = () => scrollArea.describe({ label: "Notes" }, options);
  const archive = () => scrollArea.describe({ label: "Archive" }, options);
  const passes = order === "notes-then-archive" ? [notes(), archive()] : [archive(), notes()];
  return {
    description: { tag: "main", children: passes.map((pass) => pass.description) },
    passes,
  };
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

describe("a description is a function of its props", () => {
  it("describes the same tree the same way whatever order it was described in", () => {
    const first = page("notes-then-archive");
    const second = page("archive-then-notes");
    try {
      // The same two components, described in the other order: each one's own
      // markup has to be unchanged. The old module-level counter made the
      // second-described scroll area `-2`, so the same component carried
      // different ids depending on what had been described before it.
      const [notesFirst, archiveFirst] = first.passes;
      const [archiveSecond, notesSecond] = second.passes;
      expect(toMarkup(notesSecond!.description)).toBe(toMarkup(notesFirst!.description));
      expect(toMarkup(archiveSecond!.description)).toBe(toMarkup(archiveFirst!.description));
      expect(idsIn(notesSecond!.description)).toEqual(["ui-kit-scroll-area-1"]);
      expect(idsIn(second.description)).toEqual(idsIn(first.description).sort());
    } finally {
      for (const pass of [...first.passes, ...second.passes]) {
        pass.dispose();
      }
    }
  });

  it("gives the same props the same ids and markup, however often it is described", () => {
    const options = { label: "Notes" };
    const descriptions = [0, 1, 2].map(() => scrollArea.describe({ ...options }));
    try {
      // Serialised rather than deep-equal: a description carries the refs the
      // renderer hands it, and a ref is a fresh closure per instance.
      const [first, ...rest] = descriptions;
      for (const pass of rest) {
        expect(toMarkup(pass.description)).toBe(toMarkup(first!.description));
      }
      // The exact ids, not just equality: what is inside one description is
      // deterministic, which is what a failing test needs to reproduce.
      expect(idsIn(first!.description)).toEqual(["ui-kit-scroll-area-1"]);
    } finally {
      for (const pass of descriptions) {
        pass.dispose();
      }
    }
  });

  it("does not let an open panel consume a different sequence than the inline render", () => {
    // A dialog's panel is portalled on the client but inline in the description,
    // so the description the server sends and the first client view must name the
    // same panel — that is the sequence a portal could otherwise reorder.
    const pass = dialog.describe({ label: "Sign in", defaultOpen: true });
    try {
      expect(idsIn(pass.description)).toEqual(["ui-kit-dialog-1"]);
    } finally {
      pass.dispose();
    }
  });
});

describe("a pass with an id seed", () => {
  it("builds ids from the seed and numbers a second id for one prefix after it", () => {
    const sequence = createIdSequence("r1");
    expect(sequence.next("probe")).toBe("ui-kit-probe-r1");
    expect(sequence.next("other-probe")).toBe("ui-kit-other-probe-r1");
    expect(sequence.next("probe")).toBe("ui-kit-probe-r1-2");
    // No seed is the old format, and an empty seed is no seed rather than
    // `ui-kit-probe-`.
    expect(createIdSequence().next("probe")).toBe("ui-kit-probe-1");
    expect(createIdSequence("").next("probe")).toBe("ui-kit-probe-1");
  });

  it("runs a pass inside its own sequence and restores the document's after", () => {
    const before = createInstanceId("sequence-probe");
    const inside = withIdSequence(createIdSequence(), () => createInstanceId("sequence-probe"));
    const after = createInstanceId("sequence-probe");
    expect(inside).toBe("ui-kit-sequence-probe-1");
    // The document's own counter did not move, so an instance mounted outside a
    // pass keeps getting new numbers.
    expect(Number(after.split("-").at(-1))).toBe(Number(before.split("-").at(-1)) + 1);

    // A pass that throws restores the previous sequence too.
    expect(() =>
      withIdSequence(createIdSequence(), () => {
        throw new Error("boom");
      }),
    ).toThrow("boom");
    expect(createInstanceId("sequence-probe")).toBe(`ui-kit-sequence-probe-${Number(after.split("-").at(-1)) + 1}`);
  });

  it("describes a page for the server, then creates it for the client, and the ids agree", () => {
    const seeds = ["r1", "r2"];
    const passes = seeds.map((idSeed) => scrollArea.describe({ label: "Notes" }, { idSeed }));
    let serverIds: string[];
    try {
      serverIds = idsInMarkup(childrenToMarkup(passes.map((pass) => pass.description)));
    } finally {
      for (const pass of passes) {
        pass.dispose();
      }
    }
    // The seed is what keeps two instances of one component apart in a document:
    // without it both are `ui-kit-scroll-area-1`.
    expect(serverIds).toEqual(["ui-kit-scroll-area-r1", "ui-kit-scroll-area-r2"]);

    // The client's first view of the same instances: a live element per seed.
    const mounts = seeds.map((idSeed) => track(scrollArea({ label: "Notes" }, { idSeed })));
    const clientIds = mounts.flatMap((instance) => idsInElement(append(instance.element)));
    // Same ids on both sides, and no id twice: the document's ids are unique even
    // though the two instances are the same component with the same props.
    expect(clientIds).toEqual(serverIds);
    expect(new Set(serverIds).size).toBe(serverIds.length);
  });

  it("keeps the ids of instances a host mounts by hand distinct without a seed", () => {
    // No seed and no server render: the ids come from the document's counter, so
    // two hand-mounted scroll areas are still two different ids.
    const mounts = [
      track(scrollArea({ label: "First" })),
      track(scrollArea({ label: "Second" })),
    ];
    const ids = mounts.flatMap((instance) => idsInElement(append(instance.element)));
    expect(ids).toHaveLength(2);
    expect(ids[0]).toMatch(/^ui-kit-scroll-area-\d+$/);
    expect(ids[1]).not.toBe(ids[0]);
  });
});
