import { describe, expect, it } from "vite-plus/test";
import { handoffScroll } from "../../src/foundation/popups/sheet-scroll";
import type { SheetScrollHandoff, SheetScrollInput } from "../../src/foundation/popups/sheet-scroll";

/** A body with 1200px of content in a 400px window: 800px of scroll either way. */
const body = { scrollTop: 0, scrollHeight: 1200, clientHeight: 400 };

/** One event: the body, the pull, and how much room the sheet has left. */
function event(input: Omit<SheetScrollInput, "scrollHeight" | "clientHeight"> &
  Partial<Pick<SheetScrollInput, "scrollHeight" | "clientHeight">>): SheetScrollHandoff {
  return handoffScroll({ ...body, ...input });
}

describe("pulling toward closing", () => {
  it("scrolls the body while it has anywhere to scroll", () => {
    expect(event({ scrollTop: 300, delta: 120 })).toEqual({
      owner: "scroll",
      scrollDelta: -120,
      extentDelta: 0,
      reason: "body-scrolls",
    });
  });

  it("gives the sheet only the pull past the body's top, in the same event", () => {
    expect(event({ scrollTop: 40, delta: 120 })).toEqual({
      owner: "split",
      scrollDelta: -40,
      extentDelta: -80,
      reason: "body-hand-off",
    });
  });

  it("gives the whole pull to the sheet once the body is at its top", () => {
    expect(event({ scrollTop: 0, delta: 120 })).toEqual({
      owner: "sheet",
      scrollDelta: 0,
      extentDelta: -120,
      reason: "sheet-pulls",
    });
  });

  it("treats a body with nothing to scroll as at its top", () => {
    expect(event({ scrollTop: 0, scrollHeight: 400, delta: 60 })).toMatchObject({
      owner: "sheet",
      extentDelta: -60,
      reason: "sheet-pulls",
    });
  });

  it("treats a body bounced past its top as at the top", () => {
    expect(event({ scrollTop: -12, delta: 40 })).toEqual({
      owner: "sheet",
      scrollDelta: 0,
      extentDelta: -40,
      reason: "sheet-pulls",
    });
  });
});

describe("pulling away from closing", () => {
  it("grows the sheet before the body scrolls, which is what a half-height sheet needs", () => {
    expect(event({ scrollTop: 300, delta: -120, room: 200 })).toEqual({
      owner: "sheet",
      scrollDelta: 0,
      extentDelta: 120,
      reason: "sheet-expands",
    });
  });

  it("splits the event when the sheet reaches its largest place partway", () => {
    expect(event({ scrollTop: 300, delta: -120, room: 50 })).toEqual({
      owner: "split",
      scrollDelta: 70,
      extentDelta: 50,
      reason: "body-hand-off",
    });
  });

  it("scrolls the body again once the sheet is fully open", () => {
    expect(event({ scrollTop: 300, delta: -120, room: 0 })).toEqual({
      owner: "scroll",
      scrollDelta: 120,
      extentDelta: 0,
      reason: "body-scrolls",
    });
  });

  it("bands the sheet when the body is at its end and the sheet is fully open", () => {
    expect(event({ scrollTop: 800, delta: -120, room: 0 })).toEqual({
      owner: "sheet",
      scrollDelta: 0,
      extentDelta: 120,
      reason: "sheet-bands",
    });
  });

  it("bands the sheet when it runs out of places before the pull does", () => {
    expect(event({ scrollTop: 800, delta: -120, room: 50 })).toEqual({
      owner: "sheet",
      scrollDelta: 0,
      extentDelta: 120,
      reason: "sheet-bands",
    });
  });

  it("scrolls the body first when the host asks for it, and grows the sheet at the end", () => {
    expect(event({ scrollTop: 300, delta: -120, room: 200, expandOnScroll: false })).toEqual({
      owner: "scroll",
      scrollDelta: 120,
      extentDelta: 0,
      reason: "body-scrolls",
    });
    expect(
      event({ scrollTop: 800, delta: -120, room: 200, expandOnScroll: false }),
    ).toMatchObject({ owner: "sheet", scrollDelta: 0, extentDelta: 120, reason: "sheet-expands" });
  });

  it("treats a body scrolled past its end as at its end", () => {
    expect(event({ scrollTop: 900, delta: -50, room: 0 })).toMatchObject({
      extentDelta: 50,
      scrollDelta: 0,
      reason: "sheet-bands",
    });
  });
});

describe("one event, one pull", () => {
  it("hands the whole pull on: the body's share and the sheet's add up to the delta", () => {
    const cases: SheetScrollInput[] = [
      { ...body, scrollTop: 300, delta: 120 },
      { ...body, scrollTop: 40, delta: 120 },
      { ...body, scrollTop: 0, delta: 120 },
      { ...body, scrollTop: 300, delta: -120, room: 200 },
      { ...body, scrollTop: 300, delta: -120, room: 50 },
      { ...body, scrollTop: 800, delta: -120, room: 0 },
      { ...body, scrollTop: 800, delta: -120, room: 50 },
      { ...body, scrollTop: 800, delta: -120, room: 200, expandOnScroll: false },
    ];
    for (const input of cases) {
      const handoff = handoffScroll(input);
      expect(handoff.scrollDelta + handoff.extentDelta).toBe(-input.delta);
    }
  });

  it("does nothing at all for a delta that is zero or not a number", () => {
    for (const delta of [0, Number.NaN]) {
      expect(event({ scrollTop: 300, delta })).toEqual({
        owner: "scroll",
        scrollDelta: 0,
        extentDelta: 0,
        reason: "no-delta",
      });
    }
  });

  it("reads a body a host never measured as having nothing to scroll", () => {
    expect(
      handoffScroll({
        scrollTop: Number.NaN,
        scrollHeight: Number.NaN,
        clientHeight: Number.NaN,
        delta: 60,
      }),
    ).toMatchObject({ owner: "sheet", extentDelta: -60, scrollDelta: 0 });
  });
});
