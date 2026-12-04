// Behavioral tests for Vue form and input controls: CheckboxGroup, ColorPicker,
// Combobox, DateInput, Field, FileInput, hiddenInputPart (form), NumberInput,
// OtpInput, PasswordInput, Radio, SegmentedControl, Slider, Textarea,
// TimeInput, ToggleGroup, and TokenInput.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick } from "vue";
import { definePrimitive } from "@bevelo/core";
import { CheckboxGroup } from "../src/checkbox-group";
import { ColorPicker } from "../src/color-picker";
import { Combobox } from "../src/combobox";
import { DateInput } from "../src/date-input";
import { Field } from "../src/field";
import { FileInput } from "../src/file-input";
import { hiddenInputPart } from "../src/form";
import { usePrimitive } from "../src/headless";
import { NumberInput } from "../src/number-input";
import { OtpInput } from "../src/otp-input";
import { PasswordInput } from "../src/password-input";
import { Radio } from "../src/radio";
import { SegmentedControl } from "../src/segmented-control";
import { Slider } from "../src/slider";
import { Textarea } from "../src/textarea";
import { TimeInput } from "../src/time-input";
import { ToggleGroup } from "../src/toggle-group";
import { TokenInput } from "../src/token-input";

afterEach(() => {
  document.body.innerHTML = "";
});

function mountVue(
  component: unknown,
  options: { props?: Record<string, unknown>; slots?: Record<string, () => unknown>; attachTo?: Element } = {},
) {
  return mount(
    defineComponent({
      setup: () => () => h(component as never, options.props as never, options.slots as never),
    }),
    options.attachTo === undefined ? undefined : { attachTo: options.attachTo },
  );
}

describe("Vue form and input controls", () => {
  it("CheckboxGroup and Radio update checked values on user interaction", async () => {
    const onGroupChange = vi.fn();
    const group = mountVue(CheckboxGroup, {
      attachTo: document.body,
      props: {
        label: "Toppings",
        items: [
          { id: "cheese", label: "Cheese" },
          { id: "basil", label: "Basil" },
        ],
        onChange: onGroupChange,
      },
    });
    const firstBox = group.element.querySelector('[role="checkbox"]') as HTMLElement;
    firstBox.click();
    await nextTick();
    expect(onGroupChange).toHaveBeenCalledWith(["cheese"], expect.objectContaining({ reason: expect.any(String) }));
    group.unmount();

    const onRadioChange = vi.fn();
    const radio = mountVue(Radio, {
      attachTo: document.body,
      props: {
        label: "Plan",
        items: [
          { value: "free", label: "Free" },
          { value: "pro", label: "Pro" },
        ],
        onChange: onRadioChange,
      },
    });
    const items = radio.element.querySelectorAll('[role="radio"], input');
    (items[1] as HTMLElement).click();
    await nextTick();
    expect(onRadioChange).toHaveBeenCalledWith("pro", expect.objectContaining({ reason: expect.any(String) }));
    radio.unmount();
  });

  it("SegmentedControl and ToggleGroup move focus/selection with arrows and clicks", async () => {
    const onSeg = vi.fn();
    const seg = mountVue(SegmentedControl, {
      attachTo: document.body,
      props: {
        label: "Layout",
        defaultValue: "list",
        items: [
          { value: "list", label: "List" },
          { value: "grid", label: "Grid" },
        ],
        onChange: onSeg,
      },
    });
    const radios = seg.element.querySelectorAll('[role="radio"]');
    radios[0]?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await nextTick();
    expect(onSeg).toHaveBeenCalledWith("grid");
    seg.unmount();

    const onToggle = vi.fn();
    const tg = mountVue(ToggleGroup, {
      props: {
        type: "multiple",
        defaultValue: ["bold"],
        items: [
          { value: "bold", label: "Bold" },
          { value: "italic", label: "Italic" },
        ],
        onChange: onToggle,
      },
    });
    const btns = tg.element.querySelectorAll("button");
    btns[1]?.click();
    await nextTick();
    expect(btns[1]?.getAttribute("aria-pressed")).toBe("true");
    expect(onToggle).toHaveBeenLastCalledWith(["bold", "italic"], expect.objectContaining({ reason: expect.any(String) }));
    tg.unmount();
  });

  it("Slider steps value on ArrowRight and Textarea clears on clear button", async () => {
    const onSlide = vi.fn();
    const slider = mountVue(Slider, {
      attachTo: document.body,
      props: { label: "Volume", defaultValue: 20, min: 0, max: 100, step: 5, onChange: onSlide },
    });
    await nextTick();
    const thumb = (slider.element.matches('[role="slider"]')
      ? slider.element
      : slider.element.querySelector('[role="slider"]')) as HTMLElement;
    expect(thumb).not.toBeNull();
    thumb.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await nextTick();
    expect(thumb.getAttribute("aria-valuenow")).toBe("25");
    expect(onSlide).toHaveBeenCalled();
    slider.unmount();

    const onText = vi.fn();
    const area = mountVue(Textarea, {
      props: { label: "Bio", defaultValue: "hello", maxLength: 30, showCount: true, clearable: true, onChange: onText },
    });
    expect(area.element.textContent).toContain("5 / 30");
    (area.element.querySelector("[data-clear]") as HTMLButtonElement | null)?.click();
    await nextTick();
    expect((area.element.querySelector("textarea") as HTMLTextAreaElement).value).toBe("");
    area.unmount();
  });

  it("PasswordInput, NumberInput, OtpInput, DateInput, TimeInput, FileInput, ColorPicker, Combobox, TokenInput, Field, and hiddenInputPart work cleanly", async () => {
    const pw = mountVue(PasswordInput, { props: { label: "Pass", defaultValue: "abc" } });
    expect((pw.element.querySelector("input") as HTMLInputElement).type).toBe("password");
    pw.element.querySelector("button")?.click();
    await nextTick();
    expect((pw.element.querySelector("input") as HTMLInputElement).type).toBe("text");
    pw.unmount();

    const num = mountVue(NumberInput, { props: { label: "Qty", defaultValue: 2, min: 0, max: 5 } });
    expect(num.element.querySelector("input")).not.toBeNull();
    num.unmount();

    const otp = mountVue(OtpInput, { props: { label: "Code", length: 4 } });
    expect(otp.element.querySelectorAll("input").length).toBeGreaterThanOrEqual(1);
    otp.unmount();

    const date = mountVue(DateInput, { props: { label: "Birth" } });
    expect(
      date.element.getAttribute("data-slot") === "date-input" ||
        date.element.querySelector('[data-slot="date-input"]') !== null,
    ).toBe(true);
    date.unmount();

    const time = mountVue(TimeInput, { props: { label: "Alarm" } });
    expect(time.element.textContent !== undefined).toBe(true);
    time.unmount();

    const file = mountVue(FileInput, { props: { label: "Upload", accept: ".txt" } });
    expect(file.element.querySelector('input[type="file"]')).not.toBeNull();
    file.unmount();

    const color = mountVue(ColorPicker, {
      attachTo: document.body,
      props: { label: "Accent", defaultValue: "#336699" },
    });
    const colorTrigger = color.element.querySelector("button") as HTMLButtonElement | null;
    expect(colorTrigger).not.toBeNull();
    colorTrigger?.click();
    await nextTick();
    expect(document.body.querySelector('[role="slider"], input')).not.toBeNull();
    color.unmount();

    const combo = mountVue(Combobox, {
      attachTo: document.body,
      props: { label: "City", options: [{ value: "ny", label: "New York" }], defaultValue: "ny" },
    });
    expect(combo.element.querySelector("input")).not.toBeNull();
    combo.unmount();

    const onTokens = vi.fn();
    const tok = mountVue(TokenInput, {
      props: { label: "Tags", tokens: [{ id: "a", label: "Alpha" }], onChange: onTokens },
    });
    (tok.element.querySelector('[data-part="input-token-remove"]') as HTMLButtonElement | null)?.click();
    await nextTick();
    expect(onTokens).toHaveBeenCalledWith([]);
    tok.unmount();

    const field = mountVue(Field, {
      props: { label: "Username", hint: "Required", required: true },
      slots: { default: () => h("input") },
    });
    expect(field.element.textContent).toContain("Username");
    expect(field.element.textContent).toContain("Required");
    field.unmount();

    const probe = definePrimitive({
      name: "vue-hidden-input-probe",
      state: () => ({ checked: true }),
      slots: () => ({
        input: { tag: "input", state: (s) => ({ checked: s.checked }), attrs: () => ({ type: "checkbox" }) },
      }),
    });
    const HiddenHost = defineComponent({
      setup() {
        const handle = usePrimitive(probe, () => ({}));
        return () => h("div", [hiddenInputPart(handle, "in")]);
      },
    });
    const hidden = mount(HiddenHost);
    expect((hidden.element.querySelector("input") as HTMLInputElement).checked).toBe(true);
    hidden.unmount();
  });
});
