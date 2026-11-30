import { describe, expect, it } from "vite-plus/test";
import {
  BREAKPOINTS,
  MEDIA_QUERIES,
  breakpointOf,
  inputProfile,
  mediaChanges,
  mediaSnapshot,
} from "../../../dom/src/foundation/platform/media";
import type { MediaFacts, MediaSnapshot } from "../../../dom/src/foundation/platform/index";

function facts(answers: Readonly<Record<string, boolean>>, extra: Omit<MediaFacts, "matches"> = {}): MediaFacts {
  return {
    ...extra,
    matches: (query) => answers[query],
  };
}

const desktop = mediaSnapshot(facts({ [MEDIA_QUERIES.finePointer]: true, [MEDIA_QUERIES.hover]: true, [MEDIA_QUERIES.anyHover]: true }, { width: 1280, height: 800 }));

describe("mediaSnapshot", () => {
  it("reads a desktop", () => {
    expect(desktop.pointer).toBe("fine");
    expect(desktop.anyPointer).toBe("fine");
    expect(desktop.hover).toBe(true);
    expect(desktop.anyHover).toBe(true);
    expect(desktop.colorScheme).toBe("light");
    expect(desktop.contrast).toBe("no-preference");
    expect(desktop.reducedMotion).toBe(false);
    expect(desktop.orientation).toBe("landscape");
  });

  it("reads a dark, high-contrast, reduced-motion phone", () => {
    const phone = mediaSnapshot(
      facts(
        {
          [MEDIA_QUERIES.reducedMotion]: true,
          [MEDIA_QUERIES.dark]: true,
          [MEDIA_QUERIES.moreContrast]: true,
          [MEDIA_QUERIES.coarsePointer]: true,
        },
        { width: 390, height: 844 },
      ),
    );
    expect(phone.reducedMotion).toBe(true);
    expect(phone.colorScheme).toBe("dark");
    expect(phone.contrast).toBe("more");
    expect(phone.pointer).toBe("coarse");
    expect(phone.hover).toBe(false);
    expect(phone.orientation).toBe("portrait");
  });

  it("prefers fine when the device answers both pointer queries", () => {
    const hybrid = mediaSnapshot(
      facts({ [MEDIA_QUERIES.finePointer]: true, [MEDIA_QUERIES.coarsePointer]: true }),
    );
    expect(hybrid.pointer).toBe("fine");
  });

  it("reads neither pointer answer as no pointer", () => {
    const none = mediaSnapshot(facts({ [MEDIA_QUERIES.finePointer]: false, [MEDIA_QUERIES.coarsePointer]: false }));
    expect(none.pointer).toBe("none");
  });

  it("implies the other answer when only one query is answered", () => {
    expect(mediaSnapshot(facts({ [MEDIA_QUERIES.coarsePointer]: false })).pointer).toBe("fine");
    expect(mediaSnapshot(facts({ [MEDIA_QUERIES.finePointer]: false })).pointer).toBe("coarse");
  });

  it("falls back to the touch count when the environment cannot answer", () => {
    const unknown = mediaSnapshot({ matches: () => undefined });
    expect(unknown.pointer).toBe("none");
    expect(unknown.hover).toBe(false);
    expect(unknown.anyHover).toBe(false);
    expect(unknown.colorScheme).toBe("light");
    expect(unknown.contrast).toBe("no-preference");
    expect(unknown.reducedMotion).toBe(false);

    const touch = mediaSnapshot({ matches: () => undefined, touchPoints: 5 });
    expect(touch.pointer).toBe("coarse");
    expect(touch.hover).toBe(false);
  });

  it("falls back to hover when a fine pointer is known but hover is not", () => {
    const fineOnly = mediaSnapshot(facts({ [MEDIA_QUERIES.finePointer]: true }));
    expect(fineOnly.hover).toBe(true);
    expect(fineOnly.anyHover).toBe(true);
  });

  it("reads less contrast as its own preference", () => {
    expect(mediaSnapshot(facts({ [MEDIA_QUERIES.lessContrast]: true })).contrast).toBe("less");
  });

  it("reads a square viewport as portrait, which is what the specification says", () => {
    expect(mediaSnapshot(facts({}, { width: 500, height: 500 })).orientation).toBe("portrait");
  });

  it("uses the query only when the sizes are unknown", () => {
    expect(
      mediaSnapshot(facts({ [MEDIA_QUERIES.portrait]: true })).orientation,
    ).toBe("portrait");
    expect(mediaSnapshot(facts({})).orientation).toBe("landscape");
  });

  it("does not trust a query over a size it can read", () => {
    const landscape = mediaSnapshot(
      facts({ [MEDIA_QUERIES.portrait]: true }, { width: 800, height: 400 }),
    );
    expect(landscape.orientation).toBe("landscape");
  });

  it("refuses a viewport size it cannot use", () => {
    const broken = mediaSnapshot(facts({}, { width: Number.NaN, height: -1 }));
    expect(broken.width).toBe(0);
    expect(broken.height).toBe(0);
  });
});

describe("inputProfile", () => {
  const profileFor = (answers: Readonly<Record<string, boolean>>) =>
    inputProfile(mediaSnapshot(facts(answers)));

  it("names a mouse when the pointer is fine and hovers", () => {
    expect(profileFor({ [MEDIA_QUERIES.finePointer]: true, [MEDIA_QUERIES.hover]: true })).toEqual({
      kind: "mouse",
      hovers: true,
      coarse: false,
    });
  });

  it("names a stylus when the pointer is fine and cannot hover", () => {
    expect(profileFor({ [MEDIA_QUERIES.finePointer]: true, [MEDIA_QUERIES.hover]: false })).toEqual({
      kind: "stylus",
      hovers: false,
      coarse: false,
    });
  });

  it("names touch when the pointer is coarse and nothing can hover", () => {
    expect(profileFor({ [MEDIA_QUERIES.coarsePointer]: true })).toEqual({
      kind: "touch",
      hovers: false,
      coarse: true,
    });
  });

  it("names hybrid when the primary pointer is a finger and something can hover", () => {
    expect(
      profileFor({ [MEDIA_QUERIES.coarsePointer]: true, [MEDIA_QUERIES.anyHover]: true }),
    ).toEqual({ kind: "hybrid", hovers: true, coarse: true });
  });

  it("names keyboard when there is no pointer at all", () => {
    expect(profileFor({ [MEDIA_QUERIES.finePointer]: false, [MEDIA_QUERIES.coarsePointer]: false })).toEqual({
      kind: "keyboard",
      hovers: false,
      coarse: false,
    });
  });
});

describe("breakpointOf", () => {
  it("reads the default ladder at its edges", () => {
    expect(breakpointOf(0).name).toBe("base");
    expect(breakpointOf(639).name).toBe("base");
    expect(breakpointOf(640).name).toBe("sm");
    expect(breakpointOf(767).name).toBe("sm");
    expect(breakpointOf(768).name).toBe("md");
    expect(breakpointOf(1023).name).toBe("md");
    expect(breakpointOf(1024).name).toBe("lg");
    expect(breakpointOf(1536).name).toBe("2xl");
    expect(breakpointOf(4000).name).toBe("2xl");
  });

  it("answers the base rung for a width that is not a number", () => {
    expect(breakpointOf(Number.NaN).name).toBe("base");
    expect(breakpointOf(Number.POSITIVE_INFINITY).name).toBe("base");
    expect(breakpointOf(-10).name).toBe("base");
  });

  it("sorts a ladder a host wrote in reading order", () => {
    const ladder = [
      { name: "lg" as const, minWidth: 1024 },
      { name: "sm" as const, minWidth: 640 },
      { name: "md" as const, minWidth: 768 },
    ];
    expect(breakpointOf(700, ladder).name).toBe("sm");
    expect(breakpointOf(900, ladder).name).toBe("md");
    expect(breakpointOf(1200, ladder).name).toBe("lg");
  });

  it("answers the first rung for a width the ladder does not reach", () => {
    expect(breakpointOf(320, [{ name: "md" as const, minWidth: 768 }]).name).toBe("md");
  });

  it("lets a later entry win a tie", () => {
    const tied = [
      { name: "md" as const, minWidth: 768 },
      { name: "lg" as const, minWidth: 768 },
    ];
    expect(breakpointOf(800, tied).name).toBe("lg");
  });

  it("answers base for an empty or unusable ladder", () => {
    expect(breakpointOf(800, []).name).toBe("base");
    expect(breakpointOf(800, [{ name: "sm" as const, minWidth: Number.NaN }]).name).toBe("base");
  });

  it("publishes the default ladder it answers from", () => {
    expect(BREAKPOINTS[0]).toEqual({ name: "base", minWidth: 0 });
  });
});

describe("mediaChanges", () => {
  const next = (changes: Partial<MediaSnapshot>): MediaSnapshot => ({ ...desktop, ...changes });

  it("answers nothing for an identical snapshot", () => {
    expect(mediaChanges(desktop, { ...desktop })).toEqual([]);
  });

  it("names the scheme on its own", () => {
    expect(mediaChanges(desktop, next({ colorScheme: "dark" }))).toEqual(["color-scheme"]);
  });

  it("names orientation and breakpoint together when a phone rotates", () => {
    const rotated = next({ orientation: "portrait", width: 390, height: 844 });
    expect(mediaChanges(desktop, rotated)).toEqual(["orientation", "breakpoint"]);
  });

  it("names hover on its own", () => {
    expect(mediaChanges(desktop, next({ hover: false }))).toEqual(["hover"]);
  });

  it("ignores a width change inside one rung", () => {
    expect(mediaChanges(desktop, next({ width: 1300 }))).toEqual([]);
  });

  it("names pointer when either pointer answer changes", () => {
    expect(mediaChanges(desktop, next({ anyPointer: "coarse" }))).toEqual(["pointer"]);
  });

  it("names motion and contrast", () => {
    expect(mediaChanges(desktop, next({ reducedMotion: true, contrast: "more" }))).toEqual([
      "motion",
      "contrast",
    ]);
  });
});
