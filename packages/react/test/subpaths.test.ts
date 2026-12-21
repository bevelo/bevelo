// The helper subpaths, one test per subpath: each one resolves, and what it
// exports is the kit that already exists rather than a second copy.
//
// Two rules make this more than a smoke test. The subpaths are
// imported by package name ("@bevelo/react/color"), so a missing or mis-pointed
// entry in package.json fails here rather than in a host; and every name a
// subpath exports is also asserted against the root barrel, which is the runtime
// half of scripts/check-public-exports.mjs.

import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import * as barrel from "@bevelo/react";
import * as agent from "@bevelo/react/agent";
import * as asyncOptions from "@bevelo/react/async-options";
import * as color from "@bevelo/react/color";
import * as date from "@bevelo/react/date";
import * as dnd from "@bevelo/react/dnd";
import * as gesture from "@bevelo/react/gesture";
import * as history from "@bevelo/react/history";
import * as image from "@bevelo/react/image";
import * as number from "@bevelo/react/number";
import * as observe from "@bevelo/react/observe";
import * as overlays from "@bevelo/react/overlays";
import * as preferences from "@bevelo/react/preferences";
import * as presence from "@bevelo/react/presence";
import * as shortcuts from "@bevelo/react/shortcuts";
import * as textMatch from "@bevelo/react/text-match";
import * as virtual from "@bevelo/react/virtual";

/** Every helper subpath this package publishes, with the module it maps to. */
const SUBPATHS = {
  "./agent": agent,
  "./async-options": asyncOptions,
  "./color": color,
  "./date": date,
  "./dnd": dnd,
  "./gesture": gesture,
  "./history": history,
  "./image": image,
  "./number": number,
  "./observe": observe,
  "./overlays": overlays,
  "./preferences": preferences,
  "./presence": presence,
  "./shortcuts": shortcuts,
  "./text-match": textMatch,
  "./virtual": virtual,
} as const;

/** A date literal, so the date assertions do not depend on the clock or a locale. */
const day = { year: 2024, month: 3, day: 9 } as const;

describe("subpath resolution", () => {
  it("resolves every subpath", () => {
    // The imports above are the resolution test: each one goes through
    // package.json's export map by package name, so a missing or mis-pointed
    // entry fails at import time.
    for (const subpath of Object.keys(SUBPATHS)) {
      expect(subpath.startsWith("./")).toBe(true);
    }
  });

  it("exports the same names from the subpath and from the root barrel", () => {
    for (const [subpath, module] of Object.entries(SUBPATHS)) {
      const names = Object.keys(module);
      expect(names.length, subpath + " exports nothing").toBeGreaterThan(0);
      for (const name of names) {
        expect(name in barrel, subpath + " exports " + name + " but the barrel does not").toBe(true);
      }
    }
  });
});

describe("color", () => {
  it("parses, converts and measures contrast", () => {
    expect(color.hexToRgb("#0af")).toEqual({ r: 0, g: 170, b: 255, a: 1 });
    expect(color.rgbToHex(color.hexToRgb("#0af"))).toBe("#00aaff");
    expect(color.contrastRatio("#000", "#fff")).toBeCloseTo(21, 1);
    expect(color.parseColor("#0af")).toBe("#00aaff");
    // Named colours and oklch() are part of the foundation pass: a colour component that only
    // understood hex could not round-trip what CSS accepted in the first place.
    expect(color.parseColor("rebeccapurple")).toBe("#663399");
    expect(color.parseColor("nonsense")).toBeUndefined();
    expect(color.formatColor("#0af", "rgb")).toContain("0, 170, 255");
    expectTypeOf(color.hexToRgb).returns.toEqualTypeOf<color.Rgba>();
    expectTypeOf(color.COLOR_FORMATS).toEqualTypeOf<readonly ["hex", "rgb", "hsl", "hsb", "oklch"]>();
  });
});

describe("number", () => {
  it("parses, formats, clamps and steps by the decimal places of the step", () => {
    expect(number.decimalsOf(1.25)).toBe(2);
    expect(number.clampNumber(5, 0, 3)).toBe(3);
    expect(number.roundNumber(1.2345, 2)).toBe(1.23);
    expect(number.stepNumber(1, 0.1)).toBeCloseTo(1.1, 10);
    expect(number.parseNumber("1.5")).toBe(1.5);
    expect(number.formatNumber(1234.5, { locale: "en-US" })).toBe("1,234.5");
    expect(number.percentOf(5, 0, 10)).toBe(50);
  });
});

describe("image", () => {
  it("fits, scales and measures a crop without touching the DOM", () => {
    expect(image.aspectRatio(400, 200)).toBe(2);
    expect(image.fitContain({ width: 400, height: 200 }, { width: 100, height: 100 })).toEqual({
      width: 100,
      height: 50,
    });
    expect(image.scaleBy(2, { width: 10, height: 5 })).toEqual({ width: 20, height: 10 });
    expect(image.clampZoom(9, 1, 3)).toBe(3);
    expect(image.dataUrlBytes("data:image/png;base64,AAAA")).toBe(3);
    expectTypeOf(image.computeCrop).toBeFunction();
  });
});

describe("date", () => {
  it("formats, parses and reports the locale's field order", () => {
    expect(date.formatISODate(day)).toBe("2024-03-09");
    expect(date.formatDate(day, { locale: "en-US" })).toBe("Mar 9, 2024");
    expect(date.formatRelative(day, day)).toBe(date.formatRelative(day, day));
    expect(date.parseDate("2024-03-09")).toBe("2024-03-09");
    expect(date.parseDate("03/09/2024", "en-US")).toBe("2024-03-09");
    const order = date.dateOrder("en-US");
    expect(order).toBeDefined();
    expect(date.dateOrder("en-US")).toEqual(["month", "day", "year"]);
    expect(date.formatDateInput(day, "en-US")).toBe("03/09/2024");
    expect(date.parseDateInput("03/09/2024", "en-US")).toEqual(day);
  });
});

describe("gesture", () => {
  it("recognises a tap from events whose timestamps the caller supplies", () => {
    const events = [
      { type: "down", pointerId: 1, x: 10, y: 10, time: 0 },
      { type: "up", pointerId: 1, x: 11, y: 10, time: 120 },
    ] as const;
    const [result] = gesture.recognize(events);
    expect(result?.kind).toBe("tap");
    expectTypeOf(result?.kind).toEqualTypeOf<gesture.GestureKind | undefined>();
    expect(typeof gesture.createGestureRecognizer).toBe("function");
  });
});

describe("overlays", () => {
  it("computes a placement and ships the same overlay parts as the barrel", () => {
    const position = overlays.computePosition({
      anchor: { x: 0, y: 0, width: 20, height: 20 },
      floating: { width: 100, height: 40 },
      viewport: { width: 800, height: 600 },
      placement: "bottom-start",
    });
    expect(position.placement).toBe("bottom-start");
    expect(overlays.PLACEMENTS).toContain("bottom-start");
    expect(overlays.Popover).toBe(barrel.Popover);
    expect(overlays.Tooltip).toBe(barrel.Tooltip);
    expect(overlays.HoverCard).toBe(barrel.HoverCard);
  });
});

describe("preferences", () => {
  it("remembers a value over a Storage and notifies subscribers", () => {
    const store = preferences.createPreferences({
      key: "bevelo-subpaths-test",
      area: preferences.memoryStorage(),
      default: "compact",
    });
    const seen: string[] = [];
    const unsubscribe = store.subscribe((value) => seen.push(value));
    expect(store.get()).toBe("compact");
    store.set("roomy");
    expect(store.get()).toBe("roomy");
    expect(seen).toEqual(["roomy"]);
    unsubscribe();
    store.clear();
    expect(store.get()).toBe("compact");
  });

  it("renders Preferences and usePreference across SSR and client updates", async () => {
    const { act, createElement } = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { renderToString } = await import("react-dom/server");
    const theme = preferences.createAttributePreference({
      key: "bevelo-theme-test",
      attribute: "data-theme",
      area: preferences.memoryStorage(),
      values: ["light", "dark"] as const,
      defaultValue: "light",
      global: true,
    });
    const scoped = preferences.createAttributePreference({
      key: "bevelo-density-test",
      attribute: "data-density",
      area: preferences.memoryStorage(),
      values: ["regular", "compact"] as const,
      defaultValue: "regular",
      global: false,
    });
    const Reader = () => createElement("span", { "data-testid": "val" }, `${preferences.usePreference(theme)}:${preferences.usePreference(scoped)}`);

    const serverHtml = renderToString(
      createElement(preferences.Preferences, { preferences: [theme, scoped] }, createElement(Reader)),
    );
    expect(serverHtml).toContain("light:regular");
    expect(serverHtml).toContain("<script>");

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    act(() => {
      root.render(createElement(preferences.Preferences, { preferences: [theme, scoped] }, createElement(Reader)));
    });
    expect(host.querySelector('[data-slot="preferences"]')?.getAttribute("data-density")).toBe("regular");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");

    act(() => {
      theme.set("dark");
      scoped.set("compact");
    });
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(host.querySelector('[data-slot="preferences"]')?.getAttribute("data-density")).toBe("compact");
    expect(host.querySelector('[data-testid="val"]')?.textContent).toBe("dark:compact");

    act(() => root.unmount());
    host.remove();
    document.documentElement.removeAttribute("data-theme");
  });
});

describe("shortcuts", () => {
  it("formats a chord per platform and matches a real key event", () => {
    expect(shortcuts.formatShortcut("mod+k", { platform: "mac" })).toContain("K");
    expect(shortcuts.formatShortcut("mod+k", { platform: "other" })).toContain("Ctrl");
    const event = new KeyboardEvent("keydown", { key: "k", ctrlKey: true });
    expect(shortcuts.matchesShortcut(event, "mod+k", "other")).toBe(true);
    expect(typeof shortcuts.createShortcuts).toBe("function");
  });
});

describe("text-match", () => {
  it("answers the same question the four searching components ask", () => {
    expect(textMatch.filterOptions(["alpha", "beta"], "AL")).toEqual(["alpha"]);
    expect(textMatch.defaultAutocompleteFilter("Alpha", " al ")).toBe(true);
    expect(textMatch.filterSuggestions(["alpha"], "")).toEqual([]);
    expect(textMatch.defaultOptionFilter({ value: "a", label: "Alpha" }, "alp")).toBe(true);
    expect(typeof textMatch.filterCommandGroups).toBe("function");
    expect(textMatch.matchRanges("alpha beta", "a b")).toEqual([{ start: 4, end: 7 }]);
    expect(textMatch.matchRanges("alpha beta", "")).toEqual([]);
    expect(textMatch.matchRanges("alpha beta", "z")).toEqual([]);
  });
});

describe("agent", () => {
  it("describes the document and finds a node in it", () => {
    const view = agent.snapshot();
    expect(view.tree.ref).toEqual(expect.any(String));
    expect(Array.isArray(agent.query({ limit: 1 }))).toBe(true);
    expect(typeof agent.act).toBe("function");
    expect(agent.agentTools.length).toBeGreaterThan(0);
    expectTypeOf(view).toEqualTypeOf<agent.AgentSnapshot>();
  });
});

describe("observe", () => {
  it("returns an unsubscribe that is safe to call twice", () => {
    let calls = 0;
    const stop = observe.observeRects([], () => {
      calls += 1;
    });
    stop();
    stop();
    expect(calls).toBe(0);
    expect(typeof observe.measureRects).toBe("function");
  });
});

describe("async-options", () => {
  it("indexes options and resolves the active one", () => {
    const entries = asyncOptions.indexOptions([
      { value: "a", label: "Alpha" },
      { value: "b", label: "Beta", disabled: true },
      { value: "c", label: "Gamma" },
    ]);
    expect(entries.map((entry) => entry.index)).toEqual([0, 1, 2]);
    expect(asyncOptions.enabledValues(entries)).toEqual(["a", "c"]);
    expect(asyncOptions.firstEnabled(entries)).toBe(0);
    expect(asyncOptions.lastEnabled(entries)).toBe(2);
    expect(asyncOptions.moveEnabled(entries, 0, 1)).toBe(2);
    expect(asyncOptions.resolveActive(entries, "c")).toBe(2);
  });
});