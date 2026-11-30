import { describe, expect, it } from "vite-plus/test";
import {
  focusPull,
  inertKeys,
  scrollLockEdits,
} from "../../../dom/src/foundation/platform/document-policy";

describe("scrollLockEdits", () => {
  it("adds the scrollbar's width to the padding body had", () => {
    expect(scrollLockEdits({ scrollbarWidth: 15 })).toEqual({
      gutter: 15,
      overflow: "hidden",
      padding: { side: "right", value: 15 },
    });
    expect(scrollLockEdits({ scrollbarWidth: 15, paddingRight: 16 })).toEqual({
      gutter: 15,
      overflow: "hidden",
      padding: { side: "right", value: 31 },
    });
  });

  it("puts the padding on the left in a right-to-left page", () => {
    expect(scrollLockEdits({ scrollbarWidth: 15, direction: "rtl" })).toEqual({
      gutter: 15,
      overflow: "hidden",
      padding: { side: "left", value: 15 },
    });
    expect(scrollLockEdits({ scrollbarWidth: 15, direction: "rtl", paddingLeft: 8 })).toEqual({
      gutter: 15,
      overflow: "hidden",
      padding: { side: "left", value: 23 },
    });
  });

  it("does not touch the body when the scrollbar takes no room", () => {
    expect(scrollLockEdits({ scrollbarWidth: 0 })).toEqual({
      gutter: 0,
      overflow: "hidden",
      padding: undefined,
    });
  });

  it("refuses a width no scrollbar has", () => {
    expect(scrollLockEdits({ scrollbarWidth: Number.NaN }).padding).toBeUndefined();
    expect(scrollLockEdits({ scrollbarWidth: -15 }).padding).toBeUndefined();
  });

  it("does not cap a suspicious width, because a measurement bug must stay visible", () => {
    expect(scrollLockEdits({ scrollbarWidth: 60 }).padding).toEqual({ side: "right", value: 60 });
    expect(scrollLockEdits({ scrollbarWidth: 15.5 }).padding).toEqual({ side: "right", value: 15.5 });
  });

  it("treats a padding it cannot read as none", () => {
    expect(
      scrollLockEdits({ scrollbarWidth: 15, paddingRight: Number.NaN }).padding,
    ).toEqual({ side: "right", value: 15 });
    expect(scrollLockEdits({ scrollbarWidth: 15, paddingRight: -4 }).padding).toEqual({
      side: "right",
      value: 15,
    });
  });

  it("assumes left-to-right for a direction it was not given", () => {
    expect(scrollLockEdits({ scrollbarWidth: 10, direction: "ltr" }).padding?.side).toBe("right");
    expect(scrollLockEdits({ scrollbarWidth: 10 }).padding?.side).toBe("right");
  });
});

describe("inertKeys", () => {
  it("inerts content and nothing the modal needs", () => {
    expect(
      inertKeys([
        { key: "page", role: "content" },
        { key: "layer", role: "layer" },
        { key: "announcer", role: "live" },
        { key: "modal", role: "exempt" },
      ]),
    ).toEqual(["page"]);
  });

  it("leaves a region that was already inert to whoever inerted it", () => {
    expect(
      inertKeys([
        { key: "page", role: "content" },
        { key: "other-overlay", role: "content", alreadyInert: true },
      ]),
    ).toEqual(["page"]);
  });

  it("answers a region once however often it is reported", () => {
    expect(
      inertKeys([
        { key: "page", role: "content" },
        { key: "page", role: "content" },
      ]),
    ).toEqual(["page"]);
  });

  it("answers nothing for an empty page", () => {
    expect(inertKeys([])).toEqual([]);
  });
});

describe("focusPull", () => {
  const ready = { connected: true, visible: true, innermost: true, focusInside: false } as const;

  it("pulls when the focus left and this guard owns the document", () => {
    expect(focusPull(ready)).toBe("pull");
  });

  it("holds while its own move is in flight", () => {
    expect(focusPull({ ...ready, moving: true })).toBe("hold");
    expect(focusPull({ moving: true, connected: false })).toBe("hold");
  });

  it("declines once its root left the document", () => {
    expect(focusPull({ ...ready, connected: false })).toBe("decline");
  });

  it("declines while the document is hidden, where focus would land on the body", () => {
    expect(focusPull({ ...ready, visible: false })).toBe("decline");
  });

  it("declines when another guard is the innermost one", () => {
    expect(focusPull({ ...ready, innermost: false })).toBe("decline");
    expect(focusPull({ connected: true, visible: true })).toBe("decline");
  });

  it("declines when the focus it was told about is still inside", () => {
    expect(focusPull({ ...ready, focusInside: true })).toBe("decline");
  });

  it("answers the quiet thing for a guard that has not worked out its own state", () => {
    expect(focusPull({})).toBe("decline");
  });
});
