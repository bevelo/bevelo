import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { bindPartProjection, create, descriptionOf, update } from "../src/render";
import { partElement, watchParts as watchPartsOf } from "../src/parts";
import type { Description } from "../src/render";

afterEach(() => {
  document.body.innerHTML = "";
});

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function kitTree(part: { tag: string; attrs?: Description["attrs"]; on?: Description["on"] }): {
  root: HTMLElement;
  description: Description;
} {
  const description: Description = {
    tag: "div",
    attrs: { "data-part": "root" },
    children: [
      {
        tag: part.tag,
        attrs: { "data-part": "thumb", ...part.attrs },
        ...(part.on === undefined ? {} : { on: part.on }),
      },
    ],
  };
  return { root: create(description), description };
}

function resolve(root: Element, name: string) {
  return () => {
    const part = partElement(root, name);
    return part === undefined ? undefined : descriptionOf(part);
  };
}

describe("bindPartProjection", () => {
  it("projects the part's attrs and listeners onto the host element", () => {
    const onDown = vi.fn();
    const { root } = kitTree({
      tag: "div",
      attrs: { role: "slider", "aria-valuenow": "40", "data-state": "idle" },
      on: { pointerdown: onDown },
    });
    document.body.append(root);

    const host = document.createElement("div");
    document.body.append(host);
    const projection = bindPartProjection(host, {
      resolve: resolve(root, "thumb"),
      watch: (sync) => watchPartsOf(root, sync),
    });

    expect(host.getAttribute("role")).toBe("slider");
    expect(host.getAttribute("aria-valuenow")).toBe("40");
    expect(host.getAttribute("data-state")).toBe("idle");
    host.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(onDown).toHaveBeenCalledTimes(1);
    expect(projection.description?.tag).toBe("div");
    projection.dispose();
  });

  it("re-projects when the kit patches the part", async () => {
    const { root, description } = kitTree({
      tag: "div",
      attrs: { role: "slider", "aria-valuenow": "40" },
    });
    document.body.append(root);
    const host = document.createElement("div");
    document.body.append(host);
    const projection = bindPartProjection(host, {
      resolve: resolve(root, "thumb"),
      watch: (sync) => watchPartsOf(root, sync),
    });
    expect(host.getAttribute("aria-valuenow")).toBe("40");

    const next: Description = {
      ...description,
      children: [
        {
          tag: "div",
          attrs: { "data-part": "thumb", role: "slider", "aria-valuenow": "80" },
        },
      ],
    };
    update(root, description, next);
    await tick();
    await tick();

    expect(host.getAttribute("aria-valuenow")).toBe("80");
    projection.dispose();
  });

  it("diffs listeners by identity and restores host attributes on dispose", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { root, description } = kitTree({
      tag: "div",
      attrs: { "data-state": "idle" },
      on: { click: first },
    });
    document.body.append(root);

    const host = document.createElement("div");
    host.setAttribute("data-state", "host-value");
    host.setAttribute("class", "mine");
    document.body.append(host);
    const projection = bindPartProjection(host, {
      resolve: resolve(root, "thumb"),
      watch: (sync) => watchPartsOf(root, sync),
    });
    // The kit's value wins while projected.
    expect(host.getAttribute("data-state")).toBe("idle");
    expect(host.getAttribute("class")).toBe("mine");

    host.dispatchEvent(new Event("click", { bubbles: true }));
    expect(first).toHaveBeenCalledTimes(1);

    const next: Description = {
      ...description,
      children: [
        {
          tag: "div",
          attrs: { "data-part": "thumb" },
          on: { click: second },
        },
      ],
    };
    update(root, description, next);
    projection.sync();

    host.dispatchEvent(new Event("click", { bubbles: true }));
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);

    projection.dispose();
    // Host's own attribute comes back; the kit's borrowed names are gone.
    expect(host.getAttribute("data-state")).toBe("host-value");
    expect(host.getAttribute("class")).toBe("mine");
    host.dispatchEvent(new Event("click", { bubbles: true }));
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("withdraws everything when the part stops resolving", () => {
    const { root, description } = kitTree({ tag: "div", attrs: { role: "slider" } });
    document.body.append(root);
    const host = document.createElement("div");
    document.body.append(host);
    let gone = false;
    const projection = bindPartProjection(host, {
      resolve: () => (gone ? undefined : resolve(root, "thumb")()),
    });
    expect(host.getAttribute("role")).toBe("slider");

    gone = true;
    projection.sync();
    expect(host.hasAttribute("role")).toBe(false);
    expect(projection.description).toBeUndefined();
    projection.dispose();
    void description;
  });
});
