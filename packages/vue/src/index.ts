// Every component, wrapped for Vue. The wrapper only places the instance's
// element and forwards props; behaviour lives in @ui-kit/core.
//
// Each component also exports its props type (`ButtonProps`, ...), so a host can
// name a props object without reaching for a subpath:
//
//   import type { ButtonProps } from "@ui-kit/vue";
//   const props: ButtonProps = { label: "Save", onClick };
//
// A props type is the component's schema, including the alias props the schema
// declares (`onPress` next to `onClick`), so a handler written for either name
// type-checks.

export { createVueComponent } from "./component";
export type {
  PropsOfComponent,
  PublicPropsOf,
  VueComponent,
  VueComponentOptions,
} from "./component";
export { useComponent } from "./use-component";
export type { ComponentFactory, EventMap } from "./use-component";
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
export { Drawer } from "./drawer";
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
export { Menubar } from "./menubar";
export type { MenubarProps } from "./menubar";
export { Meter } from "./meter";
export type { MeterProps } from "./meter";
export { NavigationMenu } from "./navigation-menu";
export type { NavigationMenuProps } from "./navigation-menu";
export { NumberInput } from "./number-input";
export type { NumberInputProps } from "./number-input";
export { OtpInput } from "./otp-input";
export type { OtpInputProps } from "./otp-input";
export { Pagination } from "./pagination";
export type { PaginationProps } from "./pagination";
export { PasswordInput } from "./password-input";
export type { PasswordInputProps } from "./password-input";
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
export { Toolbar } from "./toolbar";
export type { ToolbarProps } from "./toolbar";
export { Tooltip } from "./tooltip";
export type { TooltipProps } from "./tooltip";
export { TreeGrid } from "./tree-grid";
export type { TreeGridProps } from "./tree-grid";
export { Tree } from "./tree";
export type { TreeProps } from "./tree";
export { TriggerMenu } from "./trigger-menu";
export type { TriggerMenuProps } from "./trigger-menu";
export { VirtualList } from "./virtual-list";
export type { VirtualListProps } from "./virtual-list";
export { WaterfallChart } from "./waterfall-chart";
export type { WaterfallChartProps } from "./waterfall-chart";
export { Waterfall } from "./waterfall";
export type { WaterfallProps } from "./waterfall";
