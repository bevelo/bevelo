// The style writer: the only thing in the engine that assigns "style".
//
// Two rules it exists to enforce:
// 1. Transform channels accumulate and are written as ONE transform string, in a
//    fixed order (translate, scale, rotate, skew). Two subsystems that each assign a
//    whole string erase each other; the visible symptom is an element that teleports
//    to the top-left mid-gesture.
// 2. One write per property per frame: flush() is called once, from the frame's
//    write pass, and writes only what changed.
//
// The ORDER is the API. Transform functions multiply into one matrix and matrix
// multiplication does not commute, so the order decides the result; fixing it in one
// place is what makes one shared string possible. The translate is leftmost, so it is
// applied in the parent's axes: x=100 moves 100px right even on a rotated or scaled
// element. Rejected alternative: compose in call order, which makes the matrix depend
// on which component happened to write first.
//
// @experimental — may change in any minor release.

import type { StyleWriter } from "./types";

/**
 * The transform channels and the unit a *number* means for each.
 *
 * A string value is passed through untouched, so a caller that needs a percentage
 * writes "50%" and this table stays about defaults rather than about parsing. Rejected
 * alternative: parse every value to discover its unit, which turns one hot path into a
 * regex per property per frame.
 */
const TRANSFORM_UNITS: ReadonlyMap<string, "px" | "deg" | ""> = /* @__PURE__ */ new Map<string, "px" | "deg" | "">([
  ["x", "px"],
  ["y", "px"],
  ["z", "px"],
  ["translateX", "px"],
  ["translateY", "px"],
  ["scale", ""],
  ["scaleX", ""],
  ["scaleY", ""],
  ["rotate", "deg"],
  ["pathRotation", "deg"],
  ["rotateX", "deg"],
  ["rotateY", "deg"],
  ["rotateZ", "deg"],
  ["skewX", "deg"],
  ["skewY", "deg"],
]);

/** Channels written to transform-origin; a length, like a translation. */
const ORIGIN_CHANNELS: ReadonlySet<string> = /* @__PURE__ */ new Set(["originX", "originY"]);

/** True for a channel composed into transform (x, scale, rotate...). */
export function isTransformChannel(property: string): boolean {
  return TRANSFORM_UNITS.has(property);
}

/** True for a channel written to transform-origin (originX, originY). */
export function isOriginChannel(property: string): boolean {
  return ORIGIN_CHANNELS.has(property);
}

/**
 * A number as CSS text: six decimals at most, never -0, never an exponent.
 *
 * A non-finite value is a host bug; writing NaN would be dropped by the parser and
 * freeze the element on its last value, so it is clamped to 0 — a visible wrong value
 * in development beats an invisible frozen one. The rounding exists because a segment
 * lands exactly on its target, so the only noise left is float arithmetic, and 1e-9 is
 * not a length anyone means to write.
 */
function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value * 1e6) / 1e6;
  return String(rounded === 0 ? 0 : rounded);
}

/** A value as CSS text: numbers formatted once, strings used as given. */
export function formatCssValue(value: number | string): string {
  return typeof value === "number" ? formatNumber(value) : value;
}

/** One channel as CSS text, using the unit a number means for that channel. */
export function formatChannelValue(property: string, value: number): string {
  return formatChannel(property, value);
}

function formatChannel(property: string, value: number | string): string {
  if (typeof value === "string") return value;
  const unit = TRANSFORM_UNITS.get(property) ?? (ORIGIN_CHANNELS.has(property) ? "px" : "");
  return formatNumber(value) + unit;
}

/**
 * Composes transform channels into one transform value. Pure: no element, no state,
 * which is what lets present() produce a transform for a server render.
 *
 * Order: translate3d -> scale -> rotate -> skew. Each group is emitted only when one of
 * its channels was set, so an element that only moves pays for one function. The 2D and
 * 3D spellings of the same axis are one lane by design (translateX over x, rotateZ over
 * rotate, scaleX/scaleY over scale): the long form wins, so two components that use
 * different names for the same axis cannot double the travel.
 */
export function composeTransform(channels: Readonly<Record<string, number | string>>): string {
  let out = "";
  const append = (fn: string): void => {
    out = out === "" ? fn : out + " " + fn;
  };

  // translate3d even for a 2D move: a 3D transform function is what promotes the
  // element to a compositor layer, and it keeps the later rotation and scale around the
  // element's own origin. The missing components default to 0 so x alone still yields
  // one string.
  const translateX = channels["translateX"] ?? channels["x"];
  const translateY = channels["translateY"] ?? channels["y"];
  const translateZ = channels["z"];
  if (translateX !== undefined || translateY !== undefined || translateZ !== undefined) {
    const x = formatChannel("x", translateX ?? 0);
    const y = formatChannel("y", translateY ?? 0);
    const z = formatChannel("z", translateZ ?? 0);
    append("translate3d(" + x + ", " + y + ", " + z + ")");
  }

  const uniformScale = channels["scale"];
  const scaleX = channels["scaleX"];
  const scaleY = channels["scaleY"];
  if (uniformScale !== undefined && scaleX === undefined && scaleY === undefined) {
    append("scale(" + formatChannel("scale", uniformScale) + ")");
  } else if (uniformScale !== undefined || scaleX !== undefined || scaleY !== undefined) {
    const x = formatChannel("scaleX", scaleX ?? uniformScale ?? 1);
    const y = formatChannel("scaleY", scaleY ?? uniformScale ?? 1);
    append("scale(" + x + ", " + y + ")");
  }

  // One rotation slot, fixed inside as well: the axis rotations, then the 2D one, so a
  // caller reading the string can reproduce it. rotate() and rotateZ() are the same
  // axis in CSS, so the value is written once.
  const rotateX = channels["rotateX"];
  const rotateY = channels["rotateY"];
  const rotateZ = channels["rotateZ"] ?? channels["rotate"];
  const pathRotation = channels["pathRotation"];
  if (pathRotation) append("rotate(" + formatChannel("pathRotation", pathRotation) + ")");
  if (rotateX !== undefined) append("rotateX(" + formatChannel("rotateX", rotateX) + ")");
  if (rotateY !== undefined) append("rotateY(" + formatChannel("rotateY", rotateY) + ")");
  if (rotateZ !== undefined) append("rotate(" + formatChannel("rotateZ", rotateZ) + ")");

  // skew() takes both axes, so one channel still renders as a pair: a caller that
  // animates only skewX must not be followed by a stale skewY it never set.
  const skewX = channels["skewX"];
  const skewY = channels["skewY"];
  if (skewX !== undefined || skewY !== undefined) {
    const x = formatChannel("skewX", skewX ?? 0);
    const y = formatChannel("skewY", skewY ?? 0);
    append("skew(" + x + ", " + y + ")");
  }

  return out;
}

/**
 * Composes origin channels into one transform-origin value. The missing axis is written
 * as 50%, CSS's own default: setting originX alone must not move the vertical origin to
 * 0, which is what a single-value transform-origin would do.
 */
export function composeOrigin(origins: Readonly<Record<string, number | string>>): string {
  const x = origins["originX"];
  const y = origins["originY"];
  if (x === undefined && y === undefined) return "";
  return formatChannel("originX", x ?? "50%") + " " + formatChannel("originY", y ?? "50%");
}

/**
 * A React-style camelCase property as the CSS name setProperty expects.
 *
 * Hosts write boxShadow because that is the name their framework uses; the CSSOM
 * only knows box-shadow, and a camelCase setProperty is silently dropped — the
 * element keeps its old value while every frame reports a write. Channels and
 * origin names are checked before this runs, so engine names like originX are
 * unaffected. Custom properties ("--myVar") are case-sensitive and pass through.
 */
const CSS_PROPERTY_CACHE = /* @__PURE__ */ new Map<string, string>();
const CSS_UPPER_RE = /[A-Z]/g;

function cssPropertyName(property: string): string {
  if (property.startsWith("--")) return property;
  let cached = CSS_PROPERTY_CACHE.get(property);
  if (cached === undefined) {
    cached = CSS_UPPER_RE.test(property)
      ? property.replace(CSS_UPPER_RE, (letter) => "-" + letter.toLowerCase())
      : property;
    if (CSS_PROPERTY_CACHE.size < 256) CSS_PROPERTY_CACHE.set(property, cached);
  }
  return cached;
}

function clearRecord(record: Record<string, number | string>): void {
  for (const key in record) delete record[key];
}

/**
 * Every Element subclass the engine runs on (HTML, SVG, MathML) implements
 * ElementCSSInlineStyle; the DOM lib types style on the subclasses only. One narrowing
 * here keeps a cast out of the property writes.
 */
function inlineStyle(element: Element): CSSStyleDeclaration {
  return (element as Element & { readonly style: CSSStyleDeclaration }).style;
}

const COMPOSITED_PROPERTIES: ReadonlySet<string> = /* @__PURE__ */ new Set([
  "opacity",
  "filter",
  "clip-path",
]);

/** Creates a writer bound to one element. It reads nothing; every write is explicit. */
export function createStyleWriter(element: Element): StyleWriter {
  const style = inlineStyle(element);
  // Current values, by channel and by property. Two maps because the two are written
  // differently: channels compose into one string, properties are written one by one.
  const channels = new Map<string, number | string>();
  const origins = new Map<string, number | string>();
  const channelRecord: Record<string, number | string> = {};
  const originRecord: Record<string, number | string> = {};
  const properties = new Map<string, string>();
  // What changed since the last flush. Separate sets so a flush knows which composition
  // is stale without diffing two maps.
  const pendingChannels = new Set<string>();
  const pendingOrigins = new Set<string>();
  const pendingProperties = new Set<string>();
  // Composed transform, invalidated by a channel write: peek() is called by tests and by
  // diagnostics, and recomposing a long string per call is work for nothing.
  let transformCache: string | undefined;
  // The will-change value this writer put on the element, if any.
  let hint: string | undefined;
  let disposed = false;

  const currentTransform = (): string => {
    transformCache ??= composeTransform(channelRecord);
    return transformCache;
  };

  const clearHint = (): void => {
    if (hint === undefined) return;
    style.removeProperty("will-change");
    hint = undefined;
  };

  const isDirty = (): boolean =>
    pendingChannels.size > 0 || pendingOrigins.size > 0 || pendingProperties.size > 0;

  const writer: StyleWriter = {
    set(property: string, value: number | string): void {
      // A disposed writer is inert rather than throwing: a frame job that was already
      // scheduled when the host tore the element down must not turn teardown into an
      // exception. Rejected alternative: throw, which is a race the caller cannot fix.
      if (disposed) return;
      if (isTransformChannel(property)) {
        if (channels.get(property) === value) return;
        channels.set(property, value);
        channelRecord[property] = value;
        pendingChannels.add(property);
        transformCache = undefined;
        return;
      }
      if (isOriginChannel(property)) {
        if (origins.get(property) === value) return;
        origins.set(property, value);
        originRecord[property] = value;
        pendingOrigins.add(property);
        return;
      }
      const name = cssPropertyName(property);
      const text = formatCssValue(value);
      if (properties.get(name) === text) return;
      properties.set(name, text);
      pendingProperties.add(name);
    },

    flush(): void {
      if (disposed) return;
      if (!isDirty()) {
        // Nothing changed since the last flush: the element is at rest. This is the one
        // place will-change is removed, because it is the one place that can tell an
        // animation from a single write — a hint that outlives its animation keeps a
        // compositor layer alive for the rest of the session. Rejected alternative: an
        // "animating" flag passed in by each component, which is the per-component
        // knowledge this writer exists to centralise.
        clearHint();
        return;
      }

      // will-change is written before compositable properties: promoting non-composited layout/paint
      // properties (width, box-shadow, custom properties) wastes compositor memory for zero benefit.
      let nextHint = "";
      if (pendingChannels.size > 0 || pendingOrigins.size > 0) nextHint = "transform";
      for (const property of pendingProperties) {
        if (COMPOSITED_PROPERTIES.has(property)) {
          nextHint = nextHint.length === 0 ? property : nextHint + ", " + property;
        }
      }
      if (nextHint.length === 0) {
        clearHint();
      } else if (nextHint !== hint) {
        style.setProperty("will-change", nextHint);
        hint = nextHint;
      }

      if (pendingChannels.size > 0) {
        const transform = currentTransform();
        // An empty string means every channel was cleared; remove rather than write "".
        if (transform.length === 0) style.removeProperty("transform");
        else style.setProperty("transform", transform);
      }
      if (pendingOrigins.size > 0) {
        const origin = composeOrigin(originRecord);
        if (origin.length === 0) style.removeProperty("transform-origin");
        else style.setProperty("transform-origin", origin);
      }
      for (const property of pendingProperties) {
        const value = properties.get(property);
        // A missing entry cannot happen: a pending property is only added with a value.
        if (value === undefined) continue;
        // The CSSOM removes a property whose value is the empty string, so "" clears it
        // without a second method on this interface.
        style.setProperty(property, value);
      }

      pendingChannels.clear();
      pendingOrigins.clear();
      pendingProperties.clear();
    },

    peek(): Readonly<Record<string, string>> {
      // The visual style only: will-change is a compositor instruction, not a value the
      // element "has", and a caller comparing peek() against the element would have to
      // know to filter it out.
      const snapshot: Record<string, string> = {};
      const transform = currentTransform();
      if (transform.length > 0) snapshot["transform"] = transform;
      const origin = composeOrigin(originRecord);
      if (origin.length > 0) snapshot["transform-origin"] = origin;
      for (const [property, value] of properties) snapshot[property] = value;
      return snapshot;
    },

    get dirty(): boolean {
      return isDirty();
    },

    destroy(): void {
      if (disposed) return;
      disposed = true;
      clearHint();
      // The element is left as it is: the host may keep it, unmount it, or reuse it in a
      // list, and a writer that reset the style would fight the host's own rendering.
      // Only the hint this writer added is removed, because nothing else would remove it.
      channels.clear();
      origins.clear();
      clearRecord(channelRecord);
      clearRecord(originRecord);
      properties.clear();
      pendingChannels.clear();
      pendingOrigins.clear();
      pendingProperties.clear();
      transformCache = undefined;
    },
  };

  return writer;
}

export type { StyleWriter };
