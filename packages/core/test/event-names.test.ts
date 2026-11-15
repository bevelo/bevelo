import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  aliasesOf,
  canonicalEventName,
  eventAliasPairs,
  eventMapFor,
  isCanonicalEventName,
} from "../src/event-names";
import { defineComponent, prop, withEventAliases } from "../src/component";
import type { PropsOf } from "../src/component";
import { button } from "../src/components/button";
import { checkbox } from "../src/components/checkbox";
import { combobox } from "../src/components/combobox";
import { slider } from "../src/components/slider";
import { toolbar } from "../src/components/toolbar";

afterEach(() => {
  document.body.innerHTML = "";
});

function mount<Factory extends (props?: never) => { element: HTMLElement }>(
  factory: Factory,
  props: Record<string, unknown>,
) {
  const instance = (factory as unknown as (given: Record<string, unknown>) => {
    element: HTMLElement;
    props(): Record<string, unknown>;
  })(props);
  document.body.append(instance.element);
  return instance;
}

function press(element: Element): void {
  (element as HTMLElement).click();
}

describe("the event name table", () => {
  it("maps every alias to exactly one canonical name", () => {
    const seen = new Set<string>();
    for (const [alias, canonical] of eventAliasPairs()) {
      expect(canonicalEventName(alias)).toBe(canonical);
      expect(isCanonicalEventName(canonical)).toBe(true);
      expect(isCanonicalEventName(alias)).toBe(false);
      expect(seen.has(alias)).toBe(false);
      seen.add(alias);
    }
    expect(seen.size).toBeGreaterThan(0);
  });

  it("answers with the aliases of a canonical name, and nothing for a stranger", () => {
    expect(aliasesOf("onClick")).toContain("onPress");
    expect(aliasesOf("onChange")).toContain("onValueChange");
    expect(aliasesOf("onValueChange")).toEqual([]);
    expect(aliasesOf("onSomethingElse")).toEqual([]);
    expect(canonicalEventName("onClick")).toBeUndefined();
    expect(canonicalEventName("onSomethingElse")).toBeUndefined();
  });

  it("leaves the names that are already DOM-idiomatic alone", () => {
    // onOpenChange is the name the DOM uses; renaming it would be a rename, not
    // a translation, so it is neither canonical nor an alias here.
    expect(isCanonicalEventName("onOpenChange")).toBe(false);
    expect(canonicalEventName("onOpenChange")).toBeUndefined();
  });
});

describe("a component's schema", () => {
  it("declares the canonical prop, with its alias sitting right after it", () => {
    const keys = Object.keys(button.props);
    expect(keys).toContain("onClick");
    expect(keys.indexOf("onPress")).toBe(keys.indexOf("onClick") + 1);
  });

  it("marks the alias with the canonical prop it folds onto", () => {
    expect(button.props["onPress"]?.aliasOf).toBe("onClick");
    expect(button.props["onClick"]?.aliasOf).toBeUndefined();
  });

  it("gives the alias the canonical prop's type and default", () => {
    const props = button.props as Record<string, { kind: string; default: unknown }>;
    expect(props["onPress"]?.kind).toBe("fn");
    expect(props["onPress"]?.default).toBeUndefined();
    expect(props["onClick"]?.kind).toBe("fn");
  });

  it("adds only the alias a component actually had", () => {
    // onChange is a canonical name with ten aliases across the kit; button has
    // no change callback at all, so it must not grow one.
    expect(Object.keys(button.props)).not.toContain("onChange");
    expect(Object.keys(button.props)).not.toContain("onValueChange");
    expect(Object.keys(slider.props)).toContain("onValueChange");
    expect(Object.keys(slider.props)).not.toContain("onCheckedChange");
  });

  it("refuses a pair the table does not declare", () => {
    expect(() =>
      defineComponent({
        name: "mismatched",
        props: { onClick: prop.fn<() => void>().aliasedAs("onValueChange") },
        setup() {
          return { view: () => ({ tag: "p" }) };
        },
      }),
    ).toThrow(/"onValueChange" cannot be an alias of "onClick"/);
  });

  it("refuses a name that is not an alias at all", () => {
    expect(() =>
      defineComponent({
        name: "invented",
        props: { onClick: prop.fn<() => void>().aliasedAs("onTap") },
        setup() {
          return { view: () => ({ tag: "p" }) };
        },
      }),
    ).toThrow(/not an alias/);
  });

  it("expands a schema built by hand, so an adapter test can do the same", () => {
    const schema = withEventAliases(
      { onClick: prop.fn<(value: string) => void>().aliasedAs("onPress", "onAction") },
      "probe",
    );
    expect(Object.keys(schema)).toEqual(["onClick", "onPress", "onAction"]);
    expect(eventMapFor(schema)).toEqual({ onPress: "onClick", onAction: "onClick" });
  });
});

describe("both names dispatch the same event, with the same details", () => {
  it("button: onClick and onPress receive the identical press details", () => {
    const onClick = vi.fn();
    const onPress = vi.fn();
    const byCanonical = mount(button, { label: "Save", onClick });
    press(byCanonical.element);
    const byAlias = mount(button, { label: "Save", onPress });
    press(byAlias.element);

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onPress).toHaveBeenCalledTimes(1);
    const canonicalCall = onClick.mock.calls[0] ?? [];
    const aliasCall = onPress.mock.calls[0] ?? [];
    expect(canonicalCall[0]).toBeInstanceOf(Event);
    expect(aliasCall[0]).toBeInstanceOf(Event);
    expect(canonicalCall[1]).toEqual({ event: expect.anything(), source: "mouse" });
    expect(aliasCall[1]).toEqual({ event: expect.anything(), source: "mouse" });
  });

  it("checkbox: onChange and its alias receive the next checked state", () => {
    const onChange = vi.fn();
    const onCheckedChange = vi.fn();
    press(mount(checkbox, { label: "Accept", onChange }).element.querySelector("input")!);
    press(mount(checkbox, { label: "Accept", onCheckedChange }).element.querySelector("input")!);
    expect(onChange).toHaveBeenLastCalledWith(true);
    expect(onCheckedChange).toHaveBeenLastCalledWith(true);
  });

  it("slider: onChange and onValueChange receive the same value", () => {
    const onChange = vi.fn();
    const onValueChange = vi.fn();
    const step = (instance: { element: HTMLElement }) => {
      instance.element.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "ArrowRight" }));
    };
    step(mount(slider, { defaultValue: 10, step: 5, onChange }));
    step(mount(slider, { defaultValue: 10, step: 5, onValueChange }));
    expect(onChange).toHaveBeenLastCalledWith(15);
    expect(onValueChange).toHaveBeenLastCalledWith(15);
  });

  it("toolbar: onClick and its alias receive the activated item's value", () => {
    const onClick = vi.fn();
    const onAction = vi.fn();
    const items = [{ value: "bold", label: "Bold" }];
    press(mount(toolbar, { items, onClick }).element.querySelector("[data-value=bold]")!);
    press(mount(toolbar, { items, onAction }).element.querySelector("[data-value=bold]")!);
    expect(onClick).toHaveBeenLastCalledWith("bold");
    expect(onAction).toHaveBeenLastCalledWith("bold");
  });

  it("combobox: onInput and its alias receive the typed query", () => {
    const onInput = vi.fn();
    const onInputChange = vi.fn();
    const options = [{ value: "apple", label: "Apple" }];
    const type = (instance: { element: HTMLElement }) => {
      const input = instance.element.querySelector("[role=combobox]") as HTMLInputElement;
      input.value = "Ap";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };
    type(mount(combobox, { options, onInput }));
    type(mount(combobox, { options, onInputChange }));
    expect(onInput).toHaveBeenLastCalledWith("Ap");
    expect(onInputChange).toHaveBeenLastCalledWith("Ap");
  });
});

describe("a host passing both names", () => {
  it("gets one call per gesture, on the canonical name", () => {
    const onClick = vi.fn();
    const onPress = vi.fn();
    const instance = mount(button, { label: "Save", onClick, onPress });
    press(instance.element);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("gets one call even when only the alias would have fired it", () => {
    const onChange = vi.fn();
    const onCheckedChange = vi.fn();
    press(
      mount(checkbox, { label: "Accept", onChange, onCheckedChange }).element.querySelector(
        "input",
      )!,
    );
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onCheckedChange).not.toHaveBeenCalled();
  });

  it("sees both names hold the same callback in the resolved props", () => {
    const onPress = vi.fn();
    const instance = mount(button, { label: "Save", onPress });
    const props = instance.props();
    expect(props["onClick"]).toBe(onPress);
    expect(props["onPress"]).toBe(onPress);
  });

  it("keeps the pairing when a later update moves the callback", () => {
    const first = vi.fn();
    const second = vi.fn();
    const instance = button({ label: "Save", onClick: first });
    document.body.append(instance.element);
    instance.update({ label: "Save", onPress: second });
    press(instance.element);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});

describe("the adapters' side of the contract", () => {
  it("derives a component's alias map from the schema, not from a second list", () => {
    expect(eventMapFor(button.props)).toEqual({ onPress: "onClick" });
    expect(eventMapFor(checkbox.props)).toEqual({ onCheckedChange: "onChange" });
    expect(eventMapFor(combobox.props)).toEqual({
      onValueChange: "onChange",
      onInputChange: "onInput",
    });
    expect(eventMapFor(slider.props)).toEqual({ onValueChange: "onChange" });
  });

  it("only ever maps a name the table declares as an alias", () => {
    for (const factory of [button, checkbox, combobox, slider, toolbar]) {
      for (const [alias, canonical] of Object.entries(eventMapFor(factory.props))) {
        expect(canonicalEventName(alias)).toBe(canonical);
      }
    }
  });

  it("works for an adapter that feeds the historical schema prop, as Solid/Vue do", () => {
    // The Solid, Vue and Svelte wrappers still translate their host's onClick to
    // the prop the schema used to call it; core folds that onto the canonical
    // prop, so the old map keeps working without an adapter change.
    const host = vi.fn();
    const onPress = (...args: unknown[]) => host(...args);
    const instance = mount(button, { label: "Save", onPress });
    expect(instance.props()["onClick"]).toBe(onPress);
    press(instance.element);
    expect(host).toHaveBeenCalledTimes(1);
  });

  it("works for a host that sets the alias as a property, as the custom element does", () => {
    const onPress = vi.fn();
    const instance = mount(button, { label: "Save", onPress });
    expect(instance.props()["onPress"]).toBe(onPress);
    press(instance.element);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("types", () => {
  it("accepts either name, with the canonical prop's own handler type", () => {
    const props: PropsOf<typeof button.props> = {};
    const onClick: NonNullable<typeof props.onClick> = (_event, details) => {
      expect(details.source).toBe("mouse");
    };
    // The alias is the same type as the canonical prop: a handler authored for
    // one type-checks as the other, which is what a shared props object needs.
    const onPress: NonNullable<typeof props.onPress> = onClick;
    expect(typeof onPress).toBe("function");

    const toolbarProps: PropsOf<typeof toolbar.props> = {};
    const onAction: NonNullable<typeof toolbarProps.onAction> = (value) => void value;
    expect(typeof onAction).toBe("function");
  });
});
