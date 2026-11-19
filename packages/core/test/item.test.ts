import { afterEach, describe, expect, it } from "vite-plus/test";
import { item } from "../src/components/item";
import { flush } from "../src/signal";

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof item>[0] = {}) {
  const instance = item(options);
  document.body.append(instance.element);
  return instance;
}

describe("item", () => {
  it("is a plain row with no role of its own", () => {
    const element = mount({ title: "Ada" }).element;
    expect(element.getAttribute("data-slot")).toBe("item");
    expect(element.hasAttribute("role")).toBe(false);
    expect(element.hasAttribute("aria-selected")).toBe(false);
    expect(element.hasAttribute("aria-disabled")).toBe(false);
  });

  it("renders only the regions it was given", () => {
    const bare = mount({ title: "Ada" }).element;
    expect(bare.querySelector("[data-slot=item-leading]")).toBeNull();
    expect(bare.querySelector("[data-slot=item-trailing]")).toBeNull();
    expect(bare.querySelector("[data-slot=item-title]")?.textContent).toBe("Ada");
  });

  it("puts the host's content in the slot inside the content region", () => {
    const instance = mount({ children: [{ tag: "em", children: ["extra"] }] });
    const slot = instance.element.querySelector("[data-slot=content]");
    expect(instance.slots?.content).toBe(slot);
    expect(slot?.parentElement?.getAttribute("data-slot")).toBe("item-content");
    expect(slot?.nextElementSibling?.textContent).toBe("extra");
  });

  it("renders a meta hint and trailing controls in one region", () => {
    const element = mount({ title: "x", meta: "2m", trailing: [{ tag: "button", children: ["…"] }] })
      .element;
    const trailing = element.querySelector("[data-slot=item-trailing]");
    expect(trailing?.querySelector("[data-slot=item-meta]")?.textContent).toBe("2m");
    expect(trailing?.querySelector("button")).not.toBeNull();
  });

  it("reports selection and disability as styling facts", () => {
    const instance = mount({ selected: true, disabled: true });
    expect(instance.element.hasAttribute("data-selected")).toBe(true);
    expect(instance.element.hasAttribute("data-disabled")).toBe(true);
    instance.update({ selected: false, disabled: false });
    flush();
    expect(instance.element.hasAttribute("data-selected")).toBe(false);
    expect(instance.element.hasAttribute("data-disabled")).toBe(false);
  });

  it("carries the size and variant the stylesheet selects", () => {
    const element = mount({ size: "sm", variant: "muted" }).element;
    expect(element.getAttribute("data-size")).toBe("sm");
    expect(element.getAttribute("data-variant")).toBe("muted");
  });
});

describe("item swipe actions", () => {
  const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

  function pointer(
    target: Element | Document,
    type: string,
    init: PointerEventInit = {},
  ): void {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: "touch",
        isPrimary: true,
        ...init,
      }),
    );
  }

  /** jsdom reports zero widths; the gesture measures, so the test answers. */
  function widths(instance: { element: HTMLElement }): void {
    const patch = (el: Element, width: number): void => {
      el.getBoundingClientRect = () =>
        ({ width, height: 40, top: 0, left: 0, right: width, bottom: 40, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    };
    const row = instance.element.querySelector("[data-slot=item-swipe]");
    if (row !== null) patch(row, 200);
    for (const tray of instance.element.querySelectorAll("[data-slot=item-actions]")) {
      patch(tray, 80);
    }
  }

  const actions = {
    actionsEnd: [{ tag: "button", attrs: { "data-slot": "act" }, children: ["Delete"] }],
  };

  it("keeps the flat row when no actions are given", () => {
    const element = mount({ title: "Ada" }).element;
    expect(element.hasAttribute("data-swipe")).toBe(false);
    expect(element.querySelector("[data-part=swipe-row]")).toBeNull();
  });

  it("wraps the regions in a swipe row with trays at the reading edges", () => {
    const element = mount({
      title: "Ada",
      actionsStart: [{ tag: "button", children: ["Archive"] }],
      actionsEnd: [{ tag: "button", children: ["Delete"] }],
    }).element;
    expect(element.hasAttribute("data-swipe")).toBe(true);
    const row = element.querySelector("[data-part=swipe-row]")!;
    const frame = row.querySelector("[data-part=swipe-content]")!;
    // The three regions moved inside the sliding frame, unchanged.
    expect(frame.querySelector("[data-slot=item-content]")).not.toBeNull();
    expect(row.querySelector("[data-side=start] [data-slot=item-actions]")).toBeNull();
    expect(row.querySelectorAll("[data-part=swipe-actions]")).toHaveLength(2);
    expect(row.querySelector("[data-side=start]")?.textContent).toBe("Archive");
    expect(row.querySelector("[data-side=end]")?.textContent).toBe("Delete");
  });

  it("drags the frame on --swipe-x and commits the open on release", async () => {
    const instance = mount({ title: "Ada", ...actions });
    widths(instance);
    await settle(); // the mount effect binds the gesture

    const row = instance.element.querySelector<HTMLElement>("[data-part=swipe-row]")!;
    const frame = row.querySelector<HTMLElement>("[data-part=swipe-content]")!;
    const title = frame.querySelector("[data-slot=item-title]")!;

    pointer(title, "pointerdown", { clientX: 200, clientY: 10 });
    pointer(document.body, "pointermove", { clientX: 140, clientY: 10 }); // 60px left
    expect(row.getAttribute("data-swipe-dragging")).toBe("");
    expect(frame.style.getPropertyValue("--swipe-x")).not.toBe("");

    await settle();
    pointer(document.body, "pointerup", { clientX: 140, clientY: 10 });
    await settle(); // the projection effect writes the committed attrs

    // 60px of a 80px tray is past half → open end; rest sits at -80px.
    expect(row.getAttribute("data-swipe-open")).toBe("end");
    expect(row.style.getPropertyValue("--swipe-rest")).toBe("-80px");
    expect(frame.style.getPropertyValue("--swipe-x")).toBe("");
    expect(row.hasAttribute("data-swipe-dragging")).toBe(false);
    instance.dispose();
  });

  it("Escape closes the open row and arrows open only a side that has a tray", async () => {
    const instance = mount({ title: "Ada", ...actions });
    await settle();
    const row = instance.element.querySelector<HTMLElement>("[data-part=swipe-row]")!;

    // Only the end tray exists: ArrowLeft points at start and must not open.
    row.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }),
    );
    await settle();
    expect(row.hasAttribute("data-swipe-open")).toBe(false);

    row.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
    );
    await settle();
    expect(row.getAttribute("data-swipe-open")).toBe("end");

    row.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await settle();
    expect(row.hasAttribute("data-swipe-open")).toBe(false);
    instance.dispose();
  });

  it("a disabled item refuses the gesture even without the stylesheet", async () => {
    const instance = mount({ title: "Ada", disabled: true, ...actions });
    widths(instance);
    await settle();
    const row = instance.element.querySelector<HTMLElement>("[data-part=swipe-row]")!;
    const frame = row.querySelector<HTMLElement>("[data-part=swipe-content]")!;

    pointer(frame, "pointerdown", { clientX: 200, clientY: 10 });
    pointer(document.body, "pointermove", { clientX: 100, clientY: 10 });
    pointer(document.body, "pointerup", { clientX: 100, clientY: 10 });
    await settle();
    expect(frame.style.getPropertyValue("--swipe-x")).toBe("");
    expect(row.hasAttribute("data-swipe-open")).toBe(false);
    instance.dispose();
  });

  it("binds when actions appear on update and releases when they leave", async () => {
    const instance = mount({ title: "Ada" });
    await settle();

    instance.update({ actionsEnd: actions.actionsEnd });
    flush();
    await settle();
    widths(instance);
    const row = instance.element.querySelector<HTMLElement>("[data-part=swipe-row]")!;
    row.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
    );
    await settle();
    expect(row.getAttribute("data-swipe-open")).toBe("end");

    instance.update({ actionsEnd: [] });
    flush();
    await settle();
    // The swipe structure is gone from the view, and the bind was released
    // with it — there is no row left to open.
    expect(instance.element.querySelector("[data-part=swipe-row]")).toBeNull();
    expect(instance.element.hasAttribute("data-swipe")).toBe(false);
    instance.dispose();
  });

  it("runs onFullSwipe past the threshold and closes when it returns true", async () => {
    const ran: string[] = [];
    const instance = mount({
      title: "Ada",
      ...actions,
      onFullSwipe: (key: string, side: string) => {
        ran.push(`${key}:${side}`);
        return true;
      },
    });
    widths(instance);
    await settle();
    const row = instance.element.querySelector<HTMLElement>("[data-part=swipe-row]")!;
    const frame = row.querySelector<HTMLElement>("[data-part=swipe-content]")!;

    pointer(frame, "pointerdown", { clientX: 300, clientY: 10 });
    pointer(document.body, "pointermove", { clientX: 100, clientY: 10 }); // 200px → full
    await settle();
    pointer(document.body, "pointerup", { clientX: 100, clientY: 10 });
    await settle();
    expect(ran).toEqual([":end"]);
    expect(row.hasAttribute("data-swipe-open")).toBe(false);
    instance.dispose();
  });
});
