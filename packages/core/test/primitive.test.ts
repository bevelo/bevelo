import { describe, expect, it } from "vite-plus/test";
import { definePrimitive } from "../src/primitive";
import { switchPrimitive } from "../src/primitives/switch";

// The kernel's contract, exercised without a view or an adapter: a press with
// two names, a value the host owns, and one part name that repeats.

type PressDetails = { source: "mouse" | "keyboard" | "programmatic" };

type PressOptions = {
  disabled?: boolean;
  onClick?: (event: Event, details: PressDetails) => void;
  onPress?: (event: Event, details: PressDetails) => void;
  onAction?: (event: Event, details: PressDetails) => void;
};

const pressPrimitive = definePrimitive<
  PressOptions,
  { presses: number },
  { press(): void }
>({
  name: "fixture-press",
  defaults: { disabled: false },
  optionNames: ["disabled", "onClick", "onPress", "onAction"],
  aliasedAs: { onClick: ["onPress", "onAction"] },
  state: () => ({ presses: 0 }),
  api: ({ get, set, options, emit }) => ({
    press() {
      if (options().disabled === true) {
        return;
      }
      set({ presses: get().presses + 1 });
      emit("onClick", new Event("click"), { source: "programmatic" });
    },
  }),
  slots: (state) => ({
    root: {
      tag: "button",
      attrs: () => ({ "data-presses": state.presses }),
      on: (_state, _options, ctx) => ({ click: () => ctx.api.press() }),
    },
  }),
});

type ValueOptions = {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
};

const valuePrimitive = definePrimitive<
  ValueOptions,
  { value: string },
  { setValue(value: string): void; getValue(): string }
>({
  name: "fixture-value",
  defaults: { defaultValue: "a" },
  optionNames: ["value", "defaultValue", "onChange"],
  controlled: ["value"],
  state: (options) => ({ value: options.value ?? options.defaultValue ?? "" }),
  // A sync that writes the controlled field: only the host's option may.
  sync: (options) => ({ value: options.defaultValue ?? "" }),
  api: ({ get, set, emit }) => ({
    setValue(value) {
      set({ value });
      emit("onChange", value);
    },
    getValue: () => get().value,
  }),
  slots: () => ({
    root: { attrs: (state) => ({ "data-value": state.value }) },
  }),
});

type StarOptions = { count?: number; onPick?: (index: number) => void };

const starPrimitive = definePrimitive<
  StarOptions,
  { selected: number },
  { pick(index: number): void }
>({
  name: "fixture-star",
  defaults: { count: 3 },
  optionNames: ["count", "onPick"],
  state: () => ({ selected: 0 }),
  api: ({ set, options }) => ({
    pick(index) {
      set({ selected: index + 1 });
      options().onPick?.(index);
    },
  }),
  slots: (state, options) => ({
    star: {
      tag: "span",
      when: (_state, _options, address) => (address.index ?? 0) < (options.count ?? 0),
      state: (_state, _options, address) => ({
        index: address.index ?? -1,
        filled: (address.index ?? 0) < state.selected,
      }),
      attrs: (_state, _options, address) => ({
        "data-part": "star",
        "data-index": address.index ?? 0,
        "aria-checked": (address.index ?? 0) < state.selected ? "true" : "false",
        ...(address.scope === undefined ? {} : { "data-scope": address.scope }),
      }),
      on: (_state, _options, ctx, address) => ({
        click: () => ctx.api.pick(address.index ?? 0),
      }),
    },
  }),
});

describe("controlled values", () => {
  it("keeps an uncontrolled field writable", () => {
    const changes: boolean[] = [];
    const instance = switchPrimitive({
      defaultChecked: true,
      onChange: (checked) => changes.push(checked),
    });

    instance.api.toggle();

    expect(instance.get().checked).toBe(false);
    expect(changes).toEqual([false]);
  });

  it("reports a controlled gesture without writing the field", () => {
    const changes: boolean[] = [];
    const instance = switchPrimitive({
      checked: true,
      onChange: (checked) => changes.push(checked),
    });

    instance.api.toggle();
    expect(instance.get().checked).toBe(true);
    expect(changes).toEqual([false]);

    instance.update({ checked: false });
    expect(instance.get().checked).toBe(false);
  });

  it("does not release a controlled field when the option becomes undefined", () => {
    const changes: boolean[] = [];
    const instance = switchPrimitive({
      checked: true,
      onChange: (checked) => changes.push(checked),
    });

    instance.update({ checked: undefined });
    instance.api.toggle();

    expect(instance.get().checked).toBe(true);
    expect(changes).toEqual([false]);

    instance.update({ checked: true });
    expect(instance.get().checked).toBe(true);
  });

  it("becomes controlled when a later update first supplies the option", () => {
    const changes: boolean[] = [];
    const instance = switchPrimitive({
      defaultChecked: false,
      onChange: (checked) => changes.push(checked),
    });

    instance.update({ checked: true });
    instance.api.toggle();

    expect(instance.get().checked).toBe(true);
    expect(changes).toEqual([false]);
  });

  it("treats an explicit undefined option as not supplied at creation", () => {
    const instance = switchPrimitive({ checked: undefined, defaultChecked: true });

    instance.api.toggle();

    expect(instance.get().checked).toBe(false);
  });

  it("does not let an explicit initial undefined erase a primitive default", () => {
    const instance = starPrimitive({ count: undefined });

    expect(instance.part("star", { index: 2 })).toBeDefined();
  });

  it("does not let sync overwrite a controlled field", () => {
    const changes: string[] = [];
    const instance = valuePrimitive({
      value: "host",
      onChange: (value) => changes.push(value),
    });

    expect(instance.get().value).toBe("host");

    // sync returns "a" from defaultValue on every update; the host's "next"
    // must be the value that lands.
    instance.update({ value: "next" });
    expect(instance.get().value).toBe("next");

    instance.api.setValue("local");
    expect(instance.get().value).toBe("next");
    expect(changes).toEqual(["local"]);
    expect(instance.part("root")?.attrs["data-value"]).toBe("next");
  });

  it("still lets sync write a field the host does not control", () => {
    const instance = valuePrimitive({ defaultValue: "a" });

    instance.update({ defaultValue: "c" });

    expect(instance.get().value).toBe("c");
  });
});

describe("event aliases", () => {
  it("folds one alias onto the canonical option and calls it once", () => {
    const calls: string[] = [];
    const instance = pressPrimitive({ onPress: () => calls.push("press") });

    expect(instance.options().onClick).toBe(instance.options().onPress);

    instance.api.press();

    expect(calls).toEqual(["press"]);
  });

  it("lets the canonical name win when both are passed", () => {
    const calls: string[] = [];
    const instance = pressPrimitive({
      onClick: () => calls.push("click"),
      onPress: () => calls.push("press"),
    });

    expect(instance.options().onPress).toBe(instance.options().onClick);

    instance.api.press();

    expect(calls).toEqual(["click"]);
  });

  it("passes each event's own payload through emit", () => {
    let source: string | undefined;
    const instance = pressPrimitive({
      onClick: (_event, details) => {
        source = details.source;
      },
    });

    instance.api.press();
    expect(source).toBe("programmatic");

    source = undefined;
    expect(instance.emit("onPress", new Event("click"), { source: "keyboard" })).toBe(true);
    expect(source).toBe("keyboard");
  });

  it("returns false when no callback is declared", () => {
    const instance = pressPrimitive({});

    expect(instance.emit("onClick", new Event("click"), { source: "mouse" })).toBe(false);
  });

  it("replaces an aliased callback when the canonical option arrives", () => {
    const calls: string[] = [];
    const instance = pressPrimitive({ onPress: () => calls.push("press") });

    instance.update({ onClick: () => calls.push("click") });
    instance.api.press();

    expect(calls).toEqual(["click"]);
  });

  it("clears the group when both names are removed", () => {
    const calls: string[] = [];
    const instance = pressPrimitive({ onPress: () => calls.push("press") });

    instance.update({ onClick: undefined, onPress: undefined });
    instance.api.press();

    expect(calls).toEqual([]);
    expect(instance.options().onClick).toBeUndefined();
  });

  it("lists alias names as options the host may pass", () => {
    const implicit = definePrimitive<
      { onClick?: () => void; onPress?: () => void },
      { ok: boolean }
    >({
      name: "fixture-alias-names",
      aliasedAs: { onClick: ["onPress"] },
      state: () => ({ ok: true }),
      slots: () => ({}),
    });

    expect(pressPrimitive.optionNames).toEqual(
      expect.arrayContaining(["onClick", "onPress", "onAction"]),
    );
    expect(implicit.optionNames).toEqual(["onClick", "onPress"]);
  });

  it("rejects an alias event-names does not declare", () => {
    expect(() =>
      definePrimitive<{ onClick?: () => void; onWibble?: () => void }, { ok: boolean }>({
        name: "invalid-alias",
        // @ts-expect-error — onWibble is not an alias of onClick in event-names.
        aliasedAs: { onClick: ["onWibble"] },
        state: () => ({ ok: true }),
        slots: () => ({}),
      }),
    ).toThrow(/onWibble/);
  });

  it("rejects a canonical name event-names does not declare", () => {
    expect(() =>
      definePrimitive<{ onWibble?: () => void }, { ok: boolean }>({
        name: "invalid-canonical",
        // @ts-expect-error — onWibble is not a canonical event name.
        aliasedAs: { onWibble: [] },
        state: () => ({ ok: true }),
        slots: () => ({}),
      }),
    ).toThrow(/canonical event name/);
  });

  it("rejects the same alias declared twice", () => {
    expect(() =>
      definePrimitive<{ onClick?: () => void; onPress?: () => void }, { ok: boolean }>({
        name: "duplicate-alias",
        aliasedAs: { onClick: ["onPress", "onPress"] },
        state: () => ({ ok: true }),
        slots: () => ({}),
      }),
    ).toThrow(/declared as an alias twice/);
  });

  it("types the emit payload from the option it calls", () => {
    if (false) {
      const instance = pressPrimitive({});
      // @ts-expect-error — the details argument is required.
      instance.emit("onClick", new Event("click"));
      // @ts-expect-error — onChange receives a boolean, not a string.
      switchPrimitive({}).emit("onChange", "yes");
    }
    expect(true).toBe(true);
  });
});

describe("indexed and scoped parts", () => {
  it("gives every repetition its own state, attributes and handler", () => {
    const picked: number[] = [];
    const instance = starPrimitive({ count: 3, onPick: (index) => picked.push(index) });

    const first = instance.part("star", 0);
    const second = instance.part("star", { index: 1 });
    const third = instance.part("star", { index: 2, scope: "row" });

    expect(first?.attrs["data-index"]).toBe(0);
    expect(second?.attrs["data-index"]).toBe(1);
    expect(third?.attrs["data-index"]).toBe(2);
    expect(first?.index).toBe(0);
    expect(third?.scope).toBe("row");
    expect(third?.attrs["data-scope"]).toBe("row");
    expect(first?.state).toEqual({ index: 0, filled: false });

    second?.on["click"]?.(new Event("click"));

    expect(picked).toEqual([1]);
    expect(instance.get().selected).toBe(2);
    expect(instance.part("star", 0)?.attrs["aria-checked"]).toBe("true");
    expect(instance.part("star", 1)?.attrs["aria-checked"]).toBe("true");
    expect(instance.part("star", 2)?.attrs["aria-checked"]).toBe("false");

    // Each repetition closes over its own index.
    expect(first?.on["click"]).not.toBe(second?.on["click"]);
    first?.on["click"]?.(new Event("click"));
    third?.on["click"]?.(new Event("click"));
    expect(picked).toEqual([1, 0, 2]);
    expect(instance.get().selected).toBe(3);
  });

  it("leaves a one-per-name part unaddressed", () => {
    const instance = starPrimitive({ count: 1 });
    const plain = instance.part("star");

    expect(plain?.index).toBeUndefined();
    expect(plain?.scope).toBeUndefined();
    expect(switchPrimitive({}).part("thumb")?.attrs["data-part"]).toBe("thumb");
  });

  it("passes a scope without an index through to the slot", () => {
    const instance = starPrimitive({ count: 1 });
    const scoped = instance.part("star", { scope: "row" });

    expect(scoped?.index).toBeUndefined();
    expect(scoped?.scope).toBe("row");
    expect(scoped?.attrs["data-scope"]).toBe("row");
  });

  it("omits a repetition the slot excludes", () => {
    const instance = starPrimitive({ count: 3 });

    expect(instance.part("star", 3)).toBeUndefined();
    expect(instance.part("missing")).toBeUndefined();
  });

  it("rejects an index that is not a position", () => {
    const instance = starPrimitive({ count: 3 });

    expect(() => instance.part("star", -1)).toThrow(/non-negative integer/);
    expect(() => instance.part("star", 1.5)).toThrow(/non-negative integer/);
  });
});

describe("instance lifecycle", () => {
  it("notifies subscribers per change and stops when they leave or it disposes", () => {
    const instance = switchPrimitive({ defaultChecked: false });
    const seen: number[] = [];
    const unsubscribe = instance.subscribe(() => seen.push(instance.version()));
    const before = instance.version();

    instance.api.toggle();
    expect(instance.version()).toBe(before + 1);
    expect(seen).toEqual([before + 1]);

    unsubscribe();
    instance.api.toggle();
    expect(seen).toHaveLength(1);

    instance.subscribe(() => seen.push(instance.version()));
    instance.dispose();
    instance.api.toggle();
    expect(seen).toHaveLength(1);
  });

  it("restores definition defaults when update() passes undefined for a defaulted option", () => {
    const instance = starPrimitive({ count: 7 });
    expect(instance.options().count).toBe(7);
    instance.update({ count: undefined });
    expect(instance.options().count).toBe(3);
    expect(instance.part("star", { index: 2 })).toBeDefined();
    instance.dispose();
  });
});
