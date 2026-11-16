// The public surface of the core package: the kernel, the platform layer, the
// engines, and the components. Subpath exports (./platform, ./signal, ./button,
// ...) exist for consumers and adapters that want one module without the rest.

export { atom, batch, computed, createScope, effect, flush, untrack } from "./signal";
export type { Atom, Cleanup, ReadonlySignal, Scope } from "./signal";

export { createMachine } from "./machine";
export type {
  Machine,
  MachineOptions,
  MachineSpec,
  Send,
  StateName,
  StateSpec,
  Transition,
  TransitionList,
} from "./machine";

export { create as createElement, update as updateElement } from "./render";
export type { AttrValue, Child, Description, PatchReport } from "./render";

export { PANEL_SLOT, panelSlot, defineComponent, prop, withEventAliases } from "./component";
export type {
  ComponentDefinition,
  ComponentInstance,
  Described,
  ExpandedSchema,
  MachineHandle,
  PropSpec,
  PropsOf,
  ResolvedProps,
  SetupContext,
  SetupResult,
} from "./component";

// Event prop names: the DOM idiom is canonical, the older names are aliases.
// Every component and adapter derives its alias handling from this table.
export {
  aliasesOf,
  canonicalEventName,
  eventAliasPairs,
  eventMapFor,
  eventNameAliases,
  isCanonicalEventName,
} from "./event-names";
export type { AliasEventName, AliasesOf, CanonicalEventName, EventNameAliases } from "./event-names";

// The agent surface: describe what is on screen, and do the one thing a user
// would do next.
export {
  act,
  agentTools,
  query,
  registerAgentComponent,
  resetAgentRefs,
  snapshot,
  unregisterAgentComponent,
} from "./agent";
export type {
  AgentAction,
  AgentChange,
  AgentComponentInfo,
  AgentNode,
  AgentQuery,
  AgentResult,
  AgentSnapshot,
  AgentStates,
} from "./agent";

// Accessible role and name: what a screen reader says about an element. Core owns
// them because the agent layer and the test toolkit must agree.
export { accessibleName, accessibleRole } from "./a11y";

// The string renderer: the same description tree, serialised, with no document.
export { childrenToMarkup, toMarkup } from "./markup";

// Instance ids: one counter and one format for every component that owns ids.
// A pass opens its own counter (see ./component), and a seed is how an adapter
// keeps the ids unique across the document while the two sides of a server
// render still agree.
export {
  createIdSequence,
  createInstanceId,
  instanceIdFor,
  lazyInstanceId,
  withIdSequence,
} from "./id";
export type { IdOptions, IdSequence } from "./id";

// The platform layer: the only module that owns document-level policy (layers,
// dismissal, focus, inertness, scroll lock, announcements, portal target).
export {
  activeElement,
  announce,
  beginEnter,
  bindDismissals,
  bindLayerPresence,
  ENDING_STYLE_ATTRIBUTE,
  focusables,
  focusFirst,
  isFocused,
  isTopLayer,
  layerRoot,
  layers,
  lockScroll,
  pushLayer,
  registerPortal,
  rememberFocus,
  restoreFocus,
  setAnnouncer,
  setInertOuter,
  PRESENCE_TIMEOUT,
  prefersReducedMotion,
  setLayerRoot,
  STARTING_STYLE_ATTRIBUTE,
  trapFocus,
  whenSettled,
} from "./platform";
export type {
  AnnouncePriority,
  Announcer,
  DismissHandler,
  DismissReason,
  FocusFirstOptions,
  Layer,
  LayerOptions,
  LayerPhase,
  LayerPresence,
  LayerPresenceOptions,
  SettleOptions,
} from "./platform";

export { createRovingFocus } from "./engines/roving";
export type {
  RovingFocus,
  RovingFocusOptions,
  RovingOrientation,
} from "./engines/roving";

export { createGridFocus } from "./engines/grid";
export type {
  GridCell,
  GridFocus,
  GridFocusOptions,
  GridKeyModifiers,
  GridMoveOptions,
} from "./engines/grid";

// Components, alphabetical by module.
export { accordion, normalizeOpen } from "./components/accordion";
export type { AccordionItem, AccordionType } from "./components/accordion";

export { avatar, initials } from "./components/avatar";
export type { AvatarSize, AvatarStatus } from "./components/avatar";

export { button } from "./components/button";
export type {
  ButtonContext,
  ButtonEvents,
  ButtonStates,
  PressDetails,
} from "./components/button";

export {
  calendar,
  calendarGrid,
  DEFAULT_TODAY,
  moveFocus,
  resolveFocus,
} from "./components/calendar";
export type {
  CalendarGrid,
  CalendarGridOptions,
  FocusBounds,
  FocusResolveOptions,
} from "./components/calendar";

export { checkbox } from "./components/checkbox";
export type { CheckboxState } from "./components/checkbox";

export { collapsible } from "./components/collapsible";
export type { CollapsibleEvents, CollapsibleStates } from "./components/collapsible";

export { field } from "./components/field";
export type { FieldApi } from "./components/field";

export { input, INPUT_TYPES } from "./components/input";
export type { InputType } from "./components/input";

export { label, labelParts } from "./components/label";
export type { LabelPartsOptions } from "./components/label";

export { menubar } from "./components/menubar";
export type { MenubarItem } from "./components/menubar";

export { meter, meterClamp, meterRegions, meterState } from "./components/meter";
export type { MeterOptions, MeterRegions, MeterState } from "./components/meter";

export { pagination, clampPage, paginationRange } from "./components/pagination";
export type {
  PaginationEllipsisItem,
  PaginationPageItem,
  PaginationRangeItem,
} from "./components/pagination";

export { progress, progressClamp, progressPercent } from "./components/progress";

export { radio } from "./components/radio";
export type { RadioItem, RadioOrientation } from "./components/radio";

export {
  rating,
  ratingStarCount,
  ratingStarIndex,
  ratingStarState,
  ratingValue,
} from "./components/rating";
export type { RatingStarState } from "./components/rating";

export { segmentedControl } from "./components/segmented-control";
export type { SegmentedItem } from "./components/segmented-control";

export { separator } from "./components/separator";
export type { SeparatorOrientation } from "./components/separator";

export { clamp, slider, snap, valueFromPointer } from "./components/slider";
export type { SliderContext, SliderEvents, SliderStates } from "./components/slider";

export { sortable } from "./components/sortable";
// The same list rebuilt on the engine: one drag space, one controller, one stage per row.
// It ships beside the old component so a host can adopt it deliberately; the old one is
// deleted once every host has moved, not before.
export { sortableEngine } from "./components/sortable-engine";
export type {
  SortableApi,
  SortableContext,
  SortableEvents,
  SortableItem,
  SortableOrientation,
  SortableStates,
} from "./components/sortable";

// `switch` is a reserved word, so the component is exported as switchControl.
export { switch as switchControl } from "./components/switch";
export type { SwitchState } from "./components/switch";

export { tabs } from "./components/tabs";
export type { TabsDirection, TabItem, TabsActivationMode } from "./components/tabs";

export { textarea, TEXTAREA_RESIZE } from "./components/textarea";
export type { TextareaResize } from "./components/textarea";

export { timeline, isISOTime } from "./components/timeline";
export type {
  TimelineItem,
  TimelineOrientation,
  TimelineStatus,
} from "./components/timeline";

export { toggle } from "./components/toggle";
export type { ToggleEvents, ToggleStates } from "./components/toggle";

export { toggleGroup, normalizeValues } from "./components/toggle-group";
export type {
  ToggleGroupItem,
  ToggleGroupType,
} from "./components/toggle-group";

export { toolbar } from "./components/toolbar";
export type { ToolbarItem } from "./components/toolbar";

export { virtualList } from "./components/virtual-list";
export type {
  VirtualListAlign,
  VirtualListVisibleRange,
} from "./components/virtual-list";

// Anchored overlays: the positioning engine plus the three components built on it.
export {
  computePosition,
  DEFAULT_OFFSET,
  DEFAULT_PADDING,
  PLACEMENTS,
  positionElement,
} from "./engines/positioning";
export type {
  Alignment,
  ComputedPosition,
  ComputePositionInput,
  Placement,
  PositionBinding,
  PositionElementOptions,
  Rect,
  Side,
  Size,
} from "./engines/positioning";

export { popover } from "./components/popover";
export type {
  PopoverCloseReason,
  PopoverEvents,
  PopoverStates,
} from "./components/popover";

export {
  scheduleWithTimeout,
  tooltip,
} from "./components/tooltip";
export type {
  Schedule,
  ScheduleHandle,
  TooltipEvents,
  TooltipStates,
} from "./components/tooltip";

export { hoverCard } from "./components/hover-card";
export type { HoverCardEvents, HoverCardStates } from "./components/hover-card";

// Dialog family: dialog owns the logic, alert-dialog and drawer configure it.
export {
  dialog,
  dialogProps,
  setupDialog,
} from "./components/dialog";
export type {
  DialogApi,
  DialogControls,
  DialogDismissReason,
  DialogEvents,
  DialogInitialFocus,
  DialogRole,
  DialogSchema,
  DialogSetupOptions,
  DialogStates,
} from "./components/dialog";

export { alertDialog } from "./components/alert-dialog";
export { drawer } from "./components/drawer";
export type { DrawerSide } from "./components/drawer";

export { toast } from "./components/toast";
export type {
  ToastApi,
  ToastMessage,
  ToastPosition,
  ToastSchedule,
  ToastScheduleHandle,
  ToastStatus,
} from "./components/toast";

// Specialised inputs.
export {
  clampNumber,
  decimalsOf,
  numberInput,
  NUMBER_INPUT_BIG_STEPS,
  roundNumber,
} from "./components/number-input";

export {
  OTP_TYPES,
  otpInput,
  sanitizeOtp,
  toCells,
} from "./components/otp-input";
export type { OtpType } from "./components/otp-input";

export { passwordInput } from "./components/password-input";

export {
  acceptsFile,
  FILE_REJECTION_REASONS,
  fileInput,
  formatFileSize,
  rejectionFor,
} from "./components/file-input";
export type {
  FileInputContext,
  FileInputEvents,
  FileInputStates,
  FileRejectionReason,
} from "./components/file-input";

// Date family.
export {
  clampDateToRange,
  dateFieldText,
  dateInput,
  isDateInRange,
} from "./components/date-input";

export { displayHour, MINUTE_STEPS, timeInput } from "./components/time-input";
export type { TimeValue } from "./components/time-input";

export { datePicker } from "./components/date-picker";

// Layout.
export { scrollArea } from "./components/scroll-area";
export type {
  ScrollAreaOrientation,
  ScrollPosition,
} from "./components/scroll-area";

export { resizable } from "./components/resizable";
export type { ResizableDirection, ResizablePanel } from "./components/resizable";

export { flattenTree, tree } from "./components/tree";
export type { TreeItem, TreeRow } from "./components/tree";


// Menus and navigation surfaces.
export { menu } from "./components/menu";

// A suggestion menu anchored in someone else's text: the matching and the
// insertion are pure functions so a host can reason about the same range.
export {
  defaultMentionFilter,
  defaultMentionInsert,
  findMentionMatch,
  mentionMenu,
  MENTION_FIELDS,
  replaceMention,
} from "./components/mention-menu";
export type {
  MentionEdit,
  MentionField,
  MentionFilter,
  MentionItem,
  MentionMatch,
  MentionRange,
  MentionSelection,
} from "./components/mention-menu";

export { triggerMenu } from "./components/trigger-menu";
export { navigationMenu } from "./components/navigation-menu";

// Selection surfaces: listbox owns the option model, select and combobox host it.
export {
  asValues,
  enabledValues,
  firstEnabled,
  firstSelectedEnabled,
  groupOptionSections,
  indexOptions,
  isSelected,
  lastEnabled,
  listbox,
  moveEnabled,
  optionDomId,
  resolveActive,
  typeaheadEnabled,
} from "./components/listbox";

export { select } from "./components/select";

export { combobox, defaultOptionFilter } from "./components/combobox";

export {
  command,
  defaultCommandFilter,
  filterCommandGroups,
} from "./components/command";

export {
  autocomplete,
  defaultAutocompleteFilter,
  filterOptions,
} from "./components/autocomplete";

// Media and layout extras.
export { carousel, carouselSlideCount } from "./components/carousel";

export {
  layoutWaterfall,
  visibleWaterfallItems,
  waterfall,
  waterfallColumns,
  waterfallContentHeight,
} from "./components/waterfall";

// A waterfall chart: the spans of one distributed trace on a shared time axis.
// It is not the masonry `waterfall` above — same reference name, different chart.
export {
  visibleWaterfallRows,
  waterfallChart,
  waterfallFormat,
  waterfallPercentAt,
  waterfallPlacement,
  waterfallRange,
  waterfallTickTimes,
  waterfallTicks,
} from "./components/waterfall-chart";
export type {
  WaterfallRange,
  WaterfallRow,
  WaterfallSpan,
  WaterfallSpanStatus,
  WaterfallTick,
} from "./components/waterfall-chart";

export {
  COLOR_FORMATS,
  colorPicker,
  formatColor,
  hexToHsv,
  hexToRgba,
  hsvToHex,
  hueFromPoint,
  parseColor,
  saturationValueFromPoint,
} from "./components/color-picker";

export {
  clampOffset,
  clampZoom,
  computeCrop,
  imageCropper,
  maxOffset,
} from "./components/image-cropper";

export {
  filterSuggestions,
  tokenIdFor,
  tokenInput,
} from "./components/token-input";


// Attaching: behaviour on markup the host already wrote. The components above own
// their DOM; this layer is the opposite half of the contract.
export { attach } from "./attaching";
export type { Attachable, AttachContext, AttachHandle, AttachOptions } from "./attaching";

export { attachedTabs } from "./components/attached-tabs";


// The table family: a column grid over rows, and over a tree.
export { table } from "./components/table";
export type {
  TableAlign,
  TableCell,
  TableColumn,
  TableColumnKind,
  TableRow,
  TableSelectionMode,
  TableSort,
} from "./components/table";

export { treeGrid } from "./components/tree-grid";
export type { TreeGridColumn } from "./components/tree-grid";


// Types that a host needs when it writes the props of a component, or handles a
// callback. They are exported from each component's own module too; the root
// barrel carries them because a package consumer should not have to know which
// file a type lives in.
export type { AttachProps } from "./attaching";
export type {
  AttachedTabsActivationMode,
  AttachedTabsApi,
  AttachedTabsOrientation,
  AttachedTabsProps,
} from "./components/attached-tabs";
export type { AutocompleteApi, AutocompleteFilter, AutocompleteReason } from "./components/autocomplete";
export type { CarouselApi, CarouselReason } from "./components/carousel";
export type {
  ColorFormat,
  ColorPickerEvents,
  ColorPickerStates,
  Hsv,
  Rgba,
} from "./components/color-picker";
export type {
  CommandApi,
  CommandDismissReason,
  CommandFilter,
  CommandGroup,
  CommandItem,
  CommandMatch,
  ShortcutRegistrar,
} from "./components/command";
export type { DrawerDismissReason } from "./components/drawer";
export type {
  CropChange,
  CropRect,
  ImageCropperContext,
  ImageCropperEvents,
  ImageCropperStates,
  Offset,
  ViewportSize,
} from "./components/image-cropper";
export type { IndexedOption, ListboxOption, OptionSection, ValueChange } from "./components/listbox";
export type {
  MenuCloseReason,
  MenuEvents,
  MenuItem,
  MenuItemKind,
  MenuStates,
} from "./components/menu";
export type { NavigationMenuItem } from "./components/navigation-menu";
export type { SelectValueChange } from "./components/select";
export type {
  Token,
  TokenInputContext,
  TokenInputEvents,
  TokenInputStates,
} from "./components/token-input";
export type { WaterfallItem, WaterfallPlacement } from "./components/waterfall";


// Foundation: the maths a component needs, kept out of the component. Each module
// is pure except storage (which takes a Storage) — no DOM, no clocks, no randomness.
// Names a component already exports at the root are not repeated here: the component
// re-exports the same binding from the foundation module it now imports.
export { cellBounds, cellsToText, textToCells } from "./foundation/cells";
export type { CellAddress, CellBounds, CellRange } from "./foundation/cells";
export { hexToRgb, rgbToHsv, hsvToRgb, rgbToHex, relativeLuminance, contrastRatio, mix } from "./foundation/color";
export { formatNumber, parseNumber, percentOf, stepNumber } from "./foundation/number";
export type { FormatNumberOptions, ParseNumberOptions } from "./foundation/number";
export { fitContain, scaleBy, aspectRatio, dataUrlBytes } from "./foundation/image";
export { gaugeClamp, gaugeRegions, gaugeState, gaugePercent, indeterminateValue } from "./foundation/gauge";
export type { GaugeOptions, GaugeRegions, GaugeState } from "./foundation/gauge";
export { formatBytes, formatList, pluralise, truncate } from "./foundation/text";
export { createPreferences, memoryStorage } from "./foundation/storage";
export type { Preferences, PreferencesOptions } from "./foundation/storage";
// `initials` reaches the root through the avatar, which imports it from foundation/text.

// A group of checkboxes: one accessible name, one tab stop, one reported value.
export { checkboxGroup } from "./components/checkbox-group";
export type {
  CheckboxGroupItem,
  CheckboxGroupOrientation,
} from "./components/checkbox-group";


// Slots: elements a component renders for the host's own content. An adapter
// fills them (React portals children into one; the web adapter adopts light DOM),
// which is what lets a React component live inside a kit component.
export { contentSlot } from "./component";
export type { Slots } from "./component";


export { passwordStrength } from "./components/password-input";
export type {
  ToolbarButtonItem,
  ToolbarGroupItem,
  ToolbarInputItem,
  ToolbarLinkItem,
  ToolbarSeparatorItem,
} from "./components/toolbar";
