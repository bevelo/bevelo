import { afterEach, describe, expect, it } from "vite-plus/test";
import { direction, readDirection } from "../src/components/direction";
import { flush } from "../src/signal";

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof direction>[0] = {}) {
  const instance = direction(options);
  document.body.append(instance.element);
  return instance;
}

describe("direction", () => {
  it("puts the attribute where inheritance can read it", () => {
    const instance = mount({ direction: "rtl" });
    expect(instance.element.getAttribute("dir")).toBe("rtl");
    expect(instance.element.getAttribute("data-direction")).toBe("rtl");
    expect(instance.api.direction()).toBe("rtl");
    expect(instance.api.isRtl()).toBe(true);
  });

  it("defaults to ltr and flips when the prop changes", () => {
    const instance = mount();
    expect(instance.element.getAttribute("dir")).toBe("ltr");
    expect(instance.api.isRtl()).toBe(false);
    instance.update({ direction: "rtl" });
    flush();
    expect(instance.element.getAttribute("dir")).toBe("rtl");
    expect(instance.api.direction()).toBe("rtl");
  });

  it("renders the host's content inside the provider, through a slot", () => {
    const instance = mount({ direction: "rtl", children: ["مرحبا"] });
    expect(instance.element.textContent).toBe("مرحبا");
    expect(instance.slots?.content).toBe(instance.element.querySelector("[data-slot=content]"));
  });
});

describe("readDirection", () => {
  it("answers ltr when the tree says nothing", () => {
    const detached = document.createElement("div");
    expect(readDirection(detached)).toBe("ltr");
    expect(readDirection(null)).toBe("ltr");
  });

  it("reads the nearest declared direction, not the outermost", () => {
    const outer = document.createElement("div");
    outer.setAttribute("dir", "rtl");
    const inner = document.createElement("div");
    inner.setAttribute("dir", "ltr");
    outer.append(inner);
    document.body.append(outer);
    // The element's own dir wins over the ancestor's, which is what makes a
    // nested provider work.
    expect(readDirection(inner)).toBe("ltr");
    inner.removeAttribute("dir");
    expect(readDirection(inner)).toBe("rtl");
    const leaf = document.createElement("span");
    inner.append(leaf);
    expect(readDirection(leaf)).toBe("rtl");
  });

  it("treats auto as ltr rather than guessing from the content", () => {
    const element = document.createElement("div");
    element.setAttribute("dir", "auto");
    expect(readDirection(element)).toBe("ltr");
  });
});
