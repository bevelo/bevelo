// Every component, wrapped for React. The wrapper only places the instance's
// element and forwards props; behaviour lives in @bevelo/core.
//
// Each component also exports its props type (`ButtonProps`, ...), re-exported
// here so a host can name a props object without reaching for a subpath:
//
//   import type { ButtonProps } from "@bevelo/react";
//   const props: ButtonProps = { label: "Save", onClick };
//
// A props type is the component's schema plus the React event aliases its
// wrapper declares (`onClick` for `onPress`, ...), so a handler written for
// either name type-checks. Every type is also importable from the component's
// own subpath (`@bevelo/react/button`), which imports less than this barrel.

export { hasUnsupportedContent, toChildren } from "./children";
export { Icon } from "./icon";
export type { IconProps } from "./icon";
// The primitive layer: a host that wants to own the DOM builds its element from
// the component's own behaviour instead of letting the wrapper place it.
export {
  mergeProps,
  mergeRefs,
  renderElement,
  useIsClient,
  useIsomorphicLayoutEffect,
} from "./primitive";
export { createParts, usePart } from "./primitive-entry";
export { usePrimitive } from "./headless";
export type {
  MergedProps,
  PartElementProps,
  PartHostProps,
  PartProps,
  PrimitiveState,
  RenderProp,
} from "./primitive";
export type { PartOptions } from "./headless";
export { Stage, presentStyle, useReducedMotion, useStage, useTrack } from "./stage";
export type { StageEngineOptions, StageHandle, StageIntent, StageProps, StageTag } from "./stage";

export {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
  createAccordionController,
} from "./accordion";
export type {
  AccordionApi,
  AccordionItemProps,
  AccordionPartProps,
  AccordionProps,
} from "./accordion";
export {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogShortcut,
  AlertDialogTitle,
  AlertDialogTrigger,
  confirm,
  createConfirm,
} from "./alert-dialog";
export type {
  AlertDialogChangeDetails,
  AlertDialogContentState,
  AlertDialogProps,
  ConfirmFn,
  ConfirmOptions,
} from "./alert-dialog";
export {
  Autocomplete,
  AutocompleteClear,
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteGroup,
  AutocompleteGroupLabel,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteItemIcon,
  AutocompleteItemText,
  AutocompleteLabel,
  AutocompleteList,
  AutocompleteSeparator,
  AutocompleteStatus,
  AutocompleteTrigger,
} from "./autocomplete";
export type { AutocompleteFilterProp, AutocompleteProps } from "./autocomplete";
export { Avatar, AvatarFallback, AvatarImage } from "./avatar";
export type { AvatarPartProps, AvatarProps, ComposedAvatarProps } from "./avatar";
export { Button, InlineButton } from "./button";
export type { ButtonProps } from "./button";
export { ButtonGroup } from "./button-group";
export type { ButtonGroupProps } from "./button-group";
export {
  Calendar,
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarMonthSelect,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
  CalendarYearSelect,
  toCivilDate,
} from "./calendar";
export type {
  CalendarChangeDetails,
  CalendarControllerApi,
  CalendarMode,
  CalendarProps,
  CalendarValue,
  CalendarValueInput,
  DateMatcher,
} from "./calendar";
export {
  Carousel,
  CarouselContent,
  CarouselIndicator,
  CarouselIndicatorGroup,
  CarouselItem,
  CarouselPlayToggle,
  createCarouselController,
} from "./carousel";
export type { CarouselApi, CarouselProps } from "./carousel";
export { Checkbox } from "./checkbox";
export type { CheckboxProps } from "./checkbox";
// The core component is `checkboxGroup`; the React name is the one a host writes.
export { CheckboxGroup } from "./checkbox-group";
export type { CheckboxGroupProps } from "./checkbox-group";
export {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
  createCollapsibleController,
} from "./collapsible";
export type { CollapsibleApi, CollapsibleProps } from "./collapsible";
export {
  ColorPicker,
  ColorPickerAlphaThumb,
  ColorPickerArea,
  ColorPickerAreaCanvas,
  ColorPickerAreaThumb,
  ColorPickerChannelInput,
  ColorPickerEyeDropper,
  ColorPickerInput,
  ColorPickerSlider,
  ColorPickerSliderThumb,
  ColorPickerSwatch,
  ColorPickerSwatches,
  ColorPickerSwatchItem,
} from "./color-picker";
export type {
  ColorPickerApi,
  ColorPickerChannelInputProps,
  ColorPickerPartProps,
  ColorPickerProps,
  ColorPickerSliderProps,
  ColorPickerSwatchItemProps,
  ComposedColorPickerProps,
} from "./color-picker";
export {
  Combobox,
  ComboboxChip,
  ComboboxChipRemove,
  ComboboxChips,
  ComboboxChipsOverflow,
  ComboboxClear,
  ComboboxContent,
  ComboboxCreate,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIcon,
  ComboboxItemIndicator,
  ComboboxItemText,
  ComboboxLabel,
  ComboboxList,
  ComboboxSelectAll,
  ComboboxSeparator,
  ComboboxStatus,
  ComboboxTrigger,
  ComboboxValue,
  ComboboxValueIcon,
} from "./combobox";
export type {
  ComboboxFilterProp,
  ComboboxProps,
  ComboboxValueChangeHandler,
} from "./combobox";
export {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandItemIcon,
  CommandItemText,
  CommandList,
  CommandPage,
  CommandSeparator,
  CommandShortcut,
  CommandStatus,
} from "./command";
export type {
  CommandApi,
  CommandData,
  CommandDataItem,
  CommandFilterProp,
  CommandProps,
} from "./command";
export { DateInput, DateInputSegment } from "./date-input";
export type {
  DateGranularity,
  DateInputProps,
  DateSegmentData,
  DateUnavailable,
} from "./date-input";
export {
  DatePicker,
  DatePickerClear,
  DatePickerContent,
  DatePickerHint,
  DatePickerInput,
  DatePickerPreset,
  DatePickerTrigger,
} from "./date-picker";
export type { DatePickerProps, DatePickerValue, DatePickerValueInput } from "./date-picker";
// The compound dialog is the React API (`Dialog` plus its parts); the data-driven
// wrapper keeps its behaviour under `DialogData`, exactly like `MenuData`. The
// two props types are exported under names that cannot collide.
export { Dialog as DialogData } from "./dialog";
export type { DialogProps as DialogDataProps } from "./dialog";
export {
  createDialogController,
  Dialog,
  DialogActions,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogShortcut,
  DialogTitle,
  DialogTrigger,
} from "./compound/dialog";
export type {
  DialogActionsProps,
  DialogBackdropProps,
  DialogCloseProps,
  DialogContentProps,
  DialogController,
  DialogDescriptionProps,
  DialogProps,
  DialogShortcutProps,
  DialogTitleProps,
  DialogTriggerProps,
} from "./compound/dialog";
export {
  createDrawerController,
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHandle,
  DrawerOutlet,
  DrawerTitle,
  DrawerTrigger,
  SheetDrawer,
} from "./drawer";
export type { DrawerController, DrawerProps, DrawerSide, SheetDrawerProps } from "./drawer";
// The sheet family: a bottom/side sheet that rests on detents, rubber-bands past
// them and hands a pull to its scroll body. `Sheet` is the general component and
// `SheetDrawer` its one-side, one-place configuration (see ./drawer).
export { Sheet } from "./sheet";
export type { SheetDismissReason, SheetProps } from "./sheet";
export {
  Field,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "./field";
export type { ComposedFieldProps, FieldPartProps, FieldProps } from "./field";
export {
  FileInput,
  FileInputDropzone,
  FileInputItem,
  FileInputItemRemove,
  FileInputList,
  FileInputTrigger,
  formatFileSize,
} from "./file-input";
export type { FileInputProps } from "./file-input";
export {
  HoverCard,
  HoverCardArrow,
  HoverCardContent,
  HoverCardTrigger,
} from "./hover-card";
export type { HoverCardProps } from "./hover-card";
export {
  ImageCropper,
  ImageCropperFlip,
  ImageCropperGrid,
  ImageCropperHandle,
  ImageCropperImage,
  ImageCropperRotate,
  ImageCropperSelection,
  ImageCropperViewport,
  ImageCropperZoom,
} from "./image-cropper";
export type { ImageCrop, ImageCropperProps } from "./image-cropper";
export { Input, InputClear } from "./input";
export type { InputProps } from "./input";
export { Label } from "./label";
export type { LabelProps } from "./label";
export {
  Listbox,
  ListboxGroup,
  ListboxGroupLabel,
  ListboxItem,
  ListboxItemIcon,
  ListboxItemIndicator,
  ListboxSeparator,
} from "./listbox";
export type { ListboxProps, ListData } from "./listbox";
// The compound menu is the React API (`Menu` plus its parts); the data-driven
// wrapper keeps its behaviour under `MenuData`. The two props types are
// exported under names that cannot collide.
export { Menu as MenuData } from "./menu";
export type { MenuProps as MenuDataProps } from "./menu";
export { MentionMenu } from "./mention-menu";
export type { MentionMenuProps } from "./mention-menu";
export {
  createMenuController,
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuContextTrigger,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemGroup,
  MenuItemIcon,
  MenuItemIndicator,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from "./compound/menu";
export type {
  MenuCheckboxItemProps,
  MenuContentProps,
  MenuContextTriggerProps,
  MenuController,
  MenuGroupLabelProps,
  MenuGroupProps,
  MenuItemProps,
  MenuItemSlotProps,
  MenuProps,
  MenuRadioGroupProps,
  MenuRadioItemProps,
  MenuSeparatorProps,
  MenuSubContentProps,
  MenuSubProps,
  MenuSubTriggerProps,
  MenuTriggerProps,
} from "./compound/menu";
export { Menubar } from "./menubar";
export type { MenubarProps } from "./menubar";
export { Meter, MeterIndicator, MeterLabel, MeterTrack, MeterValue } from "./meter";
export type { MeterFormatOptions, MeterPartState, MeterProps } from "./meter";
export {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuLinkIcon,
  NavigationMenuList,
  NavigationMenuTrigger,
  NavigationMenuViewport,
} from "./navigation-menu";
export type { NavigationMenuProps } from "./navigation-menu";
export {
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
  NumberInputScrubArea,
  NumberInputScrubAreaCursor,
} from "./number-input";
export type { NumberInputApi, NumberInputProps } from "./number-input";
export {
  OTPInput,
  OTPInputGroup,
  OTPInputSeparator,
  OTPInputSlot,
  OtpInput,
} from "./otp-input";
export type { OTPInputProps, OtpInputProps, OtpSlotState } from "./otp-input";
export {
  Pagination,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious,
  paginationRange,
} from "./pagination";
export type { PaginationLinkState, PaginationProps, PaginationStepState } from "./pagination";
export {
  PasswordInput,
  PasswordInputControl,
  PasswordInputToggle,
} from "./password-input";
export type { PasswordInputProps } from "./password-input";
// The compound popover is the React API (`Popover` plus its parts); the
// data-driven wrapper keeps its behaviour under `PopoverData`.
export { Popover as PopoverData } from "./popover";
export type { PopoverProps as PopoverDataProps } from "./popover";
export {
  createPopoverController,
  Popover,
  PopoverArrow,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverShortcut,
  PopoverTitle,
  PopoverTrigger,
} from "./compound/popover";
export type {
  PopoverArrowProps,
  PopoverCloseProps,
  PopoverContentProps,
  PopoverController,
  PopoverDescriptionProps,
  PopoverProps,
  PopoverTitleProps,
  PopoverTriggerProps,
} from "./compound/popover";
export { Progress, ProgressIndicator, ProgressLabel, ProgressTrack, ProgressValue } from "./progress";
export type { ProgressPartState, ProgressProps } from "./progress";
export {
  createRadioGroupController,
  Radio,
  RadioGroup,
  RadioIndicator,
} from "./radio";
export type {
  RadioProps,
  RadioGroupApi,
  RadioGroupProps,
} from "./radio";
export { createRatingController, Rating, RatingItem } from "./rating";
export type { RatingApi, RatingProps } from "./rating";
export {
  createResizableController,
  Resizable,
  ResizableHandle,
  ResizablePanel,
  resizableStorageKey,
} from "./resizable";
export type { ResizableController, ResizableProps, ResizableStorage } from "./resizable";
export {
  ScrollArea,
  ScrollAreaContent,
  ScrollAreaScrollbar,
  ScrollAreaThumb,
  ScrollAreaViewport,
} from "./scroll-area";
export type { ScrollAreaApi, ScrollAreaProps, ScrollAreaType } from "./scroll-area";
export {
  createSegmentedControlController,
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "./segmented-control";
export type { SegmentedControlApi, SegmentedControlProps } from "./segmented-control";
export {
  Select,
  SelectArrow,
  SelectContent,
  SelectEmpty,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectItemIcon,
  SelectItemIndicator,
  SelectItemText,
  SelectLabel,
  SelectList,
  SelectSelectAll,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
  SelectValueIcon,
} from "./select";
export type { SelectProps } from "./select";
export { Separator } from "./separator";
export type { SeparatorProps } from "./separator";
export {
  createSliderController,
  Slider,
  SliderControl,
  SliderFill,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
  SliderValue,
} from "./slider";
export type { ComposedSliderProps, SliderApi, SliderPartProps, SliderProps, SliderValueHandler } from "./slider";
export { Sortable } from "./sortable";
export type { SortableProps } from "./sortable";
export { SortableEngine } from "./sortable-engine";
export type { SortableEngineApi, SortableEngineOrientation, SortableEngineProps } from "./sortable-engine";
export {
  SortableStrictAnnouncer,
  SortableStrictHandle,
  SortableStrictInstructions,
  SortableStrictItem,
  SortableStrictRoot,
  useStrictSortableHandle,} from "./sortable-strict";

export {
  SortableBoardStrictAnnouncer,
  SortableBoardStrictContainer,
  SortableBoardStrictEmpty,
  SortableBoardStrictHandle,
  SortableBoardStrictInstructions,
  SortableBoardStrictItem,
  SortableBoardStrictRoot,
} from "./sortable-board-strict";
export type {
  SortableBoardStrictAnnouncerProps,
  SortableBoardStrictContainerProps,
  SortableBoardStrictEmptyProps,
  SortableBoardStrictHandleProps,
  SortableBoardStrictInstructionsProps,
  SortableBoardStrictItemProps,
  SortableBoardStrictRootProps,
} from "./sortable-board-strict";
export type {
  SortableStrictAnnouncerProps,
  SortableStrictHandleProps,
  SortableStrictInstructionsProps,
  SortableStrictItemProps,
  SortableStrictRootProps,
} from "./sortable-strict";
export { createSwitchController, Switch } from "./switch";
export type { SwitchApi, SwitchProps } from "./switch";
export { Table } from "./table";
export type { TableProps } from "./table";
export {
  createTabsController,
  Tabs,
  TabsIndicator,
  TabsList,
  TabsPanel,
  TabsTab,
  TabsTabIcon,
  TabsTrigger,
} from "./tabs";
export type { ComposedTabsProps, TabsApi, TabsNamedPartProps, TabsPartProps, TabsProps } from "./tabs";
export { Textarea } from "./textarea";
export type { TextareaProps } from "./textarea";
export { TimeInput } from "./time-input";
export type { TimeInputProps, TimeValueInput } from "./time-input";
export {
  createTimelineController,
  Timeline,
  TimelineConnector,
  TimelineDescription,
  TimelineItem,
  TimelineMarker,
  TimelineStatus,
  TimelineTime,
  TimelineTitle,
} from "./timeline";
export type { TimelineController, TimelineProps } from "./timeline";
export {
  createToaster,
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastRegion,
  ToastTitle,
} from "./toast";
export type {
  Toaster,
  ToasterItemState,
  ToasterOptions,
  ToastInput,
  ToastProps,
  ToastRegionProps,
} from "./toast";
export { Toggle } from "./toggle";
export type { ToggleProps } from "./toggle";
export { ToggleGroup } from "./toggle-group";
export type { ToggleGroupProps } from "./toggle-group";
export {
  createTokenInputController,
  fromText,
  TokenInput,
  TokenInputEditor,
  TokenInputToken,
  TokenInputTokenRemove,
  toLabel,
  toText,
} from "./token-input";
export type {
  Token,
  TokenCodec,
  TokenDeletion,
  TokenInputApi,
  TokenInputProps,
  TokenInputSegment,
  TokenInputValue,
} from "./token-input";
export { Toolbar } from "./toolbar";
export type { ToolbarApi, ToolbarProps } from "./toolbar";
// The compound tooltip is the React API (`Tooltip` plus its parts); the
// data-driven wrapper keeps its behaviour under `TooltipData`.
export { Tooltip as TooltipData } from "./tooltip";
export type { TooltipProps as TooltipDataProps } from "./tooltip";
export {
  createTooltipController,
  Tooltip,
  TooltipArrow,
  TooltipContent,
  TooltipShortcut,
  TooltipTrigger,
} from "./compound/tooltip";
export type {
  TooltipArrowProps,
  TooltipContentProps,
  TooltipController,
  TooltipProps,
  TooltipShortcutProps,
  TooltipTriggerProps,
} from "./compound/tooltip";
export {
  createTreeController,
  Tree,
  TreeGroup,
  treeFromPaths,
  TreeItem,
  TreeItemCheckbox,
  TreeItemIndicator,
  TreeItemLabel,
  visibleTreeRows,
} from "./tree";
export type { TreeApi, TreeIndicatorState, TreeItemData, TreeProps, VisibleTreeNode } from "./tree";
export { TreeGrid } from "./tree-grid";
export type { TreeGridProps } from "./tree-grid";
export {
  textFieldAdapter,
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuEmpty,
  TriggerMenuGroup,
  TriggerMenuGroupLabel,
  TriggerMenuHint,
  TriggerMenuInput,
  TriggerMenuItem,
  TriggerMenuItemIcon,
  TriggerMenuList,
  TriggerMenuSeparator,
  TriggerMenuStatus,
} from "./trigger-menu";
export type {
  TextEditorAdapter,
  TriggerDefinition,
  TriggerItemsSource,
  TriggerMenuArgument,
  TriggerMenuDataItem,
  TriggerMenuProps,
  TriggerMenuSelectHandler,
} from "./trigger-menu";
export { VirtualList } from "./virtual-list";
export { useVirtualizer, useWindowVirtualizer } from "./virtual";
export { useInputHistory } from "./use-input-history";
export type { InputHistoryHandle, UseInputHistoryOptions } from "./use-input-history";
export type { VirtualListApi, VirtualListProps } from "./virtual-list";
export type { ReactVirtualizer, UseVirtualizerOptions, VirtualItem } from "./virtual";
export {
  createWaterfallController,
  visibleWaterfallRows,
  Waterfall,
  WaterfallAxis,
  WaterfallBar,
  WaterfallCell,
  WaterfallColumnHeader,
  WaterfallHeaderRow,
  WaterfallIndicator,
  WaterfallMark,
  WaterfallRow,
  WaterfallRowHeader,
  WaterfallTick,
} from "./waterfall";
export type {
  WaterfallApi,
  WaterfallData,
  WaterfallDataItem,
  WaterfallProps,
  WaterfallTickData,
} from "./waterfall";
export { WaterfallChart } from "./waterfall-chart";
export type { WaterfallChartProps } from "./waterfall-chart";

// The structural primitives: one wrapper each, in the shape every other wrapper
// has. A component whose core description declares a content slot portals React
// children into it; one whose content is a data prop keeps the data prop. The
// core components are @experimental, so these wrappers are too.
export { Alert } from "./alert";
export { AspectRatio, AspectRatioFrame, AspectRatioRoot } from "./aspect-ratio";
export { Badge, InlineBadge } from "./badge";
export { Breadcrumb } from "./breadcrumb";
export { Card } from "./card";
export { ContextMenu } from "./context-menu";
export { Direction } from "./direction";
export { EmptyState } from "./empty-state";
export { ErrorState } from "./error-state";
export { IconButton } from "./icon-button";
export { Image } from "./image";
export { InputGroup } from "./input-group";
export { Item } from "./item";
export { Kbd } from "./kbd";
export { Loader } from "./loader";
export { NativeSelect } from "./native-select";
export { Sidebar } from "./sidebar";
export { Skeleton } from "./skeleton";
export { Spinner } from "./spinner";
export { Steps } from "./steps";
export type { AlertProps } from "./alert";
export type { AspectRatioProps, AspectRatioRootProps } from "./aspect-ratio";
export type { BadgeProps, InlineBadgeProps } from "./badge";
export type { BreadcrumbProps } from "./breadcrumb";
export type { CardProps } from "./card";
export type { ContextMenuProps } from "./context-menu";
export type { DirectionProps } from "./direction";
export type { EmptyStateProps } from "./empty-state";
export type { ErrorStateProps } from "./error-state";
export type { IconButtonProps } from "./icon-button";
export type { ImageProps } from "./image";
export type { InputGroupProps } from "./input-group";
export type { ItemProps } from "./item";
export type { KbdProps } from "./kbd";
export type { LoaderProps } from "./loader";
export type { NativeSelectProps } from "./native-select";
export type { SidebarProps } from "./sidebar";
export type { SkeletonProps } from "./skeleton";
export type { SpinnerProps } from "./spinner";
export type { StepsProps } from "./steps";

// React parity subpaths: the reference kit's helper modules, re-exported from the
// root. scripts/check-public-exports.mjs requires every name a subpath exports to
// be reachable here too, so this block is the subpaths' root half, not a second
// surface. The overlay components and their props types are already above: the
// ./overlays subpath re-exports the same bindings, so only the positioning
// primitives it adds are listed here.
export {
  COLOR_FORMATS,
  contrastRatio,
  formatColor,
  hexToRgb,
  hsvToRgb,
  mix,
  parseColor,
  relativeLuminance,
  rgbToHex,
  rgbToHsv,
} from "./color";
export type { ColorFormat, Hsv, Rgba } from "./color";

export {
  clampNumber,
  decimalsOf,
  formatNumber,
  parseNumber,
  percentOf,
  roundNumber,
  stepNumber,
} from "./number";
export type { FormatNumberOptions, ParseNumberOptions } from "./number";

export {
  aspectRatio,
  clampOffset,
  clampZoom,
  computeCrop,
  cropImage,
  dataUrlBytes,
  fitContain,
  maxOffset,
  scaleBy,
} from "./image";
export type { CropRect, Offset, Size } from "./image";

export {
  dateOrder,
  formatDate,
  formatDateInput,
  formatISODate,
  formatISODateTime,
  formatRange,
  formatRelative,
  parseDate,
  parseDateInput,
} from "./date";
export type {
  DateField,
  DateFormatStyle,
  DateOrder,
  FormatDateOptions,
  FormatLocaleOptions,
  ParseDateOptions,
} from "./date";

export { createGestureRecognizer, recognize } from "./gesture";
export type {
  GestureEvent,
  GestureKind,
  GestureOptions,
  GestureRecognizer,
  GestureResult,
  SwipeDirection,
} from "./gesture";

export {
  computePosition,
  createOverlays,
  DEFAULT_OFFSET,
  DEFAULT_PADDING,
  OverlayHost,
  PLACEMENTS,
  positionElement,
  sharedOverlays,
} from "./overlays";
export type {
  Alignment,
  ComputedPosition,
  ComputePositionInput,
  OverlayEntry,
  OverlayHostProps,
  Overlays,
  Placement,
  PositionBinding,
  PositionElementOptions,
  Rect,
  Side,
} from "./overlays";

export {
  createAttributePreference,
  createPreference,
  createPreferences,
  memoryStorage,
  preferencesScript,
  Preferences,
  usePreference,
} from "./preferences";
export type {
  AttributePreference,
  AttributePreferenceLike,
  AttributePreferenceOptions,
  AttributePreferenceScript,
  Preference,
  PreferencesOptions,
  PreferencesProps,
} from "./preferences";

export {
  createShortcuts,
  formatShortcut,
  matchesShortcut,
  registerShortcut,
  useShortcut,
  useShortcutHint,
} from "./shortcuts";
export type {
  FormatShortcutOptions,
  ShortcutHandler,
  ShortcutInfo,
  ShortcutOptions,
  Shortcuts,
  ShortcutsOptions,
  ShortcutPlatform,
  UseShortcutOptions,
} from "./shortcuts";

export {
  defaultAutocompleteFilter,
  defaultCommandFilter,
  defaultOptionFilter,
  filterCommandGroups,
  filterOptions,
  filterSuggestions,
} from "./text-match";
export type { AutocompleteFilter, CommandFilter, CommandMatch } from "./text-match";

export {
  act,
  agentTools,
  createAgent,
  query,
  registerAgentComponent,
  registerAgentTools,
  registerTools,
  resetAgentRefs,
  snapshot,
  unregisterAgentComponent,
} from "./agent";
export type {
  AgentAction,
  AgentAllow,
  AgentChange,
  AgentComponent,
  AgentComponentInfo,
  AgentGuardStep,
  AgentInstance,
  AgentNode,
  AgentQuery,
  AgentResult,
  AgentSnapshot,
  AgentStates,
  AgentStep,
  AgentToolSpec,
  CreateAgentOptions,
} from "./agent";

export { elementOf, measureRects, observe, observeRects } from "./observe";
export type { MeasuredSource, ObservedChange, ObserveMeta } from "./observe";

export {
  enabledValues,
  firstEnabled,
  indexOptions,
  lastEnabled,
  moveEnabled,
  resolveActive,
  useAsyncOptions,
} from "./async-options";
export type {
  AsyncOptionsContext,
  AsyncOptionsOptions,
  AsyncOptionsState,
  AsyncOptionsStatus,
  IndexedOption,
  ListboxOption,
  ValueChange,
} from "./async-options";

export { createHistory, describeEntry, stageChanges } from "./history";
export type { HistoryEntry, HistoryOptions } from "./history";


// The compatibility bridge: framer-motion and dnd-kit shaped props over this engine.
// A bridge with documented holes is the honest shape (see GAPS in the module); what it
// must never be is a second implementation, so every name below is a Stage, a controller
// or a facade over them.
export {
  AnimatePresence,
  DndContext,
  DragOverlay,
  LayoutGroup,
  LazyMotion,
  SortableContext,
  addLayoutCorrector,
  motion,
  useDraggable,
  useDragControls,
  useDroppable,
  useInstantTransition,
  useInView,
  useMotionTemplate,
  MotionConfig,
  useAnimate,
  useAnimation,
  useCycle,
  useIsPresent,
  useMotionValue,
  useMotionValueEvent,
  usePresence,
  useScroll,
  useSortable,
  useSpring,
  useTransform,
  useVelocity,
  useViewportScroll,
  Reorder,
  clamp,
  createFacade,
  distance2D,
  scroll,
  m,
  progress,
  velocityPerSecond,
  wrap,
} from "./compat";
export type {
  AnimatePresenceProps,
  AnimationControls,
  CollisionName,
  DndAutoScrollOptions,
  DndContextProps,
  DndDragEvent,
  DndTransform,
  DragOverlayProps,
  DraggableState,
  LayoutCorrector,
  DroppableState,
  MotionComponent,
  MotionProps,
  MotionResolvedTarget,
  MotionSharedProps,
  MotionStyle,
  MotionTarget,
  MotionTransition,
  MotionTransitionProp,
  MotionVariantTarget,
  AnimatePlayback,
  DragControlsHandle,
  MotionConfigValue,
  ScopedAnimate,
  ScrollFacade,
  MotionValueFacade,
  MotionVariants,
  ReorderProps,
  SortableContextProps,
  SortableState,
  UseDraggableOptions,
  UseDroppableOptions,
} from "./compat";

// The rest of the "./compat" surface: the motion-utils layer (paths, springs,
// feature bundles, viewBox mapping), the pinch facade's types, the imperative
// animate scope and its helpers, and the two names the bridge exposes under an
// alias (addScaleCorrector for addLayoutCorrector) or a deprecated spelling
// (useDeprecatedAnimatedState). "./compat" is a published subpath, so every name
// it exports is reachable from the root too.
export {
  addScaleCorrector,
  arc,
  spring,
  frame,
  frameData,
  domAnimation,
  domMax,
  pinchFeatures,
  transformViewBoxPoint,
  useDeprecatedAnimatedState,
  animate,
  stagger,
  motionCreate,
  useElementScroll,
} from "./compat";
export type {
  CSSProperties,
  Transition,
  Box,
  PinchInfo,
  PinchLimits,
  PinchOptions,
  MotionChild,
} from "./compat";

// The dnd-kit parity surface: the symbols a host imports that the bridge now answers.
export {
  closestCenter,
  closestCorners,
  defaultAnimateLayoutChanges,
  horizontalListSortingStrategy,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  PointerSensor,
  rectIntersection,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  TouchSensor,
  useDndMonitor,
  useSensor,
  useSensors,
  verticalListSortingStrategy,
} from "./compat";
export type {
  AnimateLayoutChanges,
  AnimateLayoutChangesArgs,
  ClientRect,
  Collision,
  CollisionInput,
  DndActivationResolver,
  DndDisabled,
  DndMonitorEvent,
  DndMonitorEventType,
  DndMonitorHandlers,
  DraggableAttributes,
  DraggableSyntheticListeners,
  DragCancelEvent,
  DragEndEvent,
  DragMoveEvent,
  DragOverEvent,
  DragStartEvent,
  DropAnimation,
  DropAnimationContext,
  DropAnimationFunction,
  DropAnimationOptions,
  KeyboardCoordinateMark,
  KeyboardSensorToken,
  MouseSensorToken,
  Over,
  PointerSensorToken,
  SensorBag,
  SensorDescriptor,
  SensorOptions,
  SortingStrategyToken,
  Strategy,
  TouchSensorToken,
  UniqueIdentifier,
} from "./compat";
// Composition surfaces: a root plus one component per part, generated from the
// components own data-part attributes by scripts/generate-parts.mjs.
export { AccordionRoot, AccordionSurface } from "./accordion-parts";
export type { AccordionRootProps } from "./accordion-parts";
export { AlertDialogRoot, AlertDialogActions, AlertDialogCancel, AlertDialogConfirm } from "./alert-dialog-parts";
export type { AlertDialogRootProps } from "./alert-dialog-parts";
export { AlertRoot, AlertClose, AlertTitle, AlertDescription, AlertIcon } from "./alert-parts";
export type { AlertRootProps } from "./alert-parts";
export { AutocompleteRoot, AutocompleteLoading, AutocompleteOption, AutocompleteIcon, AutocompletePopup } from "./autocomplete-parts";
export type { AutocompleteRootProps } from "./autocomplete-parts";
export { BreadcrumbRoot, BreadcrumbEllipsis, BreadcrumbLink, BreadcrumbItem, BreadcrumbSeparator } from "./breadcrumb-parts";
export type { BreadcrumbRootProps } from "./breadcrumb-parts";
export { CalendarRoot, CalendarMonth, CalendarYear } from "./calendar-parts";
export type { CalendarRootProps } from "./calendar-parts";
export { CardRoot, CardAction, CardTitle, CardDescription, CardFooter, CardContent } from "./card-parts";
export type { CardRootProps } from "./card-parts";
export { CarouselRoot, CarouselSlide, CarouselTile, CarouselDot, CarouselRegion, CarouselViewport, CarouselTrack, CarouselPrevious, CarouselNext, CarouselAutoplay, CarouselDots, CarouselProgress } from "./carousel-parts";
export type { CarouselRootProps } from "./carousel-parts";
export { CheckboxGroupRoot, CheckboxGroupIndicator, CheckboxGroupCheckbox, CheckboxGroupGroup } from "./checkbox-group-parts";
export type { CheckboxGroupRootProps } from "./checkbox-group-parts";
export { CheckboxRoot } from "./checkbox-parts";
export { CheckboxIndicator } from "./checkbox";
export type { CheckboxRootProps } from "./checkbox-parts";
export { CollapsibleRoot, CollapsibleSurface } from "./collapsible-parts";
export type { CollapsibleRootProps } from "./collapsible-parts";
export { ComboboxRoot, ComboboxIcon, ComboboxIndicator } from "./combobox-parts";
export type { ComboboxRootProps } from "./combobox-parts";
export { CommandRoot, CommandOption, CommandOptionLabel, CommandOptionShortcut, CommandPanel } from "./command-parts";
export type { CommandRootProps } from "./command-parts";
export { ContextMenuRoot, ContextMenuAnchor } from "./context-menu-parts";
export type { ContextMenuRootProps } from "./context-menu-parts";
export { DateInputRoot, DateInputInput } from "./date-input-parts";
export type { DateInputRootProps } from "./date-input-parts";
export { DatePickerHeading, DatePickerRoot } from "./date-picker-parts";
export type { DatePickerRootProps } from "./date-picker-parts";
export { DialogRoot } from "./dialog-parts";
export type { DialogRootProps } from "./dialog-parts";
export { DirectionRoot, DirectionSurface } from "./direction-parts";
export type { DirectionRootProps } from "./direction-parts";
export { DrawerRoot } from "./drawer-parts";
export type { DrawerRootProps } from "./drawer-parts";
export { EmptyStateRoot, EmptyStateIcon, EmptyStateTitle, EmptyStateDescription, EmptyStateAction, EmptyStateEmpty } from "./empty-state-parts";
export type { EmptyStateRootProps } from "./empty-state-parts";
export { ErrorStateRoot, ErrorStateRetry, ErrorStateError } from "./error-state-parts";
export type { ErrorStateRootProps } from "./error-state-parts";
export { FileInputRoot, FileInputInputInput, FileInputInputTrigger, FileInputInputDropzone, FileInputInputList, FileInputInputItem, FileInputInputItemRemove, FileInputInput } from "./file-input-parts";
export type { FileInputRootProps } from "./file-input-parts";
export { ImageCropperRoot, ImageCropperPreview } from "./image-cropper-parts";
export type { ImageCropperRootProps } from "./image-cropper-parts";
export { ImageRoot, ImageSurface, ImageFallback, ImageFrame } from "./image-parts";
export type { ImageRootProps } from "./image-parts";
export { InputGroupRoot, InputGroupAddonStart, InputGroupControl, InputGroupAddonEnd, InputGroupButton } from "./input-group-parts";
export type { InputGroupRootProps } from "./input-group-parts";
export { InputRoot, InputInputWrapper } from "./input-parts";
export type { InputRootProps } from "./input-parts";
export { ItemRoot, ItemLeading, ItemContent, ItemTitle, ItemDescription, ItemTrailing, ItemMeta } from "./item-parts";
export type { ItemRootProps } from "./item-parts";
export { KbdRoot, KbdKey } from "./kbd-parts";
export type { KbdRootProps } from "./kbd-parts";
export { ListboxRoot, ListboxIndicator, ListboxIcon } from "./listbox-parts";
export type { ListboxRootProps } from "./listbox-parts";
export { LoaderRoot, LoaderStatus, LoaderLabel } from "./loader-parts";
export type { LoaderRootProps } from "./loader-parts";
export { MentionMenuRoot, MentionMenuItem, MentionMenuIcon, MentionMenuLabel, MentionMenuHint, MentionMenuSeparator, MentionMenuGroup, MentionMenuGroupLabel, MentionMenuEmpty, MentionMenuStatus, MentionMenuPanel, MentionMenuList, MentionMenuInput } from "./mention-menu-parts";
export type { MentionMenuRootProps } from "./mention-menu-parts";
export { MenuRoot, MenuIndicator, MenuIcon, MenuArrow, MenuLabel } from "./menu-parts";
export type { MenuRootProps } from "./menu-parts";
export { MenubarRoot, MenubarMenuTrigger, MenubarSurface } from "./menubar-parts";
export type { MenubarRootProps } from "./menubar-parts";
export { MeterRoot, MeterBar } from "./meter-parts";
export type { MeterRootProps } from "./meter-parts";
export { NativeSelectRoot, NativeSelectIcon } from "./native-select-parts";
export type { NativeSelectRootProps } from "./native-select-parts";
export { NavigationMenuRoot, NavigationMenuIndicator } from "./navigation-menu-parts";
export type { NavigationMenuRootProps } from "./navigation-menu-parts";
export { NumberInputRoot, NumberInputInput } from "./number-input-parts";
export type { NumberInputRootProps } from "./number-input-parts";
export { OtpInputRoot, OtpInputSeparator, OtpInputGroup } from "./otp-input-parts";
export type { OtpInputRootProps } from "./otp-input-parts";
export { PaginationRoot, PaginationFirst, PaginationLast } from "./pagination-parts";
export type { PaginationRootProps } from "./pagination-parts";
export { PasswordInputRoot, PasswordInputCapsLock, PasswordInputStrength } from "./password-input-parts";
export type { PasswordInputRootProps } from "./password-input-parts";
export { ProgressRoot, ProgressBar } from "./progress-parts";
export type { ProgressRootProps } from "./progress-parts";
export { RadioRoot, RadioSurface, RadioLabel, RadioGroupPart } from "./radio-parts";
export type { RadioRootProps } from "./radio-parts";
export { RatingRoot, RatingStar, RatingSurface } from "./rating-parts";
export type { RatingRootProps } from "./rating-parts";
export { ResizableRoot, ResizableSurface } from "./resizable-parts";
export type { ResizableRootProps } from "./resizable-parts";
export { ScrollAreaRoot, ScrollAreaCorner } from "./scroll-area-parts";
export type { ScrollAreaRootProps } from "./scroll-area-parts";
export { SegmentedControlRoot, SegmentedControlControlItem, SegmentedControlControl } from "./segmented-control-parts";
export type { SegmentedControlRootProps } from "./segmented-control-parts";
export { SelectRoot, SelectOption, SelectIcon, SelectIndicator, SelectAll, SelectInput, SelectStatus, SelectListbox, SelectButton, SelectClear } from "./select-parts";
export type { SelectRootProps } from "./select-parts";
export { SeparatorRoot, SeparatorSurface } from "./separator-parts";
export type { SeparatorRootProps } from "./separator-parts";
export { SheetRoot, SheetBody, SheetHandle, SheetClose } from "./sheet-parts";
export type { SheetRootProps } from "./sheet-parts";
export { SidebarRoot, SidebarSurface, SidebarNav } from "./sidebar-parts";
export type { SidebarRootProps } from "./sidebar-parts";
export { SkeletonRoot, SkeletonLine, SkeletonSurface } from "./skeleton-parts";
export type { SkeletonRootProps } from "./skeleton-parts";
export { SortableRoot, SortableInstructions } from "./sortable-parts";
export type { SortableRootProps } from "./sortable-parts";
export { SpinnerRoot, SpinnerRing } from "./spinner-parts";
export type { SpinnerRootProps } from "./spinner-parts";
export { StepsRoot, StepsIndicator, StepsLabels, StepsLabel, StepsDescription, StepsStep } from "./steps-parts";
export type { StepsRootProps } from "./steps-parts";
export { SwitchRoot, SwitchThumb } from "./switch-parts";
export type { SwitchRootProps } from "./switch-parts";
export { TableRoot, TableCaption, TableHead, TableBody } from "./table-parts";
export type { TableRootProps } from "./table-parts";
export { TextareaRoot, TextareaTextareaWrapper } from "./textarea-parts";
export type { TextareaRootProps } from "./textarea-parts";
export { TimeInputRoot, TimeInputInputSegment, TimeInputInput } from "./time-input-parts";
export type { TimeInputRootProps } from "./time-input-parts";
export { TimelineRoot, TimelineSurface, TimelineIcon } from "./timeline-parts";
export type { TimelineRootProps } from "./timeline-parts";
export { ToastRoot } from "./toast-parts";
export type { ToastRootProps } from "./toast-parts";
export { ToggleGroupRoot, ToggleGroupIcon, ToggleGroupToggle, ToggleGroupGroup } from "./toggle-group-parts";
export type { ToggleGroupRootProps } from "./toggle-group-parts";
export { ToggleRoot, ToggleSurface, ToggleIcon } from "./toggle-parts";
export type { ToggleRootProps } from "./toggle-parts";
export { TokenInputRoot, TokenInputInputToken, TokenInputInputTokenRemove, TokenInputInput, TokenInputInputEditor } from "./token-input-parts";
export type { TokenInputRootProps } from "./token-input-parts";
export { ToolbarRoot, ToolbarSeparator, ToolbarGroup, ToolbarInput, ToolbarLink, ToolbarButton } from "./toolbar-parts";
export type { ToolbarRootProps } from "./toolbar-parts";
export { TreeGridRoot, TreeGridCaption, TreeGridHead, TreeGridBody } from "./tree-grid-parts";
export type { TreeGridRootProps } from "./tree-grid-parts";
export { TreeRoot, TreeIndicator, TreeLabel } from "./tree-parts";
export type { TreeRootProps } from "./tree-parts";
export { VirtualListRoot, VirtualListRows, VirtualListSpacer } from "./virtual-list-parts";
export type { VirtualListRootProps, VirtualListRowsProps } from "./virtual-list-parts";
export { WaterfallChartRoot, WaterfallChartMark, WaterfallChartAxis, WaterfallChartTick, WaterfallChartHeaderRow, WaterfallChartColumnHeader, WaterfallChartRow, WaterfallChartRowHeader, WaterfallChartIndicator, WaterfallChartLabel, WaterfallChartCell, WaterfallChartBar, WaterfallChartEmpty, WaterfallChartSurface } from "./waterfall-chart-parts";
export type { WaterfallChartRootProps } from "./waterfall-chart-parts";
export { WaterfallRoot, WaterfallItem, WaterfallSpacer, WaterfallContainer } from "./waterfall-parts";
export type { WaterfallRootProps } from "./waterfall-parts";

// Part-state and api types of the headless wrappers, re-exported so the subpath
// entry points and the root entry name the same types.
export type { AutocompleteApi, AutocompletePartState } from "./autocomplete";
export type { ComboboxApi, ComboboxPartState } from "./combobox";
export type { CommandPartState } from "./command";
export type { ContextMenuPartState } from "./context-menu";
export type { FileInputPartState, FileInputApi } from "./file-input";
export type { InputApi } from "./input";
export type { DateInputApi } from "./date-input";
export type { DatePickerApi } from "./date-picker";
export type { ListboxApi, ListboxPartState } from "./listbox";
export type { MenuPartState } from "./menu";
export type { PasswordInputApi } from "./password-input";
export type { SelectApi, SelectPartState } from "./select";
export type { TablePartState } from "./table";
export type { TextareaApi } from "./textarea";
export type { TreePartState } from "./tree";
export type { TreeGridPartState } from "./tree-grid";
export type { TriggerMenuApi, TriggerMenuPartState } from "./trigger-menu";
export type {
  HeadlessHandle,
  HeadlessPartDefinition,
  HeadlessRootBinding,
  HeadlessRootProps,
  HeadlessRootPropsOf,
  HeadlessPartProps,
  HeadlessParts,
  HeadlessPartsOptions,
} from "./headless";

// Controller factories: the imperative half of a wrapper, held by the host and
// attached while the component is mounted.
export { createAutocompleteController } from "./autocomplete";
export { createCalendarController } from "./calendar";
export { createColorPickerController } from "./color-picker";
export { createComboboxController } from "./combobox";
export { createCommandController } from "./command";
export { createContextMenuController } from "./context-menu";
export { createDateInputController } from "./date-input";
export { createDatePickerController } from "./date-picker";
export { createFieldController } from "./field";
export { createFileInputController } from "./file-input";
export { createHoverCardController } from "./hover-card";
export { createInputController } from "./input";
export { createItemController } from "./item";
export { createListboxController } from "./listbox";
export { createMenubarController } from "./menubar";
export { createMentionMenuController } from "./mention-menu";
export { createNavigationMenuController } from "./navigation-menu";
export { createNumberInputController } from "./number-input";
export { createPaginationController } from "./pagination";
export { createPasswordInputController } from "./password-input";
export { createScrollAreaController } from "./scroll-area";
export { createSelectController } from "./select";
export { createSidebarController } from "./sidebar";
export { createSortableEngineController } from "./sortable-engine";
export { createTextareaController } from "./textarea";
export { createToastController } from "./toast";
export { createToolbarController } from "./toolbar";
export { PortalTargetProvider } from "./portal-context";
export { createTriggerMenuController } from "./trigger-menu";
export { createVirtualListController } from "./virtual-list";
export { createWaterfallChartController } from "./waterfall-chart";
