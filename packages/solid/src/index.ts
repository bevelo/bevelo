// Every component, wrapped for Solid. The wrapper only places the instance's
// element and forwards props; behaviour lives in @bevelo/core.
//
// Each component also exports its props type (`ButtonProps`, ...), so a host can
// name a props object without reaching for a subpath:
//
//   import type { ButtonProps } from "@bevelo/solid";
//   const props: ButtonProps = { label: "Save", onClick };
//
// A props type is the component's schema, including the alias props the schema
// declares (`onPress` next to `onClick`), so a handler written for either name
// type-checks.

export { Icon } from "./icon";
export type { IconProps } from "./icon";

export { Accordion } from "./accordion";
export type { AccordionProps } from "./accordion";
export { AlertDialog } from "./alert-dialog";
export type { AlertDialogProps } from "./alert-dialog";
export { Autocomplete } from "./autocomplete";
export type { AutocompleteProps } from "./autocomplete";
export { Avatar } from "./avatar";
export type { AvatarProps } from "./avatar";
export { Button } from "./button";
export type { ButtonProps } from "./button";
export { Calendar } from "./calendar";
export type { CalendarProps } from "./calendar";
export { Carousel } from "./carousel";
export type { CarouselProps } from "./carousel";
export { CheckboxGroup } from "./checkbox-group";
export type { CheckboxGroupProps } from "./checkbox-group";
export { Checkbox } from "./checkbox";
export type { CheckboxProps } from "./checkbox";
export { Collapsible } from "./collapsible";
export type { CollapsibleProps } from "./collapsible";
export { ColorPicker } from "./color-picker";
export type { ColorPickerProps } from "./color-picker";
export { Combobox } from "./combobox";
export type { ComboboxProps } from "./combobox";
export { Command } from "./command";
export type { CommandProps } from "./command";
export { DateInput } from "./date-input";
export type { DateInputProps } from "./date-input";
export { DatePicker } from "./date-picker";
export type { DatePickerProps } from "./date-picker";
export { Dialog } from "./dialog";
export type { DialogProps } from "./dialog";
export { Drawer, createDrawerController } from "./drawer";
export type { DrawerProps } from "./drawer";
export { Field } from "./field";
export type { FieldProps } from "./field";
export { FileInput } from "./file-input";
export type { FileInputProps } from "./file-input";
export { HoverCard } from "./hover-card";
export type { HoverCardProps } from "./hover-card";
export { ImageCropper } from "./image-cropper";
export type { ImageCropperProps } from "./image-cropper";
export { Input } from "./input";
export type { InputProps } from "./input";
export { Label } from "./label";
export type { LabelProps } from "./label";
export { Listbox } from "./listbox";
export type { ListboxProps } from "./listbox";
export { MentionMenu } from "./mention-menu";
export type { MentionMenuProps } from "./mention-menu";
export { Menu } from "./menu";
export type { MenuProps } from "./menu";
export { Menubar, createMenubarController } from "./menubar";
export type { MenubarProps } from "./menubar";
export { Meter } from "./meter";
export type { MeterProps } from "./meter";
export { NavigationMenu } from "./navigation-menu";
export type { NavigationMenuProps } from "./navigation-menu";
export { NumberInput } from "./number-input";
export type { NumberInputProps } from "./number-input";
export { OtpInput } from "./otp-input";
export type { OtpInputProps } from "./otp-input";
export { Pagination, createPaginationController } from "./pagination";
export type { PaginationProps } from "./pagination";
export { PasswordInput } from "./password-input";
export type { PasswordInputProps } from "./password-input";
export { Preferences, usePreference } from "./preferences";
export { Popover } from "./popover";
export type { PopoverProps } from "./popover";
export { Progress } from "./progress";
export type { ProgressProps } from "./progress";
export { Radio } from "./radio";
export type { RadioProps } from "./radio";
export { Rating } from "./rating";
export type { RatingProps } from "./rating";
export { Resizable } from "./resizable";
export type { ResizableProps } from "./resizable";
export { ScrollArea } from "./scroll-area";
export type { ScrollAreaProps } from "./scroll-area";
export { SegmentedControl } from "./segmented-control";
export type { SegmentedControlProps } from "./segmented-control";
export { Select } from "./select";
export type { SelectProps } from "./select";
export { Separator } from "./separator";
export type { SeparatorProps } from "./separator";
export { Slider } from "./slider";
export type { SliderProps } from "./slider";
export { Sortable } from "./sortable";
export type { SortableProps } from "./sortable";
export { SortableEngine, createSortableEngineController } from "./sortable-engine";
export type { SortableEngineApi, SortableEngineProps } from "./sortable-engine";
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
export { Switch } from "./switch";
export type { SwitchProps } from "./switch";
export { Table } from "./table";
export type { TableProps } from "./table";
export { Tabs } from "./tabs";
export type { TabsProps } from "./tabs";
export { Textarea } from "./textarea";
export type { TextareaProps } from "./textarea";
export { TimeInput } from "./time-input";
export type { TimeInputProps } from "./time-input";
export { Timeline } from "./timeline";
export type { TimelineProps } from "./timeline";
export { Toast } from "./toast";
export type { ToastProps } from "./toast";
export { ToggleGroup } from "./toggle-group";
export type { ToggleGroupProps } from "./toggle-group";
export { Toggle } from "./toggle";
export type { ToggleProps } from "./toggle";
export { TokenInput } from "./token-input";
export type { TokenInputProps } from "./token-input";
export { Toolbar, createToolbarController } from "./toolbar";
export type { ToolbarProps } from "./toolbar";
export { Tooltip } from "./tooltip";
export type { TooltipProps } from "./tooltip";
export { TreeGrid } from "./tree-grid";
export type { TreeGridProps } from "./tree-grid";
export { Tree } from "./tree";
export type { TreeProps } from "./tree";
export { TriggerMenu } from "./trigger-menu";
export type { TriggerMenuProps } from "./trigger-menu";
export { VirtualList, createVirtualListController } from "./virtual-list";
export type { VirtualListApi, VirtualListProps } from "./virtual-list";
export { WaterfallChart, createWaterfallChartController } from "./waterfall-chart";
export type { WaterfallChartProps } from "./waterfall-chart";
export { Waterfall, createWaterfallController } from "./waterfall";
export type { WaterfallProps } from "./waterfall";

// Composition surfaces: a root plus one component per part, generated from the
// components own data-part attributes by scripts/generate-parts.mjs.
export { AccordionRoot, AccordionItem, AccordionTrigger, AccordionPanel, AccordionSurface } from "./accordion-parts";
export { AlertDialogRoot, AlertDialogActions, AlertDialogCancel, AlertDialogConfirm } from "./alert-dialog-parts";
export { AlertRoot, AlertClose, AlertTitle, AlertDescription, AlertIcon } from "./alert-parts";
export { AspectRatioRoot, AspectRatioFrame } from "./aspect-ratio-parts";
export { AutocompleteRoot, AutocompleteLoading, AutocompleteEmpty, AutocompleteOption, AutocompleteIcon, AutocompleteLabel, AutocompleteInput, AutocompleteTrigger, AutocompleteClear, AutocompletePopup } from "./autocomplete-parts";
export { BreadcrumbRoot, BreadcrumbEllipsis, BreadcrumbLink, BreadcrumbItem, BreadcrumbSeparator } from "./breadcrumb-parts";
export { CalendarRoot, CalendarHeading, CalendarMonth, CalendarYear } from "./calendar-parts";
export { CardRoot, CardAction, CardTitle, CardDescription, CardFooter, CardContent } from "./card-parts";
export { CarouselRoot, CarouselSlide, CarouselTile, CarouselDot, CarouselRegion, CarouselViewport, CarouselTrack, CarouselPrevious, CarouselNext, CarouselAutoplay, CarouselDots, CarouselProgress } from "./carousel-parts";
export { CheckboxGroupRoot, CheckboxGroupIndicator, CheckboxGroupCheckbox, CheckboxGroupGroup } from "./checkbox-group-parts";
export { CheckboxRoot, CheckboxIndicator } from "./checkbox-parts";
export { CollapsibleRoot, CollapsibleSurface, CollapsibleTrigger, CollapsiblePanel } from "./collapsible-parts";
export { ComboboxRoot, ComboboxCreate, ComboboxIcon, ComboboxLabel, ComboboxIndicator, ComboboxStatus, ComboboxTrigger, ComboboxClear } from "./combobox-parts";
export { CommandRoot, CommandGroupLabel, CommandOption, CommandItemIcon, CommandOptionLabel, CommandOptionShortcut, CommandStatus, CommandEmpty, CommandPanel, CommandInput, CommandList } from "./command-parts";
export { ContextMenuRoot, ContextMenuAnchor } from "./context-menu-parts";
export { DateInputRoot, DateInputInput } from "./date-input-parts";
export { DatePickerRoot, DatePickerPreset, DatePickerClear, DatePickerHint } from "./date-picker-parts";
export { DialogRoot, DialogTitle, DialogDescription } from "./dialog-parts";
export { DirectionRoot, DirectionSurface } from "./direction-parts";
export { DrawerRoot, DrawerHandle, DrawerClose } from "./drawer-parts";
export { EmptyStateRoot, EmptyStateIcon, EmptyStateTitle, EmptyStateDescription, EmptyStateAction, EmptyStateEmpty } from "./empty-state-parts";
export { ErrorStateRoot, ErrorStateRetry, ErrorStateError } from "./error-state-parts";
export { FileInputRoot, FileInputInputInput, FileInputInputTrigger, FileInputInputDropzone, FileInputInputList, FileInputInputItem, FileInputInputItemRemove, FileInputInput } from "./file-input-parts";
export { ImageCropperRoot, ImageCropperGrid, ImageCropperHandle, ImageCropperPreview } from "./image-cropper-parts";
export { ImageRoot, ImageSurface, ImageFallback, ImageFrame } from "./image-parts";
export { InputGroupRoot, InputGroupAddonStart, InputGroupControl, InputGroupAddonEnd, InputGroupButton } from "./input-group-parts";
export { InputRoot, InputInputWrapper } from "./input-parts";
export { ItemRoot, ItemLeading, ItemContent, ItemTitle, ItemDescription, ItemTrailing, ItemMeta, ItemSwipeRow, ItemSwipeActions, ItemSwipeContent } from "./item-parts";
export { KbdRoot, KbdKey } from "./kbd-parts";
export { ListboxRoot, ListboxIndicator, ListboxIcon } from "./listbox-parts";
export { LoaderRoot, LoaderStatus, LoaderLabel } from "./loader-parts";
export { MentionMenuRoot, MentionMenuItem, MentionMenuIcon, MentionMenuLabel, MentionMenuHint, MentionMenuSeparator, MentionMenuGroup, MentionMenuGroupLabel, MentionMenuEmpty, MentionMenuStatus, MentionMenuPanel, MentionMenuList, MentionMenuInput } from "./mention-menu-parts";
export { MenuRoot, MenuItem, MenuIndicator, MenuIcon, MenuArrow, MenuLabel } from "./menu-parts";
export { MenubarRoot, MenubarMenuTrigger, MenubarSurface } from "./menubar-parts";
export { MeterRoot, MeterLabel, MeterTrack, MeterBar } from "./meter-parts";
export { NativeSelectRoot, NativeSelectIcon } from "./native-select-parts";
export { NavigationMenuRoot, NavigationMenuViewport, NavigationMenuIndicator, NavigationMenuItem } from "./navigation-menu-parts";
export { NumberInputRoot, NumberInputGroup, NumberInputInput } from "./number-input-parts";
export { OtpInputRoot, OtpInputSeparator, OtpInputGroup } from "./otp-input-parts";
export { PaginationRoot, PaginationPrevious, PaginationNext, PaginationFirst, PaginationLast } from "./pagination-parts";
export { PasswordInputRoot, PasswordInputCapsLock, PasswordInputStrength } from "./password-input-parts";
export { ProgressRoot, ProgressLabel, ProgressTrack, ProgressBar, ProgressValue } from "./progress-parts";
export { RadioRoot, RadioIndicator, RadioSurface, RadioLabel, RadioGroupPart } from "./radio-parts";
export { RatingRoot, RatingStar, RatingSurface } from "./rating-parts";
export { ResizableRoot, ResizablePanel, ResizableHandle, ResizableSurface } from "./resizable-parts";
export { ScrollAreaRoot, ScrollAreaContent, ScrollAreaCorner } from "./scroll-area-parts";
export { SegmentedControlRoot, SegmentedControlControlItem, SegmentedControlControl } from "./segmented-control-parts";
export { SelectRoot, SelectOption, SelectIcon, SelectLabel, SelectIndicator, SelectAll, SelectInput, SelectStatus, SelectListbox, SelectButton, SelectValue, SelectGroup, SelectContent, SelectClear } from "./select-parts";
export { SeparatorRoot, SeparatorSurface } from "./separator-parts";
export { SheetRoot, SheetBody, SheetHandle, SheetClose } from "./sheet-parts";
export { SidebarRoot, SidebarSurface, SidebarNav } from "./sidebar-parts";
export { SkeletonRoot, SkeletonLine, SkeletonSurface } from "./skeleton-parts";
export { SortableRoot, SortableInstructions } from "./sortable-parts";
export { SpinnerRoot, SpinnerRing } from "./spinner-parts";
export { StepsRoot, StepsIndicator, StepsLabels, StepsLabel, StepsDescription, StepsStep } from "./steps-parts";
export { SwitchRoot, SwitchThumb } from "./switch-parts";
export { TableRoot, TableCaption, TableHead, TableBody } from "./table-parts";
export { TextareaRoot, TextareaTextareaWrapper } from "./textarea-parts";
export { TimeInputRoot, TimeInputInputSegment, TimeInputInput } from "./time-input-parts";
export { TimelineRoot, TimelineSurface, TimelineIcon, TimelineConnector, TimelineTitle, TimelineStatus, TimelineDescription, TimelineTime, TimelineItem } from "./timeline-parts";
export { ToastRoot, ToastTitle, ToastDescription, ToastClose } from "./toast-parts";
export { ToggleGroupRoot, ToggleGroupIcon, ToggleGroupToggle, ToggleGroupGroup } from "./toggle-group-parts";
export { ToggleRoot, ToggleSurface, ToggleIcon } from "./toggle-parts";
export { TokenInputRoot, TokenInputInputToken, TokenInputInputTokenRemove, TokenInputInput, TokenInputInputEditor } from "./token-input-parts";
export { ToolbarRoot, ToolbarSeparator, ToolbarGroup, ToolbarInput, ToolbarLink, ToolbarButton } from "./toolbar-parts";
export { TreeGridRoot, TreeGridCaption, TreeGridHead, TreeGridBody } from "./tree-grid-parts";
export { TreeRoot, TreeIndicator, TreeLabel } from "./tree-parts";
export { VirtualListRoot, VirtualListRows, VirtualListSpacer } from "./virtual-list-parts";
export { WaterfallChartRoot, WaterfallChartMark, WaterfallChartAxis, WaterfallChartTick, WaterfallChartHeaderRow, WaterfallChartColumnHeader, WaterfallChartRow, WaterfallChartRowHeader, WaterfallChartIndicator, WaterfallChartLabel, WaterfallChartCell, WaterfallChartBar, WaterfallChartEmpty, WaterfallChartSurface } from "./waterfall-chart-parts";
export { WaterfallRoot, WaterfallItem, WaterfallSpacer, WaterfallContainer } from "./waterfall-parts";

// Whole-component wrappers on the headless path. Each also exports its props type.
export { Alert } from "./alert";
export type { AlertProps } from "./alert";
export { AspectRatio } from "./aspect-ratio";
export type { AspectRatioProps } from "./aspect-ratio";
export { Badge } from "./badge";
export type { BadgeProps } from "./badge";
export { Breadcrumb } from "./breadcrumb";
export type { BreadcrumbProps } from "./breadcrumb";
export { Card } from "./card";
export type { CardProps } from "./card";
export { ContextMenu } from "./context-menu";
export type { ContextMenuHandle, ContextMenuPartState, ContextMenuProps } from "./context-menu";
export { Direction } from "./direction";
export type { DirectionProps } from "./direction";
export { EmptyState } from "./empty-state";
export type { EmptyStateProps } from "./empty-state";
export { ErrorState } from "./error-state";
export type { ErrorStateProps } from "./error-state";
export { IconButton } from "./icon-button";
export type { IconButtonProps } from "./icon-button";
export { Image } from "./image";
export type { ImageProps } from "./image";
export { InputGroup } from "./input-group";
export type { InputGroupProps } from "./input-group";
export { Item } from "./item";
export type { ItemProps } from "./item";
export { Kbd } from "./kbd";
export type { KbdProps } from "./kbd";
export { Loader } from "./loader";
export type { LoaderProps } from "./loader";
export { NativeSelect } from "./native-select";
export type { NativeSelectProps } from "./native-select";
export { Sheet, SheetDrawer, createSheetController } from "./sheet";
export type { SheetProps } from "./sheet";
export { Sidebar } from "./sidebar";
export type { SidebarProps } from "./sidebar";
export { Skeleton } from "./skeleton";
export type { SkeletonProps } from "./skeleton";
export { Spinner } from "./spinner";
export type { SpinnerProps } from "./spinner";
export { Steps } from "./steps";
export type { StepsProps } from "./steps";
export type { HeadlessRootPropsOf } from "./headless";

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
  registerTools,
  resetAgentRefs,
  snapshot,
  unregisterAgentComponent,
} from "./agent";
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
} from "./agent";
