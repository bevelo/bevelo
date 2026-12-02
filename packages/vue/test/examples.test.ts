/// <reference types="vite-plus/client" />
// The generated Vue example tree, compiled and mounted.
//
// The examples package typechecks the React tree only (it is a React program), so
// the Vue examples are checked here instead: @vitejs/plugin-vue compiles every
// .vue file the way a real Vue host would, and mounting it shows the example is a
// real component of this adapter rather than a file on disk. The curated set is the one
// examples/scripts/generate-framework-examples.mjs writes.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { Component } from "vue";
import AccordionBasic from "../../../examples/components/accordion/vue/basic.vue";
import AccordionKeepMounted from "../../../examples/components/accordion/vue/keep-mounted.vue";
import AccordionDisabled from "../../../examples/components/accordion/vue/disabled.vue";
import AccordionControlled from "../../../examples/components/accordion/vue/controlled.vue";
import AccordionMultiple from "../../../examples/components/accordion/vue/multiple.vue";
import AlertDialogDecision from "../../../examples/components/alert-dialog/vue/decision.vue";
import AutocompleteBasic from "../../../examples/components/autocomplete/vue/basic.vue";
import AutocompleteAsync from "../../../examples/components/autocomplete/vue/async.vue";
import AutocompleteController from "../../../examples/components/autocomplete/vue/controller.vue";
import AutocompleteGroups from "../../../examples/components/autocomplete/vue/groups.vue";
import AutocompleteRecent from "../../../examples/components/autocomplete/vue/recent.vue";
import AutocompleteForm from "../../../examples/components/autocomplete/vue/form.vue";
import AvatarImage from "../../../examples/components/avatar/vue/image.vue";
import AvatarSizes from "../../../examples/components/avatar/vue/sizes.vue";
import AvatarBrokenSource from "../../../examples/components/avatar/vue/broken-source.vue";
import AvatarInitials from "../../../examples/components/avatar/vue/initials.vue";
import ButtonBasic from "../../../examples/components/button/vue/basic.vue";
import ButtonIcon from "../../../examples/components/button/vue/icon.vue";
import ButtonChildren from "../../../examples/components/button/vue/children.vue";
import ButtonPending from "../../../examples/components/button/vue/pending.vue";
import ButtonDisabled from "../../../examples/components/button/vue/disabled.vue";
import ButtonGroupHorizontal from "../../../examples/components/button-group/vue/horizontal.vue";
import ButtonGroupFormatting from "../../../examples/components/button-group/vue/formatting.vue";
import ButtonGroupSpaced from "../../../examples/components/button-group/vue/spaced.vue";
import ButtonGroupVertical from "../../../examples/components/button-group/vue/vertical.vue";
import CalendarBasic from "../../../examples/components/calendar/vue/basic.vue";
import CarouselBasic from "../../../examples/components/carousel/vue/basic.vue";
import CheckboxBasic from "../../../examples/components/checkbox/vue/basic.vue";
import CheckboxCustomMark from "../../../examples/components/checkbox/vue/custom-mark.vue";
import CheckboxButtonShape from "../../../examples/components/checkbox/vue/button-shape.vue";
import CheckboxDisabled from "../../../examples/components/checkbox/vue/disabled.vue";
import CheckboxIndeterminate from "../../../examples/components/checkbox/vue/indeterminate.vue";
import CheckboxControlled from "../../../examples/components/checkbox/vue/controlled.vue";
import CheckboxGroupBasic from "../../../examples/components/checkbox-group/vue/basic.vue";
import CheckboxGroupCustom from "../../../examples/components/checkbox-group/vue/custom.vue";
import CheckboxGroupDisabled from "../../../examples/components/checkbox-group/vue/disabled.vue";
import CheckboxGroupControlled from "../../../examples/components/checkbox-group/vue/controlled.vue";
import CollapsibleBasic from "../../../examples/components/collapsible/vue/basic.vue";
import CollapsibleDisabled from "../../../examples/components/collapsible/vue/disabled.vue";
import CollapsibleControlled from "../../../examples/components/collapsible/vue/controlled.vue";
import CollapsibleOpen from "../../../examples/components/collapsible/vue/open.vue";
import ColorPickerBasic from "../../../examples/components/color-picker/vue/basic.vue";
import ColorPickerComposed from "../../../examples/components/color-picker/vue/composed.vue";
import ComboboxBasic from "../../../examples/components/combobox/vue/basic.vue";
import ComboboxGroups from "../../../examples/components/combobox/vue/groups.vue";
import CommandBasic from "../../../examples/components/command/vue/basic.vue";
import DateInputBasic from "../../../examples/components/date-input/vue/basic.vue";
import DatePickerBasic from "../../../examples/components/date-picker/vue/basic.vue";
import DialogBasic from "../../../examples/components/dialog/vue/basic.vue";
import DrawerRight from "../../../examples/components/drawer/vue/right.vue";
import FieldBasic from "../../../examples/components/field/vue/basic.vue";
import FieldDisabled from "../../../examples/components/field/vue/disabled.vue";
import FieldInvalid from "../../../examples/components/field/vue/invalid.vue";
import FieldInput from "../../../examples/components/field/vue/input.vue";
import FileInputBasic from "../../../examples/components/file-input/vue/basic.vue";
import FileInputDisabled from "../../../examples/components/file-input/vue/disabled.vue";
import FileInputMultipleDropzone from "../../../examples/components/file-input/vue/multiple-dropzone.vue";
import FileInputPage from "../../../examples/components/file-input/vue/page.vue";
import FileInputConstraints from "../../../examples/components/file-input/vue/constraints.vue";
import HoverCardBasic from "../../../examples/components/hover-card/vue/basic.vue";
import HoverCardPlacement from "../../../examples/components/hover-card/vue/placement.vue";
import HoverCardFocus from "../../../examples/components/hover-card/vue/focus.vue";
import HoverCardControlled from "../../../examples/components/hover-card/vue/controlled.vue";
import ImageCropperBasic from "../../../examples/components/image-cropper/vue/basic.vue";
import InputBasic from "../../../examples/components/input/vue/basic.vue";
import InputControlled from "../../../examples/components/input/vue/controlled.vue";
import InputClearable from "../../../examples/components/input/vue/clearable.vue";
import InputClearableToggled from "../../../examples/components/input/vue/clearable-toggled.vue";
import InputInvalid from "../../../examples/components/input/vue/invalid.vue";
import LabelBasic from "../../../examples/components/label/vue/basic.vue";
import LabelDisabled from "../../../examples/components/label/vue/disabled.vue";
import LabelRequired from "../../../examples/components/label/vue/required.vue";
import ListboxBasic from "../../../examples/components/listbox/vue/basic.vue";
import MenuBasic from "../../../examples/components/menu/vue/basic.vue";
import MenuRadioGroup from "../../../examples/components/menu/vue/radio-group.vue";
import MenubarBasic from "../../../examples/components/menubar/vue/basic.vue";
import MeterBasic from "../../../examples/components/meter/vue/basic.vue";
import MeterRender from "../../../examples/components/meter/vue/render.vue";
import MeterFormat from "../../../examples/components/meter/vue/format.vue";
import MeterOutOfRange from "../../../examples/components/meter/vue/out-of-range.vue";
import MeterThresholds from "../../../examples/components/meter/vue/thresholds.vue";
import NavigationMenuBasic from "../../../examples/components/navigation-menu/vue/basic.vue";
import NavigationMenuCustomRendering from "../../../examples/components/navigation-menu/vue/custom-rendering.vue";
import NumberInputBasic from "../../../examples/components/number-input/vue/basic.vue";
import NumberInputStates from "../../../examples/components/number-input/vue/states.vue";
import NumberInputFormatted from "../../../examples/components/number-input/vue/formatted.vue";
import NumberInputEmpty from "../../../examples/components/number-input/vue/empty.vue";
import NumberInputDecimal from "../../../examples/components/number-input/vue/decimal.vue";
import OtpInputBasic from "../../../examples/components/otp-input/vue/basic.vue";
import OtpInputDisabled from "../../../examples/components/otp-input/vue/disabled.vue";
import OtpInputReadonly from "../../../examples/components/otp-input/vue/readonly.vue";
import OtpInputControlled from "../../../examples/components/otp-input/vue/controlled.vue";
import OtpInputAlphanumeric from "../../../examples/components/otp-input/vue/alphanumeric.vue";
import PaginationBasic from "../../../examples/components/pagination/vue/basic.vue";
import PaginationDisabled from "../../../examples/components/pagination/vue/disabled.vue";
import PaginationClamped from "../../../examples/components/pagination/vue/clamped.vue";
import PaginationSiblings from "../../../examples/components/pagination/vue/siblings.vue";
import PaginationTruncated from "../../../examples/components/pagination/vue/truncated.vue";
import PasswordInputBasic from "../../../examples/components/password-input/vue/basic.vue";
import PasswordInputDisabled from "../../../examples/components/password-input/vue/disabled.vue";
import PasswordInputVisible from "../../../examples/components/password-input/vue/visible.vue";
import PasswordInputControlled from "../../../examples/components/password-input/vue/controlled.vue";
import PopoverBasic from "../../../examples/components/popover/vue/basic.vue";
import PopoverDisabled from "../../../examples/components/popover/vue/disabled.vue";
import PopoverPlacement from "../../../examples/components/popover/vue/placement.vue";
import PreferencesBasic from "../../../examples/components/preferences/vue/basic.vue";
import PopoverModal from "../../../examples/components/popover/vue/modal.vue";
import ProgressBasic from "../../../examples/components/progress/vue/basic.vue";
import ProgressRender from "../../../examples/components/progress/vue/render.vue";
import ProgressFormat from "../../../examples/components/progress/vue/format.vue";
import ProgressClamped from "../../../examples/components/progress/vue/clamped.vue";
import ProgressRange from "../../../examples/components/progress/vue/range.vue";
import ProgressZero from "../../../examples/components/progress/vue/zero.vue";
import ProgressIndeterminate from "../../../examples/components/progress/vue/indeterminate.vue";
import RadioBasic from "../../../examples/components/radio/vue/basic.vue";
import RadioCustomMarks from "../../../examples/components/radio/vue/custom-marks.vue";
import RadioRtl from "../../../examples/components/radio/vue/rtl.vue";
import RadioDisabled from "../../../examples/components/radio/vue/disabled.vue";
import RadioHorizontal from "../../../examples/components/radio/vue/horizontal.vue";
import RadioControlled from "../../../examples/components/radio/vue/controlled.vue";
import RatingBasic from "../../../examples/components/rating/vue/basic.vue";
import RatingMax from "../../../examples/components/rating/vue/max.vue";
import RatingDisabled from "../../../examples/components/rating/vue/disabled.vue";
import RatingReadonly from "../../../examples/components/rating/vue/readonly.vue";
import RatingHalf from "../../../examples/components/rating/vue/half.vue";
import ResizableBasic from "../../../examples/components/resizable/vue/basic.vue";
import ScrollAreaVertical from "../../../examples/components/scroll-area/vue/vertical.vue";
import ScrollAreaFits from "../../../examples/components/scroll-area/vue/fits.vue";
import ScrollAreaBoth from "../../../examples/components/scroll-area/vue/both.vue";
import ScrollAreaHorizontal from "../../../examples/components/scroll-area/vue/horizontal.vue";
import SegmentedControlBasic from "../../../examples/components/segmented-control/vue/basic.vue";
import SegmentedControlRtl from "../../../examples/components/segmented-control/vue/rtl.vue";
import SegmentedControlDisabled from "../../../examples/components/segmented-control/vue/disabled.vue";
import SegmentedControlControlled from "../../../examples/components/segmented-control/vue/controlled.vue";
import SelectBasic from "../../../examples/components/select/vue/basic.vue";
import SelectDisabled from "../../../examples/components/select/vue/disabled.vue";
import SelectGroups from "../../../examples/components/select/vue/groups.vue";
import SelectMultiple from "../../../examples/components/select/vue/multiple.vue";
import SelectControlled from "../../../examples/components/select/vue/controlled.vue";
import SelectAsyncSearch from "../../../examples/components/select/vue/async-search.vue";
import SelectController from "../../../examples/components/select/vue/controller.vue";
import SelectCustomRendering from "../../../examples/components/select/vue/custom-rendering.vue";
import SeparatorHorizontal from "../../../examples/components/separator/vue/horizontal.vue";
import SliderBasic from "../../../examples/components/slider/vue/basic.vue";
import SliderDisabled from "../../../examples/components/slider/vue/disabled.vue";
import SliderRtl from "../../../examples/components/slider/vue/rtl.vue";
import SliderStep from "../../../examples/components/slider/vue/step.vue";
import SortableVertical from "../../../examples/components/sortable/vue/vertical.vue";
import SortableGapSpeed from "../../../examples/components/sortable/vue/gap-speed.vue";
import SortableDistance from "../../../examples/components/sortable/vue/distance.vue";
import SortableDisabled from "../../../examples/components/sortable/vue/disabled.vue";
import SortableHorizontal from "../../../examples/components/sortable/vue/horizontal.vue";
import SwitchBasic from "../../../examples/components/switch/vue/basic.vue";
import SwitchCustomMark from "../../../examples/components/switch/vue/custom-mark.vue";
import SwitchKeyboard from "../../../examples/components/switch/vue/keyboard.vue";
import SwitchDisabled from "../../../examples/components/switch/vue/disabled.vue";
import SwitchControlled from "../../../examples/components/switch/vue/controlled.vue";
import TableSortable from "../../../examples/components/table/vue/sortable.vue";
import TabsBasic from "../../../examples/components/tabs/vue/basic.vue";
import TabsMissingValue from "../../../examples/components/tabs/vue/missing-value.vue";
import TabsVertical from "../../../examples/components/tabs/vue/vertical.vue";
import TabsManual from "../../../examples/components/tabs/vue/manual.vue";
import TabsControlled from "../../../examples/components/tabs/vue/controlled.vue";
import TextareaBasic from "../../../examples/components/textarea/vue/basic.vue";
import TextareaStates from "../../../examples/components/textarea/vue/states.vue";
import TextareaClearable from "../../../examples/components/textarea/vue/clearable.vue";
import TextareaAutoresize from "../../../examples/components/textarea/vue/autoresize.vue";
import TextareaCount from "../../../examples/components/textarea/vue/count.vue";
import TimeInputBasic from "../../../examples/components/time-input/vue/basic.vue";
import TimeInputStates from "../../../examples/components/time-input/vue/states.vue";
import TimeInputControlled from "../../../examples/components/time-input/vue/controlled.vue";
import TimeInputSingleField from "../../../examples/components/time-input/vue/single-field.vue";
import TimeInputHour12 from "../../../examples/components/time-input/vue/hour12.vue";
import TimelineBasic from "../../../examples/components/timeline/vue/basic.vue";
import TimelineEmpty from "../../../examples/components/timeline/vue/empty.vue";
import TimelineTimes from "../../../examples/components/timeline/vue/times.vue";
import TimelineHorizontal from "../../../examples/components/timeline/vue/horizontal.vue";
import TimelineStatuses from "../../../examples/components/timeline/vue/statuses.vue";
import ToastBasic from "../../../examples/components/toast/vue/basic.vue";
import ToastSchedule from "../../../examples/components/toast/vue/schedule.vue";
import ToastPosition from "../../../examples/components/toast/vue/position.vue";
import ToastStatuses from "../../../examples/components/toast/vue/statuses.vue";
import ToggleBasic from "../../../examples/components/toggle/vue/basic.vue";
import ToggleDisabled from "../../../examples/components/toggle/vue/disabled.vue";
import ToggleControlled from "../../../examples/components/toggle/vue/controlled.vue";
import ToggleIconOnly from "../../../examples/components/toggle/vue/icon-only.vue";
import ToggleIcon from "../../../examples/components/toggle/vue/icon.vue";
import ToggleGroupBasic from "../../../examples/components/toggle-group/vue/basic.vue";
import ToggleGroupVerticalRtl from "../../../examples/components/toggle-group/vue/vertical-rtl.vue";
import ToggleGroupControlled from "../../../examples/components/toggle-group/vue/controlled.vue";
import ToggleGroupDisabled from "../../../examples/components/toggle-group/vue/disabled.vue";
import ToggleGroupMultiple from "../../../examples/components/toggle-group/vue/multiple.vue";
import TokenInputBasic from "../../../examples/components/token-input/vue/basic.vue";
import TokenInputSegments from "../../../examples/components/token-input/vue/segments.vue";
import ToolbarBasic from "../../../examples/components/toolbar/vue/basic.vue";
import ToolbarController from "../../../examples/components/toolbar/vue/controller.vue";
import ToolbarIcons from "../../../examples/components/toolbar/vue/icons.vue";
import ToolbarDisabled from "../../../examples/components/toolbar/vue/disabled.vue";
import ToolbarVertical from "../../../examples/components/toolbar/vue/vertical.vue";
import TooltipBasic from "../../../examples/components/tooltip/vue/basic.vue";
import TooltipOpenAtMount from "../../../examples/components/tooltip/vue/open-at-mount.vue";
import TooltipControlled from "../../../examples/components/tooltip/vue/controlled.vue";
import TooltipInstant from "../../../examples/components/tooltip/vue/instant.vue";
import TreeBasic from "../../../examples/components/tree/vue/basic.vue";
import TreeCheckboxes from "../../../examples/components/tree/vue/checkboxes.vue";
import TreeLazy from "../../../examples/components/tree/vue/lazy.vue";
import TreeGridBasic from "../../../examples/components/tree-grid/vue/basic.vue";
import TriggerMenuBasic from "../../../examples/components/trigger-menu/vue/basic.vue";
import VirtualListBasic from "../../../examples/components/virtual-list/vue/basic.vue";
import VirtualListRenderRow from "../../../examples/components/virtual-list/vue/render-row.vue";
import VirtualListOverscan from "../../../examples/components/virtual-list/vue/overscan.vue";
import VirtualListEmpty from "../../../examples/components/virtual-list/vue/empty.vue";
import VirtualListScrollToIndex from "../../../examples/components/virtual-list/vue/scroll-to-index.vue";
import WaterfallBasic from "../../../examples/components/waterfall/vue/basic.vue";
import WaterfallGap from "../../../examples/components/waterfall/vue/gap.vue";
import WaterfallColumns from "../../../examples/components/waterfall/vue/columns.vue";
import WaterfallVisible from "../../../examples/components/waterfall/vue/visible.vue";
import WaterfallTrace from "../../../examples/components/waterfall/vue/trace.vue";
import WaterfallZoom from "../../../examples/components/waterfall/vue/zoom.vue";

const EXAMPLES: readonly (readonly [string, Component])[] = [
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
];

afterEach(() => {
  document.body.innerHTML = "";
});

describe("generated Vue examples", () => {
  it("has a port for every curated variant", () => {
    // Every example file on disk has an entry, and every entry names a file.
    const onDisk = Object.keys(import.meta.glob("../../../examples/components/*/vue/*.vue"))
      .map((path) => /components\/([^/]+)\/vue\/([^/]+)\.vue$/.exec(path))
      .filter((match): match is RegExpExecArray => match !== null)
      .map((match) => `${match[1]}/${match[2]}`);
    expect([...EXAMPLES.map(([name]) => name)].sort()).toEqual(onDisk.sort());
  });

  for (const [name, Example] of EXAMPLES) {
    it("compiles and mounts " + name, () => {
      const wrapper = mount(Example);
      // The adapter places the instance element inside a container Vue owns, so
      // a mounted example always has at least one element below its root.
      expect(wrapper.element.querySelector("*")).not.toBeNull();
      wrapper.unmount();
    });
  }
});
