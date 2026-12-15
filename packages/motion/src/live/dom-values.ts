/**
 * @experimental — may change in any minor release.
 */
import { formatChannelValue, formatCssValue } from "./writer";

export function formatDOMValue(property: string, value: number | string): string {
  if (typeof value === "string") return value;
  return DIMENSIONS.has(property) ? formatCssValue(value) + "px" : formatChannelValue(property, value);
}

export interface ResolvedValuePair {
  readonly from: string;
  readonly to: string;
}

const DIMENSIONS: ReadonlySet<string> = /* @__PURE__ */ new Set(["width", "height"]);
const TRANSFORM_AXES: Readonly<Record<string, { readonly fn: "translateX" | "translateY"; readonly index: number }>> = {
  x: { fn: "translateX", index: 4 },
  translateX: { fn: "translateX", index: 4 },
  y: { fn: "translateY", index: 5 },
  translateY: { fn: "translateY", index: 5 },
};

function matrixTranslation(transform: string, index: number): number | undefined {
  if (transform === "" || transform === "none") return 0;
  const match = /matrix(?:3d)?\(([^)]+)\)/.exec(transform);
  if (match === null) return undefined;
  const parts = match[1]!.split(",").map((part) => Number(part.trim()));
  if (parts.some((part) => !Number.isFinite(part))) return undefined;
  const translated = parts[parts.length === 16 ? index + 8 : index];
  return translated === undefined || !Number.isFinite(translated) ? undefined : translated;
}

export function readDOMValue(element: Element, property: string, fallback: string): string {
  if (typeof getComputedStyle !== "function") return fallback;
  const style = (element as Element & { readonly style: CSSStyleDeclaration }).style;
  const computed = getComputedStyle(element);
  if (DIMENSIONS.has(property)) {
    const used = computed.getPropertyValue(property);
    return used.endsWith("px") ? used : style.getPropertyValue(property) || fallback;
  }
  const axis = TRANSFORM_AXES[property];
  if (axis !== undefined) {
    const pixels = matrixTranslation(computed.transform, axis.index);
    return pixels === undefined ? fallback : `${pixels}px`;
  }
  return computed.getPropertyValue(property) || style.getPropertyValue(property) || fallback;
}

/**
 * Resolves otherwise incompatible CSS lengths through the element's used value.
 * This runs only after the pure decomposer rejects a pair, never on a hot frame.
 */
export function resolveDOMValuePair(
  element: Element,
  property: string,
  from: string,
  to: string,
): ResolvedValuePair | undefined {
  const axis = TRANSFORM_AXES[property];
  if ((!DIMENSIONS.has(property) && axis === undefined) || typeof getComputedStyle !== "function") return undefined;
  const style = (element as Element & { readonly style: CSSStyleDeclaration }).style;
  const original = style.getPropertyValue(property);
  const priority = style.getPropertyPriority(property);
  const originalTransform = style.getPropertyValue("transform");
  const transformPriority = style.getPropertyPriority("transform");
  const transition = style.getPropertyValue("transition");
  const transitionPriority = style.getPropertyPriority("transition");

  const measure = (value: string): string | undefined => {
    const trimmed = value.trim();
    const numeric = Number(trimmed);
    const cssText = trimmed !== "" && Number.isFinite(numeric) ? `${numeric}px` : trimmed;
    if (axis !== undefined) {
      style.setProperty("transform", `${axis.fn}(${cssText})`);
      const pixels = matrixTranslation(getComputedStyle(element).transform, axis.index);
      return pixels === undefined ? undefined : `${pixels}px`;
    }
    style.setProperty(property, cssText);
    const computed = getComputedStyle(element).getPropertyValue(property);
    if (!computed.endsWith("px")) return undefined;
    const pixels = Number.parseFloat(computed);
    return Number.isFinite(pixels) ? `${pixels}px` : undefined;
  };

  try {
    style.setProperty("transition", "none");
    const resolvedFrom = measure(from);
    const resolvedTo = measure(to);
    if (resolvedFrom === undefined || resolvedTo === undefined) return undefined;
    return { from: resolvedFrom, to: resolvedTo };
  } finally {
    if (originalTransform === "") style.removeProperty("transform");
    else style.setProperty("transform", originalTransform, transformPriority);
    if (original === "") style.removeProperty(property);
    else style.setProperty(property, original, priority);
    if (transition === "") style.removeProperty("transition");
    else style.setProperty("transition", transition, transitionPriority);
  }
}
