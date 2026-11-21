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

export { create as createElement, FOREIGN_NODE, onPatch, update as updateElement } from "./render";
export type { AttrValue, Child, Description, PatchListener, PatchReport } from "./render";

// Parts: the read side of the data-part contract — which elements a
// description marked, and when the set changed.
export { bindPartProjection, descriptionOf, partElement, partElements, watchParts } from "./parts";
export type { PartProjection } from "./parts";
export type { PartQuery, PartRoot } from "./parts";

// The draft mechanism: live gesture value, committed on release.
export { createDraft } from "./draft";
export type { Draft } from "./draft";

// The preview mechanism: candidate value while a scrub runs, committed on release.
export { createPreview } from "./preview";
export type { Preview, PreviewOptions } from "./preview";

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
  agentToolSurface,
  agentTools,
  createHistory,
  observe,
  query,
  registerAgentComponent,
  registerAgentTools,
  resetAgentRefs,
  snapshot,
  unregisterAgentComponent,
} from "./agent";
export type {
  AgentAction,
  AgentChange,
  AgentComponentInfo,
  AgentContract,
  AgentHistory,
  AgentHistoryEntry,
  AgentNode,
  AgentQuery,
  AgentResult,
  AgentSnapshot,
  AgentStates,
  AgentToolSpec,
  AgentUndoReport,
  ObserveMeta,
  ObserveSource,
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
  existingLayerRoot,
  focusables,
  focusFirst,
  isFocused,
  isTopLayer,
  layerRoot,
  layers,
  lockScroll,
  portalOwnerOf,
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

// The sheet is the family's third configuration: the drawer's edge and drag,
// with detents, a rubber band and a scroll body of its own. The maths it is
// wired to is ./foundation/popups' sheet modules, exported further below.
export { sheet } from "./components/sheet";
export type { SheetDismissReason } from "./components/sheet";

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
export { attach, attachable, restoringAttrs } from "./attaching";
export type {
  Attachable,
  AttachContext,
  AttachHandle,
  AttachOptions,
  AttrSink,
} from "./attaching";

// Interactions: reusable behaviours as {state, api, bind, dispose} objects —
// the same object a component binds in mount(), attach() reaches through an
// attachable, and a test drives directly.
export {
  attachedSwipeRow,
  bindSwipeActions,
  closestPart,
  createArea,
  createCellRange,
  createLasso,
  createMove,
  createRepeat,
  createSwipeActions,
  directAttrs,
  isRtl,
  queryParts,
} from "./interactions";
export type {
  Area,
  AreaBindOptions,
  AreaOptions,
  CellRangeBehaviour,
  CellRangeBindOptions,
  CellRangeOptions,
  Lasso,
  LassoBindOptions,
  LassoOptions,
  Move,
  MoveBindOptions,
  MoveOptions,
  Repeat,
  RepeatBindOptions,
  RepeatOptions,
  SwipeActions,
  SwipeActionsOptions,
  SwipeBindOptions,
} from "./interactions";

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
export { repeatDelay } from "./foundation/repeat";
export type { RepeatPlan } from "./foundation/repeat";
export { fitContain, scaleBy, aspectRatio, dataUrlBytes } from "./foundation/image";
export { gaugeClamp, gaugeRegions, gaugeState, gaugePercent, indeterminateValue } from "./foundation/gauge";
export type { GaugeOptions, GaugeRegions, GaugeState } from "./foundation/gauge";
export { formatBytes, formatList, pluralise, truncate } from "./foundation/text";
export { createPreferences, memoryStorage } from "./foundation/storage";
export { createUndoStack } from "./foundation/undo";
export type { UndoStack, UndoStackOptions } from "./foundation/undo";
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
export { contentSlot, propSlot } from "./component";
export type { Slots } from "./component";


export { passwordStrength } from "./components/password-input";
export type {
  ToolbarButtonItem,
  ToolbarGroupItem,
  ToolbarInputItem,
  ToolbarLinkItem,
  ToolbarSeparatorItem,
} from "./components/toolbar";


// Foundation: lists — the decisions behind listbox, select, combobox,
// autocomplete, tree and command menus: where the highlight goes, what is chosen,
// which rows a query leaves, how a long list is windowed, whether a log follows its
// end, what an in-place edit is doing and which rows find-in-page can reach. Every
// export is @experimental until a component ships on it (docs/FOUNDATION-PLAN.md).
// Names a component already exports at the root (the option-model helpers on
// ./components/listbox) are not repeated here; the domain's shape is the id-based
// one in ./foundation/lists.
export {
  DEFAULT_OVERSCAN,
  DEFAULT_PAGE_SIZE,
  IDLE_INLINE_EDIT,
  STICKING,
  STICK_THRESHOLD,
  atEnd,
  editingId,
  emptySelection,
  enabledIds,
  extendSelection,
  filterItems,
  findRows,
  firstEnabledId,
  foldSearchText,
  groupItems,
  indexAtOffset,
  inlineEditInputKeydown,
  inlineEditKeydown,
  inlineEditStep,
  isTypeaheadKey,
  lastEnabledId,
  listIntent,
  listWindow,
  matchesQuery,
  matchScore,
  moveTarget,
  nextMatch,
  offsetOfIndex,
  rankItems,
  rowIndex,
  rowText,
  scrollToIndex,
  sectionItems,
  selectAllIn,
  selectRow,
  selectionHas,
  selectionOf,
  stickToBottom,
  toggleRow,
  typeaheadStep,
  withoutRow,
} from "./foundation/lists";
export type {
  FindableRow,
  InlineEditAction,
  InlineEditEndReason,
  InlineEditIntent,
  InlineEditPhase,
  InlineEditStartReason,
  InlineEditStep,
  ItemGroup,
  ItemSection,
  KeyStroke,
  ListAlign,
  ListIntent,
  ListIntentOptions,
  ListStep,
  ListWindow,
  ListWindowInput,
  NavigableRow,
  Selection,
  SelectionMode,
  StickInput,
  StickState,
  TextOf,
  TypeaheadRow,
  TypeaheadStep,
} from "./foundation/lists";


// Foundation: focus and selection — the decisions behind every collection, dialog,
// toolbar and marquee: which part a Tab press reaches and in what order, where a
// trap wraps, which part holds a roving stop, whether a focus ring is drawn, where
// focus goes when its part is gone, what a region announces on entry; and then what
// a Shift range selects, what a marquee touches, which word or line the caret is
// on, and which ids survive a list change. Pure, except the two DOM edges in
// ./foundation/focus/dom, which take the element they read. Every export is
// @experimental until a component ships on it (docs/FOUNDATION-PLAN.md).
export {
  FOCUS_OUTSIDE,
  bindFocusWithin,
  fieldKeepsKey,
  focusMemory,
  focusWithinMessage,
  focusableKeys,
  isFocusable,
  isTabbable,
  modalityAfter,
  moveIndex,
  nextFocusWithin,
  nextTabbable,
  readFocusCandidates,
  restoreTarget,
  rovingStop,
  rovingTabIndex,
  rovingTarget,
  showsFocusRing,
  stepForKey,
  tabbableKeys,
  trackInputModality,
  trapTab,
} from "./foundation/focus";
export type {
  CaretField,
  FocusCandidate,
  FocusMemory,
  FocusOrientation,
  FocusRingPolicy,
  FocusRingTarget,
  FocusStep,
  FocusWithinEvent,
  FocusWithinOptions,
  FocusWithinState,
  InputModality,
  InputModalityTracker,
  ModalityEvent,
  NextTabbableOptions,
  ReadFocusOptions,
  RestoreDecision,
  RestoreInputs,
  RovingItem,
  RovingTargetOptions,
  TrapDecision,
  TrapTab,
} from "./foundation/focus";
export {
  idsInMarquee,
  invertSelection,
  lineRangeAt,
  rangeSelection,
  reconcileSelection,
  rectContains,
  rectsTouch,
  sameKeys,
  selectionDiff,
  selectionRect,
  tokenAt,
  tokenSpans,
  tokensInSpan,
  toggleAll,
  toggledSelection,
  wordRangeAt,
} from "./foundation/selection";
export type {
  MarqueeItem,
  MarqueeMode,
  MarqueeOptions,
  MarqueePoint,
  OutsideSelection,
  RangeAnchor,
  RangeOptions,
  ReconcileOptions,
  ReconciledSelection,
  SelectionRect,
  TextSpan,
  TextToken,
  TextTokenKind,
  TokenSpan,
} from "./foundation/selection";

// Foundation: popups — the arithmetic under an anchored overlay (placement,
// collision, the cap a too-tall popup gets), the order of what is open, what a
// gesture does to that order and where focus goes when a popup closes. Pure
// value-in/value-out: the DOM half stays in ./platform. Every export is
// @experimental until a component ships on it (docs/FOUNDATION-PLAN.md).
export {
  acceptsDismissal,
  alignmentOffset,
  availableSpace,
  axisOf,
  clampAlong,
  createLayerStack,
  crossAxisOf,
  decideDismissal,
  decideFocusRestore,
  escapeOwner,
  extentOf,
  inertMarkers,
  isVerticalSide,
  joinPlacement,
  oppositeSide,
  roomOn,
  sidePoint,
  solvePosition,
  solveSize,
  splitPlacement,
  startOf,
  topLayer,
} from "./foundation/popups";
export type {
  ArrowOffset,
  Axis,
  DismissalRequest,
  DismissalVerdict,
  DismissKind,
  FocusDestination,
  FocusRestore,
  FocusRestoreInput,
  FocusRestoreReason,
  IgnoreReason,
  LayerEntry,
  LayerHandle,
  LayerMarker,
  LayerPolicy,
  LayerStack,
  OpenerState,
  Point,
  PositionResolution,
  PositionSolution,
  RoomInput,
  SidePointInput,
  SizeSolution,
  SizeStrategy,
  SolvePositionInput,
  SolveSizeInput,
} from "./foundation/popups";


// Foundation completion (wave 1): the parts of forms, text, number and colour a
// component was still carrying privately. New blocks are @experimental until a
// component ships on them (see docs/FOUNDATION-PLAN.md).
//
// Forms: the bookkeeping, rules and attribute maths every field shares.
export {
  canSubmit,
  controlState,
  createFormState,
  errorMessage,
  errorMessages,
  fieldError,
  fieldStateOf,
  firstError,
  formValueCarrier,
  inputHints,
  INPUT_KINDS,
  invalidFields,
  isDirty,
  isEditable,
  isEmptyValue,
  isListValue,
  isTouched,
  isValid,
  matchesAccept,
  parseAccept,
  pendingFields,
  readFiles,
  reduceForm,
  resetForm,
  showsErrors,
  untouchedField,
  validateList,
  validateText,
  valuesMatch,
} from "./foundation/forms";
export type {
  AcceptPattern,
  CheckState,
  ControlFlags,
  ControlRole,
  ControlState,
  EnterKeyHint,
  FieldError,
  FieldReason,
  FieldState,
  FieldValidity,
  FieldValue,
  FormValueCarrier,
  FileLike,
  FileRejectCode,
  FileRejection,
  FileRules,
  FormEvent,
  FormState,
  InputHintOptions,
  InputHints,
  InputKind,
  InputMode,
  ListRule,
  MessageOverrides,
  TextRule,
  ValidationResult,
} from "./foundation/forms";

// Text: tokenising, casing, and the width-aware truncation and wrapping that
// every label does by hand.
export {
  breakLines,
  createTextMeasure,
  graphemes,
  paragraphs,
  titleCase,
  truncateToWidth,
  words,
} from "./foundation/text";
export type {
  FittedText,
  MeasureText,
  TextMeasure,
  TextMeasureOptions,
  TitleCaseOptions,
  TruncateToWidthOptions,
} from "./foundation/text";

// Number: significant digits, ranges, percentages, step grids and a locale's own
// decimal separator.
export {
  formatNumberRange,
  formatPercent,
  formatRatio,
  formatSignificant,
  normalizeNumber,
  snapNumber,
} from "./foundation/number";
export type { NumberSettlement } from "./foundation/number";

// Colour: named colours, Oklch, conversion between spaces, a gamut map, a
// perceptual mix, a distance and a readable foreground.
export {
  colorDistance,
  colorToRgba,
  convertColor,
  formatColorValue,
  isInGamut,
  mixPerceptual,
  namedColor,
  pickForeground,
  readColor,
  rgbaToColor,
  toGamut,
} from "./foundation/color";
export type {
  Color,
  ColorSpace,
  ForegroundChoice,
  ForegroundOptions,
} from "./foundation/color";

// Every subpath the manifest publishes, named here: the public-export check reads statements,
// not stars, so a name has to be written to be published — which is the point of the check.
export {
  ALERT_VARIANTS,
  alert,
} from "./components/alert";
export type {
  AlertVariant,
  AlertStates,
  AlertEvents,
} from "./components/alert";

export {
  aspectRatioBox,
  usableRatio,
} from "./components/aspect-ratio";

export {
  BADGE_VARIANTS,
  badge,
} from "./components/badge";
export type {
  BadgeVariant,
} from "./components/badge";

export {
  breadcrumbTrail,
  breadcrumb,
} from "./components/breadcrumb";
export type {
  BreadcrumbItem,
  BreadcrumbEntry,
} from "./components/breadcrumb";

export {
  card,
} from "./components/card";

export {
  contextMenu,
} from "./components/context-menu";

export {
  DIRECTIONS,
  readDirection,
  direction,
} from "./components/direction";
export type {
  Direction,
} from "./components/direction";

export {
  headingTag,
  statusScreen,
  emptyState,
} from "./components/empty-state";
export type {
  StatusScreenOptions,
} from "./components/empty-state";

export {
  errorState,
} from "./components/error-state";

export {
  backingChanged,
  canvasSizing,
  isPaintable,
  MAX_BACKING_SIDE,
  sameSizing,
  usableDpr,
  backingRectToCss,
  backingToCss,
  backingToWorld,
  cameraMatrix,
  clampScale,
  cssRectToBacking,
  cssToBacking,
  FIT_DEFAULTS,
  fitToBounds,
  IDENTITY_CAMERA,
  panBy,
  screenRectToWorld,
  screenToWorld,
  visibleWorldRect,
  worldRectToScreen,
  worldToBacking,
  worldToScreen,
  zoomAt,
  containsPoint,
  hitTest,
  hitTestAll,
  hitTestScreen,
  DEFAULT_DIRTY_RECTS,
  dirtyBatch,
  dirtyRects,
  intersectRects,
  markDirty,
  markEverythingDirty,
  outwardRect,
  unionRect,
  applyCanvasSizing,
  bindCanvasResize,
  readCanvasCssSize,
  readDevicePixelRatio,
  syncCanvasSizing,
  cullRect,
  DEFAULT_GESTURE_CONFIG,
  isZoomWheel,
  panCamera,
  pressPans,
  reduceKey,
  reducePinch,
  reduceWheel,
  wheelPan,
  wheelZoomScale,
  zoomPercent,
  zoomToCapped,
} from "./foundation/canvas/index";
export type {
  CanvasSizing,
  CanvasSizingOptions,
  Camera,
  FitOptions,
  HitTarget,
  DirtyBatch,
  DirtyOptions,
  CanvasSync,
  CameraChange,
  CameraReason,
  GestureConfig,
  KeyInput,
  PanMode,
  PinchState,
  SurfaceSize,
  WheelInput,
} from "./foundation/canvas";

export {
  clampDayKey,
  compareDays,
  dayFromId,
  dayId,
  dayOf,
  isDayKey,
  sameDay,
  shiftDays,
  shiftMonths,
  ISO_WEEK,
  MONDAY_WEEK,
  SATURDAY_WEEK,
  SUNDAY_WEEK,
  weekOf,
  weekOneStart,
  weekPolicy,
  weeksInWeekYear,
  weekStartOf,
  weekendFor,
  weekPolicyFor,
  monthGrid,
  weeksInMonth,
  idsInRange,
  mergeDayRanges,
  monthlyOccurrence,
  normalizeDayRange,
  rangeHas,
  runsOfDays,
  DEFAULT_WEEKEND,
  dayPolicy,
  isFuture,
  isHoliday,
  isPast,
  isWeekend,
  openDayFrom,
  withinWindow,
  englishRelative,
  formatRelativeDay,
  relativeStep,
  durationParts,
  formatDuration,
  addDaysKeepingWallClock,
  dayBoundsIn,
  dayDifferenceIn,
  dayKeyIn,
} from "./foundation/date/index";
export type {
  DayKey,
  DayWindow,
  WeekNumber,
  WeekPolicy,
  WeekPolicyOptions,
  MonthCell,
  MonthGrid,
  MonthGridOptions,
  MonthWeek,
  DatedItem,
  DayRange,
  DayPolicy,
  DayPolicyOptions,
  DisabledReason,
  OpenDayOptions,
  RelativeDirection,
  RelativeFormatter,
  RelativeStep,
  RelativeUnit,
  DurationOptions,
  DurationParts,
  DurationPartsOptions,
  DurationRounding,
  DurationStyle,
  DayBounds,
} from "./foundation/date";

export {
  centreOf,
  insetRect,
  isFinitePoint,
  isFiniteRect,
  snapTo,
  dragDelta,
  dragPoint,
  DEFAULT_ROTATE_OFFSET,
  RESIZE_HANDLES,
  handleAt,
  handleEdges,
  handlePoint,
  handlePoints,
  handleSigns,
  isResizeHandle,
  contactPair,
  pinchGesture,
  pinchOf,
  pinchTransform,
  resizeRect,
  CONSTRAIN_STEP,
  FULL_TURN,
  angleOf,
  normaliseAngle,
  rotateAround,
  rotationFor,
  shortestDelta,
  snapAngle,
  DEFAULT_SLOP,
  idleSession,
  isManipulating,
  reduceSession,
  sessionValue,
  IDENTITY_MATRIX,
  IDENTITY_TRANSFORM,
  applyMatrix,
  composeTransforms,
  invertMatrix,
  mapPoint,
  matrixOf,
  multiplyMatrices,
  transformAbout,
  transformOf,
  areaPoint,
  SWIPE_FLICK_VELOCITY,
  SWIPE_FULL_FRACTION,
  SWIPE_RUBBER,
  swipeIsFull,
  swipeKeySide,
  swipeOffset,
  swipeRelease,
  swipeSideForOffset,
} from "./foundation/direct-manipulation/index";
export type {
  DragAxis,
  DragConstraints,
  HandleEdges,
  HandleHitOptions,
  HandleOptions,
  HandlePoint,
  HandlePosition,
  ResizeHandle,
  Contact,
  ContactPair,
  Pinch,
  PinchGesture,
  ResizeLimits,
  RotationOptions,
  ActiveSession,
  EndedSession,
  IdleSession,
  ManipulationEvent,
  ManipulationPhase,
  ManipulationSession,
  PendingSession,
  SessionOptions,
  About,
  Matrix,
  Transform,
  AreaPoint,
  AreaRect,
  SwipeDraft,
  SwipeOpen,
  SwipeRelease,
  SwipeReleaseInput,
  SwipeSide,
  SwipeState,
} from "./foundation/direct-manipulation";

export {
  normalizeOpenSet,
  openState,
  resolveOpen,
  resolveOpenSet,
  toggleOpen,
  toggleOpenSet,
  isPanelVisible,
  panelPresence,
  phaseAfter,
} from "./foundation/disclosure/index";
export type {
  DisclosureState,
  DisclosureType,
  TogglePolicy,
  DisclosurePhase,
  DisclosurePhaseEvent,
  PanelPresence,
  PanelPresenceOptions,
  PhaseOptions,
} from "./foundation/disclosure";

export {
  gaugeAngle,
  gaugeAngleRange,
  gaugePointAtAngle,
  gaugeValueAtAngle,
  gaugeValueAtPoint,
  gaugeIndeterminate,
  gaugeRegionArcs,
  gaugeTicks,
  MAX_GAUGE_TICKS,
} from "./foundation/gauge";
export type {
  GaugeAngleOptions,
  GaugeAngleRange,
  GaugeRegionArc,
  GaugeRegionOptions,
  GaugeTick,
  GaugeTickOptions,
} from "./foundation/gauge";

export {
  coverScale,
  coverSize,
  cropSourceRect,
  zoomAtPointer,
  zoomRange,
  selectSrcsetWidth,
  EXIF_ORIENTATIONS,
  exifOrientation,
  orientationSize,
  orientationSwapsAxes,
  orientationTransform,
  applyOrientation,
} from "./foundation/image";
export type {
  CropSourceInput,
  PointerZoom,
  ZoomRange,
  SrcsetWidthsInput,
  ExifOrientation,
  OrientationTransform,
  OrientedCanvas,
} from "./foundation/image";

export {
  DEFAULT_DEBOUNCE,
  initialAsyncOptions,
  asyncOptionsStep,
  canLoadMore,
  DEFAULT_TICKS,
  DEFAULT_SETTLE,
  DEFAULT_DECELERATION,
  DEFAULT_FLING_VELOCITY,
  pickerOffsetOfIndex,
  pickerIndexAtOffset,
  pickerIndex,
  pickerSettle,
  pickerWheel,
  pickerRest,
  pickerTicks,
  treeChecked,
  treeToggleChecked,
  treeCollection,
  treeRows,
  treeExpand,
  treeCollapse,
  treeToggle,
  treeWindow,
  treeMove,
  treeIntent,
} from "./foundation/lists/index";
export type {
  AsyncOptionsStatus,
  AsyncOptionsPagination,
  AsyncOptionsRequest,
  AsyncOptionsPage,
  AsyncOptionsState,
  AsyncOptionsInit,
  AsyncOptionsEvent,
  AsyncOptionsStep,
  PickerGeometry,
  PickerIndexInput,
  PickerSettleInput,
  PickerSettle,
  PickerMotion,
  PickerWheelInput,
  PickerWheelOptions,
  PickerRestOptions,
  PickerTicksInput,
  PickerTick,
  PickerTicks,
  TreeCheck,
  TreeCheckOptions,
  TreeNode,
  TreeData,
  TreeCollection,
  TreeCollectionRow,
  TreeWindowInput,
  TreeMove,
  TreeIntent,
} from "./foundation/lists";

export {
  isTouchDevice,
  platformOf,
  keycapOrder,
  keycaps,
  coveredBottom,
  isZoomed,
  onScreen,
  sameViewport,
  viewportMetrics,
  visibleRect,
  BREAKPOINTS,
  MEDIA_QUERIES,
  breakpointOf,
  inputProfile,
  mediaChanges,
  mediaSnapshot,
  RESIZE_TOLERANCE,
  SCROLL_TOLERANCE,
  applyResizeBatch,
  observationPlan,
  scrollEdges,
  crossedVisibility,
  visibilityPolicy,
  visibilityState,
  IDLE_AFTER,
  idleThreshold,
  pointerActivity,
  pointerIdle,
  pointerState,
  canReadClipboard,
  clipboardFailure,
  clipboardStrategy,
  focusPull,
  inertKeys,
  scrollLockEdits,
  applyInertRegions,
  bindKeyboardInset,
  bindMediaQueries,
  bindObservation,
  bindViewportMetrics,
  createClipboardPort,
  lockPageScroll,
  readMediaSnapshot,
  readPlatform,
  readViewportMetrics,
  trackPointer,
} from "./foundation/platform/index";
export type {
  KeyboardPlatform,
  PlatformProbe,
  ChordShape,
  Keycap,
  ModifierKind,
  Insets,
  ViewportMetrics,
  ViewportSample,
  Breakpoint,
  BreakpointName,
  ColorScheme,
  ContrastPreference,
  InputProfile,
  MediaAspect,
  MediaFacts,
  MediaSnapshot,
  Orientation,
  PointerPrecision,
  BoxSize,
  ObservationPlan,
  ObserveRequest,
  ObserveRole,
  ResizeBatch,
  ResizeEntryLike,
  ResizeState,
  ScrollBox,
  ScrollEdges,
  Crossing,
  CrossingOptions,
  VisibilityPolicy,
  VisibilitySignals,
  VisibilityState,
  PointerKind,
  PointerSignal,
  PointerState,
  ClipboardEnvironment,
  ClipboardFailure,
  ClipboardPort,
  ClipboardRead,
  ClipboardStrategy,
  ClipboardWrite,
  FocusGuardState,
  FocusPull,
  PageRegion,
  PhysicalSide,
  RegionRole,
  ScrollLockEdits,
  ScrollLockInput,
  AdapterCleanup,
  InertRegionsOptions,
  ObservationOptions,
  ObservationReport,
  PointerTracker,
  PointerTrackerOptions,
} from "./foundation/platform";

export {
  DETENT_MERGE_DISTANCE,
  resolveDetents,
  detentIndexAt,
  smallestDetent,
  largestDetent,
  DISMISS_DISTANCE,
  FLICK_VELOCITY,
  decideSheetDismiss,
  sheetAxis,
  dragTravel,
  sheetTranslate,
  SHEET_BAND,
  SHEET_PROJECTION_RATE,
  rubberBand,
  sheetDraggable,
  sheetExtent,
  decideSheetRelease,
  handoffScroll,
} from "./foundation/popups/index";
export type {
  SheetDetent,
  DetentContext,
  ResolvedDetent,
  SheetDismissTrigger,
  SheetDismissCause,
  SheetDismissPolicy,
  SheetDismissDecision,
  SheetDirection,
  SheetBand,
  SheetExtentInput,
  SheetExtent,
  SheetSnapBackReason,
  SheetRelease,
  SheetReleaseInput,
  ScrollOwner,
  ScrollHandoffReason,
  SheetScrollInput,
  SheetScrollHandoff,
} from "./foundation/popups";

export {
  definePreference,
  enumCodec,
  jsonCodec,
  resolvePreference,
  persists,
  preferencePolicy,
  removesInvalid,
  createPreferenceStore,
  createAttributePreference,
  preferencesScript,
  decidePointer,
  COLOR_SCHEME_VALUES,
  colorSchemeDefinition,
  decideColorScheme,
  systemColorScheme,
} from "./foundation/preferences/index";
export type {
  PreferenceCodec,
  PreferenceDefinition,
  PreferenceDefinitionInput,
  PreferencePersistence,
  PreferenceResolution,
  StoredState,
  PreferencePolicy,
  PreferencePolicyOptions,
  PreferenceStatus,
  PreferenceStore,
  PreferenceStoreOptions,
  PreferenceWrite,
  PointerDecision,
  PointerSnapshot,
  ColorSchemeDecision,
  ColorSchemeDefinitionOptions,
  ColorSchemeMedia,
  ColorSchemePreference,
  ResolvedColorScheme,
  SystemColorScheme,
  AttributePreference,
  AttributePreferenceLike,
  AttributePreferenceOptions,
  AttributePreferenceScript,
} from "./foundation/preferences";

export {
  cookieBackend,
  memoryBackend,
  storageBackend,
  encodeEnvelope,
  readEnvelope,
  keyPrefix,
  keyWithin,
  namespacedKey,
  namespaceOf,
  migrate,
  createVersionedStore,
} from "./foundation/storage/index";
export type {
  BackendWrite,
  CookieBackendOptions,
  CookieJar,
  MemoryBackendOptions,
  StorageBackend,
  StringStorage,
  WriteFailure,
  EnvelopeRead,
  EnvelopeReadOptions,
  EnvelopeRefusal,
  EnvelopeWriteOptions,
  StoredEnvelope,
  Migration,
  MigrationRead,
  StoreReadReason,
  StoreWrite,
  VersionedRead,
  VersionedSetOptions,
  VersionedStore,
  VersionedStoreOptions,
} from "./foundation/storage";

export {
  deleteWordSpan,
  isWordChar,
  lineColumnAt,
  lineSpanAt,
  lineStarts,
  moveCaretByWord,
  offsetAtLineColumn,
  replaceableSpan,
  selectAllSpan,
  snapToGrapheme,
  wordSpanAt,
  fuzzyMatch,
  fuzzyScore,
  rankFuzzy,
  createInputHistory,
  accessibleNameOf,
} from "./foundation/text";
export type {
  CaretDirection,
  CompositionState,
  LineColumn,
  WordMoveOptions,
  WordSpanOptions,
  FuzzyHit,
  FuzzyMatch,
  FuzzyRankOptions,
  HistoryStep,
  InputHistory,
  InputHistoryOptions,
  DescribedElement,
  NameScope,
} from "./foundation/text";

export {
  iconButton,
} from "./components/icon-button";

export {
  image,
} from "./components/image";
export type {
  ImageStatus,
} from "./components/image";

export {
  inputGroup,
} from "./components/input-group";

export {
  ITEM_VARIANTS,
  item,
} from "./components/item";
export type {
  ItemVariant,
} from "./components/item";

export {
  kbd,
} from "./components/kbd";

export {
  loaderDelay,
  loader,
} from "./components/loader";
export type {
  LoaderStates,
  LoaderEvents,
} from "./components/loader";

export {
  nativeSelect,
} from "./components/native-select";
export type {
  NativeSelectOption,
} from "./components/native-select";

export {
  sidebar,
} from "./components/sidebar";
export type {
  SidebarStates,
  SidebarEvents,
} from "./components/sidebar";

export {
  safeLength,
  skeletonLines,
  skeleton,
} from "./components/skeleton";

export type {
  SortableEngineOrientation,
  SortableEngineApi,
} from "./components/sortable-engine";

export {
  spinner,
} from "./components/spinner";

export {
  stepIndexOf,
  stepStateAt,
  steps,
} from "./components/steps";
export type {
  StepState,
  StepItem,
} from "./components/steps";

export {
  switch,
} from "./components/switch";
