// React event names on the real components.
//
// A React host reaches for the DOM idiom (`onClick`, `onChange`); the kit's schema
// names the callback after what happened (`onPress`, `onCheckedChange`). Each
// wrapper declares the alias, and the adapter feeds the schema prop a forwarder
// that hands the host exactly the arguments the schema prop passes. These tests
// pin that seam: the alias works, the schema name still works, both given means
// the React name wins, and a disabled component still refuses (the translation
// changes nothing about behaviour).

import { act } from "react";
import { Button as ButtonFromSubpath } from "@ui-kit/react/button";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, prop } from "@ui-kit/core";
import { createReactComponent } from "../src/component";
import { Button } from "../src/button";
import { Checkbox } from "../src/checkbox";
import { Combobox } from "../src/combobox";
import { Input } from "../src/input";
import { Radio } from "../src/radio";
import { Rating } from "../src/rating";
import { Select } from "../src/select";
import { Slider } from "../src/slider";
import { Switch } from "../src/switch";
import { Textarea } from "../src/textarea";
import { Toggle } from "../src/toggle";
import { TokenInput } from "../src/token-input";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

function bySelector<T extends Element = HTMLElement>(
  view: { container: HTMLElement },
  selector: string,
): T {
  const element = view.container.querySelector(selector);
  if (element === null) {
    throw new Error("expected " + selector + " to be rendered");
  }
  return element as T;
}

function press(element: Element): void {
  act(() => {
    (element as HTMLElement).click();
  });
}

function key(element: Element, init: KeyboardEventInit): void {
  act(() => {
    element.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...init }));
  });
}

function type(element: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  act(() => {
    element.value = value;
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("Button: onClick feeds onPress", () => {
  it("fires onClick with the press details the schema passes", () => {
    const onClick = vi.fn();
    const view = render(<Button label="Save" onClick={onClick} />);
    press(bySelector(view, "button"));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0]?.[1]).toEqual({ event: expect.anything(), source: "mouse" });
    view.unmount();
  });

  it("hands onClick the native event as its first argument", () => {
    const onClick = vi.fn();
    const view = render(<Button label="Save" onClick={onClick} />);
    press(bySelector(view, "button"));
    expect(onClick.mock.calls[0]?.[0]).toBeInstanceOf(Event);
    view.unmount();
  });

  it("keeps the schema name working when it is the only one passed", () => {
    const onPress = vi.fn();
    const view = render(<Button label="Save" onPress={onPress} />);
    press(bySelector(view, "button"));
    expect(onPress).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("prefers the React name when the host passes both", () => {
    const onClick = vi.fn();
    const onPress = vi.fn();
    const view = render(<Button label="Save" onClick={onClick} onPress={onPress} />);
    press(bySelector(view, "button"));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onPress).not.toHaveBeenCalled();
    view.unmount();
  });

  it("still suppresses a disabled button, so behaviour is unchanged", () => {
    const onClick = vi.fn();
    const view = render(<Button label="Save" disabled onClick={onClick} />);
    press(bySelector(view, "button"));
    expect(onClick).not.toHaveBeenCalled();
    view.unmount();
  });

  it("composes with JSX children: the alias fires and the content renders", () => {
    const onClick = vi.fn();
    const view = render(
      <Button onClick={onClick}>
        <span data-part="icon">Save</span> file
      </Button>,
    );
    const button = bySelector(view, "button");
    expect(button.querySelector("[data-part='icon']")?.textContent).toBe("Save");
    press(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("uses the handler from the latest render", () => {
    const first = vi.fn();
    const second = vi.fn();
    const view = render(<Button label="Save" onClick={first} />);
    view.rerender(<Button label="Save" onClick={second} />);
    press(bySelector(view, "button"));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    view.unmount();
  });
});

describe("form controls: onChange feeds the value callback", () => {
  it("Checkbox onChange reports the next checked state", () => {
    const onChange = vi.fn();
    const view = render(<Checkbox label="Accept" onChange={onChange} />);
    const input = bySelector<HTMLInputElement>(view, "input");
    press(input);
    expect(onChange).toHaveBeenLastCalledWith(true);
    press(input);
    expect(onChange).toHaveBeenLastCalledWith(false);
    view.unmount();
  });

  it("Checkbox onChange is not called while disabled", () => {
    const onChange = vi.fn();
    const view = render(<Checkbox label="Accept" disabled onChange={onChange} />);
    press(bySelector(view, "input"));
    expect(onChange).not.toHaveBeenCalled();
    view.unmount();
  });

  it("Switch onChange reports the next checked state", () => {
    const onChange = vi.fn();
    const view = render(<Switch label="Wifi" onChange={onChange} />);
    press(bySelector(view, "[role=switch]"));
    expect(onChange).toHaveBeenLastCalledWith(true);
    view.unmount();
  });

  it("Toggle onChange reports the next pressed state", () => {
    const onChange = vi.fn();
    const view = render(<Toggle label="Bold" onChange={onChange} />);
    press(bySelector(view, "[aria-pressed]"));
    expect(onChange).toHaveBeenLastCalledWith(true);
    view.unmount();
  });

  it("Radio onChange reports the chosen value", () => {
    const onChange = vi.fn();
    const view = render(
      <Radio
        label="Size"
        items={[
          { value: "sm", label: "Small" },
          { value: "lg", label: "Large" },
        ]}
        onChange={onChange}
      />,
    );
    const radios = view.container.querySelectorAll("[role=radio]");
    press(radios[1]!);
    expect(onChange).toHaveBeenLastCalledWith("lg");
    view.unmount();
  });

  it("Input onChange reports the typed value", () => {
    const onChange = vi.fn();
    const view = render(<Input label="Name" onChange={onChange} />);
    type(bySelector<HTMLInputElement>(view, "input"), "Hello");
    expect(onChange).toHaveBeenLastCalledWith("Hello");
    view.unmount();
  });

  it("Textarea onChange reports the typed value", () => {
    const onChange = vi.fn();
    const view = render(<Textarea label="Notes" onChange={onChange} />);
    type(bySelector<HTMLTextAreaElement>(view, "textarea"), "Long note");
    expect(onChange).toHaveBeenLastCalledWith("Long note");
    view.unmount();
  });

  it("Slider onChange reports the value after a keyboard step", () => {
    const onChange = vi.fn();
    const view = render(<Slider defaultValue={10} step={5} onChange={onChange} />);
    key(bySelector(view, "[role=slider]"), { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith(15);
    view.unmount();
  });

  it("Rating onChange reports the clicked value", () => {
    const onChange = vi.fn();
    const view = render(<Rating label="Quality" onChange={onChange} />);
    const stars = view.container.querySelectorAll("[data-part=star]");
    press(stars[2]!);
    expect(onChange).toHaveBeenLastCalledWith(3);
    view.unmount();
  });

  it("Select onChange reports the chosen option", () => {
    const onChange = vi.fn();
    const view = render(
      <Select
        label="Fruit"
        options={[
          { value: "apple", label: "Apple" },
          { value: "pear", label: "Pear" },
        ]}
        onChange={onChange}
      />,
    );
    press(bySelector(view, "[role=combobox]"));
    const option = document.querySelector("[role=option][data-value='pear']");
    expect(option).not.toBeNull();
    press(option!);
    expect(onChange).toHaveBeenLastCalledWith("pear");
    view.unmount();
  });

  it("Combobox onInput reports the typed query", () => {
    const onInput = vi.fn();
    const view = render(
      <Combobox
        label="Fruit"
        options={[
          { value: "apple", label: "Apple" },
          { value: "pear", label: "Pear" },
        ]}
        onInput={onInput}
      />,
    );
    type(bySelector<HTMLInputElement>(view, "[role=combobox]"), "Pe");
    expect(onInput).toHaveBeenLastCalledWith("Pe");
    view.unmount();
  });

  it("TokenInput onChange reports the committed tokens", () => {
    const onChange = vi.fn();
    const view = render(<TokenInput label="Tags" onChange={onChange} />);
    const field = bySelector<HTMLInputElement>(view, "input[data-field]");
    type(field, "alpha");
    key(field, { key: "Enter" });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]?.[0]).toEqual([{ id: expect.any(String), label: "alpha" }]);
    view.unmount();
  });
});

// A definition with one callback prop, so the translation itself can be
// observed rather than inferred from a widget behaviour.
const probe = defineComponent({
  name: "probe",
  props: {
    label: prop.text(""),
    onPress: prop.fn<(value: string) => void>(),
  },
  setup({ props }) {
    return {
      api: { current: () => props() },
      view() {
        return { tag: "p", children: [props().label] };
      },
    };
  },
});

const Probe = createReactComponent(probe, {
  events: { onClick: "onPress" },
  refValue: (instance) => instance.api.current(),
});

describe("the adapter translation, observed on the instance", () => {
  it("feeds the schema prop a forwarder and does not forward the React name", () => {
    const onClick = vi.fn();
    let seen: Record<string, unknown> | undefined;
    const view = render(
      <Probe
        label="Probe"
        onClick={onClick}
        ref={(value) => {
          seen = value as unknown as Record<string, unknown>;
        }}
      />,
    );
    expect(bySelector(view, "p").textContent).toBe("Probe");
    // The instance's props are the schema's: the alias was translated, not added.
    expect("onClick" in (seen ?? {})).toBe(false);
    expect(typeof seen?.["onPress"]).toBe("function");
    (seen?.["onPress"] as (value: string) => void)("forwarded");
    expect(onClick).toHaveBeenCalledWith("forwarded");
    view.unmount();
  });

  it("forwards the schema prop unchanged when the alias is absent", () => {
    const onPress = vi.fn();
    let seen: Record<string, unknown> | undefined;
    render(
      <Probe
        label="Probe"
        onPress={onPress}
        ref={(value) => {
          seen = value as unknown as Record<string, unknown>;
        }}
      />,
    );
    expect(seen?.["onPress"]).toBe(onPress);
  });
});

// The package.json subpath is the per-component entry point; a host that imports
// `@ui-kit/react/button` must get the same component and the same event wiring.
it("resolves a component from its own subpath", () => {
  expect(ButtonFromSubpath).toBe(Button);
  const onClick = vi.fn();
  const view = render(<ButtonFromSubpath label="Subpath" onClick={onClick} />);
  press(bySelector(view, "button"));
  expect(onClick).toHaveBeenCalledTimes(1);
  view.unmount();
});
