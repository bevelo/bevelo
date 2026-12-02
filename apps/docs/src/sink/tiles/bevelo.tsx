import { useState } from "react";
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "@bevelo/react/accordion";
import { Button } from "@bevelo/react/button";
import {
  Calendar,
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
} from "@bevelo/react/calendar";
import { Checkbox } from "@bevelo/react/checkbox";
import {
  ColorPicker,
  ColorPickerArea,
  ColorPickerAreaCanvas,
  ColorPickerAreaThumb,
  ColorPickerSlider,
  ColorPickerSliderThumb,
  ColorPickerSwatch,
  ColorPickerSwatchItem,
  ColorPickerSwatches,
} from "@bevelo/react/color-picker";
import { DateInput } from "@bevelo/react/date-input";
import { DatePicker, DatePickerContent, DatePickerInput, DatePickerTrigger } from "@bevelo/react/date-picker";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@bevelo/react";
import { Field, FieldLabel } from "@bevelo/react/field";
import { Meter } from "@bevelo/react/meter";
import { NumberInput, NumberInputControl, NumberInputDecrement, NumberInputGroup, NumberInputIncrement } from "@bevelo/react/number-input";
import { OTPInput } from "@bevelo/react/otp-input";
import { Pagination } from "@bevelo/react/pagination";
import { Popover, PopoverClose, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from "@bevelo/react";
import { Progress } from "@bevelo/react/progress";
import { Radio, RadioGroup, RadioIndicator } from "@bevelo/react/radio";
import { Rating, RatingItem } from "@bevelo/react/rating";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@bevelo/react/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@bevelo/react/select";
import { Slider, SliderControl, SliderIndicator, SliderThumb, SliderTrack, SliderValue } from "@bevelo/react/slider";
import { Switch } from "@bevelo/react/switch";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@bevelo/react/tabs";
import { TimeInput } from "@bevelo/react/time-input";
import { Toggle } from "@bevelo/react/toggle";
import { Tree, TreeGroup, TreeItem, TreeItemIndicator, TreeItemLabel } from "@bevelo/react/tree";
import type { Tile } from "../bento/types";

function CalendarDemo() {
  const [value, setValue] = useState("2026-10-16");
  return (
    <div className="sink-card">
      <Calendar defaultMonth="2026-10" value={value} onValueChange={(v) => typeof v === "string" && setValue(v)}>
        <div className="sink-row" style={{ justifyContent: "space-between" }}>
          <CalendarPrevious className="sink-btn">‹</CalendarPrevious>
          <CalendarHeading />
          <CalendarNext className="sink-btn">›</CalendarNext>
        </div>
        <CalendarGrid>
          <CalendarWeekdays>{(i) => <CalendarWeekday index={i} />}</CalendarWeekdays>
          <CalendarWeeks>{(cell) => <CalendarDay value={cell.date} />}</CalendarWeeks>
        </CalendarGrid>
      </Calendar>
      <div className="sink-value">Selected: {value}</div>
    </div>
  );
}

function DateTimeDemo() {
  const [date, setDate] = useState<string | null>("2026-11-02");
  const [time, setTime] = useState<string | null>("09:30");
  return (
    <div className="sink-card">
      <Field>
        <FieldLabel className="sink-label">Departure date</FieldLabel>
        <DateInput value={date} onValueChange={setDate} />
      </Field>
      <Field>
        <FieldLabel className="sink-label">Departure time</FieldLabel>
        <TimeInput value={time} onValueChange={setTime} />
      </Field>
      <div className="sink-value">
        {date ?? "none"} · {time ?? "none"}
      </div>
    </div>
  );
}

function DatePickerDemo() {
  return (
    <div className="sink-card">
      <DatePicker defaultValue="2026-10-16">
        <div className="sink-row">
          <DatePickerInput />
          <DatePickerTrigger className="sink-btn">Pick</DatePickerTrigger>
        </div>
        <DatePickerContent>
          <Calendar>
            <div className="sink-row" style={{ justifyContent: "space-between" }}>
              <CalendarPrevious className="sink-btn">‹</CalendarPrevious>
              <CalendarHeading />
              <CalendarNext className="sink-btn">›</CalendarNext>
            </div>
            <CalendarGrid>
              <CalendarWeekdays>{(i) => <CalendarWeekday index={i} />}</CalendarWeekdays>
              <CalendarWeeks>{(cell) => <CalendarDay value={cell.date} />}</CalendarWeeks>
            </CalendarGrid>
          </Calendar>
        </DatePickerContent>
      </DatePicker>
    </div>
  );
}

function ControlsDemo() {
  const [checked, setChecked] = useState(true);
  const [pressed, setPressed] = useState(false);
  const [qty, setQty] = useState<number | undefined>(3);
  return (
    <div className="sink-card">
      <div className="sink-row">
        <Switch checked={checked} onCheckedChange={setChecked} />
        <span className="sink-label">{checked ? "Live alerts on" : "Paused"}</span>
      </div>
      <div className="sink-row">
        <Checkbox defaultChecked label="Send weekly digest" />
      </div>
      <div className="sink-row">
        <NumberInput value={qty} onValueChange={setQty} min={1} max={12}>
          <NumberInputGroup className="sink-row">
            <NumberInputDecrement className="sink-btn">−</NumberInputDecrement>
            <NumberInputControl className="sink-input" style={{ width: 64, textAlign: "center" }} />
            <NumberInputIncrement className="sink-btn">+</NumberInputIncrement>
          </NumberInputGroup>
        </NumberInput>
        <Toggle
          pressed={pressed}
          onPressedChange={setPressed}
          render={(p) => <button {...(p as Record<string, unknown>)} className="sink-btn" />}
        >
          {pressed ? "Starred" : "Star"}
        </Toggle>
      </div>
    </div>
  );
}

function SliderAndRatingDemo() {
  const [volume, setVolume] = useState(65);
  const [stars, setStars] = useState(4);
  return (
    <div className="sink-card">
      <Slider value={volume} onValueChange={setVolume}>
        <div className="sink-row" style={{ justifyContent: "space-between" }}>
          <span className="sink-label">Gain</span>
          <SliderValue className="sink-value" />
        </div>
        <SliderControl>
          <SliderTrack>
            <SliderIndicator />
          </SliderTrack>
          <SliderThumb />
        </SliderControl>
      </Slider>
      <div className="sink-row" style={{ justifyContent: "space-between" }}>
        <span className="sink-label">Quality</span>
        <Rating value={stars} onValueChange={setStars}>
          {[1, 2, 3, 4, 5].map((n) => (
            <RatingItem key={n} value={n} />
          ))}
        </Rating>
      </div>
    </div>
  );
}

function TabsAndSegmentedDemo() {
  const [view, setView] = useState("preview");
  return (
    <div className="sink-card">
      <SegmentedControl value={view} onValueChange={setView}>
        <SegmentedControlIndicator />
        <SegmentedControlItem value="preview">Preview</SegmentedControlItem>
        <SegmentedControlItem value="code">Code</SegmentedControlItem>
        <SegmentedControlItem value="tokens">Tokens</SegmentedControlItem>
      </SegmentedControl>
      <Tabs defaultValue="react">
        <TabsList>
          <TabsTab value="react">React</TabsTab>
          <TabsTab value="vue">Vue</TabsTab>
          <TabsTab value="svelte">Svelte</TabsTab>
        </TabsList>
        <TabsPanel value="react" className="sink-value">
          import {"{ Button }"} from "@bevelo/react"
        </TabsPanel>
        <TabsPanel value="vue" className="sink-value">
          import {"{ Button }"} from "@bevelo/vue"
        </TabsPanel>
        <TabsPanel value="svelte" className="sink-value">
          import {"{ Button }"} from "@bevelo/svelte"
        </TabsPanel>
      </Tabs>
    </div>
  );
}

function OverlaysDemo() {
  return (
    <div className="sink-card">
      <div className="sink-row">
        <Dialog>
          <DialogTrigger className="sink-btn" data-variant="solid">
            Open Dialog
          </DialogTrigger>
          <DialogContent>
            <DialogTitle>Publish release</DialogTitle>
            <DialogDescription>This publishes version 2.0 across packages.</DialogDescription>
            <DialogClose className="sink-btn">Close</DialogClose>
          </DialogContent>
        </Dialog>
        <Popover>
          <PopoverTrigger className="sink-btn">Popover</PopoverTrigger>
          <PopoverContent>
            <PopoverTitle>Quick status</PopoverTitle>
            <PopoverDescription>All builds green.</PopoverDescription>
            <PopoverClose className="sink-btn">Done</PopoverClose>
          </PopoverContent>
        </Popover>
      </div>
      <div className="sink-row">
        <Select defaultValue="en">
          <SelectTrigger className="sink-btn">
            <SelectValue placeholder="Language" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="en">English</SelectItem>
            <SelectItem value="zh">中文</SelectItem>
            <SelectItem value="ja">日本語</SelectItem>
          </SelectContent>
        </Select>
        <Button className="sink-btn" onClick={() => {}}>
          Ready
        </Button>
      </div>
    </div>
  );
}

function OTPAndRadioDemo() {
  const [role, setRole] = useState("editor");
  return (
    <div className="sink-card">
      <OTPInput length={4} value="4829" onChange={() => {}} label="Verification code" />
      <RadioGroup value={role} onValueChange={setRole}>
        <Radio value="viewer">
          <RadioIndicator /> Viewer
        </Radio>
        <Radio value="editor">
          <RadioIndicator /> Editor
        </Radio>
        <Radio value="admin">
          <RadioIndicator /> Admin
        </Radio>
      </RadioGroup>
    </div>
  );
}

function ProgressAndAccordionDemo() {
  return (
    <div className="sink-card">
      <Progress value={72} label="Bundle sync" showValue />
      <Meter value={42} max={100} label="Memory" />
      <Accordion defaultValue={["a"]}>
        <AccordionItem value="a">
          <AccordionHeader>
            <AccordionTrigger>Deterministic state</AccordionTrigger>
          </AccordionHeader>
          <AccordionPanel>Pure TypeScript state machines in core.</AccordionPanel>
        </AccordionItem>
      </Accordion>
    </div>
  );
}

function TreeAndPaginationDemo() {
  const [page, setPage] = useState(2);
  return (
    <div className="sink-card">
      <Tree defaultExpanded={["src"]}>
        <TreeItem value="src">
          <TreeItemLabel>
            <TreeItemIndicator /> src
          </TreeItemLabel>
          <TreeGroup>
            <TreeItem value="calendar">
              <TreeItemLabel>calendar.tsx</TreeItemLabel>
            </TreeItem>
            <TreeItem value="date-input">
              <TreeItemLabel>date-input.tsx</TreeItemLabel>
            </TreeItem>
          </TreeGroup>
        </TreeItem>
      </Tree>
      <Pagination page={page} pageCount={5} onPageChange={setPage} />
    </div>
  );
}

function ColorPickerDemo() {
  const [color, setColor] = useState("#006bff");
  return (
    <div className="sink-card">
      <ColorPicker value={color} onValueChange={setColor}>
        <ColorPickerArea style={{ width: "100%", height: 96, position: "relative" }}>
          <ColorPickerAreaCanvas />
          <ColorPickerAreaThumb />
        </ColorPickerArea>
        <ColorPickerSlider channel="hue">
          <ColorPickerSliderThumb />
        </ColorPickerSlider>
        <ColorPickerSwatches className="sink-row">
          {["#006bff", "#10b981", "#f59e0b", "#ef4444"].map((hex) => (
            <ColorPickerSwatchItem key={hex} value={hex}>
              <ColorPickerSwatch value={hex} />
            </ColorPickerSwatchItem>
          ))}
        </ColorPickerSwatches>
      </ColorPicker>
      <div className="sink-value">{color}</div>
    </div>
  );
}

export const tiles: Array<Tile & { uses: string[] }> = [
  {
    id: "pickers-calendar",
    title: "Calendar grid.",
    blurb: "Keyboard-roved days with month navigation.",
    size: "tall",
    tone: "white",
    Demo: CalendarDemo,
    uses: ["Calendar", "CalendarGrid", "CalendarDay"],
  },
  {
    id: "pickers-date-time",
    title: "Date & Time.",
    blurb: "Locale-ordered segments with ISO values.",
    tone: "paper",
    Demo: DateTimeDemo,
    uses: ["DateInput", "TimeInput", "Field"],
  },
  {
    id: "pickers-date-picker",
    title: "Date picker.",
    blurb: "Popover calendar paired with a segmented input.",
    tone: "white",
    Demo: DatePickerDemo,
    uses: ["DatePicker", "Calendar"],
  },
  {
    id: "forms-controls",
    title: "Switches & counters.",
    blurb: "Switch, Checkbox, NumberInput and Toggle.",
    tone: "butter",
    Demo: ControlsDemo,
    uses: ["Switch", "Checkbox", "NumberInput", "Toggle"],
  },
  {
    id: "forms-slider-rating",
    title: "Sliders & ratings.",
    blurb: "Continuous range and star selection.",
    tone: "sky",
    Demo: SliderAndRatingDemo,
    uses: ["Slider", "Rating"],
  },
  {
    id: "collections-tabs",
    title: "Tabs & segments.",
    blurb: "Animated indicator across options.",
    tone: "white",
    Demo: TabsAndSegmentedDemo,
    uses: ["Tabs", "SegmentedControl"],
  },
  {
    id: "overlays-layers",
    title: "Layers & menus.",
    blurb: "Dialog, Popover and Select sharing focus containment.",
    tone: "sage",
    Demo: OverlaysDemo,
    uses: ["Dialog", "Popover", "Select", "Button"],
  },
  {
    id: "forms-otp-radio",
    title: "Verification & roles.",
    blurb: "OTP slots and roving radio options.",
    tone: "white",
    Demo: OTPAndRadioDemo,
    uses: ["OTPInput", "RadioGroup", "Radio"],
  },
  {
    id: "collections-progress",
    title: "Status & disclosure.",
    blurb: "Progress, Meter and collapsible sections.",
    tone: "paper",
    Demo: ProgressAndAccordionDemo,
    uses: ["Progress", "Meter", "Accordion"],
  },
  {
    id: "collections-tree",
    title: "Tree & pagination.",
    blurb: "Nested file hierarchy and page controls.",
    tone: "white",
    Demo: TreeAndPaginationDemo,
    uses: ["Tree", "Pagination"],
  },
  {
    id: "pickers-color",
    title: "Color spectrum.",
    blurb: "Canvas saturation, hue slider and swatches.",
    tone: "white",
    Demo: ColorPickerDemo,
    uses: ["ColorPicker"],
  },
];
