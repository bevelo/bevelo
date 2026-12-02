/// <reference types="vite-plus/client" />
// The generated Svelte example tree, compiled and mounted.
//
// The examples package typechecks the React tree only (it is a React program), so
// the Svelte ports are proved here: @sveltejs/vite-plugin-svelte compiles every
// .svelte file the way a real Svelte host would, and mounting it proves the port
// is a real component of this adapter. The curated set is the one
// examples/scripts/generate-framework-examples.mjs writes.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import AccordionBasic from "../../../examples/components/accordion/svelte/basic.svelte";
import AccordionKeepMounted from "../../../examples/components/accordion/svelte/keep-mounted.svelte";
import AccordionDisabled from "../../../examples/components/accordion/svelte/disabled.svelte";
import AccordionControlled from "../../../examples/components/accordion/svelte/controlled.svelte";
import AccordionMultiple from "../../../examples/components/accordion/svelte/multiple.svelte";
import AlertDialogDecision from "../../../examples/components/alert-dialog/svelte/decision.svelte";
import AutocompleteBasic from "../../../examples/components/autocomplete/svelte/basic.svelte";
import AutocompleteAsync from "../../../examples/components/autocomplete/svelte/async.svelte";
import AutocompleteController from "../../../examples/components/autocomplete/svelte/controller.svelte";
import AutocompleteGroups from "../../../examples/components/autocomplete/svelte/groups.svelte";
import AutocompleteRecent from "../../../examples/components/autocomplete/svelte/recent.svelte";
import AutocompleteForm from "../../../examples/components/autocomplete/svelte/form.svelte";
import AvatarImage from "../../../examples/components/avatar/svelte/image.svelte";
import AvatarSizes from "../../../examples/components/avatar/svelte/sizes.svelte";
import AvatarBrokenSource from "../../../examples/components/avatar/svelte/broken-source.svelte";
import AvatarInitials from "../../../examples/components/avatar/svelte/initials.svelte";
import ButtonBasic from "../../../examples/components/button/svelte/basic.svelte";
import ButtonIcon from "../../../examples/components/button/svelte/icon.svelte";
import ButtonChildren from "../../../examples/components/button/svelte/children.svelte";
import ButtonPending from "../../../examples/components/button/svelte/pending.svelte";
import ButtonDisabled from "../../../examples/components/button/svelte/disabled.svelte";
import ButtonGroupHorizontal from "../../../examples/components/button-group/svelte/horizontal.svelte";
import ButtonGroupFormatting from "../../../examples/components/button-group/svelte/formatting.svelte";
import ButtonGroupSpaced from "../../../examples/components/button-group/svelte/spaced.svelte";
import ButtonGroupVertical from "../../../examples/components/button-group/svelte/vertical.svelte";
import CalendarBasic from "../../../examples/components/calendar/svelte/basic.svelte";
import CarouselBasic from "../../../examples/components/carousel/svelte/basic.svelte";
import CheckboxBasic from "../../../examples/components/checkbox/svelte/basic.svelte";
import CheckboxCustomMark from "../../../examples/components/checkbox/svelte/custom-mark.svelte";
import CheckboxButtonShape from "../../../examples/components/checkbox/svelte/button-shape.svelte";
import CheckboxDisabled from "../../../examples/components/checkbox/svelte/disabled.svelte";
import CheckboxIndeterminate from "../../../examples/components/checkbox/svelte/indeterminate.svelte";
import CheckboxControlled from "../../../examples/components/checkbox/svelte/controlled.svelte";
import CheckboxGroupBasic from "../../../examples/components/checkbox-group/svelte/basic.svelte";
import CheckboxGroupCustom from "../../../examples/components/checkbox-group/svelte/custom.svelte";
import CheckboxGroupDisabled from "../../../examples/components/checkbox-group/svelte/disabled.svelte";
import CheckboxGroupControlled from "../../../examples/components/checkbox-group/svelte/controlled.svelte";
import CollapsibleBasic from "../../../examples/components/collapsible/svelte/basic.svelte";
import CollapsibleDisabled from "../../../examples/components/collapsible/svelte/disabled.svelte";
import CollapsibleControlled from "../../../examples/components/collapsible/svelte/controlled.svelte";
import CollapsibleOpen from "../../../examples/components/collapsible/svelte/open.svelte";
import ColorPickerBasic from "../../../examples/components/color-picker/svelte/basic.svelte";
import ColorPickerComposed from "../../../examples/components/color-picker/svelte/composed.svelte";
import ComboboxBasic from "../../../examples/components/combobox/svelte/basic.svelte";
import ComboboxGroups from "../../../examples/components/combobox/svelte/groups.svelte";
import CommandBasic from "../../../examples/components/command/svelte/basic.svelte";
import DateInputBasic from "../../../examples/components/date-input/svelte/basic.svelte";
import DatePickerBasic from "../../../examples/components/date-picker/svelte/basic.svelte";
import DialogBasic from "../../../examples/components/dialog/svelte/basic.svelte";
import DrawerRight from "../../../examples/components/drawer/svelte/right.svelte";
import FieldBasic from "../../../examples/components/field/svelte/basic.svelte";
import FieldDisabled from "../../../examples/components/field/svelte/disabled.svelte";
import FieldInvalid from "../../../examples/components/field/svelte/invalid.svelte";
import FieldInput from "../../../examples/components/field/svelte/input.svelte";
import FileInputBasic from "../../../examples/components/file-input/svelte/basic.svelte";
import FileInputDisabled from "../../../examples/components/file-input/svelte/disabled.svelte";
import FileInputMultipleDropzone from "../../../examples/components/file-input/svelte/multiple-dropzone.svelte";
import FileInputPage from "../../../examples/components/file-input/svelte/page.svelte";
import FileInputConstraints from "../../../examples/components/file-input/svelte/constraints.svelte";
import HoverCardBasic from "../../../examples/components/hover-card/svelte/basic.svelte";
import HoverCardPlacement from "../../../examples/components/hover-card/svelte/placement.svelte";
import HoverCardFocus from "../../../examples/components/hover-card/svelte/focus.svelte";
import HoverCardControlled from "../../../examples/components/hover-card/svelte/controlled.svelte";
import ImageCropperBasic from "../../../examples/components/image-cropper/svelte/basic.svelte";
import InputBasic from "../../../examples/components/input/svelte/basic.svelte";
import InputControlled from "../../../examples/components/input/svelte/controlled.svelte";
import InputClearable from "../../../examples/components/input/svelte/clearable.svelte";
import InputClearableToggled from "../../../examples/components/input/svelte/clearable-toggled.svelte";
import InputInvalid from "../../../examples/components/input/svelte/invalid.svelte";
import LabelBasic from "../../../examples/components/label/svelte/basic.svelte";
import LabelDisabled from "../../../examples/components/label/svelte/disabled.svelte";
import LabelRequired from "../../../examples/components/label/svelte/required.svelte";
import ListboxBasic from "../../../examples/components/listbox/svelte/basic.svelte";
import MenuBasic from "../../../examples/components/menu/svelte/basic.svelte";
import MenuRadioGroup from "../../../examples/components/menu/svelte/radio-group.svelte";
import MenubarBasic from "../../../examples/components/menubar/svelte/basic.svelte";
import MeterBasic from "../../../examples/components/meter/svelte/basic.svelte";
import MeterRender from "../../../examples/components/meter/svelte/render.svelte";
import MeterFormat from "../../../examples/components/meter/svelte/format.svelte";
import MeterOutOfRange from "../../../examples/components/meter/svelte/out-of-range.svelte";
import MeterThresholds from "../../../examples/components/meter/svelte/thresholds.svelte";
import NavigationMenuBasic from "../../../examples/components/navigation-menu/svelte/basic.svelte";
import NavigationMenuCustomRendering from "../../../examples/components/navigation-menu/svelte/custom-rendering.svelte";
import NumberInputBasic from "../../../examples/components/number-input/svelte/basic.svelte";
import NumberInputStates from "../../../examples/components/number-input/svelte/states.svelte";
import NumberInputFormatted from "../../../examples/components/number-input/svelte/formatted.svelte";
import NumberInputEmpty from "../../../examples/components/number-input/svelte/empty.svelte";
import NumberInputDecimal from "../../../examples/components/number-input/svelte/decimal.svelte";
import OtpInputBasic from "../../../examples/components/otp-input/svelte/basic.svelte";
import OtpInputDisabled from "../../../examples/components/otp-input/svelte/disabled.svelte";
import OtpInputReadonly from "../../../examples/components/otp-input/svelte/readonly.svelte";
import OtpInputControlled from "../../../examples/components/otp-input/svelte/controlled.svelte";
import OtpInputAlphanumeric from "../../../examples/components/otp-input/svelte/alphanumeric.svelte";
import PaginationBasic from "../../../examples/components/pagination/svelte/basic.svelte";
import PaginationDisabled from "../../../examples/components/pagination/svelte/disabled.svelte";
import PaginationClamped from "../../../examples/components/pagination/svelte/clamped.svelte";
import PaginationSiblings from "../../../examples/components/pagination/svelte/siblings.svelte";
import PaginationTruncated from "../../../examples/components/pagination/svelte/truncated.svelte";
import PasswordInputBasic from "../../../examples/components/password-input/svelte/basic.svelte";
import PasswordInputDisabled from "../../../examples/components/password-input/svelte/disabled.svelte";
import PasswordInputVisible from "../../../examples/components/password-input/svelte/visible.svelte";
import PasswordInputControlled from "../../../examples/components/password-input/svelte/controlled.svelte";
import PopoverBasic from "../../../examples/components/popover/svelte/basic.svelte";
import PopoverDisabled from "../../../examples/components/popover/svelte/disabled.svelte";
import PopoverPlacement from "../../../examples/components/popover/svelte/placement.svelte";
import PreferencesBasic from "../../../examples/components/preferences/svelte/basic.svelte";
import PopoverModal from "../../../examples/components/popover/svelte/modal.svelte";
import ProgressBasic from "../../../examples/components/progress/svelte/basic.svelte";
import ProgressRender from "../../../examples/components/progress/svelte/render.svelte";
import ProgressFormat from "../../../examples/components/progress/svelte/format.svelte";
import ProgressClamped from "../../../examples/components/progress/svelte/clamped.svelte";
import ProgressRange from "../../../examples/components/progress/svelte/range.svelte";
import ProgressZero from "../../../examples/components/progress/svelte/zero.svelte";
import ProgressIndeterminate from "../../../examples/components/progress/svelte/indeterminate.svelte";
import RadioBasic from "../../../examples/components/radio/svelte/basic.svelte";
import RadioCustomMarks from "../../../examples/components/radio/svelte/custom-marks.svelte";
import RadioRtl from "../../../examples/components/radio/svelte/rtl.svelte";
import RadioDisabled from "../../../examples/components/radio/svelte/disabled.svelte";
import RadioHorizontal from "../../../examples/components/radio/svelte/horizontal.svelte";
import RadioControlled from "../../../examples/components/radio/svelte/controlled.svelte";
import RatingBasic from "../../../examples/components/rating/svelte/basic.svelte";
import RatingMax from "../../../examples/components/rating/svelte/max.svelte";
import RatingDisabled from "../../../examples/components/rating/svelte/disabled.svelte";
import RatingReadonly from "../../../examples/components/rating/svelte/readonly.svelte";
import RatingHalf from "../../../examples/components/rating/svelte/half.svelte";
import ResizableBasic from "../../../examples/components/resizable/svelte/basic.svelte";
import ScrollAreaVertical from "../../../examples/components/scroll-area/svelte/vertical.svelte";
import ScrollAreaFits from "../../../examples/components/scroll-area/svelte/fits.svelte";
import ScrollAreaBoth from "../../../examples/components/scroll-area/svelte/both.svelte";
import ScrollAreaHorizontal from "../../../examples/components/scroll-area/svelte/horizontal.svelte";
import SegmentedControlBasic from "../../../examples/components/segmented-control/svelte/basic.svelte";
import SegmentedControlRtl from "../../../examples/components/segmented-control/svelte/rtl.svelte";
import SegmentedControlDisabled from "../../../examples/components/segmented-control/svelte/disabled.svelte";
import SegmentedControlControlled from "../../../examples/components/segmented-control/svelte/controlled.svelte";
import SelectBasic from "../../../examples/components/select/svelte/basic.svelte";
import SelectDisabled from "../../../examples/components/select/svelte/disabled.svelte";
import SelectGroups from "../../../examples/components/select/svelte/groups.svelte";
import SelectMultiple from "../../../examples/components/select/svelte/multiple.svelte";
import SelectControlled from "../../../examples/components/select/svelte/controlled.svelte";
import SelectAsyncSearch from "../../../examples/components/select/svelte/async-search.svelte";
import SelectController from "../../../examples/components/select/svelte/controller.svelte";
import SelectCustomRendering from "../../../examples/components/select/svelte/custom-rendering.svelte";
import SeparatorHorizontal from "../../../examples/components/separator/svelte/horizontal.svelte";
import SliderBasic from "../../../examples/components/slider/svelte/basic.svelte";
import SliderDisabled from "../../../examples/components/slider/svelte/disabled.svelte";
import SliderRtl from "../../../examples/components/slider/svelte/rtl.svelte";
import SliderStep from "../../../examples/components/slider/svelte/step.svelte";
import SortableVertical from "../../../examples/components/sortable/svelte/vertical.svelte";
import SortableGapSpeed from "../../../examples/components/sortable/svelte/gap-speed.svelte";
import SortableDistance from "../../../examples/components/sortable/svelte/distance.svelte";
import SortableDisabled from "../../../examples/components/sortable/svelte/disabled.svelte";
import SortableHorizontal from "../../../examples/components/sortable/svelte/horizontal.svelte";
import SwitchBasic from "../../../examples/components/switch/svelte/basic.svelte";
import SwitchCustomMark from "../../../examples/components/switch/svelte/custom-mark.svelte";
import SwitchKeyboard from "../../../examples/components/switch/svelte/keyboard.svelte";
import SwitchDisabled from "../../../examples/components/switch/svelte/disabled.svelte";
import SwitchControlled from "../../../examples/components/switch/svelte/controlled.svelte";
import TableSortable from "../../../examples/components/table/svelte/sortable.svelte";
import TabsBasic from "../../../examples/components/tabs/svelte/basic.svelte";
import TabsMissingValue from "../../../examples/components/tabs/svelte/missing-value.svelte";
import TabsVertical from "../../../examples/components/tabs/svelte/vertical.svelte";
import TabsManual from "../../../examples/components/tabs/svelte/manual.svelte";
import TabsControlled from "../../../examples/components/tabs/svelte/controlled.svelte";
import TextareaBasic from "../../../examples/components/textarea/svelte/basic.svelte";
import TextareaStates from "../../../examples/components/textarea/svelte/states.svelte";
import TextareaClearable from "../../../examples/components/textarea/svelte/clearable.svelte";
import TextareaAutoresize from "../../../examples/components/textarea/svelte/autoresize.svelte";
import TextareaCount from "../../../examples/components/textarea/svelte/count.svelte";
import TimeInputBasic from "../../../examples/components/time-input/svelte/basic.svelte";
import TimeInputStates from "../../../examples/components/time-input/svelte/states.svelte";
import TimeInputControlled from "../../../examples/components/time-input/svelte/controlled.svelte";
import TimeInputSingleField from "../../../examples/components/time-input/svelte/single-field.svelte";
import TimeInputHour12 from "../../../examples/components/time-input/svelte/hour12.svelte";
import TimelineBasic from "../../../examples/components/timeline/svelte/basic.svelte";
import TimelineEmpty from "../../../examples/components/timeline/svelte/empty.svelte";
import TimelineTimes from "../../../examples/components/timeline/svelte/times.svelte";
import TimelineHorizontal from "../../../examples/components/timeline/svelte/horizontal.svelte";
import TimelineStatuses from "../../../examples/components/timeline/svelte/statuses.svelte";
import ToastBasic from "../../../examples/components/toast/svelte/basic.svelte";
import ToastSchedule from "../../../examples/components/toast/svelte/schedule.svelte";
import ToastPosition from "../../../examples/components/toast/svelte/position.svelte";
import ToastStatuses from "../../../examples/components/toast/svelte/statuses.svelte";
import ToggleBasic from "../../../examples/components/toggle/svelte/basic.svelte";
import ToggleDisabled from "../../../examples/components/toggle/svelte/disabled.svelte";
import ToggleControlled from "../../../examples/components/toggle/svelte/controlled.svelte";
import ToggleIconOnly from "../../../examples/components/toggle/svelte/icon-only.svelte";
import ToggleIcon from "../../../examples/components/toggle/svelte/icon.svelte";
import ToggleGroupBasic from "../../../examples/components/toggle-group/svelte/basic.svelte";
import ToggleGroupVerticalRtl from "../../../examples/components/toggle-group/svelte/vertical-rtl.svelte";
import ToggleGroupControlled from "../../../examples/components/toggle-group/svelte/controlled.svelte";
import ToggleGroupDisabled from "../../../examples/components/toggle-group/svelte/disabled.svelte";
import ToggleGroupMultiple from "../../../examples/components/toggle-group/svelte/multiple.svelte";
import TokenInputBasic from "../../../examples/components/token-input/svelte/basic.svelte";
import TokenInputSegments from "../../../examples/components/token-input/svelte/segments.svelte";
import ToolbarBasic from "../../../examples/components/toolbar/svelte/basic.svelte";
import ToolbarController from "../../../examples/components/toolbar/svelte/controller.svelte";
import ToolbarIcons from "../../../examples/components/toolbar/svelte/icons.svelte";
import ToolbarDisabled from "../../../examples/components/toolbar/svelte/disabled.svelte";
import ToolbarVertical from "../../../examples/components/toolbar/svelte/vertical.svelte";
import TooltipBasic from "../../../examples/components/tooltip/svelte/basic.svelte";
import TooltipOpenAtMount from "../../../examples/components/tooltip/svelte/open-at-mount.svelte";
import TooltipControlled from "../../../examples/components/tooltip/svelte/controlled.svelte";
import TooltipInstant from "../../../examples/components/tooltip/svelte/instant.svelte";
import TreeBasic from "../../../examples/components/tree/svelte/basic.svelte";
import TreeCheckboxes from "../../../examples/components/tree/svelte/checkboxes.svelte";
import TreeLazy from "../../../examples/components/tree/svelte/lazy.svelte";
import TreeGridBasic from "../../../examples/components/tree-grid/svelte/basic.svelte";
import TriggerMenuBasic from "../../../examples/components/trigger-menu/svelte/basic.svelte";
import VirtualListBasic from "../../../examples/components/virtual-list/svelte/basic.svelte";
import VirtualListRenderRow from "../../../examples/components/virtual-list/svelte/render-row.svelte";
import VirtualListOverscan from "../../../examples/components/virtual-list/svelte/overscan.svelte";
import VirtualListEmpty from "../../../examples/components/virtual-list/svelte/empty.svelte";
import VirtualListScrollToIndex from "../../../examples/components/virtual-list/svelte/scroll-to-index.svelte";
import WaterfallBasic from "../../../examples/components/waterfall/svelte/basic.svelte";
import WaterfallGap from "../../../examples/components/waterfall/svelte/gap.svelte";
import WaterfallColumns from "../../../examples/components/waterfall/svelte/columns.svelte";
import WaterfallVisible from "../../../examples/components/waterfall/svelte/visible.svelte";
import WaterfallTrace from "../../../examples/components/waterfall/svelte/trace.svelte";
import WaterfallZoom from "../../../examples/components/waterfall/svelte/zoom.svelte";

const EXAMPLES = [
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
  ["select/disabled", SelectDisabled],
  ["select/groups", SelectGroups],
  ["select/multiple", SelectMultiple],
  ["select/controlled", SelectControlled],
  ["select/async-search", SelectAsyncSearch],
  ["select/controller", SelectController],
  ["select/custom-rendering", SelectCustomRendering],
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
] as const;

afterEach(() => {
  document.body.innerHTML = "";
});

describe("generated Svelte examples", () => {
  it("has a port for every curated variant", () => {
    // Every example file on disk has an entry, and every entry names a file.
    const onDisk = Object.keys(import.meta.glob("../../../examples/components/*/svelte/*.svelte"))
      .map((path) => /components\/([^/]+)\/svelte\/([^/]+)\.svelte$/.exec(path))
      .filter((match): match is RegExpExecArray => match !== null)
      .map((match) => `${match[1]}/${match[2]}`);
    expect([...EXAMPLES.map(([name]) => name)].sort()).toEqual(onDisk.sort());
  });

  for (const [name, Example] of EXAMPLES) {
    it("compiles and mounts " + name, () => {
      const target = document.createElement("div");
      document.body.append(target);
      const app = mount(Example, { target });
      // Svelte 5 runs a mount's effects in a microtask, and the adapter places the
      // element in onMount, so settle them before asserting.
      flushSync();
      expect(target.querySelector("*")).not.toBeNull();
      flushSync(() => unmount(app));
      target.remove();
    });
  }
});
