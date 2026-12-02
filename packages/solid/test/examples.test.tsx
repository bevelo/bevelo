/// <reference types="vite-plus/client" />
// The generated Solid example tree, compiled and mounted.
//
// The examples package typechecks the React tree only (it is a React program), so
// the Solid ports are proved here: vite-plugin-solid compiles each example the way
// a real Solid host would, mounting it proves the port is a real component of this
// adapter, and tsc checks the same files through examples/tsconfig.frameworks.json.
// The curated set is the one examples/scripts/generate-framework-examples.mjs writes.

import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { JSX } from "solid-js";
import { Example as AccordionBasic } from "../../../examples/components/accordion/solid/basic";
import { Example as AccordionKeepMounted } from "../../../examples/components/accordion/solid/keep-mounted";
import { Example as AccordionDisabled } from "../../../examples/components/accordion/solid/disabled";
import { Example as AccordionControlled } from "../../../examples/components/accordion/solid/controlled";
import { Example as AccordionMultiple } from "../../../examples/components/accordion/solid/multiple";
import { Example as AlertDialogDecision } from "../../../examples/components/alert-dialog/solid/decision";
import { Example as AutocompleteBasic } from "../../../examples/components/autocomplete/solid/basic";
import { Example as AutocompleteAsync } from "../../../examples/components/autocomplete/solid/async";
import { Example as AutocompleteController } from "../../../examples/components/autocomplete/solid/controller";
import { Example as AutocompleteGroups } from "../../../examples/components/autocomplete/solid/groups";
import { Example as AutocompleteRecent } from "../../../examples/components/autocomplete/solid/recent";
import { Example as AutocompleteForm } from "../../../examples/components/autocomplete/solid/form";
import { Example as SelectAsyncSearch } from "../../../examples/components/select/solid/async-search";
import { Example as SelectController } from "../../../examples/components/select/solid/controller";
import { Example as SelectCustomRendering } from "../../../examples/components/select/solid/custom-rendering";
import { Example as AvatarImage } from "../../../examples/components/avatar/solid/image";
import { Example as AvatarSizes } from "../../../examples/components/avatar/solid/sizes";
import { Example as AvatarBrokenSource } from "../../../examples/components/avatar/solid/broken-source";
import { Example as AvatarInitials } from "../../../examples/components/avatar/solid/initials";
import { Example as ButtonBasic } from "../../../examples/components/button/solid/basic";
import { Example as ButtonIcon } from "../../../examples/components/button/solid/icon";
import { Example as ButtonChildren } from "../../../examples/components/button/solid/children";
import { Example as ButtonPending } from "../../../examples/components/button/solid/pending";
import { Example as ButtonDisabled } from "../../../examples/components/button/solid/disabled";
import { Example as ButtonGroupHorizontal } from "../../../examples/components/button-group/solid/horizontal";
import { Example as ButtonGroupFormatting } from "../../../examples/components/button-group/solid/formatting";
import { Example as ButtonGroupSpaced } from "../../../examples/components/button-group/solid/spaced";
import { Example as ButtonGroupVertical } from "../../../examples/components/button-group/solid/vertical";
import { Example as CalendarBasic } from "../../../examples/components/calendar/solid/basic";
import { Example as CarouselBasic } from "../../../examples/components/carousel/solid/basic";
import { Example as CheckboxBasic } from "../../../examples/components/checkbox/solid/basic";
import { Example as CheckboxCustomMark } from "../../../examples/components/checkbox/solid/custom-mark";
import { Example as CheckboxButtonShape } from "../../../examples/components/checkbox/solid/button-shape";
import { Example as CheckboxDisabled } from "../../../examples/components/checkbox/solid/disabled";
import { Example as CheckboxIndeterminate } from "../../../examples/components/checkbox/solid/indeterminate";
import { Example as CheckboxControlled } from "../../../examples/components/checkbox/solid/controlled";
import { Example as CheckboxGroupBasic } from "../../../examples/components/checkbox-group/solid/basic";
import { Example as CheckboxGroupCustom } from "../../../examples/components/checkbox-group/solid/custom";
import { Example as CheckboxGroupDisabled } from "../../../examples/components/checkbox-group/solid/disabled";
import { Example as CheckboxGroupControlled } from "../../../examples/components/checkbox-group/solid/controlled";
import { Example as CollapsibleBasic } from "../../../examples/components/collapsible/solid/basic";
import { Example as CollapsibleDisabled } from "../../../examples/components/collapsible/solid/disabled";
import { Example as CollapsibleControlled } from "../../../examples/components/collapsible/solid/controlled";
import { Example as CollapsibleOpen } from "../../../examples/components/collapsible/solid/open";
import { Example as ColorPickerBasic } from "../../../examples/components/color-picker/solid/basic";
import { Example as ColorPickerComposed } from "../../../examples/components/color-picker/solid/composed";
import { Example as ComboboxBasic } from "../../../examples/components/combobox/solid/basic";
import { Example as ComboboxGroups } from "../../../examples/components/combobox/solid/groups";
import { Example as CommandBasic } from "../../../examples/components/command/solid/basic";
import { Example as DateInputBasic } from "../../../examples/components/date-input/solid/basic";
import { Example as DatePickerBasic } from "../../../examples/components/date-picker/solid/basic";
import { Example as DialogBasic } from "../../../examples/components/dialog/solid/basic";
import { Example as DrawerRight } from "../../../examples/components/drawer/solid/right";
import { Example as FieldBasic } from "../../../examples/components/field/solid/basic";
import { Example as FieldDisabled } from "../../../examples/components/field/solid/disabled";
import { Example as FieldInvalid } from "../../../examples/components/field/solid/invalid";
import { Example as FieldInput } from "../../../examples/components/field/solid/input";
import { Example as FileInputBasic } from "../../../examples/components/file-input/solid/basic";
import { Example as FileInputDisabled } from "../../../examples/components/file-input/solid/disabled";
import { Example as FileInputMultipleDropzone } from "../../../examples/components/file-input/solid/multiple-dropzone";
import { Example as FileInputPage } from "../../../examples/components/file-input/solid/page";
import { Example as FileInputConstraints } from "../../../examples/components/file-input/solid/constraints";
import { Example as HoverCardBasic } from "../../../examples/components/hover-card/solid/basic";
import { Example as HoverCardPlacement } from "../../../examples/components/hover-card/solid/placement";
import { Example as HoverCardFocus } from "../../../examples/components/hover-card/solid/focus";
import { Example as HoverCardControlled } from "../../../examples/components/hover-card/solid/controlled";
import { Example as ImageCropperBasic } from "../../../examples/components/image-cropper/solid/basic";
import { Example as InputBasic } from "../../../examples/components/input/solid/basic";
import { Example as InputControlled } from "../../../examples/components/input/solid/controlled";
import { Example as InputClearable } from "../../../examples/components/input/solid/clearable";
import { Example as InputClearableToggled } from "../../../examples/components/input/solid/clearable-toggled";
import { Example as InputInvalid } from "../../../examples/components/input/solid/invalid";
import { Example as LabelBasic } from "../../../examples/components/label/solid/basic";
import { Example as LabelDisabled } from "../../../examples/components/label/solid/disabled";
import { Example as LabelRequired } from "../../../examples/components/label/solid/required";
import { Example as ListboxBasic } from "../../../examples/components/listbox/solid/basic";
import { Example as MenuBasic } from "../../../examples/components/menu/solid/basic";
import { Example as MenuRadioGroup } from "../../../examples/components/menu/solid/radio-group";
import { Example as MenubarBasic } from "../../../examples/components/menubar/solid/basic";
import { Example as MeterBasic } from "../../../examples/components/meter/solid/basic";
import { Example as MeterRender } from "../../../examples/components/meter/solid/render";
import { Example as MeterFormat } from "../../../examples/components/meter/solid/format";
import { Example as MeterOutOfRange } from "../../../examples/components/meter/solid/out-of-range";
import { Example as MeterThresholds } from "../../../examples/components/meter/solid/thresholds";
import { Example as NavigationMenuBasic } from "../../../examples/components/navigation-menu/solid/basic";
import { Example as NavigationMenuCustomRendering } from "../../../examples/components/navigation-menu/solid/custom-rendering";
import { Example as NumberInputBasic } from "../../../examples/components/number-input/solid/basic";
import { Example as NumberInputStates } from "../../../examples/components/number-input/solid/states";
import { Example as NumberInputFormatted } from "../../../examples/components/number-input/solid/formatted";
import { Example as NumberInputEmpty } from "../../../examples/components/number-input/solid/empty";
import { Example as NumberInputDecimal } from "../../../examples/components/number-input/solid/decimal";
import { Example as OtpInputBasic } from "../../../examples/components/otp-input/solid/basic";
import { Example as OtpInputDisabled } from "../../../examples/components/otp-input/solid/disabled";
import { Example as OtpInputReadonly } from "../../../examples/components/otp-input/solid/readonly";
import { Example as OtpInputControlled } from "../../../examples/components/otp-input/solid/controlled";
import { Example as OtpInputAlphanumeric } from "../../../examples/components/otp-input/solid/alphanumeric";
import { Example as PaginationBasic } from "../../../examples/components/pagination/solid/basic";
import { Example as PaginationDisabled } from "../../../examples/components/pagination/solid/disabled";
import { Example as PaginationClamped } from "../../../examples/components/pagination/solid/clamped";
import { Example as PaginationSiblings } from "../../../examples/components/pagination/solid/siblings";
import { Example as PaginationTruncated } from "../../../examples/components/pagination/solid/truncated";
import { Example as PasswordInputBasic } from "../../../examples/components/password-input/solid/basic";
import { Example as PasswordInputDisabled } from "../../../examples/components/password-input/solid/disabled";
import { Example as PasswordInputVisible } from "../../../examples/components/password-input/solid/visible";
import { Example as PasswordInputControlled } from "../../../examples/components/password-input/solid/controlled";
import { Example as PopoverBasic } from "../../../examples/components/popover/solid/basic";
import { Example as PopoverDisabled } from "../../../examples/components/popover/solid/disabled";
import { Example as PopoverPlacement } from "../../../examples/components/popover/solid/placement";
import { Example as PreferencesBasic } from "../../../examples/components/preferences/solid/basic";
import { Example as PopoverModal } from "../../../examples/components/popover/solid/modal";
import { Example as ProgressBasic } from "../../../examples/components/progress/solid/basic";
import { Example as ProgressRender } from "../../../examples/components/progress/solid/render";
import { Example as ProgressFormat } from "../../../examples/components/progress/solid/format";
import { Example as ProgressClamped } from "../../../examples/components/progress/solid/clamped";
import { Example as ProgressRange } from "../../../examples/components/progress/solid/range";
import { Example as ProgressZero } from "../../../examples/components/progress/solid/zero";
import { Example as ProgressIndeterminate } from "../../../examples/components/progress/solid/indeterminate";
import { Example as RadioBasic } from "../../../examples/components/radio/solid/basic";
import { Example as RadioCustomMarks } from "../../../examples/components/radio/solid/custom-marks";
import { Example as RadioRtl } from "../../../examples/components/radio/solid/rtl";
import { Example as RadioDisabled } from "../../../examples/components/radio/solid/disabled";
import { Example as RadioHorizontal } from "../../../examples/components/radio/solid/horizontal";
import { Example as RadioControlled } from "../../../examples/components/radio/solid/controlled";
import { Example as RatingBasic } from "../../../examples/components/rating/solid/basic";
import { Example as RatingMax } from "../../../examples/components/rating/solid/max";
import { Example as RatingDisabled } from "../../../examples/components/rating/solid/disabled";
import { Example as RatingReadonly } from "../../../examples/components/rating/solid/readonly";
import { Example as RatingHalf } from "../../../examples/components/rating/solid/half";
import { Example as ResizableBasic } from "../../../examples/components/resizable/solid/basic";
import { Example as ScrollAreaVertical } from "../../../examples/components/scroll-area/solid/vertical";
import { Example as ScrollAreaFits } from "../../../examples/components/scroll-area/solid/fits";
import { Example as ScrollAreaBoth } from "../../../examples/components/scroll-area/solid/both";
import { Example as ScrollAreaHorizontal } from "../../../examples/components/scroll-area/solid/horizontal";
import { Example as SegmentedControlBasic } from "../../../examples/components/segmented-control/solid/basic";
import { Example as SegmentedControlRtl } from "../../../examples/components/segmented-control/solid/rtl";
import { Example as SegmentedControlDisabled } from "../../../examples/components/segmented-control/solid/disabled";
import { Example as SegmentedControlControlled } from "../../../examples/components/segmented-control/solid/controlled";
import { Example as SelectBasic } from "../../../examples/components/select/solid/basic";
import { Example as SelectDisabled } from "../../../examples/components/select/solid/disabled";
import { Example as SelectGroups } from "../../../examples/components/select/solid/groups";
import { Example as SelectMultiple } from "../../../examples/components/select/solid/multiple";
import { Example as SelectControlled } from "../../../examples/components/select/solid/controlled";
import { Example as SeparatorHorizontal } from "../../../examples/components/separator/solid/horizontal";
import { Example as SliderBasic } from "../../../examples/components/slider/solid/basic";
import { Example as SliderDisabled } from "../../../examples/components/slider/solid/disabled";
import { Example as SliderRtl } from "../../../examples/components/slider/solid/rtl";
import { Example as SliderStep } from "../../../examples/components/slider/solid/step";
import { Example as SortableVertical } from "../../../examples/components/sortable/solid/vertical";
import { Example as SortableGapSpeed } from "../../../examples/components/sortable/solid/gap-speed";
import { Example as SortableDistance } from "../../../examples/components/sortable/solid/distance";
import { Example as SortableDisabled } from "../../../examples/components/sortable/solid/disabled";
import { Example as SortableHorizontal } from "../../../examples/components/sortable/solid/horizontal";
import { Example as SwitchBasic } from "../../../examples/components/switch/solid/basic";
import { Example as SwitchCustomMark } from "../../../examples/components/switch/solid/custom-mark";
import { Example as SwitchKeyboard } from "../../../examples/components/switch/solid/keyboard";
import { Example as SwitchDisabled } from "../../../examples/components/switch/solid/disabled";
import { Example as SwitchControlled } from "../../../examples/components/switch/solid/controlled";
import { Example as TableSortable } from "../../../examples/components/table/solid/sortable";
import { Example as TabsBasic } from "../../../examples/components/tabs/solid/basic";
import { Example as TabsMissingValue } from "../../../examples/components/tabs/solid/missing-value";
import { Example as TabsVertical } from "../../../examples/components/tabs/solid/vertical";
import { Example as TabsManual } from "../../../examples/components/tabs/solid/manual";
import { Example as TabsControlled } from "../../../examples/components/tabs/solid/controlled";
import { Example as TextareaBasic } from "../../../examples/components/textarea/solid/basic";
import { Example as TextareaStates } from "../../../examples/components/textarea/solid/states";
import { Example as TextareaClearable } from "../../../examples/components/textarea/solid/clearable";
import { Example as TextareaAutoresize } from "../../../examples/components/textarea/solid/autoresize";
import { Example as TextareaCount } from "../../../examples/components/textarea/solid/count";
import { Example as TimeInputBasic } from "../../../examples/components/time-input/solid/basic";
import { Example as TimeInputStates } from "../../../examples/components/time-input/solid/states";
import { Example as TimeInputControlled } from "../../../examples/components/time-input/solid/controlled";
import { Example as TimeInputSingleField } from "../../../examples/components/time-input/solid/single-field";
import { Example as TimeInputHour12 } from "../../../examples/components/time-input/solid/hour12";
import { Example as TimelineBasic } from "../../../examples/components/timeline/solid/basic";
import { Example as TimelineEmpty } from "../../../examples/components/timeline/solid/empty";
import { Example as TimelineTimes } from "../../../examples/components/timeline/solid/times";
import { Example as TimelineHorizontal } from "../../../examples/components/timeline/solid/horizontal";
import { Example as TimelineStatuses } from "../../../examples/components/timeline/solid/statuses";
import { Example as ToastBasic } from "../../../examples/components/toast/solid/basic";
import { Example as ToastSchedule } from "../../../examples/components/toast/solid/schedule";
import { Example as ToastPosition } from "../../../examples/components/toast/solid/position";
import { Example as ToastStatuses } from "../../../examples/components/toast/solid/statuses";
import { Example as ToggleBasic } from "../../../examples/components/toggle/solid/basic";
import { Example as ToggleDisabled } from "../../../examples/components/toggle/solid/disabled";
import { Example as ToggleControlled } from "../../../examples/components/toggle/solid/controlled";
import { Example as ToggleIconOnly } from "../../../examples/components/toggle/solid/icon-only";
import { Example as ToggleIcon } from "../../../examples/components/toggle/solid/icon";
import { Example as ToggleGroupBasic } from "../../../examples/components/toggle-group/solid/basic";
import { Example as ToggleGroupVerticalRtl } from "../../../examples/components/toggle-group/solid/vertical-rtl";
import { Example as ToggleGroupControlled } from "../../../examples/components/toggle-group/solid/controlled";
import { Example as ToggleGroupDisabled } from "../../../examples/components/toggle-group/solid/disabled";
import { Example as ToggleGroupMultiple } from "../../../examples/components/toggle-group/solid/multiple";
import { Example as TokenInputBasic } from "../../../examples/components/token-input/solid/basic";
import { Example as TokenInputSegments } from "../../../examples/components/token-input/solid/segments";
import { Example as ToolbarBasic } from "../../../examples/components/toolbar/solid/basic";
import { Example as ToolbarController } from "../../../examples/components/toolbar/solid/controller";
import { Example as ToolbarIcons } from "../../../examples/components/toolbar/solid/icons";
import { Example as ToolbarDisabled } from "../../../examples/components/toolbar/solid/disabled";
import { Example as ToolbarVertical } from "../../../examples/components/toolbar/solid/vertical";
import { Example as TooltipBasic } from "../../../examples/components/tooltip/solid/basic";
import { Example as TooltipOpenAtMount } from "../../../examples/components/tooltip/solid/open-at-mount";
import { Example as TooltipControlled } from "../../../examples/components/tooltip/solid/controlled";
import { Example as TooltipInstant } from "../../../examples/components/tooltip/solid/instant";
import { Example as TreeBasic } from "../../../examples/components/tree/solid/basic";
import { Example as TreeCheckboxes } from "../../../examples/components/tree/solid/checkboxes";
import { Example as TreeLazy } from "../../../examples/components/tree/solid/lazy";
import { Example as TreeGridBasic } from "../../../examples/components/tree-grid/solid/basic";
import { Example as TriggerMenuBasic } from "../../../examples/components/trigger-menu/solid/basic";
import { Example as VirtualListBasic } from "../../../examples/components/virtual-list/solid/basic";
import { Example as VirtualListRenderRow } from "../../../examples/components/virtual-list/solid/render-row";
import { Example as VirtualListOverscan } from "../../../examples/components/virtual-list/solid/overscan";
import { Example as VirtualListEmpty } from "../../../examples/components/virtual-list/solid/empty";
import { Example as VirtualListScrollToIndex } from "../../../examples/components/virtual-list/solid/scroll-to-index";
import { Example as WaterfallBasic } from "../../../examples/components/waterfall/solid/basic";
import { Example as WaterfallGap } from "../../../examples/components/waterfall/solid/gap";
import { Example as WaterfallColumns } from "../../../examples/components/waterfall/solid/columns";
import { Example as WaterfallVisible } from "../../../examples/components/waterfall/solid/visible";
import { Example as WaterfallTrace } from "../../../examples/components/waterfall/solid/trace";
import { Example as WaterfallZoom } from "../../../examples/components/waterfall/solid/zoom";

const EXAMPLES: readonly (readonly [string, () => JSX.Element])[] = [
  ["accordion/basic", AccordionBasic],
  ["accordion/keep-mounted", AccordionKeepMounted],
  ["accordion/disabled", AccordionDisabled],
  ["accordion/controlled", AccordionControlled],
  ["accordion/multiple", AccordionMultiple],
  ["alert-dialog/decision", AlertDialogDecision],
  ["autocomplete/basic", AutocompleteBasic],
  ["autocomplete/async", AutocompleteAsync],
  ["autocomplete/controller", AutocompleteController],
  ["autocomplete/groups", AutocompleteGroups],
  ["autocomplete/recent", AutocompleteRecent],
  ["autocomplete/form", AutocompleteForm],
  ["avatar/image", AvatarImage],
  ["avatar/sizes", AvatarSizes],
  ["avatar/broken-source", AvatarBrokenSource],
  ["avatar/initials", AvatarInitials],
  ["button/basic", ButtonBasic],
  ["button/icon", ButtonIcon],
  ["button/children", ButtonChildren],
  ["button/pending", ButtonPending],
  ["button/disabled", ButtonDisabled],
  ["button-group/horizontal", ButtonGroupHorizontal],
  ["button-group/formatting", ButtonGroupFormatting],
  ["button-group/spaced", ButtonGroupSpaced],
  ["button-group/vertical", ButtonGroupVertical],
  ["calendar/basic", CalendarBasic],
  ["carousel/basic", CarouselBasic],
  ["checkbox/basic", CheckboxBasic],
  ["checkbox/custom-mark", CheckboxCustomMark],
  ["checkbox/button-shape", CheckboxButtonShape],
  ["checkbox/disabled", CheckboxDisabled],
  ["checkbox/indeterminate", CheckboxIndeterminate],
  ["checkbox/controlled", CheckboxControlled],
  ["checkbox-group/basic", CheckboxGroupBasic],
  ["checkbox-group/custom", CheckboxGroupCustom],
  ["checkbox-group/disabled", CheckboxGroupDisabled],
  ["checkbox-group/controlled", CheckboxGroupControlled],
  ["collapsible/basic", CollapsibleBasic],
  ["collapsible/disabled", CollapsibleDisabled],
  ["collapsible/controlled", CollapsibleControlled],
  ["collapsible/open", CollapsibleOpen],
  ["color-picker/basic", ColorPickerBasic],
  ["color-picker/composed", ColorPickerComposed],
  ["combobox/basic", ComboboxBasic],
  ["combobox/groups", ComboboxGroups],
  ["command/basic", CommandBasic],
  ["date-input/basic", DateInputBasic],
  ["date-picker/basic", DatePickerBasic],
  ["dialog/basic", DialogBasic],
  ["drawer/right", DrawerRight],
  ["field/basic", FieldBasic],
  ["field/disabled", FieldDisabled],
  ["field/invalid", FieldInvalid],
  ["field/input", FieldInput],
  ["file-input/basic", FileInputBasic],
  ["file-input/disabled", FileInputDisabled],
  ["file-input/multiple-dropzone", FileInputMultipleDropzone],
  ["file-input/page", FileInputPage],
  ["file-input/constraints", FileInputConstraints],
  ["hover-card/basic", HoverCardBasic],
  ["hover-card/placement", HoverCardPlacement],
  ["hover-card/focus", HoverCardFocus],
  ["hover-card/controlled", HoverCardControlled],
  ["image-cropper/basic", ImageCropperBasic],
  ["input/basic", InputBasic],
  ["input/invalid", InputInvalid],
  ["input/clearable-toggled", InputClearableToggled],
  ["input/clearable", InputClearable],
  ["input/controlled", InputControlled],
  ["label/basic", LabelBasic],
  ["label/disabled", LabelDisabled],
  ["label/required", LabelRequired],
  ["listbox/basic", ListboxBasic],
  ["menu/basic", MenuBasic],
  ["menu/radio-group", MenuRadioGroup],
  ["menubar/basic", MenubarBasic],
  ["meter/basic", MeterBasic],
  ["meter/render", MeterRender],
  ["meter/format", MeterFormat],
  ["meter/out-of-range", MeterOutOfRange],
  ["meter/thresholds", MeterThresholds],
  ["navigation-menu/basic", NavigationMenuBasic],
  ["navigation-menu/custom-rendering", NavigationMenuCustomRendering],
  ["number-input/basic", NumberInputBasic],
  ["number-input/states", NumberInputStates],
  ["number-input/formatted", NumberInputFormatted],
  ["number-input/empty", NumberInputEmpty],
  ["number-input/decimal", NumberInputDecimal],
  ["otp-input/basic", OtpInputBasic],
  ["otp-input/disabled", OtpInputDisabled],
  ["otp-input/readonly", OtpInputReadonly],
  ["otp-input/controlled", OtpInputControlled],
  ["otp-input/alphanumeric", OtpInputAlphanumeric],
  ["pagination/basic", PaginationBasic],
  ["pagination/disabled", PaginationDisabled],
  ["pagination/clamped", PaginationClamped],
  ["pagination/siblings", PaginationSiblings],
  ["pagination/truncated", PaginationTruncated],
  ["password-input/basic", PasswordInputBasic],
  ["password-input/disabled", PasswordInputDisabled],
  ["password-input/visible", PasswordInputVisible],
  ["password-input/controlled", PasswordInputControlled],
  ["popover/basic", PopoverBasic],
  ["popover/disabled", PopoverDisabled],
  ["popover/placement", PopoverPlacement],
  ["preferences/basic", PreferencesBasic],
  ["popover/modal", PopoverModal],
  ["progress/basic", ProgressBasic],
  ["progress/render", ProgressRender],
  ["progress/format", ProgressFormat],
  ["progress/clamped", ProgressClamped],
  ["progress/range", ProgressRange],
  ["progress/zero", ProgressZero],
  ["progress/indeterminate", ProgressIndeterminate],
  ["radio/basic", RadioBasic],
  ["radio/custom-marks", RadioCustomMarks],
  ["radio/rtl", RadioRtl],
  ["radio/disabled", RadioDisabled],
  ["radio/horizontal", RadioHorizontal],
  ["radio/controlled", RadioControlled],
  ["rating/basic", RatingBasic],
  ["rating/max", RatingMax],
  ["rating/disabled", RatingDisabled],
  ["rating/readonly", RatingReadonly],
  ["rating/half", RatingHalf],
  ["resizable/basic", ResizableBasic],
  ["scroll-area/vertical", ScrollAreaVertical],
  ["scroll-area/fits", ScrollAreaFits],
  ["scroll-area/both", ScrollAreaBoth],
  ["scroll-area/horizontal", ScrollAreaHorizontal],
  ["segmented-control/basic", SegmentedControlBasic],
  ["segmented-control/rtl", SegmentedControlRtl],
  ["segmented-control/disabled", SegmentedControlDisabled],
  ["segmented-control/controlled", SegmentedControlControlled],
  ["select/basic", SelectBasic],
  ["select/async-search", SelectAsyncSearch],
  ["select/controller", SelectController],
  ["select/custom-rendering", SelectCustomRendering],
  ["select/disabled", SelectDisabled],
  ["select/groups", SelectGroups],
  ["select/multiple", SelectMultiple],
  ["select/controlled", SelectControlled],
  ["separator/horizontal", SeparatorHorizontal],
  ["slider/basic", SliderBasic],
  ["slider/step", SliderStep],
  ["slider/rtl", SliderRtl],
  ["slider/disabled", SliderDisabled],
  ["sortable/vertical", SortableVertical],
  ["sortable/gap-speed", SortableGapSpeed],
  ["sortable/distance", SortableDistance],
  ["sortable/disabled", SortableDisabled],
  ["sortable/horizontal", SortableHorizontal],
  ["switch/basic", SwitchBasic],
  ["switch/custom-mark", SwitchCustomMark],
  ["switch/keyboard", SwitchKeyboard],
  ["switch/disabled", SwitchDisabled],
  ["switch/controlled", SwitchControlled],
  ["table/sortable", TableSortable],
  ["tabs/basic", TabsBasic],
  ["tabs/missing-value", TabsMissingValue],
  ["tabs/vertical", TabsVertical],
  ["tabs/manual", TabsManual],
  ["tabs/controlled", TabsControlled],
  ["textarea/basic", TextareaBasic],
  ["textarea/states", TextareaStates],
  ["textarea/clearable", TextareaClearable],
  ["textarea/autoresize", TextareaAutoresize],
  ["textarea/count", TextareaCount],
  ["time-input/basic", TimeInputBasic],
  ["time-input/states", TimeInputStates],
  ["time-input/controlled", TimeInputControlled],
  ["time-input/single-field", TimeInputSingleField],
  ["time-input/hour12", TimeInputHour12],
  ["timeline/basic", TimelineBasic],
  ["timeline/empty", TimelineEmpty],
  ["timeline/times", TimelineTimes],
  ["timeline/horizontal", TimelineHorizontal],
  ["timeline/statuses", TimelineStatuses],
  ["toast/basic", ToastBasic],
  ["toast/schedule", ToastSchedule],
  ["toast/position", ToastPosition],
  ["toast/statuses", ToastStatuses],
  ["toggle/basic", ToggleBasic],
  ["toggle/disabled", ToggleDisabled],
  ["toggle/controlled", ToggleControlled],
  ["toggle/icon-only", ToggleIconOnly],
  ["toggle/icon", ToggleIcon],
  ["toggle-group/basic", ToggleGroupBasic],
  ["toggle-group/vertical-rtl", ToggleGroupVerticalRtl],
  ["toggle-group/controlled", ToggleGroupControlled],
  ["toggle-group/disabled", ToggleGroupDisabled],
  ["toggle-group/multiple", ToggleGroupMultiple],
  ["token-input/basic", TokenInputBasic],
  ["token-input/segments", TokenInputSegments],
  ["toolbar/basic", ToolbarBasic],
  ["toolbar/controller", ToolbarController],
  ["toolbar/icons", ToolbarIcons],
  ["toolbar/disabled", ToolbarDisabled],
  ["toolbar/vertical", ToolbarVertical],
  ["tooltip/basic", TooltipBasic],
  ["tooltip/open-at-mount", TooltipOpenAtMount],
  ["tooltip/controlled", TooltipControlled],
  ["tooltip/instant", TooltipInstant],
  ["tree/basic", TreeBasic],
  ["tree/checkboxes", TreeCheckboxes],
  ["tree/lazy", TreeLazy],
  ["tree-grid/basic", TreeGridBasic],
  ["trigger-menu/basic", TriggerMenuBasic],
  ["virtual-list/basic", VirtualListBasic],
  ["virtual-list/render-row", VirtualListRenderRow],
  ["virtual-list/overscan", VirtualListOverscan],
  ["virtual-list/empty", VirtualListEmpty],
  ["virtual-list/scroll-to-index", VirtualListScrollToIndex],
  ["waterfall/basic", WaterfallBasic],
  ["waterfall/gap", WaterfallGap],
  ["waterfall/columns", WaterfallColumns],
  ["waterfall/visible", WaterfallVisible],
  ["waterfall/trace", WaterfallTrace],
  ["waterfall/zoom", WaterfallZoom],
];

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function mountExample(Example: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  // The parameter is capitalised so JSX reads it as a component, which is what
  // makes this the same call a Solid host writes.
  dispose = render(() => <Example />, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

describe("generated Solid examples", () => {
  it("has a port for every curated variant", () => {
    // Every example file on disk has an entry, and every entry names a file.
    const onDisk = Object.keys(import.meta.glob("../../../examples/components/*/solid/*.tsx"))
      .map((path) => /components\/([^/]+)\/solid\/([^/]+)\.tsx$/.exec(path))
      .filter((match): match is RegExpExecArray => match !== null)
      .map((match) => `${match[1]}/${match[2]}`);
    expect([...EXAMPLES.map(([name]) => name)].sort()).toEqual(onDisk.sort());
  });

  for (const [name, Example] of EXAMPLES) {
    it("compiles and mounts " + name, () => {
      const root = mountExample(Example);
      // A mounted example always has at least one element below its root.
      expect(root.querySelector("*")).not.toBeNull();
    });
  }
});
