// The effects a drawer in sheet mode draws along its motion: the panel's
// variables, the backdrop's opacity, the outlets, the drawers stacked beneath and
// the document's theme color.
//
// Every effect is a function of one frame: the progress, expansion and dim the
// panel's extent gives (see `frameOf`). A finger writes the frame inline, once per
// frame. A settle plays the same entries as `linear()` animations, from the frame
// at its start to the frame at its end, on the panel's timing, so the outlets and
// the backdrop arrive with the panel.
//
// Internal module: not a public subpath.

import type { ResolvedSnapPoint } from "../foundation/popups/drawer-snap";
import type { DrawerOutletEntry } from "../primitives/drawer";

/** What the panel's extent means for its effects. */
export interface EffectFrame {
  /** 0 closed, 1 at the largest place. */
  readonly progress: number;
  /** 0 at the second largest place, 1 at the largest; with one place, the progress. */
  readonly expand: number;
  /** 0 closed, 1 at the smallest place; with `modalAbove`, 0 there and 1 at the next place. */
  readonly dim: number;
}

/** A drawer beneath the top one, and how deep it sits. */
export interface StackedPanel {
  readonly element: HTMLElement;
  readonly depth: number;
}

/** The elements one frame is drawn on. */
export interface EffectTargets {
  readonly panel: HTMLElement | null;
  readonly backdrop: HTMLElement | null;
  readonly outlets: readonly DrawerOutletEntry[];
  readonly stacked: readonly StackedPanel[];
}

/** One value an element shows for a frame. Keyframe values are removed at the closed frame. */
interface Entry {
  readonly element: HTMLElement;
  readonly property: string;
  readonly value: number;
  readonly keyframe: boolean;
}

/** A value that changes between two frames. */
export interface EffectTrack {
  readonly element: HTMLElement;
  readonly property: string;
  readonly from: number;
  readonly to: number;
}

const clamp = (value: number, low: number, high: number): number => Math.min(Math.max(value, low), high);

/** The frame of an extent: progress and expansion from the places, dim from the places or the modal point. */
export function frameOf(
  points: readonly ResolvedSnapPoint[],
  extent: number,
  modalAbove: number | undefined,
): EffectFrame {
  const largest = points[points.length - 1]?.extent ?? 0;
  const second = points.length > 1 ? (points[points.length - 2]?.extent ?? 0) : 0;
  const progress = largest > 0 ? clamp(extent / largest, 0, 2) : 0;
  const expand =
    points.length <= 1 ? progress : largest > second ? clamp((extent - second) / (largest - second), 0, 1) : 1;
  let dim: number;
  const smallest = points[0]?.extent ?? 0;
  if (modalAbove === undefined) {
    dim = smallest > 0 ? clamp(extent / smallest, 0, 1) : 0;
  } else {
    const next = points.find((point) => point.extent > modalAbove + 0.5);
    dim = next === undefined ? 0 : clamp((extent - modalAbove) / (next.extent - modalAbove), 0, 1);
  }
  return { progress, expand, dim };
}

/** The outlet's keyframe at a progress: from the first value to the last. */
function keyframeValue(values: readonly number[], progress: number): number {
  const from = values[0] ?? 1;
  const to = values[values.length - 1] ?? from;
  return from + (to - from) * progress;
}

/** Every value the targets show for a frame, in one fixed order, so two frames pair up by index. */
function entriesOf(targets: EffectTargets, frame: EffectFrame): Entry[] {
  const entries: Entry[] = [];
  const { panel, backdrop } = targets;
  if (panel !== null) {
    entries.push(
      { element: panel, property: "--drawer-progress", value: frame.progress, keyframe: false },
      { element: panel, property: "--drawer-expand", value: frame.expand, keyframe: false },
      { element: panel, property: "--drawer-dim", value: frame.dim, keyframe: false },
    );
  }
  if (backdrop !== null) {
    entries.push({ element: backdrop, property: "opacity", value: frame.dim, keyframe: false });
  }
  for (const outlet of targets.outlets) {
    for (const [property, values] of Object.entries(outlet.keyframes)) {
      entries.push({
        element: outlet.element,
        property,
        value: keyframeValue(values, frame.progress),
        keyframe: true,
      });
    }
    entries.push(
      { element: outlet.element, property: "--drawer-progress", value: frame.progress, keyframe: false },
      { element: outlet.element, property: "--drawer-expand", value: frame.expand, keyframe: false },
      { element: outlet.element, property: "--drawer-dim", value: frame.dim, keyframe: false },
    );
  }
  for (const stacked of targets.stacked) {
    entries.push({
      element: stacked.element,
      property: "--drawer-stack",
      value: stacked.depth * frame.progress,
      keyframe: false,
    });
  }
  return entries;
}

/** Writes one frame inline. Outlet keyframes are removed at the closed frame, so an outlet is left as the page had it. */
export function writeFrame(targets: EffectTargets, frame: EffectFrame): void {
  for (const entry of entriesOf(targets, frame)) {
    if (entry.keyframe && frame.progress <= 0) {
      entry.element.style.removeProperty(entry.property);
    } else {
      entry.element.style.setProperty(entry.property, String(entry.value));
    }
  }
}

/** Writes one frame onto outlets only: a new outlet catches up with the drawer's frame. */
export function writeOutlets(outlets: readonly DrawerOutletEntry[], frame: EffectFrame): void {
  writeFrame({ panel: null, backdrop: null, outlets, stacked: [] }, frame);
}

/** The values that change between two frames, element by element. */
export function trackFrames(targets: EffectTargets, from: EffectFrame, to: EffectFrame): EffectTrack[] {
  const start = entriesOf(targets, from);
  const end = entriesOf(targets, to);
  const tracks: EffectTrack[] = [];
  start.forEach((entry, index) => {
    const next = end[index];
    if (next !== undefined && next.value !== entry.value) {
      tracks.push({ element: entry.element, property: entry.property, from: entry.value, to: next.value });
    }
  });
  return tracks;
}

/** Plays tracks with one timing, so every effect starts and ends with the panel. */
export function animateTracks(
  tracks: readonly EffectTrack[],
  timing: { readonly duration: number; readonly easing: string },
): Animation[] {
  return tracks.map((track) =>
    track.element.animate(
      [
        { [track.property]: String(track.from) } as Keyframe,
        { [track.property]: String(track.to) } as Keyframe,
      ],
      { duration: timing.duration, easing: timing.easing, fill: "none" },
    ),
  );
}

/** Removes the styles an outlet was given. */
export function clearOutlet(outlet: DrawerOutletEntry): void {
  for (const property of Object.keys(outlet.keyframes)) {
    outlet.element.style.removeProperty(property);
  }
  for (const property of ["--drawer-progress", "--drawer-expand", "--drawer-dim"]) {
    outlet.element.style.removeProperty(property);
  }
}

/** Registers the drawer's variables once per document, as non-inheriting numbers. */
export function registerVariables(doc: Document): void {
  if (doc.getElementById("bevelo-drawer-variables") !== null) {
    return;
  }
  const style = doc.createElement("style");
  style.id = "bevelo-drawer-variables";
  style.textContent = [
    '@property --drawer-progress { syntax: "<number>"; inherits: false; initial-value: 0; }',
    '@property --drawer-dim { syntax: "<number>"; inherits: false; initial-value: 0; }',
    '@property --drawer-expand { syntax: "<number>"; inherits: false; initial-value: 0; }',
    '@property --drawer-stack { syntax: "<number>"; inherits: false; initial-value: 0; }',
  ].join("\n");
  (doc.head ?? doc.documentElement).append(style);
}

/** The document's theme-color meta element, if it has one. */
export function themeMetaOf(doc: Document | undefined): HTMLMetaElement | null {
  return doc === undefined ? null : doc.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
}

/** A theme color darkened by `amount` black, as an rgb() string; undefined for a color this does not read. */
export function darkenColor(text: string, amount: number): string | undefined {
  const value = text.trim();
  let rgb: [number, number, number] | undefined;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
  if (hex !== null) {
    const digits = hex[1]!.length === 3 ? [...hex[1]!].map((char) => char + char).join("") : hex[1]!;
    rgb = [0, 2, 4].map((at) => parseInt(digits.slice(at, at + 2), 16)) as [number, number, number];
  } else {
    const func = /^rgba?\(\s*(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)/i.exec(value);
    if (func !== null) {
      rgb = [Number(func[1]), Number(func[2]), Number(func[3])];
    }
  }
  if (rgb === undefined) {
    return undefined;
  }
  const scale = 1 - clamp(amount, 0, 1);
  const parts = rgb.map((channel) => Math.round(channel * scale));
  return `rgb(${parts[0]} ${parts[1]} ${parts[2]})`;
}
