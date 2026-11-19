/**
 * The data-* and aria-* contract, per component.
 *
 * Ported from the reference docs' lib/data-attributes.ts
 * (/Users/milo/work/ui-sdk-repo/apps/docs/lib/data-attributes.ts), which pairs
 * each part of each primitive with the attributes it carries and what they mean.
 * That file imports the primitives and reads their parts at build time; here the
 * attribute names are extracted from packages/core/src/components (see the note
 * above COMPONENT_ATTRIBUTES) and the meanings are authored, because a name is a
 * fact and "what it is for" is a decision.
 *
 * Nothing here is invented. Every name in this file was read out of a component's
 * source, where it is set on the element the component renders, and the page
 * builds its tables from this file alone. A component that emits a new attribute
 * is invisible here until it is added, which is the honest failure: the page can
 * under-report, but it cannot claim an attribute that does not exist.
 */

import { COMPONENT_PARTS } from "./parts.generated";

/** The groups the page presents, in the order a stylesheet usually needs them. */
export type FamilyId =
  | "state"
  | "flags"
  | "parts"
  | "content"
  | "selection"
  | "values"
  | "overlay"
  | "direction"
  | "wiring"
  | "identity";

export interface Family {
  readonly id: FamilyId;
  readonly title: string;
  /** What this group of attributes is for, in one or two sentences. */
  readonly text: string;
}

/** The page's sections, in reading order. */
export const FAMILIES: readonly Family[] = [
  {
    id: "state",
    title: "State",
    text: "What the component is doing now. These change while a reader uses it, and they are the attributes a stylesheet selects on first: data-state carries the machine's own state name, and the rest are the booleans that say a live thing is true right now.",
  },
  {
    id: "flags",
    title: "Flags",
    text: "What the host told the component, restated as an attribute so CSS and a test can see it. A boolean flag is present-and-empty when true, so select [data-disabled], never [data-disabled=\"true\"].",
  },
  {
    id: "parts",
    title: "Parts",
    text: "Which structural sub-element an element is. data-part names it, so a rule does not depend on the tag a component happened to choose, and data-value carries the item it stands for where one exists.",
  },
  {
    id: "content",
    title: "Content slots",
    text: "Markers for the content a host can replace or that the component fills in: a label, a hint, an error, a file's name, a token's text. They exist so a rule can style your text without a class name of its own.",
  },
  {
    id: "selection",
    title: "Selection",
    text: "What is chosen, and what is not. The ARIA state is the styling hook as well as the contract, so what a screen reader hears and what you style cannot disagree.",
  },
  {
    id: "values",
    title: "Values and ranges",
    text: "The numbers a component is showing: a value over its range, an item's position in a collection, a scroll offset, a crop's zoom. Read them instead of recomputing the component's own arithmetic.",
  },
  {
    id: "overlay",
    title: "Overlays",
    text: "Where a layer is and how it got there: the placement a positioner chose, what the trigger expands, which part of the layer a node is. A layer's presence is data-state=open on the part that owns it, not a class.",
  },
  {
    id: "direction",
    title: "Direction and orientation",
    text: "Which axis a component runs on. A horizontal group leaves the page's own up and down keys alone, so this attribute is what makes a rule orientation-aware rather than a second component.",
  },
  {
    id: "wiring",
    title: "ARIA wiring",
    text: "The ids and labels that connect a control to its text and its panel. The component writes them, so a host that passes a label never has to write aria-labelledby by hand; they are listed here because they are also the most precise hooks a stylesheet has.",
  },
  {
    id: "identity",
    title: "Identity and payload",
    text: "The host's own data, handed back: an item's id, the value behind a label, a file's size, a token's id. A component never interprets these; it passes them through so a host's handler can find what was acted on.",
  },
];

interface Meaning {
  readonly family: FamilyId;
  /** What the attribute says, in one sentence. */
  readonly text: string;
  /** The closed set it takes, where it has one. */
  readonly values?: readonly string[];
}

/**
 * Every attribute the components emit, with what it means.
 *
 * The names were extracted from packages/core/src/components with
 *   grep -rhoE '"(data-[a-z-]+|aria-[a-z]+)"' packages/core/src/components
 * and deduplicated; the meanings were written against the code that sets them.
 */
export const ATTRIBUTES: Readonly<Record<string, Meaning>> = {
  "data-state": {
    family: "state",
    text: "The state machine's current state name: open and closed for a disclosure, idle and pending for the button, and so on. The one attribute a component's look is usually keyed on.",
    values: ["open", "closed", "idle", "pending", "active", "inactive"],
  },
  "data-active": {
    family: "state",
    text: "The item the roving tab stop and the pointer are on: the highlighted option, the hovered row. Focus and selection are separate, so this is not data-selected.",
  },
  "data-pending": {
    family: "state",
    text: "An async action is in flight. Present on the button while its promise settles, and the reason its label may be replaced by a spinner.",
  },
  "data-dragging": {
    family: "state",
    text: "A drag is in progress: on the source while it is lifted, and on a scroll area or cropper while a hand is dragging it.",
  },
  "data-over": {
    family: "state",
    text: "A dragged item is over this target and would drop into it.",
  },
  "data-dragover": {
    family: "state",
    text: "Files are being dragged over the drop zone. The native drag events set it; a drop or a leave clears it.",
  },
  "data-empty": {
    family: "state",
    text: "The component has nothing to show: a listbox with no options, a table with no rows, a search with no hits. Present-and-empty, so a rule can switch the empty state on without knowing the content.",
  },
  "data-filled": {
    family: "state",
    text: "The cell has a character in it, for inputs that draw a per-character grid.",
  },
  "data-expanded": {
    family: "state",
    text: "The tree or tree grid item is open. The ARIA aria-expanded on the same element is the contract; this is the attribute a rule keys on where the item is a row rather than a button.",
  },
  "data-selected": {
    family: "state",
    text: "The item is chosen. Mirrors aria-selected on the same element, for rules that match many item kinds at once.",
  },
  "data-checked": {
    family: "state",
    text: "The control is on. Mirrors aria-checked, or the native input's own checked state where the host supplied one.",
  },
  "data-indeterminate": {
    family: "state",
    text: "A checkbox in the mixed state, or a progress bar with no known value. The native input has no attribute for mixed, so this is the only way a rule can see it.",
  },
  "data-revealed": {
    family: "state",
    text: "A password input is showing its text. Mirror of aria-pressed on the reveal toggle.",
  },
  "data-visible": {
    family: "state",
    text: "The virtual row is inside the rendered window, so it exists in the DOM at all.",
  },
  "data-current": {
    family: "state",
    text: "The page button stands for the page being shown. Mirrors aria-current=\"page\" on the same button.",
  },
  "data-today": {
    family: "state",
    text: "The calendar cell is today's date, whether or not it is selected. The component compares against a date the host passes rather than reading the clock.",
  },
  "data-outside": {
    family: "state",
    text: "The calendar cell belongs to the month before or after the one shown, and is drawn to fill the grid.",
  },
  "data-loop": {
    family: "state",
    text: "The carousel wraps from the last slide to the first, which changes what the arrow buttons mean.",
  },
  "data-autoresize": {
    family: "state",
    text: "The textarea grows with its content, so a rule must not give it a fixed height.",
  },
  "data-swipe": {
    family: "state",
    text: "A swipe is in progress on the carousel or drawer, and the content is following the pointer.",
  },
  "data-disabled": {
    family: "flags",
    text: "The host disabled it. Present-and-empty; a disabled control keeps its size, loses its pointer events and is skipped by the roving tab stop.",
  },
  "data-readonly": {
    family: "flags",
    text: "The value is shown but not editable. Read-only is not disabled: the control stays focusable and copyable.",
  },
  "data-required": {
    family: "flags",
    text: "The field must be filled. The required marker and the aria wiring derive from it.",
  },
  "data-invalid": {
    family: "flags",
    text: "The value failed validation. Mirrors aria-invalid on the control the host supplied.",
  },
  "data-multiple": {
    family: "flags",
    text: "More than one value may be chosen, which is what makes the selection a set rather than a value.",
  },
  "data-single": {
    family: "flags",
    text: "The input holds one segment rather than a row of them.",
  },
  "data-clearable": {
    family: "flags",
    text: "A clear button was asked for, so the component renders one next to the field.",
  },
  "data-dismissible": {
    family: "flags",
    text: "A backdrop press may close the layer. A non-dismissible dialog needs an explicit answer.",
  },
  "data-modal": {
    family: "flags",
    text: "The layer owns the page while open: the rest is inert and page scroll is locked.",
  },
  "data-decorative": {
    family: "flags",
    text: "The separator is a visual rule with no semantics, so it carries aria-hidden instead of role=separator.",
  },
  "data-pickable": {
    family: "flags",
    text: "The date field offers the button that asks the host to open a picker.",
  },
  "data-sortable": {
    family: "flags",
    text: "The column may be sorted by, which is what makes its header a button rather than text.",
  },
  "data-placeholder": {
    family: "flags",
    text: "The component is showing its placeholder instead of a value, which a rule usually dims.",
  },
  "data-allow-half": {
    family: "flags",
    text: "A rating may be set to half a star, so its items report halves as well as whole values.",
  },
  "data-resize": {
    family: "flags",
    text: "How the textarea may be resized: the choice the host passed, so a rule can allow or forbid the native handle.",
  },
  "data-sticky": {
    family: "flags",
    text: "The table column stays in place while the body scrolls horizontally.",
  },
  "data-sticky-header": {
    family: "flags",
    text: "The tree grid's header row is pinned while rows scroll under it.",
  },
  "data-size": {
    family: "flags",
    text: "The control size the host asked for, so a rule can size an element the component does not draw itself.",
    values: ["sm", "md", "lg"],
  },
  "data-part": {
    family: "parts",
    text: "Which structural part the element is: input, list, item, panel, track, fill, bar, thumb, and so on. The value is the part's name, so a rule can target a role without knowing the tag.",
  },
  "data-tab": {
    family: "parts",
    text: "Marks the host's own element as a tab in the attaching layer's contract.",
  },
  "data-panel": {
    family: "parts",
    text: "Marks the element as the panel a separator resizes, and carries its size.",
  },
  "data-separator": {
    family: "parts",
    text: "Marks the draggable divider between two resizable panels.",
  },
  "data-viewport": {
    family: "parts",
    text: "Marks the scrolling window of a scroll area or the image window of a cropper.",
  },
  "data-thumb": {
    family: "parts",
    text: "Marks the thumb a scrollbar or switch draws and positions.",
  },
  "data-scrollbar": {
    family: "parts",
    text: "Marks a scrollbar element, and its axis.",
  },
  "data-trigger": {
    family: "parts",
    text: "Marks the element that opens a layer, for a colour picker's swatch or a picker's button.",
  },
  "data-menu-panel": {
    family: "parts",
    text: "Marks an element as the panel of a menu that the component positions.",
  },
  "data-menu-host": {
    family: "parts",
    text: "Marks the element the menu is placed into, for a trigger menu.",
  },
  "data-menu-arrow": {
    family: "parts",
    text: "Marks the arrow the positioner keeps pointing at the trigger.",
  },
  "data-menu-group": {
    family: "parts",
    text: "Marks a group of items, with the label it was given.",
  },
  "data-menu-label": {
    family: "parts",
    text: "Marks the text of a group label.",
  },
  "data-menu-separator": {
    family: "parts",
    text: "Marks the divider between two groups of items.",
  },
  "data-menu-shortcut": {
    family: "parts",
    text: "Marks the shortcut hint shown at the end of an item, as the host wrote it.",
  },
  "data-menu-key": {
    family: "parts",
    text: "Marks the key of a menu item, so a handler can find the item that was chosen.",
  },
  "data-select-panel": {
    family: "parts",
    text: "Marks the listbox panel a select opens.",
  },
  "data-select-value": {
    family: "parts",
    text: "Marks the element showing the current value inside a select's trigger.",
  },
  "data-combobox-panel": {
    family: "parts",
    text: "Marks the listbox panel a combobox opens.",
  },
  "data-listbox": {
    family: "parts",
    text: "Marks the list a token input's suggestions are drawn into.",
  },
  "data-field": {
    family: "parts",
    text: "Marks the text field inside a token input, as opposed to its chips.",
  },
  "data-chips": {
    family: "parts",
    text: "Marks the row the token input's chips are laid out in.",
  },
  "data-calendar-panel": {
    family: "parts",
    text: "Marks the calendar panel an expanded date picker draws.",
  },
  "data-calendar-nav": {
    family: "parts",
    text: "Marks the month and year navigation inside that panel.",
  },
  "data-calendar-host": {
    family: "parts",
    text: "Marks the element the calendar panel is placed into.",
  },
  "data-dialog-backdrop": {
    family: "parts",
    text: "Marks the backdrop of a dialog, so a rule can dim the page without matching the content.",
  },
  "data-role": {
    family: "parts",
    text: "Which role of a dialog a node is, content or backdrop, where the role is assigned at runtime.",
  },
  "data-picker-toggle": {
    family: "parts",
    text: "Marks the button that asks the host to open the date picker.",
  },
  "data-picker-icon": {
    family: "parts",
    text: "Marks the calendar glyph inside that button.",
  },
  "data-square": {
    family: "parts",
    text: "Marks the saturation and brightness area of a colour picker.",
  },
  "data-swatch": {
    family: "parts",
    text: "Marks one preset swatch, with the colour it stands for.",
  },
  "data-preview": {
    family: "parts",
    text: "Marks the colour preview inside a colour picker's trigger.",
  },
  "data-zoom-slider": {
    family: "parts",
    text: "Marks the input that drives an image cropper's zoom.",
  },
  "data-image": {
    family: "parts",
    text: "Marks the image a cropper pans and scales.",
  },
  "data-crop": {
    family: "parts",
    text: "Marks the crop rectangle over that image.",
  },
  "data-controls": {
    family: "parts",
    text: "Marks the row of controls a cropper draws under its viewport.",
  },
  "data-dropzone": {
    family: "parts",
    text: "Marks the area of a file input that accepts a dropped file.",
  },
  "data-file-list": {
    family: "parts",
    text: "Marks the list of chosen files.",
  },
  "data-token": {
    family: "parts",
    text: "Marks one chip in a token input, with its id and label.",
  },
  "data-remove": {
    family: "parts",
    text: "Marks the button that takes a chip away.",
  },
  "data-trigger-menu": {
    family: "parts",
    text: "Marks the element a trigger menu is attached to.",
  },
  "data-toggle": {
    family: "parts",
    text: "Marks the button that opens or closes a tree grid row.",
  },
  "data-toggle-placeholder": {
    family: "parts",
    text: "Marks the empty space that keeps a leaf row's text aligned with a parent's toggle.",
  },
  "data-selection-all": {
    family: "parts",
    text: "Marks the checkbox in a table's header that chooses every row.",
  },
  "data-row-selection": {
    family: "parts",
    text: "Marks the checkbox in a row.",
  },
  "data-status": {
    family: "state",
    text: "The status a timeline event or a toast is in, which is also what its live region announces.",
  },
  "data-icon": {
    family: "content",
    text: "Marks a slot the component leaves for the host's own glyph, next to a label.",
  },
  "data-indicator": {
    family: "content",
    text: "Marks the element that draws a control's on or off mark, so a host can replace the drawing without replacing the state.",
  },
  "data-label": {
    family: "content",
    text: "Marks the element holding an item's visible text, which is also its accessible name.",
  },
  "data-description": {
    family: "content",
    text: "Marks the second line of an item: the description a screen reader reads after the label.",
  },
  "data-hint": {
    family: "content",
    text: "Marks the hint under a field, which the control points at with aria-describedby.",
  },
  "data-error": {
    family: "content",
    text: "Marks the validation message under a field.",
  },
  "data-required-marker": {
    family: "content",
    text: "Marks the asterisk a label draws when the field is required, which is hidden from assistive technology because aria-required already says it.",
  },
  "data-clear": {
    family: "content",
    text: "Marks the button that empties the field.",
  },
  "data-clear-icon": {
    family: "content",
    text: "Marks the glyph inside that button.",
  },
  "data-visually-hidden": {
    family: "content",
    text: "Marks text that is for assistive technology only, drawn outside the viewport rather than removed.",
  },
  "data-file": {
    family: "content",
    text: "Marks one chosen file, with its name and size.",
  },
  "data-file-name": {
    family: "content",
    text: "The file's name, as the browser reported it.",
  },
  "data-file-size": {
    family: "content",
    text: "The file's size in bytes, for a host that formats it.",
  },
  "data-token-label": {
    family: "content",
    text: "The text of one token chip.",
  },
  "data-token-id": {
    family: "content",
    text: "The id behind one token chip, which is what the handler receives.",
  },
  "data-option-index": {
    family: "values",
    text: "The position of a suggestion in the list a token input is showing.",
  },
  "data-index": {
    family: "values",
    text: "The item's position in its collection, 0 for the first. Written as a string, so a rule can read it as an attribute selector value.",
  },
  "data-level": {
    family: "values",
    text: "The item's depth in a tree, 1 at the top level. Use it to indent without counting ancestors.",
  },
  "data-length": {
    family: "values",
    text: "How many cells a code input draws, or how long the input currently is.",
  },
  "data-filled-count": {
    family: "values",
    text: "How many of a code input's cells hold a character.",
  },
  "data-count": {
    family: "values",
    text: "How many items the component is showing, for a carousel's slides or a toolbar's items.",
  },
  "data-page": {
    family: "values",
    text: "The page a pagination button goes to, and the page being shown.",
  },
  "data-page-count": {
    family: "values",
    text: "How many pages the pagination has, which is what the range's ellipses are computed from.",
  },
  "data-ellipsis": {
    family: "values",
    text: "Marks a gap in the page range, where the numbers were skipped.",
  },
  "data-direction": {
    family: "values",
    text: "Which way a pagination or resizable control steps: previous or next, before or after.",
    values: ["previous", "next"],
  },
  "data-column": {
    family: "values",
    text: "The column a header or cell belongs to, so a rule can align and size a column without a class.",
  },
  "data-columns": {
    family: "values",
    text: "How many columns a waterfall or table has laid out.",
  },
  "data-row": {
    family: "values",
    text: "The row a cell belongs to, for a table's row and column pairing.",
  },
  "data-align": {
    family: "values",
    text: "How a column's content is aligned, as the host asked for it.",
    values: ["start", "center", "end"],
  },
  "data-sort": {
    family: "selection",
    text: "The sort the column is under: ascending or descending.",
    values: ["ascending", "descending"],
  },
  "data-value": {
    family: "values",
    text: "The value an item stands for: an option's, a tab's, a page's. The handler receives it as it was written, so a host's ids survive.",
  },
  "data-percent": {
    family: "values",
    text: "Where the value sits between min and max, as a percentage the component already computed: 0% to 100%.",
  },
  "data-min": { family: "values", text: "The low end of the range, as the host passed it." },
  "data-max": { family: "values", text: "The high end of the range, as the host passed it." },
  "data-low": {
    family: "values",
    text: "The low threshold of a meter, one of the three the browser's own meter semantics use.",
  },
  "data-high": { family: "values", text: "The high threshold of a meter." },
  "data-optimum": {
    family: "values",
    text: "The value a meter treats as best, which is what decides whether the current value reads as good, bad or neutral.",
  },
  "data-step": {
    family: "values",
    text: "The step a number input moves by, or which step button a control is.",
    values: ["up", "down"],
  },
  "data-zoom": {
    family: "values",
    text: "The cropper's current scale, as a number the host can also read.",
  },
  "data-offset-x": {
    family: "values",
    text: "How far the cropper's image has been panned horizontally, in pixels.",
  },
  "data-offset-y": {
    family: "values",
    text: "How far it has been panned vertically, in pixels.",
  },
  "data-color": {
    family: "values",
    text: "The colour a picker is holding, in the format it was given.",
  },
  "data-hex": { family: "values", text: "The same colour as a hex string." },
  "data-hue": { family: "values", text: "The hue channel, in degrees." },
  "data-saturation": { family: "values", text: "The saturation channel, from 0 to 1." },
  "data-brightness": { family: "values", text: "The brightness channel, from 0 to 1." },
  "data-format": {
    family: "values",
    text: "The colour format the host asked for, so the text field can be parsed and rewritten in it.",
  },
  "data-scroll-x": {
    family: "values",
    text: "How far the scroll area is scrolled horizontally, in pixels.",
  },
  "data-scroll-y": {
    family: "values",
    text: "How far it is scrolled vertically, in pixels.",
  },
  "data-scrollable-x": {
    family: "values",
    text: "Whether there is anything to scroll to horizontally, which is what shows the horizontal scrollbar.",
  },
  "data-scrollable-y": {
    family: "values",
    text: "Whether there is anything to scroll to vertically.",
  },
  "data-axis": {
    family: "direction",
    text: "Which axis a scrollbar or scroll area runs on.",
    values: ["x", "y"],
  },
  "data-selection": {
    family: "selection",
    text: "The selection mode a table or list is in, which decides whether a click replaces or adds.",
  },
  "data-placement": {
    family: "overlay",
    text: "The side the positioner placed the popup on, as a floating-ui placement: top, bottom, left, right, with an optional -start or -end.",
    values: ["top", "bottom", "left", "right", "top-start", "bottom-start", "left-start", "right-start", "top-end", "bottom-end", "left-end", "right-end"],
  },
  "data-side": {
    family: "overlay",
    text: "Which edge a drawer is anchored to.",
    values: ["top", "right", "bottom", "left"],
  },
  "data-position": {
    family: "overlay",
    text: "Where a toast sits on the screen, as the host asked for it.",
  },
  "data-depth": {
    family: "overlay",
    text: "How many submenus deep an item is, so a rule can indent and a panel can be placed to the side.",
  },
  "data-group": {
    family: "overlay",
    text: "The group a command list item belongs to, so a rule can draw group headings and spacing.",
  },
  "data-kind": {
    family: "identity",
    text: "What sort of node this is where one component renders several: plan, pro, or an item's own kind.",
  },
  "data-type": {
    family: "identity",
    text: "The variant the host asked for, such as an accordion's single or multiple, or a token's kind.",
  },
  "data-action": {
    family: "identity",
    text: "Which action a button in a compound part performs, such as a dialog's close or confirm.",
  },
  "data-id": {
    family: "identity",
    text: "The host's id for the item, handed back in the handler untouched.",
  },
  "data-orientation": {
    family: "direction",
    text: "Which axis the component runs on. Mirrors aria-orientation on the same element, so a stylesheet can read one attribute for both.",
    values: ["horizontal", "vertical"],
  },
  "aria-orientation": {
    family: "direction",
    text: "The same axis, as the ARIA contract a screen reader reads. A horizontal group leaves the page's own up and down keys alone.",
    values: ["horizontal", "vertical"],
  },
  "aria-expanded": {
    family: "overlay",
    text: "Whether the layer the element controls is open. The trigger carries it, so the same attribute opens and closes.",
    values: ["true", "false"],
  },
  "aria-haspopup": {
    family: "overlay",
    text: "What kind of layer the trigger opens, which decides what a screen reader announces before it is pressed.",
    values: ["menu", "dialog", "listbox", "true"],
  },
  "aria-modal": {
    family: "overlay",
    text: "Whether the layer is modal. Paired with data-modal on the same element; the platform layer makes the rest of the page inert while it is true.",
    values: ["true"],
  },
  "aria-selected": {
    family: "selection",
    text: "Whether the item is chosen, for a tab, an option, or a row. Selection is separate from focus: an option can be focused and not selected.",
    values: ["true", "false"],
  },
  "aria-checked": {
    family: "selection",
    text: "Whether a checkable item is on. A mixed state is the string mixed, which is the only way ARIA can say it.",
    values: ["true", "false", "mixed"],
  },
  "aria-pressed": {
    family: "selection",
    text: "Whether a toggle button is pressed. A toggle is a button with state, not a checkbox with a button's look.",
    values: ["true", "false"],
  },
  "aria-current": {
    family: "selection",
    text: "Which item in a set is the current one. page for the shown page; the value is the kind of currency, not the item.",
    values: ["page", "true"],
  },
  "aria-sort": {
    family: "selection",
    text: "Which column is sorted and which way, as the table's own contract.",
    values: ["ascending", "descending", "none"],
  },
  "aria-valuenow": {
    family: "values",
    text: "The value the component is showing, on the element with the slider, progressbar or spinbutton role.",
  },
  "aria-valuemin": { family: "values", text: "The low end of that value's range." },
  "aria-valuemax": { family: "values", text: "The high end of that value's range." },
  "aria-valuetext": {
    family: "values",
    text: "The value in words, where the number alone would not say what it means: a time, a formatted colour, a rating of four out of five.",
  },
  "aria-posinset": {
    family: "values",
    text: "The item's position in a set the DOM does not fully contain, so a virtualised list still announces one of many.",
  },
  "aria-setsize": {
    family: "values",
    text: "How many items that set has, from the same virtualised list.",
  },
  "aria-level": {
    family: "values",
    text: "The item's depth in a tree, as the ARIA contract. Paired with data-level on the same element.",
  },
  "aria-disabled": {
    family: "flags",
    text: "The control is disabled but still reachable, which is what keeps a disabled item in the roving tab stop when the pattern needs it to be.",
    values: ["true"],
  },
  "aria-readonly": {
    family: "flags",
    text: "The value is shown but not editable, as the ARIA contract rather than the DOM's own readOnly.",
    values: ["true"],
  },
  "aria-invalid": {
    family: "flags",
    text: "The value failed validation. Paired with data-invalid, so a rule and a screen reader agree.",
    values: ["true", "false"],
  },
  "aria-multiselectable": {
    family: "flags",
    text: "More than one item in the collection may be selected.",
    values: ["true"],
  },
  "aria-hidden": {
    family: "wiring",
    text: "The node is decoration or a duplicate: an icon next to a label, a visually hidden helper, a background image in an avatar.",
    values: ["true"],
  },
  "aria-label": {
    family: "wiring",
    text: "The accessible name, where there is no visible text to point at. A component sets it from the label the host passed, so the two cannot disagree.",
  },
  "aria-labelledby": {
    family: "wiring",
    text: "The id of the element holding the name. The component generates and links it when the host supplies a label rather than one.",
  },
  "aria-describedby": {
    family: "wiring",
    text: "The id of the text read after the name: a hint, an error, a dialog's description.",
  },
  "aria-controls": {
    family: "wiring",
    text: "The id of the panel this trigger operates, so a screen reader can move to it.",
  },
  "aria-activedescendant": {
    family: "wiring",
    text: "The id of the item the text field is on, for a combobox or listbox whose focus stays in the field rather than on the item.",
  },
  "aria-autocomplete": {
    family: "wiring",
    text: "How much of the field's value the suggestion list fills in.",
    values: ["list", "inline", "both", "none"],
  },
  "aria-live": {
    family: "wiring",
    text: "How urgently changes inside the region are announced: polite waits for a pause, assertive interrupts.",
    values: ["polite", "assertive"],
  },
  "aria-atomic": {
    family: "wiring",
    text: "Whether the whole region is read again when part of it changes, which is how a toast stack announces one toast rather than a fragment.",
    values: ["true", "false"],
  },
  "aria-busy": {
    family: "wiring",
    text: "An update is in progress, so a screen reader should wait for the finished state.",
    values: ["true", "false"],
  },
  "aria-roledescription": {
    family: "wiring",
    text: "The words a screen reader uses in place of the role's own name, for a carousel that calls its slides slides.",
  },
  "data-date": { family: "identity", text: "The date the cell stands for, as the ISO string the calendar was given, so a rule and a handler agree on the day." },
  "data-weekday": { family: "identity", text: "Which weekday a column head stands for, as the calendar was told to start the week." },
  "data-preset": { family: "identity", text: "The preset colour a swatch stands for, by the value the host passed." },
  "data-file-index": { family: "identity", text: "The position of the file in the chosen list, 0 for the first." },
  "data-file-count": { family: "identity", text: "How many files have been chosen so far." },
  "data-form-value": { family: "identity", text: "The value a switch submits with its form, for the case where no native input carries it." },
};

/**
 * The attributes each component emits, read out of its source.
 *
 * Extracted rather than written: every name below was found in
 * packages/core/src/components/<name>.ts, so the page cannot list an attribute a
 * component does not set. Update a row when a component starts or stops emitting
 * one; a stale row shows an attribute nothing sets, which is a visible mistake
 * rather than a silent one.
 *
 * The extraction, from the repo root:
 *   for f in packages/core/src/components/*.ts; do
 *     echo "$(basename "$f" .ts): $(grep -oE '"(data-[a-z-]+|aria-[a-z]+)"' "$f" | tr -d '"' | sort -u | tr '
' ' ')"
 *   done
 */
export const COMPONENT_ATTRIBUTES: Readonly<Record<string, readonly string[]>> = {
  "accordion": ["data-disabled", "data-orientation", "data-state", "data-type", "data-value", "aria-controls", "aria-disabled", "aria-expanded", "aria-labelledby"],
  "alert-dialog": ["data-part", "data-action"],
  "attached-tabs": ["data-orientation", "data-state", "data-tab", "data-value", "aria-controls", "aria-disabled", "aria-labelledby", "aria-orientation", "aria-selected"],
  "autocomplete": ["data-part", "data-active", "data-disabled", "data-state", "data-value", "aria-activedescendant", "aria-autocomplete", "aria-controls", "aria-disabled", "aria-expanded", "aria-label", "aria-selected"],
  "avatar": ["data-part", "data-size", "data-state", "aria-hidden", "aria-label"],
  "button": ["data-disabled", "data-pending", "data-state", "aria-busy", "aria-disabled"],
  "calendar": ["data-date", "data-disabled", "data-outside", "data-selected", "data-today", "data-weekday", "aria-current", "aria-disabled", "aria-label", "aria-selected"],
  "carousel": ["data-part", "data-active", "data-count", "data-disabled", "data-index", "data-loop", "data-orientation", "data-state", "data-swipe", "aria-current", "aria-hidden", "aria-label", "aria-roledescription"],
  "checkbox-group": ["data-count", "data-description", "data-disabled", "data-indicator", "data-label", "data-orientation", "data-state", "data-value", "aria-checked", "aria-disabled", "aria-hidden", "aria-label"],
  "checkbox": ["data-checked", "data-disabled", "data-indeterminate", "data-indicator", "data-label", "data-required", "data-state", "aria-checked", "aria-disabled", "aria-hidden"],
  "collapsible": ["data-disabled", "data-state", "aria-controls", "aria-disabled", "aria-expanded", "aria-labelledby"],
  "color-picker": ["data-brightness", "data-color", "data-disabled", "data-format", "data-hex", "data-hue", "data-placement", "data-preset", "data-preview", "data-saturation", "data-square", "data-state", "data-swatch", "data-trigger", "data-value", "aria-disabled", "aria-expanded", "aria-haspopup", "aria-hidden", "aria-label", "aria-orientation", "aria-valuemax", "aria-valuemin", "aria-valuenow", "aria-valuetext"],
  "combobox": ["data-active", "data-combobox-panel", "data-count", "data-disabled", "data-empty", "data-selected", "data-state", "data-value", "aria-activedescendant", "aria-autocomplete", "aria-controls", "aria-disabled", "aria-expanded", "aria-label", "aria-selected"],
  "command": ["data-part", "data-active", "data-disabled", "data-group", "data-state", "data-value", "aria-activedescendant", "aria-autocomplete", "aria-controls", "aria-disabled", "aria-expanded", "aria-hidden", "aria-label", "aria-labelledby", "aria-selected"],
  "date-input": ["data-disabled", "data-empty", "data-invalid", "data-pickable", "data-picker-icon", "data-picker-toggle", "data-readonly", "data-state", "aria-hidden", "aria-invalid", "aria-label"],
  "date-picker": ["data-calendar-host", "data-calendar-nav", "data-calendar-panel", "data-disabled", "data-empty", "data-invalid", "data-picker-icon", "data-picker-toggle", "data-state", "aria-expanded", "aria-haspopup", "aria-hidden", "aria-invalid", "aria-label", "aria-modal"],
  "dialog": ["data-part", "data-dialog-backdrop", "data-dismissible", "data-modal", "data-role", "data-state", "aria-describedby", "aria-hidden", "aria-label", "aria-modal"],
  "drawer": ["data-side", "data-size", "data-state"],
  "field": ["data-disabled", "data-error", "data-hint", "data-invalid", "data-required"],
  "file-input": ["data-action", "data-disabled", "data-dragover", "data-dropzone", "data-file", "data-file-count", "data-file-index", "data-file-list", "data-file-name", "data-file-size", "data-multiple", "data-state", "aria-disabled", "aria-hidden", "aria-label"],
  "hover-card": ["data-placement", "data-state", "aria-label"],
  "image-cropper": ["data-controls", "data-crop", "data-disabled", "data-dragging", "data-image", "data-offset-x", "data-offset-y", "data-state", "data-viewport", "data-zoom", "data-zoom-slider", "aria-disabled", "aria-label", "aria-valuemax", "aria-valuemin", "aria-valuenow", "aria-valuetext"],
  "input": ["data-part", "data-clear", "data-clear-icon", "data-clearable", "data-disabled", "data-invalid", "data-readonly", "data-required", "data-state", "aria-describedby", "aria-hidden", "aria-invalid", "aria-label"],
  "label": ["data-disabled", "data-required", "data-required-marker", "aria-hidden"],
  "listbox": ["data-active", "data-disabled", "data-multiple", "data-selected", "data-state", "data-value", "aria-activedescendant", "aria-disabled", "aria-label", "aria-multiselectable", "aria-selected"],
  "menu": ["data-depth", "data-disabled", "data-kind", "data-menu-arrow", "data-menu-group", "data-menu-key", "data-menu-label", "data-menu-panel", "data-menu-separator", "data-menu-shortcut", "data-placement", "data-state", "data-value", "aria-checked", "aria-disabled", "aria-expanded", "aria-haspopup", "aria-hidden", "aria-label"],
  "menubar": ["data-count", "data-disabled", "data-orientation", "data-state", "data-value", "aria-disabled", "aria-expanded", "aria-haspopup", "aria-label"],
  "meter": ["data-high", "data-low", "data-max", "data-min", "data-optimum", "data-part", "data-percent", "data-state", "data-value", "aria-label", "aria-valuemax", "aria-valuemin", "aria-valuenow", "aria-valuetext"],
  "navigation-menu": ["data-menu-panel", "data-orientation", "data-state", "data-value", "aria-controls", "aria-expanded", "aria-label", "aria-labelledby", "aria-orientation"],
  "number-input": ["data-disabled", "data-readonly", "data-state", "data-step", "data-value", "aria-disabled", "aria-label", "aria-readonly", "aria-valuemax", "aria-valuemin", "aria-valuenow"],
  "otp-input": ["data-disabled", "data-filled", "data-filled-count", "data-index", "data-length", "data-readonly", "data-state", "aria-disabled", "aria-label", "aria-readonly"],
  "pagination": ["data-current", "data-direction", "data-disabled", "data-ellipsis", "data-page", "data-page-count", "data-state", "aria-current", "aria-disabled", "aria-hidden", "aria-label"],
  "password-input": ["data-action", "data-disabled", "data-hint", "data-revealed", "data-state", "data-visually-hidden", "aria-describedby", "aria-disabled", "aria-label", "aria-live", "aria-pressed"],
  "popover": ["data-disabled", "data-placement", "data-state", "aria-label", "aria-modal"],
  "progress": ["data-part", "data-indeterminate", "data-percent", "data-value", "aria-hidden", "aria-label", "aria-valuemax", "aria-valuemin", "aria-valuenow", "aria-valuetext"],
  "radio": ["data-description", "data-disabled", "data-icon", "data-indicator", "data-label", "data-orientation", "data-state", "data-value", "aria-checked", "aria-disabled", "aria-hidden", "aria-label"],
  "rating": ["data-part", "data-allow-half", "data-disabled", "data-index", "data-max", "data-readonly", "data-state", "data-value", "aria-disabled", "aria-hidden", "aria-label", "aria-orientation", "aria-readonly", "aria-valuemax", "aria-valuemin", "aria-valuenow", "aria-valuetext"],
  "resizable": ["data-active", "data-direction", "data-disabled", "data-id", "data-index", "data-panel", "data-separator", "data-size", "data-state", "aria-label", "aria-orientation", "aria-valuemax", "aria-valuemin", "aria-valuenow"],
  "scroll-area": ["data-axis", "data-dragging", "data-orientation", "data-scroll-x", "data-scroll-y", "data-scrollable-x", "data-scrollable-y", "data-scrollbar", "data-thumb", "data-viewport", "aria-controls", "aria-label", "aria-orientation", "aria-valuemax", "aria-valuemin", "aria-valuenow"],
  "segmented-control": ["data-count", "data-disabled", "data-orientation", "data-state", "data-value", "aria-checked", "aria-disabled", "aria-label"],
  "select": ["data-active", "data-clear", "data-disabled", "data-multiple", "data-placeholder", "data-select-panel", "data-select-value", "data-selected", "data-state", "data-value", "aria-activedescendant", "aria-controls", "aria-disabled", "aria-expanded", "aria-haspopup", "aria-label", "aria-multiselectable", "aria-selected"],
  "separator": ["data-decorative", "data-label", "data-orientation", "aria-label", "aria-orientation"],
  "slider": ["data-disabled", "data-orientation", "data-part", "data-percent", "data-state", "data-value", "aria-disabled", "aria-label", "aria-labelledby", "aria-orientation", "aria-valuemax", "aria-valuemin", "aria-valuenow"],
  "sortable": ["data-part", "data-disabled", "data-dragging", "data-id", "data-orientation", "data-over", "data-state", "aria-describedby", "aria-label"],
  "switch": ["data-disabled", "data-form-value", "data-indicator", "data-label", "data-state", "data-thumb", "aria-checked", "aria-disabled", "aria-hidden", "aria-label", "aria-labelledby"],
  "table": ["data-align", "data-column", "data-direction", "data-disabled", "data-empty", "data-indeterminate", "data-kind", "data-row", "data-row-selection", "data-selected", "data-selection", "data-selection-all", "data-sort", "data-sortable", "data-state", "data-sticky", "aria-checked", "aria-disabled", "aria-label", "aria-multiselectable", "aria-selected", "aria-sort"],
  "tabs": ["data-disabled", "data-orientation", "data-state", "data-value", "aria-controls", "aria-disabled", "aria-label", "aria-labelledby", "aria-orientation", "aria-selected"],
  "textarea": ["data-autoresize", "data-clear", "data-clear-icon", "data-clearable", "data-count", "data-disabled", "data-invalid", "data-over", "data-readonly", "data-required", "data-resize", "data-state", "aria-describedby", "aria-hidden", "aria-invalid", "aria-label", "aria-live"],
  "time-input": ["data-disabled", "data-invalid", "data-readonly", "data-separator", "data-single", "data-state", "data-step", "aria-disabled", "aria-hidden", "aria-label", "aria-valuemax", "aria-valuemin", "aria-valuenow", "aria-valuetext"],
  "timeline": ["data-part", "data-id", "data-orientation", "data-status", "aria-hidden", "aria-label"],
  "toast": ["data-part", "data-id", "data-position", "data-status", "aria-atomic", "aria-label"],
  "toggle-group": ["data-disabled", "data-icon", "data-orientation", "data-state", "data-type", "data-value", "aria-disabled", "aria-hidden", "aria-label", "aria-orientation", "aria-pressed"],
  "toggle": ["data-disabled", "data-icon", "data-state", "aria-disabled", "aria-hidden", "aria-label", "aria-labelledby", "aria-pressed"],
  "token-input": ["data-chips", "data-disabled", "data-field", "data-listbox", "data-option-index", "data-remove", "data-state", "data-token", "data-token-id", "data-token-label", "aria-activedescendant", "aria-autocomplete", "aria-controls", "aria-disabled", "aria-expanded", "aria-label", "aria-selected"],
  "toolbar": ["data-count", "data-disabled", "data-orientation", "data-state", "data-value", "aria-disabled", "aria-label", "aria-orientation"],
  "tooltip": ["data-placement", "data-state"],
  "tree-grid": ["data-align", "data-column", "data-disabled", "data-empty", "data-expanded", "data-id", "data-kind", "data-level", "data-selected", "data-selection", "data-sticky-header", "data-toggle", "data-toggle-placeholder", "aria-disabled", "aria-expanded", "aria-hidden", "aria-label", "aria-level", "aria-multiselectable", "aria-selected"],
  "tree": ["data-disabled", "data-expanded", "data-id", "data-level", "data-selected", "aria-disabled", "aria-expanded", "aria-label", "aria-level", "aria-selected"],
  "trigger-menu": ["data-disabled", "data-menu-host", "data-state", "data-trigger-menu", "aria-disabled", "aria-expanded", "aria-haspopup"],
  "virtual-list": ["data-part", "data-empty", "data-index", "data-visible", "aria-hidden", "aria-label", "aria-posinset", "aria-setsize"],
  "waterfall": ["data-part", "data-column", "data-columns", "data-count", "data-id", "aria-hidden", "aria-label", "aria-posinset", "aria-setsize"],
};

/** The components that emit one attribute, in alphabetical order. */
export function componentsWith(attribute: string): string[] {
  return Object.entries(COMPONENT_ATTRIBUTES)
    .filter(([, names]) => names.includes(attribute))
    .map(([name]) => name);
}

/** The attributes of one family, in the order this file declares them. */
export function attributesIn(family: FamilyId): { name: string; meaning: Meaning }[] {
  return Object.entries(ATTRIBUTES)
    .filter(([, meaning]) => meaning.family === family)
    .map(([name, meaning]) => ({ name, meaning }));
}

/** The attribute names one component emits. */
export function attributesOf(component: string): readonly string[] {
  return COMPONENT_ATTRIBUTES[component] ?? [];
}

/** How many components take part in each family, for a count on the page. */
export function familyCoverage(family: FamilyId): number {
  const names = new Set(attributesIn(family).map((entry) => entry.name));
  return Object.values(COMPONENT_ATTRIBUTES).filter((each) =>
    each.some((name) => names.has(name)),
  ).length;
}

// ---------------------------------------------------------------------------
// Parts
// ---------------------------------------------------------------------------

/**
 * The parts each component names with `data-part`, read out of the component
 * sources.
 *
 * Derived, not written: apps/docs/scripts/parts.mjs parses
 * packages/core/src/components/*.ts for `data-part` markers and writes
 * lib/parts.generated.ts, which this module re-exports. A component that starts
 * naming a part appears here the next time the script runs (the docs build runs
 * it before Vite compiles); a component that names none is omitted, because it
 * has no parts rather than an empty row. docs/REACT-PARITY.md's part table is
 * written by the same run from the same parse, so the page and the guide cannot
 * disagree.
 */
export { COMPONENT_PARTS };
export type { PartRow } from "./parts.generated";

/** Every part name once, alphabetically: the count the page reports and the filter's vocabulary. */
export const PART_NAMES: readonly string[] = [
  ...new Set(COMPONENT_PARTS.flatMap((row) => row.parts)),
].sort();
