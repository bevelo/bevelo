// The public surface of @bevelo/web: the preset strict elements plus the
// runtime pieces around them. Each element class wraps one primitive, exposes
// the instance and api on a connected host, and carries a static render() for
// server markup.

// Element classes, one line per module in src/elements (written by scripts/sync-elements.mjs).
export { UiAccordionElement } from "./elements/accordion";
export { UiAlertElement } from "./elements/alert";
export { UiAlertDialogElement, UiAlertDialogTriggerElement, UiAlertDialogCloseElement } from "./elements/alert-dialog";
export { UiAspectRatioElement } from "./elements/aspect-ratio";
export { UiAutocompleteElement } from "./elements/autocomplete";
export type {
  AutocompleteApi,
  AutocompleteElementEventMap,
  AutocompleteElementOptions,
  AutocompleteItem,
  AutocompleteOptionState,
  AutocompleteRendered,
  MatchSegment,
  AutocompleteStatusState,
} from "./elements/autocomplete";
export { createAsyncOptionsLoader } from "./async-options";
export type {
  AsyncOptionsContext,
  AsyncOptionsLoad,
  AsyncOptionsLoader,
  AsyncOptionsOptions,
  AsyncOptionsState,
  AsyncOptionsStatus,
} from "./async-options";
export { UiAvatarElement } from "./elements/avatar";
export { UiBadgeElement } from "./elements/badge";
export { UiBreadcrumbElement } from "./elements/breadcrumb";
export { UiButtonElement } from "./elements/button";
export { UiCalendarElement } from "./elements/calendar";
export type { CalendarChangeDetail, CalendarDayRender, CalendarControllerApi } from "./elements/calendar";
export { UiCardElement } from "./elements/card";
export { UiCarouselElement } from "./elements/carousel";
export { UiCheckboxElement } from "./elements/checkbox";
export { UiCheckboxGroupElement } from "./elements/checkbox-group";
export { UiCollapsibleElement } from "./elements/collapsible";
export { UiColorPickerElement } from "./elements/color-picker";
export type { ColorPickerApi } from "./elements/color-picker";
export { UiComboboxElement, UiComboboxRootElement } from "./elements/combobox";
export type { ComboboxElementApi, ComboboxRootChangeDetail, ComboboxRootEventMap } from "./elements/combobox";
export { UiCommandElement } from "./elements/command";
export { UiContextMenuElement } from "./elements/context-menu";
export { UiDateInputElement } from "./elements/date-input";
export type { DateInputApi, DateInputSegmentRender } from "./elements/date-input";
export { UiDatePickerElement } from "./elements/date-picker";
export type { DatePickerChangeDetail, DatePickerApi } from "./elements/date-picker";
export { composeDialogParts, UiDialogElement, UiDialogTriggerElement, UiDialogCloseElement } from "./elements/dialog";
export { UiDirectionElement } from "./elements/direction";
export { UiDrawerElement, UiDrawerTriggerElement, UiDrawerCloseElement } from "./elements/drawer";
export { UiEmptyStateElement } from "./elements/empty-state";
export { UiErrorStateElement } from "./elements/error-state";
export { UiFieldElement } from "./elements/field";
export { UiFileInputElement } from "./elements/file-input";
export { UiHoverCardElement } from "./elements/hover-card";
export { UiIconElement } from "./elements/icon";
export { UiIconButtonElement } from "./elements/icon-button";
export { UiImageElement } from "./elements/image";
export { UiImageCropperElement } from "./elements/image-cropper";
export { UiInlineCommandElement } from "./elements/inline-command";
export type { InlineCommandRunDetail, InlineCommandEventMap, InlineCommandApi } from "./elements/inline-command";
export { UiInlineTriggerMenuElement } from "./elements/inline-trigger-menu";
export type { InlineTriggerMenuApi, InlineTriggerMenuListState, InlineTriggerMenuSelectDetail, InlineTriggerMenuEventMap } from "./elements/inline-trigger-menu";
export type { TextOffsetRange, TriggerEditorChange, TriggerSessionEditor } from "@bevelo/core/trigger-session";
export { UiInputElement } from "./elements/input";
export { UiInputGroupElement } from "./elements/input-group";
export { UiItemElement } from "./elements/item";
export type { ItemApi } from "./elements/item";
export { UiKbdElement } from "./elements/kbd";
export { UiLabelElement } from "./elements/label";
export { UiListboxElement } from "./elements/listbox";
export type { ListboxElementApi, ListboxHighlightDetail } from "./elements/listbox";
export { UiLoaderElement } from "./elements/loader";
export { UiMentionMenuElement } from "./elements/mention-menu";
export { UiMenuElement } from "./elements/menu";
export type { UiMenuEventMap } from "./elements/menu";
export { UiMenubarElement } from "./elements/menubar";
export { UiMeterElement } from "./elements/meter";
export { UiNativeSelectElement } from "./elements/native-select";
export { UiNavigationMenuElement } from "./elements/navigation-menu";
export { UiNumberInputElement } from "./elements/number-input";
export { UiOtpInputElement } from "./elements/otp-input";
export { UiPaginationElement } from "./elements/pagination";
export type { PaginationItemState } from "./elements/pagination";
export { UiPasswordInputElement } from "./elements/password-input";
export { UiPopoverElement, UiPopoverTriggerElement } from "./elements/popover";
export { UiProgressElement } from "./elements/progress";
export { UiRadioElement } from "./elements/radio";
export { UiRatingElement } from "./elements/rating";
export { UiResizableElement } from "./elements/resizable";
export type { ResizableLayoutDetail } from "./elements/resizable";
export { UiScrollAreaElement } from "./elements/scroll-area";
export { UiSegmentedControlElement } from "./elements/segmented-control";
export { UiSelectElement } from "./elements/select";
export type {
  SelectApi,
  SelectElementEventMap,
  SelectElementOptions,
  SelectEmptyState,
  SelectContainer,
  SelectOptionState,
  SelectRendered,
  SelectValueState,
} from "./elements/select";
export { UiSeparatorElement } from "./elements/separator";
export { UiSheetElement } from "./elements/sheet";
export { UiSidebarElement } from "./elements/sidebar";
export { UiSkeletonElement } from "./elements/skeleton";
export { UiSliderElement } from "./elements/slider";
export { UiSortableElement } from "./elements/sortable";
export { UiSortableEngineElement } from "./elements/sortable-engine";
export { UiSpinnerElement } from "./elements/spinner";
export { UiStepsElement } from "./elements/steps";
export { UiSwitchElement } from "./elements/switch";
export { UiTableElement } from "./elements/table";
export { UiTabsElement } from "./elements/tabs";
export { UiTextareaElement } from "./elements/textarea";
export { UiTimeInputElement } from "./elements/time-input";
export { UiTimelineElement } from "./elements/timeline";
export type { TimelineElementMethods } from "./elements/timeline";
export { UiToastElement } from "./elements/toast";
export type { ToastItemControls, ToastItemRenderer, ToastToasterProperties } from "./elements/toast";
export { createToaster } from "@bevelo/core/primitives/toast";
export type { Toaster, ToasterItem } from "@bevelo/core/primitives/toast";
export {
  bindOverlayTrigger,
  createOverlayController,
  createOverlayController as createDialogController,
  createOverlayController as createDrawerController,
  createOverlayController as createPopoverController,
  createOverlayController as createTooltipController,
} from "@bevelo/core";
export type { OverlayController, OverlayTriggerOptions } from "@bevelo/core";
export type { OverlayControllerProperties } from "./strict/overlay-controller";
export type { PortalContainerProperty } from "./strict/element";
export { UiToggleElement } from "./elements/toggle";
export { UiToggleGroupElement } from "./elements/toggle-group";
export { UiTokenInputElement, UiTokenInputRootElement } from "./elements/token-input";
export type { TokenInputRootApi, TokenInputRootChangeDetail, TokenInputRootEventMap } from "./elements/token-input";
export { UiToolbarElement } from "./elements/toolbar";
export type { UiToolbarApi } from "./elements/toolbar";
export { UiTooltipElement } from "./elements/tooltip";
export { UiTreeElement } from "./elements/tree";
export type { TreeApi, TreeEventMap, TreeLoadChildren } from "./elements/tree";
export { UiTreeGridElement } from "./elements/tree-grid";
export { UiTriggerMenuElement } from "./elements/trigger-menu";
export type { TriggerMenuElementApi } from "./elements/trigger-menu";
export { UiVirtualListElement } from "./elements/virtual-list";
export type { VirtualListRowRenderer } from "./elements/virtual-list";
export { UiWaterfallElement, UiWaterfallTraceElement } from "./elements/waterfall";
export type { WaterfallApi, WaterfallTraceEventMap } from "./elements/waterfall";
export { UiWaterfallChartElement } from "./elements/waterfall-chart";
// End of element classes.
export type { OverlayActionDetail } from "./strict/overlay-parts";
export type {
  FormValue,
  ReportDetail,
  StrictElementClass,
  StrictElementConstructor,
  StrictElementEvents,
  StrictElementInstance,
  StrictElementProps,
  StrictEventMap,
  StrictFormControl,
} from "./strict/element";
export { definePreferencesElements } from "./preferences";
export type { UiPreferencesElement } from "./preferences";
export {
  attributeNameFor,
  coercionForKind,
  codecFor,
  elementBase,
  hasElementRegistry,
  registerElement,
  createReporter,
  detailOf,
  eventNameFor,
  reportEvent,
  adoptServerMarkup,
  renderElementMarkup,
} from "./runtime/index";
export type {
  Codec,
  Coercion,
  HydrationStatus,
  RenderElementOptions,
} from "./runtime/index";

export { StrictVirtualListElement } from "./virtual-list-strict";
export { StrictSortableBoardElement } from "./sortable-board-strict";
export {
  CancelledError,
  InfiniteQueryObserver,
  MutationCache,
  MutationObserver,
  QUERY_CLIENT_REQUEST_EVENT,
  QueriesObserver,
  QueryCache,
  QueryClient,
  QueryObserver,
  TaskCancelledError,
  createInfiniteQueryController,
  createMutationController,
  createQueriesController,
  createQueryClient,
  createQueryController,
  defaultShouldDehydrateMutation,
  defaultShouldDehydrateQuery,
  dehydrate,
  environmentManager,
  focusManager,
  hashKey,
  hydrate,
  infiniteQueryOptions,
  infiniteQuerySpec,
  isCancelledError,
  isTaskCancelled,
  keepEqual,
  keepPrevious,
  keepPreviousData,
  matchMutation,
  matchQuery,
  mutationOptions,
  mutationSpec,
  notifyManager,
  onlineManager,
  partialMatchKey,
  partialMatchValue,
  provideQueryClient,
  queryOptions,
  querySpec,
  replaceEqualDeep,
  resolveQueryClient,
  serializeKey,
  skipToken,
  streamedQuery,
  timeoutManager,
} from "./query";
export type {
  CancelOptions,
  DefaultOptions,
  DehydratedCache,
  DehydratedState,
  DehydrateOptions,
  FetchInfiniteQueryOptions,
  FetchPhase,
  FetchStatus,
  HydrateOptions,
  InfiniteData,
  InfiniteQueryObserverOptions,
  InfiniteQueryObserverResult,
  InfiniteQuerySpec,
  InfiniteSnapshot,
  InvalidateOptions,
  InvalidateQueryFilters,
  MutateAsyncFunction,
  MutateCallOptions,
  MutateFunction,
  MutateOptions,
  MutationCacheConfig,
  MutationFilter,
  MutationFilters,
  MutationObserverOptions,
  MutationObserverResult,
  MutationSnapshot,
  MutationSpec,
  PageData,
  PrefetchInfiniteQueryOptions,
  QueryCacheConfig,
  QueryClientConfig,
  QueryFilter,
  QueryFilters,
  QueryHost,
  QueryKey,
  QueryLike,
  QueryObserverOptions,
  QueryObserverResult,
  QueryRefetchOptions,
  QuerySnapshot,
  QuerySpec,
  RefetchOptions,
  RefetchQueryFilters,
  ResetOptions,
  ResetQueryFilters,
  SetDataOptions,
  WebInfiniteQueryController,
  WebMutationController,
  WebQueriesController,
  WebQueryController,
} from "./query";

export {
  act,
  agentToolSurface,
  agentTools,
  createAgent,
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
  AgentAllow,
  AgentCandidate,
  AgentChange,
  AgentComponentInfo,
  AgentContract,
  AgentGuardStep,
  AgentHistory,
  AgentHistoryEntry,
  AgentInstance,
  AgentNode,
  AgentQuery,
  AgentRefusal,
  AgentResult,
  AgentSnapshot,
  AgentStates,
  AgentToolSpec,
  AgentUndoReport,
  CreateAgentOptions,
  ObserveMeta,
  ObserveSource,
} from "./agent";
