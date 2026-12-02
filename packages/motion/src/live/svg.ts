// The SVG stage: one SVG element, its attributes, and a path that draws itself.
//
// The HTML stage writes style and composes transform channels into "transform"; an SVG
// element is the same track/segment/policy machinery bound to a different sink. Four
// decisions make up the difference, and each one is the classic bug of the format:
//
// 1. SVG geometry is attributes, and the unitless ones must not gain a unit. r="12px" is not a
//    radius, it is a parse error the browser drops in silence: the element keeps its old radius
//    and the animation looks frozen while every frame writes. A curated list decides which names
//    are attributes (cx, r, x1, d...); every other name is a CSS property and goes to style,
//    which for SVG is the correct sink too — opacity is both a presentation attribute and a CSS
//    property, and CSS wins, so style is the honest place to put it.
// 2. x and y are geometry here, not translation. The HTML writer spells a translate x/y because
//    HTML has no such attribute; on SVG the same spelling would make <rect x> — the most
//    animated attribute in the format — unreachable, while a translation already has the long
//    spelling translateX/translateY that the writer treats as one lane with the short form. So
//    geometry keeps the short name and translation is the long name. Rejected alternative:
//    transform-wins (the same names as the HTML stage), which buys name symmetry by deleting
//    attribute animation for x and y.
// 3. Transform channels become the transform ATTRIBUTE, not style.transform, and the attribute's
//    grammar is not CSS: no units, no translate3d, no two-argument skew. So the string is
//    composed by composeSvgTransform in the writer's order (translate, scale, rotate, skew) so
//    both stages read the same way, with the origin channels applied as an outer translate pair —
//    CSS transform-origin has no meaning in the attribute's own user coordinates, and a rotation
//    about (0, 0) when the host asked for the centre is a pivot nobody asked for. A 3D channel
//    throws at registration: the attribute has no 3D function, and a silently dropped channel is
//    a frozen element, which is the bug class this module exists to delete.
// 4. Path drawing is a channel family of its own (pathLength, pathOffset, pathSpacing), because a
//    dash is neither an attribute of the element nor a property a host would name by hand: the
//    stage owns the arithmetic from a fraction of the element's own length. pathLength is
//    therefore a reserved name, and the SVG pathLength attribute (a normalisation hint) is
//    deliberately not in the attribute list.
//
// What a host must supply: a length. A browser answers getTotalLength(); jsdom and a server
// render do not, and the fallback is the { length } option. The length is read once, when the
// stage is created — it is path-data geometry, not layout, so it costs no reflow, but it is not
// free either, and a per-frame read is exactly what this module refuses to do. A path whose d
// changes afterwards calls pathLength.refresh() (or gets a new stage).
//
// The stage cannot reuse createStage: the writer is private to it (reported as a contract gap,
// not worked around with a second renderer). What it does reuse is everything above the sink —
// createTrack with its continuity, the frame's read/compute/write ordering, the style writer for
// the CSS half, and the transform order. Rejected alternative: a standalone animation that reads
// attributes directly, which would be a second interruption model.
//
// Lane ownership is the same rule here as on the HTML stage, through the same internal registry
// (./lane): a claimed channel is skipped by both passes, and adopt() takes the value the screen
// shows. It is shared rather than re-implemented because the passes below are a copy of stage.ts's
// and two copies of "is this lane ours" is how the engine review's measure.ts bug happened.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { FrameLoop, Rect } from "@bevelo/runtime";
import { getClientRect, getDocumentRuntime } from "@bevelo/runtime";
import { createLanes } from "./lane";
import { createTrack, type TrackDeps } from "./track";
import { createValueTrack } from "./bundle";
import type { ValueTrack, ValueTrackSpec } from "./bundle";
import type { DerivedTrack, Stage, StageOptions, StyleWriter, Track, TrackSpec } from "./types";
import { createStyleWriter, formatCssValue, isOriginChannel, isTransformChannel } from "./writer";

/** The only namespace an SVG stage accepts. Checked because a JS host can hand it anything. */
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

/**
 * The attribute names a track may drive: the geometry SVG expresses as attributes, curated
 * rather than guessed from a name list.
 *
 * The list is the contract, and it is closed on purpose: a name outside it is written to style,
 * where an unknown property is a silent no-op, so "animate dx" would quietly do nothing.
 * isSvgAttribute() is how a host asks instead of assuming. d and points are here even though a
 * track can only produce a number: a derived value may return the path string, and that has to
 * land in the attribute rather than in style.
 */
export const SVG_ATTRIBUTE_NAMES: ReadonlySet<string> = new Set<string>([
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "x",
  "y",
  "width",
  "height",
  "x1",
  "y1",
  "x2",
  "y2",
  "d",
  "points",
]);

/** Attribute values that are path data: a string, never a number. */
const PATH_DATA_NAMES: ReadonlySet<string> = new Set<string>(["d", "points"]);

/** The drawing channels. Reserved names, because the SVG pathLength attribute is a hint. */
const PATH_CHANNELS: ReadonlySet<string> = new Set<string>(["pathLength", "pathOffset", "pathSpacing"]);

/** The two properties the drawing channels own. A static dash is the element's CSS, not a track. */
const DASH_PROPERTIES: ReadonlySet<string> = new Set<string>(["stroke-dasharray", "stroke-dashoffset"]);

/** Transform channels with no spelling in the attribute's grammar: the attribute has no 3D. */
const UNSPEAKABLE_CHANNELS: ReadonlySet<string> = new Set<string>(["z", "rotateX", "rotateY"]);

/** True for a name this stage writes with setAttribute (including the composed transform). */
export function isSvgAttribute(name: string): boolean {
  return SVG_ATTRIBUTE_NAMES.has(name) || name === "transform";
}

/** A track value as a number. A derived value may return a numeric string; both mean one number. */
function toNumber(value: number | string): number {
  return typeof value === "number" ? value : Number(value);
}

/**
 * A progress in 0..1, clamped.
 *
 * The clamp is not politeness: it gives "fully drawn" exactly one representation, which is the
 * same reason track.ts assigns the target on landing instead of sampling the asymptote. A
 * non-finite progress draws nothing rather than writing "NaN" into a dash, which the parser would
 * drop and leave the previous dash on screen — the frozen value writer.ts already rejected.
 */
function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

/** One transform channel as attribute text: unitless, because the attribute has no units. */
function units(value: number | string | undefined, fallback: number | string): string {
  // A string is passed through, matching the writer's rule that a deliberate string is the
  // caller's decision. In the attribute that means a numeric string; "50%" is not a length the
  // attribute grammar understands, and guessing a conversion would hide the mistake.
  return formatCssValue(value === undefined ? fallback : value);
}

/**
 * Composes transform channels into the transform ATTRIBUTE's grammar, in the writer's order:
 * translate -> scale -> rotate -> skew.
 *
 * The order is the API for the same reason it is in writer.ts: matrix multiplication does not
 * commute, translate is leftmost so it applies in the parent's axes, and one fixed order is what
 * lets two subsystems write one string. The differences from composeTransform are grammar, not
 * taste: functions take unitless numbers, only 2D functions exist, skew is two functions because
 * SVG has no skew(a, b), and origin channels wrap the whole thing between a translate pair — CSS
 * transform-origin is not part of the attribute, so the conjugation is the only way "rotate about
 * this point" can mean anything here.
 */
export function composeSvgTransform(
  channels: Readonly<Record<string, number | string>>,
  origins: Readonly<Record<string, number>> = {},
): string {
  const parts: string[] = [];

  // x and y never reach this function: they are geometry attributes and the writer routes them
  // first. Only the long spelling means "translate" on an SVG element.
  const translateX = channels["translateX"];
  const translateY = channels["translateY"];
  if (translateX !== undefined || translateY !== undefined) {
    parts.push("translate(" + units(translateX, 0) + ", " + units(translateY, 0) + ")");
  }

  const uniformScale = channels["scale"];
  const scaleX = channels["scaleX"];
  const scaleY = channels["scaleY"];
  if (uniformScale !== undefined && scaleX === undefined && scaleY === undefined) {
    parts.push("scale(" + units(uniformScale, 1) + ")");
  } else if (uniformScale !== undefined || scaleX !== undefined || scaleY !== undefined) {
    parts.push("scale(" + units(scaleX, uniformScale ?? 1) + ", " + units(scaleY, uniformScale ?? 1) + ")");
  }

  // rotateZ and rotate are one lane, as in the writer: two names for one axis must not double the
  // travel.
  const rotate = channels["rotateZ"] ?? channels["rotate"];
  const pathRotation = channels["pathRotation"];
  if (pathRotation) parts.push("rotate(" + units(pathRotation, 0) + ")");
  if (rotate !== undefined) parts.push("rotate(" + units(rotate, 0) + ")");

  const skewX = channels["skewX"];
  const skewY = channels["skewY"];
  if (skewX !== undefined) parts.push("skewX(" + units(skewX, 0) + ")");
  if (skewY !== undefined) parts.push("skewY(" + units(skewY, 0) + ")");

  const core = parts.join(" ");
  // No channel: an empty string, which the writer turns into removeAttribute rather than an empty
  // attribute the parser would reject.
  if (core.length === 0) return "";

  const originX = origins["originX"] ?? 0;
  const originY = origins["originY"] ?? 0;
  // (0, 0) is SVG's own default origin, so the wrapper would be two no-op translates. The missing
  // axis defaults to 0, not to the HTML writer's 50%: a percentage resolves against a box this
  // stage does not measure, and 0 is what the attribute actually does.
  if (originX === 0 && originY === 0) return core;
  return (
    "translate(" +
    formatCssValue(originX) +
    ", " +
    formatCssValue(originY) +
    ") " +
    core +
    " translate(" +
    formatCssValue(-originX) +
    ", " +
    formatCssValue(-originY) +
    ")"
  );
}

/** The two dash values a drawing channel pair produces. */
export interface PathDash {
  /** stroke-dasharray: one dash, then one gap. */
  readonly dasharray: string;
  /** stroke-dashoffset: where the dash starts, relative to the path's start. */
  readonly dashoffset: string;
}

/**
 * The dash pair for a progress through a path of length user units.
 *
 * The model is one dash and one gap, both in the path's own units: a dash of pathLength * length
 * and a gap of pathSpacing * length. That makes the three channels independent readings of the
 * same path rather than a state machine — pathLength 1 with the default spacing is "100 100" on a
 * 100-unit path, which is the whole path drawn and a gap of one whole path before the pattern
 * repeats, i.e. a fully revealed line. Rejected alternative: normalising the element by setting
 * the SVG pathLength attribute to 1 and animating 0..1 directly, which writes an attribute the
 * host may own for its own reasons and moves the unit conversion into the browser.
 *
 * The offset is emitted negated because a negative stroke-dashoffset shifts the pattern forward
 * along the path, so a positive pathOffset starts the visible dash later — the reading a host
 * means by "offset the drawing".
 */
export function composePathDash(
  length: number,
  pathLength: number,
  pathOffset: number,
  pathSpacing: number,
): PathDash {
  const total = Number.isFinite(length) ? Math.max(length, 0) : 0;
  const progress = clampProgress(pathLength);
  const spacing = Number.isFinite(pathSpacing) ? Math.max(pathSpacing, 0) : 0;
  const offset = Number.isFinite(pathOffset) ? pathOffset : 0;
  return {
    dasharray: formatCssValue(progress * total) + " " + formatCssValue(spacing * total),
    dashoffset: formatCssValue(-offset * total),
  };
}

/** The dash pair the current drawing values imply, or undefined when nothing is being drawn. */
function dashFor(length: number | undefined, values: ReadonlyMap<string, number>): PathDash | undefined {
  if (values.size === 0) return undefined;
  if (length === undefined) {
    throw new TypeError(
      "svg: a path channel needs a total length; pass { length } to createSvgStage, or animate an element that reports getTotalLength()",
    );
  }
  // Defaults are the "whole path drawn, no gap beyond the path itself, from the start" reading: a
  // host that registers only pathOffset must not have to register pathLength to get a path.
  return composePathDash(
    length,
    values.get("pathLength") ?? 1,
    values.get("pathOffset") ?? 0,
    values.get("pathSpacing") ?? 1,
  );
}

/**
 * Rejects a name this stage cannot honour.
 *
 * One function for the stage's registration and for the writer's write, because two copies of the
 * rule drift apart: registration names the host's mistake at setup, and the write catches a value
 * that arrived from a derived track whose name the host declared later.
 */
function assertWritableChannel(name: string): void {
  if (UNSPEAKABLE_CHANNELS.has(name)) {
    throw new TypeError(
      'svg: "' +
        name +
        '" is a 3D transform channel and the SVG transform attribute has no 3D function. Animate translateX/translateY/scale/rotate/skewX/skewY, or put the 3D transform on a wrapping HTML element',
    );
  }
  if (name === "transform") {
    throw new TypeError(
      'svg: "transform" is composed from channels (translateX, scale, rotate...), not written whole: a second writer of one string is the bug the writer exists to prevent',
    );
  }
  if (DASH_PROPERTIES.has(name)) {
    throw new TypeError(
      'svg: "' +
        name +
        '" belongs to path drawing; animate pathLength/pathOffset/pathSpacing instead, or set a static dash in the element CSS',
    );
  }
}

/** What the SVG writer needs from its stage. */
export interface SvgWriterOptions {
  /**
   * The element's total path length in user units, read at every flush that draws.
   *
   * A provider rather than a number so the stage's pathLength.refresh() is visible without
   * rebuilding the writer; it answers undefined for an element with no length at all, which is
   * the case a drawing channel must not silently drop.
   */
  readonly length?: () => number | undefined;
}

/**
 * Creates the writer for one SVG element: attributes, the composed transform attribute, drawing
 * channels, and the CSS properties — one writer, so "one write per property per frame" is a
 * property of the stage rather than a hope about its callers.
 *
 * The style half is literally createStyleWriter, not a copy: will-change, the dirty diffing and
 * the retire-on-quiet-frame rule are identical for an SVG element's CSS properties, and a second
 * implementation of them would be the five-copies problem the runtime package deleted. What the
 * SVG writer adds is the routing in front of it.
 */
export function createSvgWriter(element: Element, options: SvgWriterOptions = {}): StyleWriter {
  const style = createStyleWriter(element);
  // Values by sink: attributes are text, transform channels keep their number so the composer can
  // format them unitless, origins are numbers (a percentage has no meaning in user units), and
  // draw values are the raw 0..1 fractions the dash maths divides.
  let attributes: Record<string, string> = {};
  let channels: Record<string, number | string> = {};
  let origins: Record<string, number> = {};
  const draw = new Map<string, number>();
  // What changed since the last flush, so a flush does not diff the maps: attributes and transform
  // channels are written differently and each knows its own staleness.
  const pendingAttributes = new Set<string>();
  const pendingChannels = new Set<string>();
  const pendingOrigins = new Set<string>();
  let drawDirty = false;
  let transformCache: string | undefined;
  let disposed = false;

  const currentTransform = (): string => {
    // Cached for the same reason as the HTML writer's: peek() is called by present() and by
    // diagnostics, and recomposing per call is work for nothing.
    transformCache ??= composeSvgTransform(channels, origins);
    return transformCache;
  };

  const isDirty = (): boolean =>
    pendingAttributes.size > 0 || pendingChannels.size > 0 || pendingOrigins.size > 0 || drawDirty || style.dirty;

  const writer: StyleWriter = {
    set(property: string, value: number | string): void {
      // Inert rather than throwing, for the reason stage.ts gives: a frame job already scheduled
      // when the host tore the element down must not turn teardown into an exception.
      if (disposed) return;

      if (PATH_CHANNELS.has(property)) {
        const next = toNumber(value);
        if (draw.get(property) === next) return;
        draw.set(property, next);
        drawDirty = true;
        return;
      }

      if (SVG_ATTRIBUTE_NAMES.has(property)) {
        // Path data is a string. A number here is the mistake a host makes when it reaches for a
        // track for d, and the browser would drop d=12 in silence, so it is named now.
        if (typeof value === "number" && PATH_DATA_NAMES.has(property)) {
          throw new TypeError(
            'svg: "' +
              property +
              '" is path data and needs a string; register it as a derived value whose compute returns the path (a "d" derived from a progress track, say)',
          );
        }
        const text = formatCssValue(value);
        if (attributes[property] === text) return;
        attributes[property] = text;
        pendingAttributes.add(property);
        return;
      }

      assertWritableChannel(property);

      if (isOriginChannel(property)) {
        const next = toNumber(value);
        if (origins[property] === next) return;
        origins[property] = next;
        pendingOrigins.add(property);
        transformCache = undefined;
        return;
      }

      if (isTransformChannel(property)) {
        if (channels[property] === value) return;
        channels[property] = value;
        pendingChannels.add(property);
        transformCache = undefined;
        return;
      }

      // Everything else is a CSS property, and CSS is the honest sink on an SVG element: opacity,
      // colour and the dash the stage computes are all CSS properties there.
      style.set(property, value);
    },

    flush(): void {
      if (disposed) return;

      // Attributes first, transform after them, style last. Nothing here reads the DOM, so the
      // order is documentation rather than a hazard: geometry, then the composed matrix, then the
      // CSS, which is the order a human reads an element's declaration.
      if (pendingAttributes.size > 0) {
        for (const name of pendingAttributes) {
          const value = attributes[name];
          // Unreachable: a pending name is only added with a value. Skipped rather than asserted,
          // because a per-frame throw is the failure this whole file is against.
          if (value === undefined) continue;
          element.setAttribute(name, value);
        }
        pendingAttributes.clear();
      }

      if (pendingChannels.size > 0 || pendingOrigins.size > 0) {
        const transform = currentTransform();
        // Empty means every channel was cleared: remove rather than write an empty attribute, which
        // the parser rejects (the HTML writer's rule, for the same reason).
        if (transform.length === 0) element.removeAttribute("transform");
        else element.setAttribute("transform", transform);
        pendingChannels.clear();
        pendingOrigins.clear();
      }

      if (drawDirty) {
        drawDirty = false;
        const dash = dashFor(options.length?.(), draw);
        if (dash !== undefined) {
          // The dash is computed here, once per frame, and handed to the style writer as two
          // properties: it dedupes the unchanged text, so an imperceptible float change does not
          // become a write.
          style.set("stroke-dasharray", dash.dasharray);
          style.set("stroke-dashoffset", dash.dashoffset);
        }
      }

      // Always, and it is what retires a will-change hint on the frame after the last write.
      style.flush();
    },

    peek(): Readonly<Record<string, string>> {
      // The union the stage writes, in the names it writes them as: attribute names as attribute
      // names, "transform" as the attribute string rather than a CSS property, and the computed dash
      // as the two style properties it becomes.
      const snapshot: Record<string, string> = { ...style.peek() };
      for (const [name, value] of Object.entries(attributes)) snapshot[name] = value;
      const transform = currentTransform();
      if (transform.length > 0) snapshot["transform"] = transform;
      const dash = dashFor(options.length?.(), draw);
      if (dash !== undefined) {
        snapshot["stroke-dasharray"] = dash.dasharray;
        snapshot["stroke-dashoffset"] = dash.dashoffset;
      }
      return snapshot;
    },

    get dirty(): boolean {
      return isDirty();
    },

    destroy(): void {
      if (disposed) return;
      disposed = true;
      style.destroy();
      // The element is left as it is, like the HTML writer: the host may keep it, unmount it or
      // reuse it, and resetting attributes would fight the host's own rendering.
      attributes = {};
      channels = {};
      origins = {};
      draw.clear();
      pendingAttributes.clear();
      pendingChannels.clear();
      pendingOrigins.clear();
      drawDirty = false;
      transformCache = undefined;
    },
  };

  return writer;
}

/** What a stage needs, plus the one thing an SVG stage needs that an HTML one does not. */
export interface SvgStageOptions extends Omit<StageOptions, "frame"> {
  /**
   * The loop decisions are taken on. Required, unlike the HTML stage's optional one.
   *
   * stage.ts keeps its process frame as a module-private singleton, and a second lazy singleton
   * here would mean a second requestAnimationFrame chain on every page that mixes HTML and SVG
   * stages — the duplicate the runtime package exists to delete. A host already owns a loop (one
   * per document, which is the rule), so it passes that one. Rejected alternative: duplicating the
   * singleton, which is one line and two frames per tick.
   */
  readonly frame: FrameLoop;
  /**
   * The path length in user units, for an element that cannot report its own: a server render, or
   * jsdom. getTotalLength() wins when the element has one, because the element is the truth; this
   * is the fallback, not an override.
   */
  readonly length?: number;
}

/** The element's own path metrics, for a host that wants to reason about the drawing. */
export interface SvgPathMetrics {
  /** The total path length in user units, read once when the stage was created. */
  readonly length: number;
  /**
   * Re-reads the element's length. Call it after replacing the path data: a stage reads the length
   * once, because a per-frame getTotalLength() is a geometry read per frame, and a stale length is
   * a dash that ends early. Returns the length now in use.
   */
  refresh(): number;
}

/**
 * One SVG element's visual state.
 *
 * The same object shape as Stage, so a host can hold either and call track/flush/present/dispose
 * without caring which sink is behind it. Two halves are added because an SVG element has two
 * sinks where an HTML element has one: present() stays the CSS half (exactly what the shared
 * interface promises), and attributes() is the attribute half — geometry and the composed
 * transform. Rejected alternative: one record holding both, which every host would then have to
 * split with isSvgAttribute before it could render anything.
 */
export interface SvgStage extends Stage {
  /** The attribute values the current intent implies: geometry, and the composed transform. */
  attributes(): Readonly<Record<string, string>>;
  /**
   * The element's path metrics, present only when it can report a length: a browser's
   * getTotalLength(), or the { length } option. Absent means the drawing channels are refused at
   * registration, which is the loud answer to "why does nothing draw".
   */
  readonly pathLength?: SvgPathMetrics;
}

/** A registered track: the spec stays around because present() reads the intent, not the value. */
interface TrackEntry {
  readonly spec: TrackSpec;
  readonly track: Track;
}

/** A registered value track: same shape, CSS text instead of a number. */
interface ValueTrackEntry {
  readonly spec: ValueTrackSpec;
  readonly track: ValueTrack;
}

/** A registered derived value, with the last value the compute pass produced. */
interface DerivedEntry {
  readonly name: string;
  readonly inputs: readonly string[];
  readonly compute: (values: Readonly<Record<string, number>>) => number | string;
  value: number | string;
}

/**
 * The element's total path length, or undefined when it cannot answer.
 *
 * getTotalLength is on SVGGeometryElement in the DOM lib, which jsdom does not implement and which
 * Element cannot be narrowed to without a cast; the cast is to the one member read, and the typeof
 * check is what makes it safe in an environment that has no SVG geometry at all.
 */
function measurePathLength(element: Element, fallback: number | undefined): number | undefined {
  const measurable = element as Element & { getTotalLength?: () => number };
  const getTotalLength = measurable.getTotalLength;
  if (typeof getTotalLength === "function") {
    const measured = getTotalLength.call(element);
    if (Number.isFinite(measured)) return measured;
  }
  return fallback;
}

/**
 * The reduced-motion answer a stage uses when it is given none.
 *
 * The second copy of stage.ts's singleton, and the honest note: the first copy is private to
 * stage.ts, so this one means one matchMedia listener per document rather than two only when a
 * page mixes stage kinds and the host omitted the option. Defaulting to "no preference" would have
 * been cheaper and would have made reduced motion a promise a host could forget.
 */
function inheritedReducedMotionFor(element: Element): () => boolean {
  const env = getDocumentRuntime(element.ownerDocument ?? undefined).env;
  return () => env.reducedMotion();
}

/**
 * Creates a stage for one SVG element. One stage per element; the caller owns disposal.
 *
 * The stage machinery below the writer is stage.ts's, repeated rather than shared because
 * createStage's writer is not injectable. The alternative — a second animation model beside the
 * tracks — would mean an interruption path that does not re-segment from (value, velocity), and
 * that is the one thing every caller of this engine depends on.
 */
export function createSvgStage(element: Element, options: SvgStageOptions): SvgStage {
  const label = options.name === undefined ? "svg stage" : "svg stage:" + options.name;
  if (element.namespaceURI !== SVG_NAMESPACE) {
    // The DOM lib cannot tell a div from a circle at runtime, and a JS host can pass either. The
    // failure this prevents is the quiet one: attributes set on an HTML element that nothing
    // renders.
    throw new TypeError(
      label +
        ": needs an element in the SVG namespace, received <" +
        element.tagName.toLowerCase() +
        ">; use createStage for an HTML element",
    );
  }

  const frame = options.frame;
  const initial = measurePathLength(element, options.length);
  // Whether the drawing channels are available, decided once: a length that appears later (a host
  // assigning getTotalLength after creation) is a new binding, not a state change.
  const drawable = initial !== undefined;
  let measured = initial ?? 0;
  const writer = createSvgWriter(element, { length: () => (drawable ? measured : undefined) });
  // One resolver per stage, shared by every track: an environment read per track per frame is the
  // allocation stage.ts already refused.
  const reducedMotion = options.reducedMotion ?? inheritedReducedMotionFor(element);
  const tracks: TrackEntry[] = [];
  const valueTracks: ValueTrackEntry[] = [];
  const derived: DerivedEntry[] = [];
  const trackByName = new Map<string, TrackEntry>();
  const valueTrackByName = new Map<string, ValueTrackEntry>();
  const derivedByName = new Map<string, DerivedEntry>();
  let animating = false;
  let disposed = false;

  const assertLive = (operation: string): void => {
    if (disposed) throw new Error(label + ": cannot " + operation + " after dispose");
  };

  // The same claim bookkeeping the HTML stage uses (./lane): one answer to "is this lane ours
  // to write" for both sinks, because the passes below are stage.ts's repeated and a second
  // implementation of the rule is exactly the drift the engine review kept finding.
  const lanes = createLanes({
    request: () => {
      if (!disposed) frame.request();
    },
    trackOf: (name) => trackByName.get(name)?.track,
  });

  /** The values its inputs have right now; the compute pass reads these. */
  const trackValues = (names: readonly string[]): Record<string, number> => {
    const values: Record<string, number> = {};
    for (const name of names) {
      const entry = trackByName.get(name);
      // Unreachable: inputs are validated at registration and nothing is ever removed from the
      // registry. Thrown rather than defaulted so a future removal bug is loud (stage.ts's rule).
      if (entry === undefined) throw new Error(label + ': input "' + name + '" is not a track on this stage');
      values[name] = entry.track.value();
    }
    return values;
  };

  /** The values its inputs are heading to; present() and attributes() read these. */
  const intentValues = (names: readonly string[]): Record<string, number> => {
    const values: Record<string, number> = {};
    for (const name of names) {
      const entry = trackByName.get(name);
      if (entry === undefined) throw new Error(label + ': input "' + name + '" is not a track on this stage');
      values[name] = entry.spec.intent();
    }
    return values;
  };

  /**
   * The intent, routed exactly the way the writer routes a sampled value. One router, so a server
   * render cannot disagree with the last frame about which sink a name belongs to.
   */
  const intentOutputs = (): { attributes: Record<string, string>; style: Record<string, string> } => {
    const channels: Record<string, number | string> = {};
    const origins: Record<string, number> = {};
    const draw = new Map<string, number>();
    const attributes: Record<string, string> = {};
    const style: Record<string, string> = {};

    const add = (name: string, value: number | string): void => {
      if (PATH_CHANNELS.has(name)) draw.set(name, toNumber(value));
      else if (SVG_ATTRIBUTE_NAMES.has(name)) attributes[name] = formatCssValue(value);
      else if (isOriginChannel(name)) origins[name] = toNumber(value);
      else if (isTransformChannel(name)) channels[name] = value;
      else style[name] = formatCssValue(value);
    };

    for (const entry of tracks) {
      if (entry.spec.write !== false) add(entry.spec.name, entry.spec.intent());
    }
    for (const entry of valueTracks) add(entry.spec.name, entry.spec.intent());
    for (const entry of derived) add(entry.name, entry.compute(intentValues(entry.inputs)));

    const transform = composeSvgTransform(channels, origins);
    if (transform.length > 0) attributes["transform"] = transform;
    const dash = dashFor(drawable ? measured : undefined, draw);
    if (dash !== undefined) {
      style["stroke-dasharray"] = dash.dasharray;
      style["stroke-dashoffset"] = dash.dashoffset;
    }
    return { attributes, style };
  };

  /**
   * Evaluates the tracks into the writer and flushes once. Returns whether the flush found
   * anything pending, which is the stage's signal that a frame still owes a successor: the frame
   * after the last write is the quiet one that retires will-change.
   */
  const flushNow = (): boolean => {
    if (disposed) return false;
    // A claimed lane is skipped for the reason stage.ts gives: the browser owns that property
    // until the driver hands it back, and the writer keeps its last value for it so a composed
    // transform is not rewritten without a channel the compositor is still animating.
    for (const entry of tracks) {
      if (entry.spec.write === false || lanes.claimed(entry.spec.name)) continue;
      writer.set(entry.spec.name, entry.track.value());
    }
    for (const entry of valueTracks) {
      if (lanes.claimed(entry.spec.name)) continue;
      writer.set(entry.spec.name, entry.track.value());
    }
    for (const entry of derived) {
      if (lanes.claimed(entry.name)) continue;
      writer.set(entry.name, entry.value);
    }
    const wrote = writer.dirty;
    writer.flush();
    return wrote;
  };

  const computeJob = frame.job({
    kind: "compute",
    beat: "sample",
    name: label + ":sample",
    run: (now: number): void => {
      let running = false;
      // Registration order, not dependency order: a track is independent by construction and a
      // derived value may only name tracks, so registration order is a valid evaluation order.
      for (const entry of tracks) {
        // A claimed track does not sample: its value is not the truth while the browser owns
        // the lane, and sampling it would build segments nobody writes.
        if (lanes.claimed(entry.spec.name)) continue;
        if (entry.track.sample(now)) running = true;
      }
      for (const entry of valueTracks) {
        if (lanes.claimed(entry.spec.name)) continue;
        if (entry.track.sample(now)) running = true;
      }
      for (const entry of derived) entry.value = entry.compute(trackValues(entry.inputs));

      if (running) {
        animating = true;
        frame.request();
        return;
      }
      if (animating) {
        // The quiet frame, kept as a second trigger because a segment can land on a value that was
        // already written (stage.ts's reasoning, unchanged: one trigger only would leave a
        // compositor hint on a settled element).
        animating = false;
        frame.request();
      }
    },
  });

  const writeJob = frame.job({
    kind: "write",
    beat: "write",
    name: label + ":write",
    run: (): void => {
      // A frame that wrote something owes one more, so the next frame's empty flush retires the
      // hint: this is the only place that can tell an animation from a single write.
      if (flushNow()) frame.request();
    },
  });

  // One frame at creation, because a registered job is not standing demand: without it the first
  // write would wait for a host request a static element never makes.
  frame.request();

  const pathMetrics: SvgPathMetrics | undefined = drawable
    ? {
        get length(): number {
          return measured;
        },
        refresh(): number {
          // A re-read that answers nothing keeps the last measurement: turning a working stage into
          // a throwing one because the element was briefly detached is worse than a stale dash the
          // host asked to be refreshed.
          const next = measurePathLength(element, options.length);
          if (next !== undefined) measured = next;
          return measured;
        },
      }
    : undefined;

  const stage: SvgStage = {
    element,

    track(spec: TrackSpec): Track {
      assertLive("register a track");
      if (trackByName.has(spec.name) || valueTrackByName.has(spec.name) || derivedByName.has(spec.name)) {
        throw new Error(
          label + ': "' + spec.name + '" is already registered; track and derived names share one namespace',
        );
      }
      // A drawing channel is refused at registration rather than per frame: "why does nothing
      // draw" is a question the setup can answer, and the answer names both ways to supply a
      // length.
      if (PATH_CHANNELS.has(spec.name) && !drawable) {
        throw new Error(
          label +
            ': "' +
            spec.name +
            '" draws the path, but the element reports no total length; pass { length } to createSvgStage (jsdom and a server render have no getTotalLength)',
        );
      }
      assertWritableChannel(spec.name);
      // exactOptionalPropertyTypes: an absent policy means "inherit", a present policy holding
      // undefined does not, so the key is only added when there is something to inherit.
      const deps: TrackDeps = {
        reducedMotion,
        request: () => {
          if (!disposed) frame.request();
        },
        ...(options.policy === undefined ? {} : { policy: options.policy }),
        ...(options.policies === undefined ? {} : { policies: options.policies }),
        ...(options.timing === undefined ? {} : { timing: options.timing }),
      };
      const track = createTrack(spec, deps);
      const entry: TrackEntry = { spec, track };
      tracks.push(entry);
      trackByName.set(spec.name, entry);
      return track;
    },

    valueTrack(spec: ValueTrackSpec): ValueTrack {
      assertLive("register a value track");
      if (trackByName.has(spec.name) || valueTrackByName.has(spec.name) || derivedByName.has(spec.name)) {
        throw new Error(
          label + ': "' + spec.name + '" is already registered; track and derived names share one namespace',
        );
      }
      // The drawing channels are fractions of a length, not CSS text: a value track's
      // formatted string has no numeric lane for the dash arithmetic to read.
      if (PATH_CHANNELS.has(spec.name)) {
        throw new TypeError(
          label + ': "' + spec.name + '" is a path-drawing channel and takes numbers only; use track()',
        );
      }
      assertWritableChannel(spec.name);
      const deps: TrackDeps = {
        reducedMotion,
        request: () => {
          if (!disposed) frame.request();
        },
        ...(options.policy === undefined ? {} : { policy: options.policy }),
        ...(options.policies === undefined ? {} : { policies: options.policies }),
        ...(options.timing === undefined ? {} : { timing: options.timing }),
      };
      const track = createValueTrack(spec, deps);
      const entry: ValueTrackEntry = { spec, track };
      valueTracks.push(entry);
      valueTrackByName.set(spec.name, entry);
      return track;
    },

    derived(
      name: string,
      inputs: readonly string[],
      compute: (values: Readonly<Record<string, number>>) => number | string,
    ): DerivedTrack {
      assertLive("register a derived value");
      if (trackByName.has(name) || valueTrackByName.has(name) || derivedByName.has(name)) {
        throw new Error(
          label + ': "' + name + '" is already registered; track and derived names share one namespace',
        );
      }
      assertWritableChannel(name);
      for (const input of inputs) {
        // Phase 1: a derived value reads tracks. Chaining derived values needs the compute pass to
        // be a sorted graph, and a wrong sort produces a frame of stale values (stage.ts).
        if (derivedByName.has(input)) {
          throw new Error(
            label +
              ': derived "' +
              name +
              '" reads derived "' +
              input +
              '"; a derived value may only read tracks in phase 1',
          );
        }
        if (!trackByName.has(input)) {
          throw new Error(
            label + ': derived "' + name + '" reads "' + input + '", which is not a track registered before it',
          );
        }
      }
      // Registration order is what makes a cycle impossible: an input must already exist, and the
      // new value is the only node that could close a loop.
      const entry: DerivedEntry = {
        name,
        inputs: [...inputs],
        compute,
        value: compute(trackValues(inputs)),
      };
      derived.push(entry);
      derivedByName.set(name, entry);
      return {
        name,
        inputs: entry.inputs,
        value: () => entry.value,
      };
    },

    claim(name: string): () => void {
      // Inert after dispose (./lane's rule): a driver releasing during teardown is the ordinary
      // unmount, not a use-after-free the host should handle.
      return lanes.claim(name);
    },

    adopt(name: string, value: number): void {
      lanes.adopt(name, value);
    },

    jump(name: string, value: number | string): void {
      const numeric = Number.parseFloat(String(value));
      if (Number.isFinite(numeric)) trackByName.get(name)?.track.jump(numeric);
      valueTrackByName.get(name)?.track.jump(formatCssValue(value));
      flushNow();
    },

    value(name: string): number | string | undefined {
      return trackByName.get(name)?.track.value() ?? valueTrackByName.get(name)?.track.value() ?? derivedByName.get(name)?.value;
    },

    flush(): void {
      flushNow();
    },

    update(options: Pick<StageOptions, "policy" | "policies" | "timing">): void {
      if (disposed) return;
      for (const entry of tracks) {
        entry.track.updatePolicy(
          entry.spec.policy ?? options.policies?.[entry.spec.name] ?? options.policy,
          entry.spec.role,
          options.timing,
        );
      }
      for (const entry of valueTracks) {
        entry.track.updatePolicy(
          entry.spec.policy ?? options.policies?.[entry.spec.name] ?? options.policy,
          entry.spec.role,
          options.timing,
        );
      }
    },

    request(): void {
      // The host's signal that something an intent reads changed. While a track animates the
      // compute pass asks for its own successors, which is why one call per host change is enough;
      // polling the intent every frame would be a permanently awake loop.
      if (disposed) return;
      frame.request();
    },

    present(): Readonly<Record<string, string>> {
      // The static CSS half of the intent: a server render and a reduced-motion first paint show
      // where the element is going to be, not where an animation has got to.
      return intentOutputs().style;
    },

    attributes(): Readonly<Record<string, string>> {
      // The attribute half of the same intent, so an SSR renderer can spread it onto the element
      // and an SVG element gets its geometry in the form it understands.
      return intentOutputs().attributes;
    },

    rect: (): Rect => getClientRect(element, { ignoreTransform: true }),

    get settled(): boolean {
      return tracks.every((entry) => entry.track.settled) && valueTracks.every((entry) => entry.track.settled);
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      computeJob();
      writeJob();
      writer.destroy();
      // Sampling stops here, so a subscription on a track can never fire again; clearing the
      // listeners themselves needs a dispose on Track, which the contract does not expose —
      // reported as a contract gap in stage.ts, and unchanged here.
      tracks.length = 0;
      valueTracks.length = 0;
      derived.length = 0;
      trackByName.clear();
      valueTrackByName.clear();
      derivedByName.clear();
      lanes.dispose();
    },

    // Only when the element can report a length: an optional property, never a present key holding
    // undefined (exactOptionalPropertyTypes).
    ...(pathMetrics === undefined ? {} : { pathLength: pathMetrics }),
  };

  return stage;
}
