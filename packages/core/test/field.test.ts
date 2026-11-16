import { afterEach, describe, expect, it } from "vite-plus/test";
import type { Description } from "../src/render";
import { field } from "../src/components/field";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof field>[0] = {}) {
  const instance = field(options);
  document.body.append(instance.element);
  return instance;
}

/** A plain description standing in for the host's control. */
const checkboxDescription = (id: string): Description => ({
  tag: "input",
  attrs: { type: "checkbox", id },
});

describe("field", () => {
  it("renders a div carrying the caption, hint and error", () => {
    const instance = mount({ label: "Email", hint: "We never share it", error: "Required" });
    expect(instance.element.tagName).toBe("DIV");
    expect(instance.element.querySelector("label")?.textContent).toBe("Email");
    expect(instance.element.textContent).toContain("We never share it");
    expect(instance.element.textContent).toContain("Required");
  });

  it("exposes disabled, invalid and required as data attributes only when set", () => {
    const plain = mount({});
    for (const name of ["data-disabled", "data-invalid", "data-required"]) {
      expect(plain.element.hasAttribute(name)).toBe(false);
    }
    const flagged = mount({ disabled: true, invalid: true, required: true });
    expect(flagged.element.getAttribute("data-disabled")).toBe("");
    expect(flagged.element.getAttribute("data-invalid")).toBe("");
    expect(flagged.element.getAttribute("data-required")).toBe("");
  });

  it("names the control with a label that points at the control id", () => {
    const instance = mount({ label: "Email", id: "email" });
    const caption = instance.element.querySelector("label");
    expect(caption?.getAttribute("for")).toBe("email");
    expect(caption?.id).toBe("email-label");
    expect(instance.api.controlId()).toBe("email");
    expect(instance.api.labelId()).toBe("email-label");
  });

  it("puts a required marker on the caption, hidden from the accessible name", () => {
    const instance = mount({ label: "Email", id: "email", required: true });
    const marker = instance.element.querySelector("[data-required-marker]");
    expect(marker?.getAttribute("aria-hidden")).toBe("true");
    expect(instance.element.querySelector("label")?.textContent).toBe("Email*");
  });

  it("generates an id when the host has none, stable across renders", () => {
    const instance = mount({ label: "Email", hint: "Hint" });
    const first = instance.api.controlId();
    expect(first.length).toBeGreaterThan(0);
    instance.update({ label: "Email 2", hint: "Hint" });
    settle();
    expect(instance.api.controlId()).toBe(first);
    expect(instance.element.querySelector("label")?.getAttribute("for")).toBe(first);
  });

  it("generates a different id for each field", () => {
    const first = mount({ label: "One" });
    const second = mount({ label: "Two" });
    expect(first.api.controlId()).not.toBe(second.api.controlId());
  });

  it("describes the control with the hint and error it actually renders", () => {
    const instance = mount({ label: "Email", id: "email", hint: "Hint", error: "Bad" });
    const described = instance.api.describedBy();
    expect(described).toBe("email-hint email-error");
    const [hintId, errorId] = described.split(" ");
    expect(document.getElementById(hintId ?? "")?.textContent).toBe("Hint");
    expect(document.getElementById(errorId ?? "")?.textContent).toBe("Bad");
  });

  it("describes only what is present", () => {
    const hintOnly = mount({ label: "Email", id: "email", hint: "Hint" });
    expect(hintOnly.api.describedBy()).toBe("email-hint");
    const neither = mount({ label: "Email", id: "other" });
    expect(neither.api.describedBy()).toBe("");
  });

  it("wires a host control to the caption and description through its api", () => {
    // The contract a host relies on: the ids the api reports are the ids in the
    // DOM, so aria-describedby and label[for] resolve to real elements.
    const instance = field({
      label: "Email",
      hint: "Hint",
      error: "Bad",
      children: [],
    });
    const control = document.createElement("input");
    control.id = instance.api.controlId();
    control.setAttribute("aria-describedby", instance.api.describedBy());
    instance.element.append(control);
    document.body.append(instance.element);
    expect(document.getElementById(instance.api.controlId())).toBe(control);
    expect(document.getElementById("ui-missing")).toBeNull();
    expect(instance.api.describedBy().split(" ").filter(Boolean)).toHaveLength(2);
  });

  it("renders the host's children between the caption and the messages", () => {
    const instance = mount({ label: "Email", id: "email", children: [checkboxDescription("email")] });
    const child = instance.element.querySelector("input#email");
    expect(child).not.toBeNull();
    const caption = instance.element.querySelector("label");
    expect(caption?.nextElementSibling).toBe(child);
  });

  it("renders no caption when the host passes no label, keeping the messages", () => {
    const instance = mount({ hint: "Hint" });
    expect(instance.element.querySelector("label")).toBeNull();
    expect(instance.element.textContent).toBe("Hint");
  });

  it("blocks the caption's click while disabled", () => {
    const instance = mount({ label: "Email", id: "email", disabled: true, children: [checkboxDescription("email")] });
    const input = instance.element.querySelector("input") as HTMLInputElement;
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    instance.element.querySelector("label")?.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(input.checked).toBe(false);
  });

  it("follows prop updates", () => {
    const instance = mount({ label: "Email", id: "email" });
    instance.update({ label: "Mail", error: "Required", invalid: true, id: "email" });
    settle();
    expect(instance.element.querySelector("label")?.textContent).toBe("Mail");
    expect(instance.element.getAttribute("data-invalid")).toBe("");
    expect(instance.api.describedBy()).toBe("email-error");
  });

  it("stays inert after dispose", () => {
    const instance = mount({ label: "Before" });
    const element = instance.element;
    instance.dispose();
    instance.update({ label: "After" });
    settle();
    expect(element.textContent).toBe("Before");
  });
});
describe("field ids", () => {
  it("derives every id from the id prop, identically on two instances", () => {
    // Two fields sharing an id is a host error — ids must be unique in a
    // document — but the attributes still follow the prop verbatim.
    const a = mount({ label: "Email", hint: "Hint", error: "Bad", id: "email" });
    const b = mount({ label: "Email", hint: "Hint", error: "Bad", id: "email" });
    for (const instance of [a, b]) {
      expect(instance.api.controlId()).toBe("email");
      expect(instance.api.labelId()).toBe("email-label");
      expect(instance.api.describedBy()).toBe("email-hint email-error");
      const caption = instance.element.querySelector("label");
      expect(caption?.id).toBe("email-label");
      expect(caption?.getAttribute("for")).toBe("email");
      expect(instance.element.querySelector("#email-hint")?.textContent).toBe("Hint");
      expect(instance.element.querySelector("#email-error")?.textContent).toBe("Bad");
    }
    expect(a.api.describedBy()).toBe(b.api.describedBy());
  });

  it("generates one shared id set per instance when no id is given", () => {
    const a = mount({ label: "A", hint: "Hint", error: "Bad" });
    const b = mount({ label: "B", hint: "Hint", error: "Bad" });
    const idsOf = (instance: ReturnType<typeof mount>): string[] => [
      instance.api.controlId(),
      instance.api.labelId(),
      ...instance.api.describedBy().split(" "),
    ];
    const first = idsOf(a);
    const second = idsOf(b);
    for (const id of first) {
      // Every id hangs off the one generated base, and no id repeats across
      // instances: two fields never collide.
      expect(id.startsWith(a.api.controlId())).toBe(true);
      expect(second).not.toContain(id);
    }
    for (const id of a.api.describedBy().split(" ")) {
      expect(document.getElementById(id)).not.toBeNull();
    }
  });
});

// The composed form renders the caption and both messages whether or not their
// text props are set: the host's parts take those elements over, and a part can
// only be taken over if the element exists.
describe("field composed parts", () => {
  it("marks the caption and both messages while their text is empty", () => {
    const instance = mount({ parts: true, id: "brand" });
    const root = instance.element;
    const caption = root.querySelector('[data-part="label"]');
    expect(caption?.tagName).toBe("LABEL");
    expect(caption?.getAttribute("for")).toBe("brand");
    expect(caption?.getAttribute("id")).toBe("brand-label");
    expect(caption?.textContent).toBe("");
    expect(root.querySelector('[data-part="description"]')?.getAttribute("id")).toBe(
      "brand-hint",
    );
    expect(root.querySelector('[data-part="error"]')?.getAttribute("id")).toBe("brand-error");
  });

  it("keeps the props' words when they are set", () => {
    const instance = mount({ parts: true, id: "brand", label: "Brand", hint: "Hint", error: "Bad" });
    const root = instance.element;
    expect(root.querySelector('[data-part="label"]')?.textContent).toBe("Brand");
    expect(root.querySelector('[data-part="description"]')?.textContent).toBe("Hint");
    expect(root.querySelector('[data-part="error"]')?.textContent).toBe("Bad");
  });

  it("keeps the whole component's markers when not composed", () => {
    const instance = mount({ label: "Email", hint: "Hint", error: "Bad" });
    expect(instance.element.querySelector('[data-part="label"]')).not.toBeNull();
    expect(instance.element.querySelector('[data-part="description"]')).not.toBeNull();
    expect(instance.element.querySelector('[data-part="error"]')).not.toBeNull();
  });
});
