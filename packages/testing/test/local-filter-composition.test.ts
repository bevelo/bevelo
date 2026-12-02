// Sixteenth composition proof: a local command palette source with no combobox
// primitive. createLocalFilter owns query and ranking; roving owns keys after
// the host renders; the host owns rows and activation.

import { createLocalFilter, createRovingFocus } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("local-filter composition", () => {
  it("creation computes items without firing a change notification", () => {
    const calls: string[] = [];
    const filter = createLocalFilter({
      items: ["alpha"],
      textOf: (item) => item,
      onChange: (query) => calls.push(query),
    });
    expect(filter.items()).toEqual(["alpha"]);
    expect(calls).toEqual([]);
  });

  it("typing filters accents and case, then the host renders rows roving can walk", () => {
    const input = document.createElement("input");
    const list = document.createElement("div");
    document.body.append(input, list);
    const filter = createLocalFilter({ items: ["Café menu", "contribute"], textOf: (item) => item });
    filter.bindInput(input);
    const roving = createRovingFocus(list, { itemSelector: '[role="option"]' });
    const render = () => {
      list.innerHTML = "";
      for (const item of filter.items()) {
        const row = document.createElement("div");
        row.setAttribute("role", "option");
        row.textContent = item;
        list.append(row);
      }
      roving.refresh();
    };
    render();
    input.value = "cafe";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    render();
    expect(filter.items()).toEqual(["Café menu"]);
    expect(list.querySelectorAll('[role="option"]')).toHaveLength(1);
  });

  it("rank mode puts word starts ahead of middle matches without shuffling ties", () => {
    const filter = createLocalFilter({
      items: ["contribute", "Save and continue button", "button up"],
      textOf: (item) => item,
      mode: "rank",
    });
    filter.setQuery("but");
    expect(filter.items()).toEqual(["button up", "Save and continue button", "contribute"]);
  });

  it("refresh re-reads host items and imperative queries sync bound inputs", () => {
    let items = ["alpha"];
    const input = document.createElement("input");
    const filter = createLocalFilter({ items: () => items, textOf: (item) => item });
    filter.bindInput(input);
    items = ["alpha", "beta"];
    filter.refresh();
    expect(filter.items()).toEqual(["alpha", "beta"]);
    filter.setQuery("bet");
    expect(input.value).toBe("bet");
    expect(filter.items()).toEqual(["beta"]);
  });
});
