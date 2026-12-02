// Field capabilities React offers beyond the primitive: a host control wired to
// the field's ids, custom caption content, `dir`, and the ids api.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { PrimitiveFieldApi } from "@bevelo/core";
import Field from "../src/field.svelte";
import Harness from "./capability-field-harness.svelte";

const apps: Array<Record<string, unknown>> = [];

function mountSvelte(Component: unknown, props: Record<string, unknown> = {}): {
  target: HTMLDivElement;
  instance: Record<string, unknown>;
} {
  const target = document.createElement("div");
  document.body.append(target);
  const instance = mount(Component as never, { target, props }) as Record<string, unknown>;
  apps.push(instance);
  flushSync();
  return { target, instance };
}

afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  document.body.innerHTML = "";
});

describe("Field capabilities", () => {
  it("capability(field.composition) wires the host control through the children snippet and fills the caption", () => {
    const { target } = mountSvelte(Harness);
    const input = target.querySelector("input") as HTMLInputElement;
    expect(input.id).toBe("email");
    expect(input.getAttribute("aria-describedby")).toBe("email-hint email-error");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.required).toBe(true);
    expect(input.getAttribute("data-part")).toBe("control");
    const label = target.querySelector("label") as HTMLLabelElement;
    expect(label.htmlFor).toBe("email");
    expect(label.querySelector("strong")?.textContent).toBe("Work email");
  });

  it("capability(field.dir) sets the reading direction on the root", () => {
    const { target } = mountSvelte(Harness);
    expect(target.querySelector("[data-slot='field']")?.getAttribute("dir")).toBe("rtl");
  });

  it("capability(field.controller) exposes the ids api on the component instance", () => {
    const { instance } = mountSvelte(Field, { id: "name", label: "Name", hint: "Full name" });
    const api = (instance["api"] as () => PrimitiveFieldApi)();
    expect(api.controlId()).toBe("name");
    expect(api.labelId()).toBe("name-label");
    expect(api.describedBy()).toBe("name-hint");
  });
});
