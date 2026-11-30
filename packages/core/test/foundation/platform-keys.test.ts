import { describe, expect, it } from "vite-plus/test";
import { isTouchDevice, platformOf } from "../../../dom/src/foundation/platform/environment";
import { keycapOrder, keycaps } from "../../../dom/src/foundation/platform/keycaps";

const MAC_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";
const IPAD_AS_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15";
const WINDOWS_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";

describe("platformOf", () => {
  it("reads the most specific field first", () => {
    expect(platformOf({ userAgentDataPlatform: "macOS", platform: "Win32" })).toBe("mac");
    expect(platformOf({ userAgentDataPlatform: "Windows", platform: "MacIntel" })).toBe("other");
  });

  it("falls back through platform and then the UA string", () => {
    expect(platformOf({ platform: "MacIntel" })).toBe("mac");
    expect(platformOf({ userAgent: IPAD_AS_MAC })).toBe("mac");
    expect(platformOf({ userAgent: WINDOWS_UA })).toBe("other");
  });

  it("reads an iPhone and an iPad as Apple even with no platform field", () => {
    expect(platformOf({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)" })).toBe("mac");
    expect(platformOf({ userAgent: "Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X)" })).toBe("mac");
  });

  it("skips a field a privacy browser blanked out", () => {
    expect(platformOf({ userAgentDataPlatform: "", platform: "  ", userAgent: MAC_UA })).toBe("mac");
  });

  it("answers other for a server, a worker and every failed probe", () => {
    expect(platformOf({})).toBe("other");
    expect(platformOf({ userAgent: "" })).toBe("other");
  });

  it("is not fooled by an Android UA, which mentions Linux and not a Mac", () => {
    expect(platformOf({ userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8)" })).toBe("other");
  });
});

describe("isTouchDevice", () => {
  it("reads the point count the browser reports about the hardware", () => {
    expect(isTouchDevice({ maxTouchPoints: 5 })).toBe(true);
    expect(isTouchDevice({ maxTouchPoints: 0 })).toBe(false);
  });

  it("falls back to the UA for a browser that reports no points", () => {
    expect(isTouchDevice({ maxTouchPoints: 0, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)" })).toBe(true);
    expect(isTouchDevice({ userAgent: WINDOWS_UA.replace("Windows NT 10.0", "Android 14") })).toBe(true);
    expect(isTouchDevice({ userAgent: WINDOWS_UA })).toBe(false);
  });

  it("refuses a point count that is not a count", () => {
    expect(isTouchDevice({ maxTouchPoints: Number.NaN })).toBe(false);
    expect(isTouchDevice({ maxTouchPoints: -1 })).toBe(false);
  });

  it("calls a touchscreen laptop touch-capable, which it is", () => {
    expect(isTouchDevice({ maxTouchPoints: 10, userAgent: WINDOWS_UA })).toBe(true);
  });
});

describe("keycapOrder", () => {
  it("puts Command last on a Mac and the Windows key first elsewhere", () => {
    expect(keycapOrder("mac")).toEqual(["ctrl", "alt", "shift", "meta"]);
    expect(keycapOrder("other")).toEqual(["meta", "ctrl", "alt", "shift"]);
  });
});

describe("keycaps", () => {
  it("draws Command on a Mac and Ctrl elsewhere for the same chord", () => {
    expect(keycaps({ mod: true, key: "k" }, "mac")).toEqual([
      { kind: "modifier", name: "meta", label: "⌘" },
      { kind: "key", name: "k", label: "K" },
    ]);
    expect(keycaps({ mod: true, key: "k" }, "other")).toEqual([
      { kind: "modifier", name: "ctrl", label: "Ctrl" },
      { kind: "key", name: "k", label: "K" },
    ]);
  });

  it("orders the modifiers the platform's way, whatever order they were written in", () => {
    const caps = keycaps({ shift: true, mod: true, key: "z" }, "mac");
    expect(caps.map((cap) => cap.label)).toEqual(["⇧", "⌘", "Z"]);
    const windows = keycaps({ shift: true, meta: true, ctrl: true, key: "s" }, "other");
    expect(windows.map((cap) => cap.label)).toEqual(["Win", "Ctrl", "Shift", "S"]);
  });

  it("draws one cap for a modifier written twice", () => {
    expect(keycaps({ mod: true, meta: true, key: "k" }, "mac")).toEqual([
      { kind: "modifier", name: "meta", label: "⌘" },
      { kind: "key", name: "k", label: "K" },
    ]);
  });

  it("draws what the key prints for the named keys", () => {
    expect(keycaps({ key: "escape" }, "mac").map((cap) => cap.label)).toEqual(["Esc"]);
    expect(keycaps({ key: "enter" }, "mac").map((cap) => cap.label)).toEqual(["↩"]);
    expect(keycaps({ key: "enter" }, "other").map((cap) => cap.label)).toEqual(["Enter"]);
    expect(keycaps({ key: " " }, "other").map((cap) => cap.label)).toEqual(["Space"]);
    expect(keycaps({ key: "arrowup" }, "other").map((cap) => cap.label)).toEqual(["↑"]);
    expect(keycaps({ key: "pagedown" }, "mac").map((cap) => cap.label)).toEqual(["PageDown"]);
  });

  it("uppercases ASCII letters and nothing else", () => {
    expect(keycaps({ key: "k" }, "mac")[0]?.label).toBe("K");
    expect(keycaps({ key: "f1" }, "mac")[0]?.label).toBe("F1");
    // A cap shows the key's own face; "ß" must not become "SS".
    expect(keycaps({ key: "é" }, "mac")[0]?.label).toBe("é");
    expect(keycaps({ key: "ß" }, "mac")[0]?.label).toBe("ß");
    expect(keycaps({ key: "🎉" }, "mac")[0]?.label).toBe("🎉");
    expect(keycaps({ key: "," }, "mac")[0]?.label).toBe(",");
  });

  it("answers no key cap for a chord with no key, and no caps at all for nothing", () => {
    expect(keycaps({ shift: true, key: "" }, "mac").map((cap) => cap.label)).toEqual(["⇧"]);
    expect(keycaps({ key: "" }, "mac")).toEqual([]);
  });

  it("keeps the canonical name for a caller that keys a stylesheet off it", () => {
    expect(keycaps({ key: "K" }, "mac")[0]?.name).toBe("k");
  });
});
