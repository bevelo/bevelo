/**
 * GENERATED FILE - do not edit by hand.
 *
 * The parts each component names with data-part, read out of
 * packages/core/src/components/*.ts by apps/docs/scripts/parts.mjs. The
 * docs' Data attributes page renders this as its Parts section, and
 * docs/REACT-PARITY.md's part table is written by the same run, so the two
 * cannot disagree.
 *
 * Refresh with:  pnpm --filter @ui-kit/docs parts
 */

/** The parts one component names, alphabetically. */
export interface PartRow {
  readonly component: string;
  readonly parts: readonly string[];
}

export const COMPONENT_PARTS: readonly PartRow[] = [
  { component: "alert-dialog", parts: ["actions", "cancel", "confirm"] },
  { component: "autocomplete", parts: ["empty", "input", "loading", "option", "popup", "root"] },
  { component: "avatar", parts: ["avatar", "image", "initials"] },
  { component: "carousel", parts: ["autoplay", "dot", "dots", "next", "previous", "region", "slide", "track", "viewport"] },
  { component: "checkbox", parts: ["indicator"] },
  { component: "color-picker", parts: ["area", "area-canvas", "area-thumb", "channel-input", "input", "slider", "slider-thumb", "swatch", "swatch-item", "swatches"] },
  { component: "command", parts: ["empty", "group-label", "input", "list", "option", "option-label", "option-shortcut", "panel"] },
  { component: "dialog", parts: ["description"] },
  { component: "field", parts: ["description", "error"] },
  { component: "input", parts: ["input-wrapper"] },
  { component: "menu", parts: ["item"] },
  { component: "meter", parts: ["bar", "track"] },
  { component: "progress", parts: ["bar", "track", "value"] },
  { component: "rating", parts: ["rating", "star"] },
  { component: "select", parts: ["button", "listbox", "option"] },
  { component: "slider", parts: ["fill", "thumb", "track"] },
  { component: "sortable", parts: ["instructions"] },
  { component: "switch", parts: ["thumb"] },
  { component: "tabs", parts: ["list", "panel", "tab"] },
  { component: "textarea", parts: ["textarea-wrapper"] },
  { component: "timeline", parts: ["description", "icon", "item", "status", "time", "timeline", "title"] },
  { component: "toast", parts: ["close", "description", "title"] },
  { component: "virtual-list", parts: ["spacer"] },
  { component: "waterfall", parts: ["container", "item", "spacer"] },
];
