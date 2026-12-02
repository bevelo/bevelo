/**
 * GENERATED FILE - do not edit by hand.
 *
 * The parts each component names with data-part, read out of
 * packages/core/src/primitives/*.ts by apps/docs/scripts/parts.mjs. The
 * docs' Data attributes page renders this through generate-reference.mjs, and
 * docs/REACT-PARITY.md's part table is written by the same run, so the two
 * cannot disagree.
 *
 * Refresh with:  pnpm --filter @bevelo/docs parts
 */

/** The parts one component names, alphabetically. */
export interface PartRow {
  readonly component: string;
  readonly parts: readonly string[];
}

export const COMPONENT_PARTS: readonly PartRow[] = [
  { component: "accordion", parts: ["accordion", "item", "panel", "trigger"] },
  { component: "alert", parts: ["close", "description", "icon", "title"] },
  { component: "aspect-ratio", parts: ["frame"] },
  { component: "autocomplete", parts: ["clear", "empty", "icon", "input", "label", "loading", "option", "popup", "root", "trigger"] },
  { component: "avatar", parts: ["avatar", "image", "initials"] },
  { component: "badge", parts: ["dot"] },
  { component: "breadcrumb", parts: ["ellipsis", "item", "link", "page", "separator", "text"] },
  { component: "button", parts: ["button", "content"] },
  { component: "calendar", parts: ["day", "grid", "heading", "month", "next", "previous", "year"] },
  { component: "card", parts: ["action", "content", "description", "footer", "title"] },
  { component: "carousel", parts: ["autoplay", "dot", "dots", "next", "previous", "progress", "region", "slide", "tile", "track", "viewport"] },
  { component: "checkbox", parts: ["indicator"] },
  { component: "checkbox-group", parts: ["checkbox", "group", "indicator"] },
  { component: "collapsible", parts: ["collapsible", "panel", "trigger"] },
  { component: "color-picker", parts: ["alpha-slider", "alpha-slider-thumb", "area", "area-canvas", "area-thumb", "channel-input", "eye-dropper", "input", "slider", "slider-thumb", "swatch", "swatch-item", "swatches"] },
  { component: "combobox", parts: ["clear", "create", "icon", "indicator", "label", "status", "trigger"] },
  { component: "command", parts: ["empty", "group-label", "input", "item-icon", "list", "option", "option-label", "option-shortcut", "panel", "status"] },
  { component: "context-menu", parts: ["anchor"] },
  { component: "date-input", parts: ["input"] },
  { component: "date-picker", parts: ["clear", "heading", "hint", "preset"] },
  { component: "dialog", parts: ["actions", "cancel", "confirm", "description", "title"] },
  { component: "direction", parts: ["direction"] },
  { component: "drawer", parts: ["close", "handle"] },
  { component: "empty-state", parts: ["action", "description", "empty", "icon", "title"] },
  { component: "error-state", parts: ["error", "retry"] },
  { component: "field", parts: ["description", "error", "group", "legend", "set"] },
  { component: "file-input", parts: ["input", "input-dropzone", "input-input", "input-item", "input-item-remove", "input-list", "input-trigger"] },
  { component: "icon-button", parts: ["content", "wrapper"] },
  { component: "image", parts: ["fallback", "frame", "image"] },
  { component: "image-cropper", parts: ["grid", "handle", "preview"] },
  { component: "input", parts: ["input-wrapper"] },
  { component: "input-group", parts: ["addon-end", "addon-start", "button", "control"] },
  { component: "item", parts: ["content", "description", "leading", "meta", "swipe-actions", "swipe-content", "swipe-row", "title", "trailing"] },
  { component: "kbd", parts: ["key"] },
  { component: "listbox", parts: ["icon", "indicator"] },
  { component: "loader", parts: ["label", "status"] },
  { component: "mention-menu", parts: ["empty", "group", "group-label", "hint", "icon", "input", "item", "label", "list", "panel", "root", "separator", "status"] },
  { component: "menu", parts: ["arrow", "icon", "indicator", "item", "label"] },
  { component: "menubar", parts: ["menu-trigger", "menubar"] },
  { component: "meter", parts: ["bar", "label", "track"] },
  { component: "native-select", parts: ["icon"] },
  { component: "navigation-menu", parts: ["indicator", "item", "viewport"] },
  { component: "number-input", parts: ["group", "input"] },
  { component: "otp-input", parts: ["group", "input", "separator"] },
  { component: "password-input", parts: ["caps-lock", "strength"] },
  { component: "progress", parts: ["bar", "label", "track", "value"] },
  { component: "radio", parts: ["group", "indicator", "input", "label", "radio"] },
  { component: "rating", parts: ["input", "rating", "star"] },
  { component: "resizable", parts: ["handle", "panel", "resizable"] },
  { component: "scroll-area", parts: ["content", "corner"] },
  { component: "segmented-control", parts: ["control", "control-item"] },
  { component: "select", parts: ["all", "button", "icon", "indicator", "input", "label", "listbox", "option", "status"] },
  { component: "separator", parts: ["separator"] },
  { component: "sheet", parts: ["body", "close", "handle"] },
  { component: "sidebar", parts: ["nav", "sidebar"] },
  { component: "skeleton", parts: ["line", "skeleton"] },
  { component: "slider", parts: ["fill", "input", "thumb", "track"] },
  { component: "sortable", parts: ["announcer", "handle", "instructions"] },
  { component: "sortable-board", parts: ["announcer", "empty", "handle", "instructions"] },
  { component: "spinner", parts: ["ring"] },
  { component: "steps", parts: ["description", "indicator", "label", "labels", "step"] },
  { component: "switch", parts: ["thumb"] },
  { component: "table", parts: ["body", "caption", "head"] },
  { component: "tabs", parts: ["icon", "indicator", "list", "panel", "tab"] },
  { component: "textarea", parts: ["textarea-wrapper"] },
  { component: "time-input", parts: ["input", "input-segment", "period"] },
  { component: "timeline", parts: ["connector", "description", "icon", "item", "status", "time", "timeline", "title"] },
  { component: "toast", parts: ["action", "actions", "close", "description", "footer", "icon", "progress", "progress-fill", "timer-ring", "timer-ring-fill", "title"] },
  { component: "toggle", parts: ["icon", "toggle"] },
  { component: "toggle-group", parts: ["group", "icon", "toggle"] },
  { component: "token-input", parts: ["input", "input-editor", "input-token", "input-token-remove"] },
  { component: "toolbar", parts: ["button", "group", "input", "link", "separator"] },
  { component: "tree", parts: ["indicator", "label"] },
  { component: "tree-grid", parts: ["body", "caption", "head"] },
  { component: "virtual-list", parts: ["spacer"] },
  { component: "waterfall", parts: ["container", "item", "spacer"] },
  { component: "waterfall-chart", parts: ["axis", "bar", "cell", "column-header", "empty", "header-row", "indicator", "label", "mark", "row", "row-header", "tick", "waterfall-chart"] },
];
