// Every component, wrapped for Svelte. A component places the primitive's parts
// and forwards its props; behaviour lives in @bevelo/core. Each component
// declares its props interface in its module script, and this entry re-exports
// the component with that interface and the types its snippets receive.

export { default as PartsRoot } from "./parts-root.svelte";
export { default as PartsPart } from "./parts-part.svelte";
export { default as Icon, type IconProps } from "./icon.svelte";
export type { PrimitiveProps } from "./props.js";

export {
  default as Accordion,
  type AccordionItemState,
  type AccordionProps,
  type AccordionApi,
} from "./accordion.svelte";
export { default as Alert, type AlertProps } from "./alert.svelte";
export { default as AlertDialog, type AlertDialogProps } from "./alert-dialog.svelte";
export { default as AspectRatio, type AspectRatioProps } from "./aspect-ratio.svelte";
export {
  default as Autocomplete,
  type AutocompleteApi,
  type AutocompleteOptionState,
  type AutocompleteProps,
  type AutocompleteStatusState,
} from "./autocomplete.svelte";
export { default as Avatar, type AvatarProps } from "./avatar.svelte";
export { default as Badge, type BadgeProps } from "./badge.svelte";
export {
  default as Breadcrumb,
  type BreadcrumbItemState,
  type BreadcrumbProps,
} from "./breadcrumb.svelte";
export { default as Button, type ButtonProps } from "./button.svelte";
export { default as Calendar, type CalendarProps } from "./calendar.svelte";
export { default as Card, type CardProps } from "./card.svelte";
export { default as Carousel, type CarouselApi, type CarouselProps } from "./carousel.svelte";
export { default as CheckboxGroup, type CheckboxGroupProps } from "./checkbox-group.svelte";
export { default as Checkbox, type CheckboxProps } from "./checkbox.svelte";
export { default as Collapsible, type CollapsibleApi, type CollapsibleProps } from "./collapsible.svelte";
export { default as ColorPicker, type ColorPickerProps } from "./color-picker.svelte";
export type { ColorPickerApi, ColorPickerPartProps } from "./color-picker-context.js";
export { default as ColorPickerArea } from "./color-picker-area.svelte";
export { default as ColorPickerAreaThumb } from "./color-picker-area-thumb.svelte";
export { default as ColorPickerAreaCanvas } from "./color-picker-area-canvas.svelte";
export {
  default as ColorPickerSlider,
  type ColorPickerSliderProps,
} from "./color-picker-slider.svelte";
export { default as ColorPickerSliderThumb } from "./color-picker-slider-thumb.svelte";
export { default as ColorPickerAlphaThumb } from "./color-picker-alpha-thumb.svelte";
export { default as ColorPickerEyeDropper } from "./color-picker-eye-dropper.svelte";
export { default as ColorPickerInput } from "./color-picker-input.svelte";
export { default as ColorPickerSwatch } from "./color-picker-swatch.svelte";
export { default as ColorPickerSwatches } from "./color-picker-swatches.svelte";
export {
  default as ColorPickerSwatchItem,
  type ColorPickerSwatchItemProps,
} from "./color-picker-swatch-item.svelte";
export {
  default as ColorPickerChannelInput,
  type ColorPickerChannelInputProps,
} from "./color-picker-channel-input.svelte";
export {
  default as Combobox,
  type ComboboxApi,
  type ComboboxOptionState,
  type ComboboxProps,
} from "./combobox.svelte";
export { default as ComboboxChip } from "./combobox-chip.svelte";
export { default as ComboboxChipRemove } from "./combobox-chip-remove.svelte";
export { default as ComboboxChips } from "./combobox-chips.svelte";
export { default as ComboboxChipsOverflow } from "./combobox-chips-overflow.svelte";
export { default as ComboboxClear } from "./combobox-clear.svelte";
export { default as ComboboxContent } from "./combobox-content.svelte";
export { default as ComboboxCreate } from "./combobox-create.svelte";
export { default as ComboboxEmpty } from "./combobox-empty.svelte";
export { default as ComboboxGroup } from "./combobox-group.svelte";
export { default as ComboboxGroupLabel } from "./combobox-group-label.svelte";
export { default as ComboboxInput } from "./combobox-input.svelte";
export { default as ComboboxItem } from "./combobox-item.svelte";
export { default as ComboboxItemIcon } from "./combobox-item-icon.svelte";
export { default as ComboboxItemIndicator } from "./combobox-item-indicator.svelte";
export { default as ComboboxItemText } from "./combobox-item-text.svelte";
export { default as ComboboxLabel } from "./combobox-label.svelte";
export { default as ComboboxList } from "./combobox-list.svelte";
export { default as ComboboxSelectAll } from "./combobox-select-all.svelte";
export { default as ComboboxSeparator } from "./combobox-separator.svelte";
export { default as ComboboxStatus } from "./combobox-status.svelte";
export { default as ComboboxTrigger } from "./combobox-trigger.svelte";
export { default as ComboboxValue } from "./combobox-value.svelte";
export { default as ComboboxValueIcon } from "./combobox-value-icon.svelte";
export type {
  ComboboxCreateState,
  ComboboxListData,
  ComboboxListItem,
  ComboboxStatusState,
  ComboboxValueState,
} from "./combobox-compound.svelte.js";
export { default as Command, type CommandOptionState, type CommandProps } from "./command.svelte";
export { default as CommandEmpty, type CommandEmptyProps } from "./command-empty.svelte";
export { default as CommandGroup, type CommandGroupProps } from "./command-group.svelte";
export { default as CommandGroupLabel, type CommandGroupLabelProps } from "./command-group-label.svelte";
export { default as CommandInput, type CommandInputProps } from "./command-input.svelte";
export { default as CommandItem, type CommandItemProps } from "./command-item.svelte";
export { default as CommandItemIcon, type CommandItemIconProps } from "./command-item-icon.svelte";
export { default as CommandItemText, type CommandItemTextProps } from "./command-item-text.svelte";
export { default as CommandList, type CommandListContent, type CommandListProps } from "./command-list.svelte";
export { default as CommandPage, type CommandPageProps } from "./command-page.svelte";
export { default as CommandSeparator, type CommandSeparatorProps } from "./command-separator.svelte";
export { default as CommandShortcut, type CommandShortcutProps } from "./command-shortcut.svelte";
export { default as CommandStatus, type CommandStatusProps } from "./command-status.svelte";
export type { CommandApi, CommandItemState, CommandListState } from "./command-scope.svelte.js";
export type { CommandData, CommandDataItem, CommandFilterMode } from "@bevelo/core";
export { default as ContextMenu, type ContextMenuProps } from "./context-menu.svelte";
export { default as DateInput, type DateInputApi, type DateInputProps } from "./date-input.svelte";
export { default as DateInputSegment, type DateInputSegmentProps } from "./date-input-segment.svelte";
export { default as DatePicker, type DatePickerProps } from "./date-picker.svelte";
export { default as Dialog, type DialogProps } from "./dialog.svelte";
export { default as Direction, type DirectionProps } from "./direction.svelte";
export { default as Drawer, type DrawerProps } from "./drawer.svelte";
export { default as EmptyState, type EmptyStateProps } from "./empty-state.svelte";
export { default as ErrorState, type ErrorStateProps } from "./error-state.svelte";
export { default as Field, type FieldProps, type FieldControl } from "./field.svelte";
export { default as FileInput, type FileInputRow, type FileInputProps } from "./file-input.svelte";
export { default as HoverCard, type HoverCardProps } from "./hover-card.svelte";
export { default as IconButton, type IconButtonProps } from "./icon-button.svelte";
export { default as Image, type ImageProps } from "./image.svelte";
export { default as ImageCropper, type ImageCropperProps } from "./image-cropper.svelte";
export { default as Input, type InputProps } from "./input.svelte";
export { default as InputGroup, type InputGroupProps } from "./input-group.svelte";
export { default as Item, type ItemProps } from "./item.svelte";
export { default as Kbd, type KbdProps } from "./kbd.svelte";
export { default as Label, type LabelProps } from "./label.svelte";
export { default as Listbox, type ListboxOptionState, type ListboxProps } from "./listbox.svelte";
export { default as Loader, type LoaderProps } from "./loader.svelte";
export {
  default as MentionMenu,
  type MentionMenuItemState,
  type MentionMenuProps,
} from "./mention-menu.svelte";
export { default as Menu, type MenuProps } from "./menu.svelte";
export { default as Menubar, type MenubarItemState, type MenubarProps } from "./menubar.svelte";
export { default as Meter, type MeterPartState, type MeterProps } from "./meter.svelte";
export { default as MeterLabel } from "./gauge-label.svelte";
export { default as MeterTrack } from "./gauge-track.svelte";
export { default as MeterIndicator } from "./gauge-indicator.svelte";
export { default as MeterValue } from "./gauge-value.svelte";
export { default as NativeSelect, type NativeSelectProps } from "./native-select.svelte";
export {
  default as NavigationMenu,
  type NavigationMenuItemState,
  type NavigationMenuProps,
} from "./navigation-menu.svelte";
export { default as NumberInput, type NumberInputProps } from "./number-input.svelte";
export {
  default as NumberInputScrubArea,
  type NumberInputScrubAreaProps,
} from "./number-input-scrub-area.svelte";
export { default as OtpInput, type OtpInputProps } from "./otp-input.svelte";
export {
  default as Pagination,
  type PaginationPageState,
  type PaginationProps,
} from "./pagination.svelte";
export { default as PasswordInput, type PasswordInputProps } from "./password-input.svelte";
export { Preferences, usePreference } from "./preferences.js";
export { default as Popover, type PopoverProps } from "./popover.svelte";
export { default as Progress, type ProgressPartState, type ProgressProps } from "./progress.svelte";
export { default as ProgressLabel } from "./gauge-label.svelte";
export { default as ProgressTrack } from "./gauge-track.svelte";
export { default as ProgressIndicator } from "./gauge-indicator.svelte";
export { default as ProgressValue } from "./gauge-value.svelte";
export { default as Radio, type RadioProps } from "./radio.svelte";
export { default as Rating, type RatingStarView, type RatingProps } from "./rating.svelte";
export {
  default as Resizable,
  type ResizablePanelState,
  type ResizableProps,
} from "./resizable.svelte";
export { default as ScrollArea, type ScrollAreaApi, type ScrollAreaProps } from "./scroll-area.svelte";
export {
  default as SegmentedControl,
  type SegmentedControlApi,
  type SegmentedControlItemState,
  type SegmentedControlProps,
} from "./segmented-control.svelte";
export {
  default as Select,
  type SelectApi,
  type SelectContainer,
  type SelectListState,
  type SelectOptionState,
  type SelectProps,
  type SelectValueState,
} from "./select.svelte";
export {
  useAsyncOptions,
  type AsyncOptionsAnswer,
  type AsyncOptionsContext,
  type AsyncOptionsOptions,
  type AsyncOptionsResult,
  type AsyncOptionsStatus,
} from "./async-options.svelte.js";
export { default as Separator, type SeparatorProps } from "./separator.svelte";
export { default as Sheet, type SheetProps } from "./sheet.svelte";
export { default as Sidebar, type SidebarProps } from "./sidebar.svelte";
export { default as Skeleton, type SkeletonProps } from "./skeleton.svelte";
export { default as Slider, type SliderProps } from "./slider.svelte";
export { default as Sortable, type SortableItemClassName, type SortableRowItem, type SortableRowRenderContext, type SortableRowState, type SortableProps } from "./sortable.svelte";
export {
  default as StrictSortableBoard,
  type StrictSortableBoardProps,
} from "./sortable-board-strict.svelte";
export {
  default as SortableEngine,
  type SortableEngineApi,
  type SortableEngineProps,
} from "./sortable-engine.svelte";
export { default as Spinner, type SpinnerProps } from "./spinner.svelte";
export { default as Steps, type StepsItemState, type StepsProps } from "./steps.svelte";
export { default as Switch, type SwitchProps } from "./switch.svelte";
export { default as Table, type TableCellState, type TableProps } from "./table.svelte";
export { default as Tabs, type TabsItemState, type TabsProps } from "./tabs.svelte";
export { default as Textarea, type TextareaProps } from "./textarea.svelte";
export { default as TimeInput, type TimeInputProps } from "./time-input.svelte";
export { default as Timeline, type TimelineController, type TimelineProps } from "./timeline.svelte";
export { default as Toast, type ToastItemControls, type ToastProps } from "./toast.svelte";
export { createToaster } from "./toaster.js";
export type { Toaster, ToasterItem, ToasterOptions, ToasterStatus, ToastInput } from "./toaster.js";
export {
  default as ToggleGroup,
  type ToggleGroupItemState,
  type ToggleGroupProps,
} from "./toggle-group.svelte";
export { default as Toggle, type ToggleProps } from "./toggle.svelte";
export { default as TokenInput, type TokenInputProps } from "./token-input.svelte";
export { default as TokenInputEditor } from "./token-input-editor.svelte";
export { default as TokenInputToken } from "./token-input-token.svelte";
export { default as TokenInputTokenRemove } from "./token-input-token-remove.svelte";
export type { TokenInputSegmentsRootProps } from "./token-input-segments-root.svelte";
export {
  segmentsFromText as fromText,
  segmentsLabel as toLabel,
  segmentsToText as toText,
} from "@bevelo/core";
export type {
  SegmentToken as Token,
  TokenSegmentCodec as TokenCodec,
  TokenSegmentsChangeDetails as TokenInputChangeDetails,
  TokenSegment as TokenInputSegment,
  TokenSegments as TokenInputValue,
} from "@bevelo/core";
export { default as Toolbar, type ToolbarApi, type ToolbarProps } from "./toolbar.svelte";
export { default as Tooltip, type TooltipProps } from "./tooltip.svelte";
export {
  createOverlayController,
  createOverlayController as createDialogController,
  createOverlayController as createDrawerController,
  createOverlayController as createPopoverController,
  createOverlayController as createTooltipController,
  overlayTrigger,
} from "./overlay.svelte.js";
export type { OverlayController, OverlaySnippetProps, OverlayTriggerOptions } from "./overlay.svelte.js";
export {
  default as TreeGrid,
  type TreeGridRowState,
  type TreeGridCellState,
  type TreeGridProps,
} from "./tree-grid.svelte";
export {
  default as Tree,
  type TreeActionDetails,
  type TreeApi,
  type TreeRowState,
  type TreeProps,
} from "./tree.svelte";
export { default as TriggerMenu, type TriggerMenuProps } from "./trigger-menu.svelte";
export { default as TriggerMenuContent, type TriggerMenuContentProps } from "./trigger-menu-content.svelte";
export { default as TriggerMenuEmpty, type TriggerMenuEmptyProps } from "./trigger-menu-empty.svelte";
export { default as TriggerMenuGroup, type TriggerMenuGroupProps } from "./trigger-menu-group.svelte";
export { default as TriggerMenuGroupLabel, type TriggerMenuGroupLabelProps } from "./trigger-menu-group-label.svelte";
export { default as TriggerMenuHint, type TriggerMenuHintProps } from "./trigger-menu-hint.svelte";
export { default as TriggerMenuInput, type TriggerMenuInputProps } from "./trigger-menu-input.svelte";
export { default as TriggerMenuItem, type TriggerMenuItemProps } from "./trigger-menu-item.svelte";
export { default as TriggerMenuItemIcon, type TriggerMenuItemIconProps } from "./trigger-menu-item-icon.svelte";
export { default as TriggerMenuList, type TriggerMenuListProps } from "./trigger-menu-list.svelte";
export { default as TriggerMenuSeparator, type TriggerMenuSeparatorProps } from "./trigger-menu-separator.svelte";
export { default as TriggerMenuStatus, type TriggerMenuStatusProps } from "./trigger-menu-status.svelte";
export type {
  TriggerMenuApi,
  TriggerMenuItemsState,
  TriggerMenuListState,
  TriggerMenuSelectDetails,
} from "./trigger-menu-inline.svelte.js";
export type { TextOffsetRange, TriggerEditorChange, TriggerSessionEditor } from "@bevelo/core/trigger-session";
export { textFieldAdapter } from "@bevelo/core";
export type {
  TriggerDefinition,
  TriggerItemsSource,
  TriggerMenuArgument,
  TriggerMenuDataItem,
} from "@bevelo/core";
export {
  default as VirtualList,
  type VirtualListApi,
  type VirtualListRowContent,
  type VirtualListProps,
} from "./virtual-list.svelte";
export {
  default as WaterfallChart,
  type WaterfallChartRowState,
  type WaterfallChartProps,
} from "./waterfall-chart.svelte";
export {
  default as Waterfall,
  visibleWaterfallRows,
  type WaterfallApi,
  type WaterfallItemState,
  type WaterfallProps,
} from "./waterfall.svelte";
export { default as WaterfallAxis, type WaterfallAxisProps } from "./waterfall-axis.svelte";
export { default as WaterfallBar, type WaterfallBarProps } from "./waterfall-bar.svelte";
export { default as WaterfallCell, type WaterfallCellProps } from "./waterfall-cell.svelte";
export { default as WaterfallColumnHeader, type WaterfallColumnHeaderProps } from "./waterfall-column-header.svelte";
export { default as WaterfallHeaderRow, type WaterfallHeaderRowProps } from "./waterfall-header-row.svelte";
export { default as WaterfallIndicator, type WaterfallIndicatorProps } from "./waterfall-indicator.svelte";
export { default as WaterfallMark, type WaterfallMarkProps } from "./waterfall-mark.svelte";
export { default as WaterfallRow, type WaterfallRowProps } from "./waterfall-row.svelte";
export { default as WaterfallRowHeader, type WaterfallRowHeaderProps } from "./waterfall-row-header.svelte";
export { default as WaterfallTick, type WaterfallTickProps } from "./waterfall-tick.svelte";
export type { WaterfallData, WaterfallDataItem, WaterfallTickData } from "@bevelo/core";

export {
  default as StrictVirtualList,
  type StrictVirtualListProps,
} from "./virtual-list-strict.svelte";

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
} from "./agent.js";
export type {
  AgentAction,
  AgentAllow,
  AgentChange,
  AgentComponentInfo,
  AgentContract,
  AgentGuardStep,
  AgentHistory,
  AgentHistoryEntry,
  AgentInstance,
  AgentNode,
  AgentQuery,
  AgentResult,
  AgentSnapshot,
  AgentStates,
  AgentToolSpec,
  AgentUndoReport,
  CreateAgentOptions,
  ObserveMeta,
  ObserveSource,
} from "./agent.js";

// Engine rune helpers: drag and drop, virtualization and presence. Each is also its own
// subpath (`./dnd`, `./virtual`, `./presence`), which keeps the other engines out of a bundle.
export { useDnd, useDragItem, useDragOverlay, useDragState, useDropZone } from "./dnd.svelte.js";
export type {
  Current,
  Dnd,
  DndOptions,
  DndPlugin,
  DndPlugins,
  DndZone,
  DragItemOptions,
  DragItemState,
  DragOverlayState,
  DragSource,
  DragState,
  DropPolicy,
  DropResult,
  DropZoneState,
  Operation,
  Placeholder,
  Placement,
  PreviewStrategy,
  SettleStrategy,
  ZoneSpec,
} from "./dnd.svelte.js";
export { useVirtualizer } from "./virtual.svelte.js";
export type { Range, ScrollToItemOptions, VirtualItem, VirtualizerOptions, VirtualizerState, VirtualSnapshot } from "./virtual.svelte.js";
export { usePresence, usePresenceGroup } from "./presence.svelte.js";
export type {
  PresenceGroupItem,
  PresenceGroupOptions,
  PresenceGroupView,
  PresenceMode,
  PresenceOptions,
  PresenceRunner,
  PresenceState,
  PresenceView,
} from "./presence.svelte.js";
export {
  CancelledError,
  InfiniteQueryObserver,
  MutationCache,
  MutationObserver,
  QueriesObserver,
  QueryCache,
  QueryClient,
  QueryObserver,
  TaskCancelledError,
  createInfiniteQuery,
  createMutation,
  createQueries,
  createQuery,
  createQueryClient,
  defaultShouldDehydrateMutation,
  defaultShouldDehydrateQuery,
  dehydrate,
  environmentManager,
  focusManager,
  getQueryClient,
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
  queryOptions,
  querySpec,
  replaceEqualDeep,
  serializeKey,
  setQueryClient,
  skipToken,
  streamedQuery,
  timeoutManager,
  useIsFetching,
  useIsMutating,
  useMutationState,
} from "./query.svelte.js";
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
  MutationStatus,
  PageData,
  PrefetchInfiniteQueryOptions,
  QueryCacheConfig,
  QueryClientConfig,
  QueryFilter,
  QueryFilters,
  QueryKey,
  QueryLike,
  QueryObserverOptions,
  QueryObserverResult,
  QueryRefetchOptions,
  QuerySnapshot,
  QuerySpec,
  QueryStatus,
  RefetchOptions,
  RefetchQueryFilters,
  ResetOptions,
  ResetQueryFilters,
  SetDataOptions,
  SvelteInfiniteQueryResult,
  SvelteMutationResult,
  SvelteQueryResult,
} from "./query.svelte.js";
