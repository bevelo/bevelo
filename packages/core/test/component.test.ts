import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, prop } from "../src/component";
import { flush } from "../src/signal";

// Renders are batched to a microtask, so a test settles them explicitly: the
// same call a host would make before measuring layout.
const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

const counter = defineComponent({
  name: "counter",
  props: {
    label: prop.text("count"),
    start: prop.number(0),
  },
  setup({ props, signal }) {
    const count = signal(props.peek().start);
    return {
      api: {
        increment: () => count.set(count.peek() + 1),
        get value() {
          return count.peek();
        },
      },
      view: () => ({
        tag: "div",
        attrs: { "data-count": count(), "data-label": props().label },
        children: [props().label, ": ", count()],
      }),
    };
  },
});

describe("props", () => {
  it("applies defaults when a prop is left out", () => {
    const instance = counter();
    expect(instance.props()).toEqual({ label: "count", start: 0 });
    expect(instance.element.textContent).toBe("count: 0");
  });

  it("re-renders when a prop changes", () => {
    const instance = counter({ label: "items", start: 3 });
    expect(instance.element.textContent).toBe("items: 3");
    instance.update({ label: "rows" });
    settle();
    expect(instance.element.getAttribute("data-label")).toBe("rows");
    expect(instance.element.textContent).toBe("rows: 3");
  });

  it("refills defaults for props left out of an update", () => {
    const instance = counter({ label: "items", start: 3 });
    instance.update({ label: "rows" });
    expect(instance.props().start).toBe(0);
  });
});

describe("reactivity", () => {
  it("re-renders when a signal the view read changes", () => {
    const instance = counter();
    instance.api.increment();
    settle();
    expect(instance.element.textContent).toBe("count: 1");
    instance.api.increment();
    settle();
    expect(instance.element.getAttribute("data-count")).toBe("2");
  });

  it("keeps the same root element across renders", () => {
    const instance = counter();
    const element = instance.element;
    instance.api.increment();
    settle();
    expect(instance.element).toBe(element);
    expect(element.getAttribute("data-count")).toBe("1");
  });
});

describe("lifecycle", () => {
  it("stops updating after dispose", () => {
    const instance = counter();
    const element = instance.element;
    instance.dispose();
    instance.api.increment();
    settle();
    expect(element.getAttribute("data-count")).toBe("0");
  });

  it("disposes in reverse order", () => {
    const order: string[] = [];
    const ordered = defineComponent({
      name: "ordered",
      props: {},
      setup({ scope }) {
        scope.add(() => order.push("first"));
        scope.add(() => order.push("second"));
        return { view: () => ({ tag: "div" }) };
      },
    });
    const instance = ordered();
    instance.dispose();
    expect(order).toEqual(["second", "first"]);
  });

  it("runs mount with the root element and cleans it up", () => {
    const mounted: Element[] = [];
    const cleaned = vi.fn();
    const withMount = defineComponent({
      name: "with-mount",
      props: {},
      setup() {
        return {
          view: () => ({ tag: "div" }),
          mount(element) {
            mounted.push(element);
            return cleaned;
          },
        };
      },
    });
    const instance = withMount();
    expect(mounted).toEqual([instance.element]);
    instance.dispose();
    expect(cleaned).toHaveBeenCalledTimes(1);
  });

  it("refuses a view that changes its root tag", () => {
    const bad = defineComponent({
      name: "bad",
      props: { n: prop.number(0) },
      setup({ props }) {
        return { view: () => ({ tag: props().n > 0 ? "section" : "div" }) };
      },
    });
    const instance = bad();
    instance.update({ n: 1 });
    // A root that changes tag would replace the element the adapter handed
    // out; the definition is wrong, so it is reported rather than tolerated.
    expect(() => settle()).toThrow(/root tag/);
  });
});
