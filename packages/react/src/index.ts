// Every component, wrapped for React. The wrapper only places the instance's
// element and forwards props; behaviour lives in @ui-kit/core.
//
// Each component also exports its props type (`ButtonProps`, ...), re-exported
// here so a host can name a props object without reaching for a subpath:
//
//   import type { ButtonProps } from "@ui-kit/react";
//   const props: ButtonProps = { label: "Save", onClick };
//
// A props type is the component's schema plus the React event aliases its
// wrapper declares (`onClick` for `onPress`, ...), so a handler written for
// either name type-checks. Every type is also importable from the component's
// own subpath (`@ui-kit/react/button`), which imports less than this barrel.

export { createReactComponent } from "./component";
export type {
  EventMap,
  PropsOfComponent,
  ReactComponent,
  ReactComponentOptions,
} from "./component";
export { hasUnsupportedContent, toChildren } from "./children";
export { Icon } from "./icon";
export type { IconProps } from "./icon";
export { useComponent } from "./use-component";
export type { ComponentFactory } from "./use-component";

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
export { ButtonGroup } from "./button-group";
export type { ButtonGroupProps } from "./button-group";
export { Calendar } from "./calendar";
export type { CalendarProps } from "./calendar";
export { Carousel } from "./carousel";
export type { CarouselProps } from "./carousel";
export { Checkbox } from "./checkbox";
export type { CheckboxProps } from "./checkbox";
// The core component is `checkboxGroup`; the React name is the one a host writes.
export { CheckboxGroup } from "./checkbox-group";
export type { CheckboxGroupProps } from "./checkbox-group";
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
// The compound dialog is the React API (`Dialog` plus its parts); the data-driven
// wrapper keeps its behaviour under `DialogData`, exactly like `MenuData`. The
// two props types are exported under names that cannot collide.
export { Dialog as DialogData } from "./dialog";
export type { DialogProps as DialogDataProps } from "./dialog";
export {
  Dialog,
  DialogActions,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "./compound/dialog";
export type {
  DialogActionsProps,
  DialogCloseProps,
  DialogContentProps,
  DialogDescriptionProps,
  DialogProps,
  DialogTitleProps,
  DialogTriggerProps,
} from "./compound/dialog";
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
// The compound menu is the React API (`Menu` plus its parts); the data-driven
// wrapper keeps its behaviour under `MenuData`. The two props types are
// exported under names that cannot collide.
export { Menu as MenuData } from "./menu";
export type { MenuProps as MenuDataProps } from "./menu";
export {
  Menu,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemGroup,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from "./compound/menu";
export type {
  MenuContentProps,
  MenuGroupLabelProps,
  MenuGroupProps,
  MenuItemProps,
  MenuProps,
  MenuSeparatorProps,
  MenuSubContentProps,
  MenuSubProps,
  MenuSubTriggerProps,
  MenuTriggerProps,
} from "./compound/menu";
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
// The compound popover is the React API (`Popover` plus its parts); the
// data-driven wrapper keeps its behaviour under `PopoverData`.
export { Popover as PopoverData } from "./popover";
export type { PopoverProps as PopoverDataProps } from "./popover";
export { Popover, PopoverContent, PopoverTrigger } from "./compound/popover";
export type {
  PopoverContentProps,
  PopoverProps,
  PopoverTriggerProps,
} from "./compound/popover";
export { Progress } from "./progress";
export type { ProgressProps } from "./progress";
export { Radio } from "./radio";
export type { RadioProps } from "./radio";
// `Radio` is the core name; `RadioGroup` is the name a React host reaches for
// when the group, not the single control, is the thing being rendered. One
// component, two names.
export { Radio as RadioGroup } from "./radio";
export type { RadioProps as RadioGroupProps } from "./radio";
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
export { Toggle } from "./toggle";
export type { ToggleProps } from "./toggle";
export { ToggleGroup } from "./toggle-group";
export type { ToggleGroupProps } from "./toggle-group";
export { TokenInput } from "./token-input";
export type { TokenInputProps } from "./token-input";
export { Toolbar } from "./toolbar";
export type { ToolbarProps } from "./toolbar";
// The compound tooltip is the React API (`Tooltip` plus its parts); the
// data-driven wrapper keeps its behaviour under `TooltipData`.
export { Tooltip as TooltipData } from "./tooltip";
export type { TooltipProps as TooltipDataProps } from "./tooltip";
export { Tooltip, TooltipContent, TooltipTrigger } from "./compound/tooltip";
export type { TooltipContentProps, TooltipProps, TooltipTriggerProps } from "./compound/tooltip";
export { Tree } from "./tree";
export type { TreeProps } from "./tree";
export { TreeGrid } from "./tree-grid";
export type { TreeGridProps } from "./tree-grid";
export { TriggerMenu } from "./trigger-menu";
export type { TriggerMenuProps } from "./trigger-menu";
export { VirtualList } from "./virtual-list";
export type { VirtualListProps } from "./virtual-list";
export { Waterfall } from "./waterfall";
export type { WaterfallProps } from "./waterfall";
