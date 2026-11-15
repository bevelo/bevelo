import { describe, expect, it } from "vite-plus/test";
import type { IconDescription, IconName } from "../src/index";
import { hasIcon, icon, iconNames, icons } from "../src/index";
import { ICON_PATHS } from "../src/paths";

// The validator is deliberately a real tokeniser rather than a regex per icon:
// "the path parses" is the contract an adapter relies on, and a path that a
// browser silently drops is a bug no other test in this package could see.

const ARITY: Readonly<Record<string, number>> = {
  M: 2,
  L: 2,
  T: 2,
  H: 1,
  V: 1,
  C: 6,
  S: 4,
  Q: 4,
  A: 7,
  Z: 0,
};

const COMMAND = /^[MmLlHhVvCcSsQqTtAaZz]$/;
const SEPARATOR = /^[\s,]$/;
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/;

interface ParsedCommand {
  readonly command: string;
  readonly args: readonly number[];
}

function parsePathData(d: string): ParsedCommand[] {
  const parsed: ParsedCommand[] = [];
  let index = 0;

  const skipSeparators = (): void => {
    while (index < d.length && SEPARATOR.test(d[index] ?? "")) {
      index += 1;
    }
  };

  skipSeparators();
  while (index < d.length) {
    const command = d[index] ?? "";
    if (!COMMAND.test(command)) {
      throw new Error(`unknown command or stray character "${command}" at ${index} in "${d}"`);
    }
    index += 1;

    const expected = ARITY[command.toUpperCase()];
    if (expected === undefined) {
      throw new Error(`no argument count for command "${command}" in "${d}"`);
    }

    const args: number[] = [];
    if (expected > 0) {
      for (;;) {
        skipSeparators();
        if (index >= d.length) {
          break;
        }
        if (COMMAND.test(d[index] ?? "")) {
          break;
        }
        const match = NUMBER.exec(d.slice(index));
        if (match === null) {
          throw new Error(`expected a number at ${index} in "${d}"`);
        }
        const value = Number(match[0]);
        if (!Number.isFinite(value)) {
          throw new Error(`non-finite number "${match[0]}" in "${d}"`);
        }
        args.push(value);
        index += match[0].length;
      }
      if (args.length === 0 || args.length % expected !== 0) {
        throw new Error(
          `command "${command}" expects a multiple of ${expected} arguments, got ${args.length} in "${d}"`,
        );
      }
    }

    parsed.push({ command, args });
  }

  return parsed;
}

/** Every absolute point a path visits.
 *
 * Relative commands are resolved against the running point, so the check below is
 * "the artwork stays on the canvas", not "the first number of each pair is small" —
 * a relative delta of -9 is legal, a resolved x of -1 is not. */
function endpoints(d: string): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = [];
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;

  for (const { command, args } of parsePathData(d)) {
    const upper = command.toUpperCase();
    if (upper === "Z") {
      x = startX;
      y = startY;
      continue;
    }

    const relative = command !== upper;
    const stride = ARITY[upper] ?? 0;
    for (let start = 0; start < args.length; start += stride) {
      const chunk = args.slice(start, start + stride);
      const coordinate = (offset: number, current: number): number => {
        const value = chunk[offset] ?? 0;
        return relative ? current + value : value;
      };

      switch (upper) {
        case "H": {
          x = coordinate(0, x);
          break;
        }
        case "V": {
          y = coordinate(0, y);
          break;
        }
        case "M":
        case "L":
        case "T": {
          x = coordinate(0, x);
          y = coordinate(1, y);
          break;
        }
        case "C": {
          x = coordinate(4, x);
          y = coordinate(5, y);
          break;
        }
        case "S":
        case "Q": {
          x = coordinate(2, x);
          y = coordinate(3, y);
          break;
        }
        case "A": {
          x = coordinate(5, x);
          y = coordinate(6, y);
          break;
        }
        default:
          throw new Error(`unhandled command "${command}" in "${d}"`);
      }

      if (upper === "M" && start === 0) {
        startX = x;
        startY = y;
      }
      points.push({ x, y });
    }
  }

  return points;
}

function everyPath(): { name: IconName; d: string }[] {
  return Object.entries(ICON_PATHS).flatMap(([name, paths]) =>
    paths.map((path) => ({ name: name as IconName, d: typeof path === "string" ? path : path.d })),
  );
}

/** The names the spec calls for. Kept as a list so a deletion is a test failure,
 * not a quiet shrink of the surface. */
const CURATED: readonly IconName[] = [
  "check",
  "chevron-down",
  "chevron-up",
  "chevron-left",
  "chevron-right",
  "chevrons-left",
  "chevrons-right",
  "close",
  "plus",
  "minus",
  "search",
  "menu",
  "more-horizontal",
  "more-vertical",
  "arrow-left",
  "arrow-right",
  "arrow-up",
  "arrow-down",
  "arrow-up-right",
  "star",
  "star-filled",
  "heart",
  "info",
  "warning",
  "error",
  "success",
  "calendar",
  "clock",
  "trash",
  "edit",
  "copy",
  "download",
  "upload",
  "external-link",
  "eye",
  "eye-off",
  "lock",
  "unlock",
  "user",
  "users",
  "settings",
  "filter",
  "sort-asc",
  "sort-desc",
  "grip-vertical",
  "play",
  "pause",
  "folder",
  "file",
  "refresh",
  "spinner",
  "sun",
  "moon",
  "monitor",
];

function childrenOf(description: IconDescription): readonly IconDescription[] {
  return description.children ?? [];
}

function attr(description: IconDescription, name: string): string | number | undefined {
  return description.attrs[name];
}

describe("the icon set", () => {
  it("exposes at least forty icons, including every curated name", () => {
    expect(icons.length).toBeGreaterThanOrEqual(40);
    for (const name of CURATED) {
      expect(icons, `missing "${name}"`).toContain(name);
    }
  });

  it("declares every curated name exactly once, with no duplicates at all", () => {
    expect(new Set(icons).size).toBe(icons.length);
    for (const name of CURATED) {
      expect(icons.filter((candidate) => candidate === name)).toHaveLength(1);
    }
  });

  it("uses lowercase kebab-case names only", () => {
    for (const name of icons) {
      expect(name).toMatch(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u);
    }
  });

  it("returns the data keys from iconNames(), in declaration order", () => {
    expect(iconNames()).toEqual(Object.keys(ICON_PATHS));
    expect(iconNames()).toEqual([...icons]);
  });

  it("hands out a frozen list that cannot drift from the data", () => {
    expect(Object.isFrozen(icons)).toBe(true);
    expect(iconNames()).toBe(icons);
  });

  it("gives every icon at least one non-empty path", () => {
    for (const name of icons) {
      const paths = ICON_PATHS[name];
      expect(paths.length, `"${name}" has no path`).toBeGreaterThan(0);
      for (const path of paths) {
        const d = typeof path === "string" ? path : path.d;
        expect(d.trim().length, `"${name}" has an empty path`).toBeGreaterThan(0);
      }
    }
  });

  it("writes every path with known commands and a starting moveto", () => {
    for (const { name, d } of everyPath()) {
      const parsed = parsePathData(d);
      expect(parsed.length, `"${name}" parsed to no commands`).toBeGreaterThan(0);
      expect(["M", "m"], `"${name}" does not start with a moveto: "${d}"`).toContain(
        parsed[0]?.command,
      );
    }
  });

  it("gives every command a whole number of argument groups", () => {
    for (const { name, d } of everyPath()) {
      for (const { command, args } of parsePathData(d)) {
        const expected = ARITY[command.toUpperCase()] ?? 0;
        if (expected === 0) {
          expect(args.length, `"${name}": "${command}" takes no arguments`).toBe(0);
        } else {
          expect(args.length % expected, `"${name}": "${command}" got ${args.length}`).toBe(0);
        }
        if (command.toUpperCase() === "A") {
          for (let start = 0; start < args.length; start += 7) {
            const largeArc = args[start + 3];
            const sweep = args[start + 4];
            expect([0, 1], `"${name}": arc flag must be 0 or 1`).toContain(largeArc);
            expect([0, 1], `"${name}": arc flag must be 0 or 1`).toContain(sweep);
          }
        }
      }
    }
  });

  it("keeps every absolute point inside the 24 viewBox", () => {
    for (const { name, d } of everyPath()) {
      for (const { x, y } of endpoints(d)) {
        expect(x, `"${name}" leaves the canvas at x=${x}: "${d}"`).toBeGreaterThanOrEqual(0);
        expect(x, `"${name}" leaves the canvas at x=${x}: "${d}"`).toBeLessThanOrEqual(24);
        expect(y, `"${name}" leaves the canvas at y=${y}: "${d}"`).toBeGreaterThanOrEqual(0);
        expect(y, `"${name}" leaves the canvas at y=${y}: "${d}"`).toBeLessThanOrEqual(24);
      }
    }
  });
});

describe("icon()", () => {
  it("returns a decorative svg description with the documented attributes", () => {
    const check = icon("check");
    expect(check.tag).toBe("svg");
    expect(check.attrs).toEqual({
      viewBox: "0 0 24 24",
      width: 16,
      height: 16,
      fill: "none",
      stroke: "currentColor",
      "stroke-width": 1.75,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    });
  });

  it("takes size and stroke width from the options", () => {
    const large = icon("search", { size: 24, strokeWidth: 2 });
    expect(attr(large, "width")).toBe(24);
    expect(attr(large, "height")).toBe(24);
    expect(attr(large, "stroke-width")).toBe(2);
  });

  it("turns a labelled icon into an image and drops aria-hidden", () => {
    const labelled = icon("trash", { label: "Delete row" });
    expect(attr(labelled, "role")).toBe("img");
    expect(attr(labelled, "aria-label")).toBe("Delete row");
    expect(attr(labelled, "aria-hidden")).toBeUndefined();
  });

  it("treats a blank label as decorative, because an empty name names nothing", () => {
    const blank = icon("trash", { label: "   " });
    expect(attr(blank, "aria-hidden")).toBe("true");
    expect(attr(blank, "role")).toBeUndefined();
    expect(attr(blank, "aria-label")).toBeUndefined();
  });

  it("writes the icon's paths as path children", () => {
    const check = icon("check");
    const paths = childrenOf(check);
    expect(paths).toHaveLength(ICON_PATHS.check.length);
    for (const path of paths) {
      expect(path.tag).toBe("path");
      expect(typeof attr(path, "d")).toBe("string");
    }
    expect(attr(paths[0] as IconDescription, "d")).toBe(ICON_PATHS.check[0]);
  });

  it("paints the filled variant and leaves the stroke set on path children", () => {
    const filled = icon("star-filled");
    const [path] = childrenOf(filled);
    expect(attr(path as IconDescription, "fill")).toBe("currentColor");
    expect(attr(path as IconDescription, "d")).toBe(
      (ICON_PATHS["star-filled"][0] as { d: string }).d,
    );

    const stroked = icon("star");
    expect(attr(childrenOf(stroked)[0] as IconDescription, "fill")).toBeUndefined();
  });

  it("builds a description for every name in the set", () => {
    for (const name of icons) {
      const description = icon(name);
      expect(description.tag).toBe("svg");
      expect(childrenOf(description)).toHaveLength(ICON_PATHS[name].length);
      for (const path of childrenOf(description)) {
        const parsed = parsePathData(String(attr(path, "d")));
        expect(parsed.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("hasIcon", () => {
  it("narrows a runtime string to an IconName", () => {
    const runtime: string = "calendar";
    if (!hasIcon(runtime)) {
      throw new Error("expected calendar to be an icon");
    }
    expect(icon(runtime).tag).toBe("svg");
  });

  it("rejects names the set does not have, including object prototype keys", () => {
    expect(hasIcon("check")).toBe(true);
    expect(hasIcon("nope")).toBe(false);
    expect(hasIcon("toString")).toBe(false);
    expect(hasIcon("__proto__")).toBe(false);
    expect(hasIcon("")).toBe(false);
  });

  it("refuses an unknown name at compile time", () => {
    // @ts-expect-error "nope" is not an IconName: the type is the first guard.
    const build = (): IconDescription => icon("nope");
    expect(() => build()).toThrow(/Unknown icon "nope"/u);
  });

  it("refuses an unknown name at runtime, with the guard named in the message", () => {
    const runtime: string = "nope";
    const unreachable = hasIcon(runtime) ? "check" : runtime;
    expect(() => icon(unreachable as IconName)).toThrow(/Unknown icon "nope".*hasIcon/u);
  });
});
