// Reading-direction measurement for keyboard input. This is DOM knowledge:
// computed CSS first, then the nearest dir attribute, because a stylesheet can
// set direction without writing the attribute.
//
// @stable — follows semver.

interface EventLike {
  readonly target?: unknown;
}

interface ElementLike {
  closest(selector: string): unknown;
  getAttribute?(name: string): string | null;
}

function elementTarget(input: unknown): (Element & ElementLike) | null {
  const target = (input as EventLike | null)?.target;
  if (target === null || target === undefined || typeof target !== "object") {
    return null;
  }
  const candidate = target as Element & Partial<ElementLike>;
  return typeof candidate.closest === "function" ? (candidate as Element & ElementLike) : null;
}

/** Resolve the reading direction for one keyboard event's target. */
export function directionOfKeyEvent(input: unknown): "ltr" | "rtl" {
  return directionOfElement(elementTarget(input));
}

/** Resolve the reading direction for one element. */
export function directionOfElement(target: (Element & ElementLike) | null): "ltr" | "rtl" {
  if (target === null) {
    return "ltr";
  }
  if (typeof getComputedStyle === "function") {
    try {
      let node: Element | null = target;
      while (node !== null) {
        const direction = getComputedStyle(node).direction;
        if (direction === "rtl" || direction === "ltr") {
          return direction;
        }
        // jsdom does not inherit direction into a child's computed style. A real
        // browser answers on the target itself, so this walk is only the fallback
        // for engines that report no answer there.
        node = node.parentElement;
      }
    } catch {
      // A detached or non-rendered node can have no computed style; use dir.
    }
  }
  try {
    const nearest = target.closest("[dir]") as Element | null;
    return nearest?.getAttribute("dir")?.toLowerCase() === "rtl" ? "rtl" : "ltr";
  } catch {
    return "ltr";
  }
}
