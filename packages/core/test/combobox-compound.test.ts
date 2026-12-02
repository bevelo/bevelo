// The composed combobox's behavior object: rows in document order, controlled
// fields left alone, and one notification per gesture.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createComboboxCompound } from "../src/bindings/combobox-compound";
import type { ComboboxCompoundProps } from "../src/bindings/combobox-compound";
import type { ComboboxReport } from "../src/primitives/combobox-logic";

afterEach(() => {
  document.body.innerHTML = "";
});

function setup(props: ComboboxCompoundProps = {}, init = {}) {
  const reports: ComboboxReport[] = [];
  const current = { ...props };
  const compound = createComboboxCompound({
    id: "cb",
    init,
    read: () => current,
    onReport: (report) => reports.push(report),
  });
  const list = document.createElement("div");
  document.body.append(list);
  const row = (value: string, label: string, disabled = false) => {
    const element = document.createElement("div");
    list.append(element);
    return { element, registration: compound.register({ value, label, disabled }, () => element) };
  };
  return { compound, reports, current, list, row };
}

describe("createComboboxCompound", () => {
  it("orders rows by the document, not by registration", () => {
    const { compound, list, row } = setup();
    const berlin = row("berlin", "Berlin");
    const oslo = row("oslo", "Oslo");
    list.prepend(oslo.element);
    expect(compound.visible().map((entry) => entry.value)).toEqual(["oslo", "berlin"]);
    expect(compound.key("ArrowDown")).toBe(true);
    expect(compound.activeValue()).toBe("oslo");
    expect(compound.activeId()).toBe(oslo.registration.id);
    berlin.registration.dispose();
    expect(compound.visible().map((entry) => entry.value)).toEqual(["oslo"]);
  });

  it("writes uncontrolled fields and leaves controlled ones to the host", () => {
    const { compound, reports, current, row } = setup({ multiple: true });
    row("a", "A");
    row("b", "B");
    compound.dispatch({ type: "toggle", value: "a" });
    expect(compound.values()).toEqual(["a"]);
    Object.assign(current, { value: ["b"] });
    compound.dispatch({ type: "toggle", value: "a" });
    expect(compound.values()).toEqual(["b"]);
    expect(reports.at(-1)).toEqual({ kind: "value", values: ["b", "a"], reason: "item-press" });
  });

  it("starts from the default value's label and notifies once per gesture", () => {
    const { compound, row } = setup({}, { defaultValue: "a", itemToLabel: (value: string) => value.toUpperCase() });
    row("a", "Alpha");
    expect(compound.query()).toBe("A");
    const listener = vi.fn();
    compound.subscribe(listener);
    compound.dispatch({ type: "toggle", value: "a" });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("select-all skips disabled rows and the api reads the selection", () => {
    const { compound, row } = setup({ multiple: true });
    row("a", "A");
    row("b", "B", true);
    row("c", "C");
    compound.selectAll();
    const api = compound.api(() => {});
    expect(api.getValue()).toEqual(["a", "c"]);
    expect(compound.selectAllState()).toEqual({ checked: true, indeterminate: false });
    api.setValue(null);
    expect(api.getValue()).toEqual([]);
  });

  it("filters rows by the query and counts the matches", () => {
    const { compound, row } = setup({ filter: "startsWith" });
    row("berlin", "Berlin");
    row("bern", "Bern");
    row("oslo", "Oslo");
    compound.dispatch({ type: "type", text: "ber" });
    expect(compound.matchingCount()).toBe(2);
    expect(compound.isOpen()).toBe(true);
  });
});
