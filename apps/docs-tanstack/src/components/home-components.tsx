"use client";

import {
  Accordion,
  Calendar,
  ColorPicker,
  Command,
  NumberInput,
  OtpInput,
  Rating,
  Resizable,
  SegmentedControl,
  Slider,
  Switch,
  Tabs,
  TokenInput,
  Toolbar,
  Tree,
} from "@ui-kit/react";
import type { PrimitiveToken as Token } from "@ui-kit/core/token-input";
import type { ToolbarItem, TreeItem } from "@ui-kit/core";
import { useState } from "react";

function AccordionDemo() {
  return (
    <Accordion
      id="home-accordion"
      defaultValue={["shipping"]}
      items={[
        {
          value: "shipping",
          label: "Shipping",
          content: ["Orders leave the warehouse within two working days."],
        },
        {
          value: "returns",
          label: "Returns",
          content: ["Anything unopened can come back within 30 days."],
        },
        {
          value: "support",
          label: "Support",
          content: ["Messages are answered within one working day."],
        },
      ]}
    />
  );
}

function CalendarDemo() {
  const [selected, setSelected] = useState({ year: 2024, month: 2, day: 14 });
  return (
    <Calendar
      month={{ year: 2024, month: 2, day: 1 }}
      today={{ year: 2024, month: 2, day: 14 }}
      selected={selected}
      onSelect={setSelected}
    />
  );
}

function ColorDemo() {
  const [color, setColor] = useState("#3b82f6");
  return <ColorPicker label="Brand colour" value={color} onValueChange={setColor} />;
}

function CommandDemo() {
  const [open, setOpen] = useState(true);
  const [last, setLast] = useState("nothing run yet");
  return (
    <div className="flex w-full flex-col gap-2">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-fit border border-foreground/20 bg-background px-3 py-1.5 font-mono text-[12px] text-foreground outline-none transition-colors hover:bg-foreground/[0.06] focus-visible:outline-2 focus-visible:outline-blue"
      >
        Open command palette
      </button>
      <p className="font-mono text-[11px] text-muted-foreground">last run: {last}</p>
      <Command
        open={open}
        onOpenChange={setOpen}
        onRun={(id) => setLast(id)}
        groups={[
          {
            id: "file",
            label: "File",
            items: [
              { id: "new-file", label: "New file", shortcut: "mod+n" },
              { id: "open", label: "Open", shortcut: "mod+o" },
              { id: "save", label: "Save", shortcut: "mod+s" },
            ],
          },
          {
            id: "edit",
            label: "Edit",
            items: [
              { id: "undo", label: "Undo", shortcut: "mod+z" },
              { id: "redo", label: "Redo", shortcut: "mod+shift+z" },
            ],
          },
        ]}
      />
    </div>
  );
}

function NumberInputDemo() {
  const [value, setValue] = useState<number | undefined>(2);
  return (
    <NumberInput
      label="Quantity"
      min={0}
      value={value}
      onValueChange={setValue}
    />
  );
}

function OTPDemo() {
  const [code, setCode] = useState("");
  const [done, setDone] = useState("enter the six digits");
  return (
    <div className="flex flex-col gap-2">
      <OtpInput
        value={code}
        onValueChange={(next) => setCode(next)}
        onComplete={(complete) => setDone(complete)}
      />
      <p className="font-mono text-[11px] text-muted-foreground">{done}</p>
    </div>
  );
}

function RatingDemo() {
  const [value, setValue] = useState(0);
  return <Rating value={value} onValueChange={setValue} label="Rate the release" />;
}

function ResizableDemo() {
  const [log, setLog] = useState("drag or arrow a divider");
  return (
    <div className="flex h-44 w-full flex-col gap-2">
      <Resizable
        label="Editor layout"
        panels={[
          { id: "sidebar", defaultSize: 30, min: 15 },
          { id: "editor", defaultSize: 70 },
        ]}
        onResize={(sizes) => setLog(sizes.map((size) => `${size}%`).join(" / "))}
      >
        {["Sidebar", "Editor"]}
      </Resizable>
      <p className="font-mono text-[11px] text-muted-foreground">{log}</p>
    </div>
  );
}

function SegmentedDemo() {
  const [value, setValue] = useState("week");
  return (
    <SegmentedControl
      label="Range"
      value={value}
      onValueChange={setValue}
      items={[
        { value: "day", label: "Day" },
        { value: "week", label: "Week" },
        { value: "month", label: "Month" },
        { value: "year", label: "Year" },
      ]}
    />
  );
}

function SliderDemo() {
  const [value, setValue] = useState(40);
  return (
    <div className="flex w-full flex-col gap-1">
      <Slider label="Volume" value={value} onValueChange={setValue} step={5} />
      <p className="font-mono text-[11px] text-muted-foreground">{value}%</p>
    </div>
  );
}

function SwitchDemo() {
  const [checked, setChecked] = useState(true);
  return (
    <div className="flex flex-col gap-3">
      <Switch label="Email notifications" checked={checked} onCheckedChange={setChecked} />
      <Switch label="Marketing emails" defaultChecked />
      <Switch label="Locked setting" defaultChecked disabled />
    </div>
  );
}

function TabsDemo() {
  return (
    <Tabs
      label="Account"
      defaultValue="profile"
      items={[
        {
          value: "profile",
          label: "Profile",
          content: [{ tag: "p", children: ["Your name, email and avatar."] }],
        },
        {
          value: "billing",
          label: "Billing",
          content: [{ tag: "p", children: ["Plan, invoices and payment method."] }],
        },
        {
          value: "security",
          label: "Security",
          content: [{ tag: "p", children: ["Password, two-factor and sessions."] }],
        },
      ]}
    />
  );
}

function TokenInputDemo() {
  const [tokens, setTokens] = useState<Token[]>([
    { id: "design", label: "design" },
    { id: "frontend", label: "frontend" },
  ]);
  return (
    <TokenInput
      label="Teams"
      placeholder={'Try "des" or "ops"'}
      suggestions={["design", "frontend", "backend", "ops", "data"]}
      tokens={tokens}
      onTokensChange={(next) => setTokens([...next])}
    />
  );
}

function ToolbarDemo() {
  const [log, setLog] = useState("pick an action");
  const items: readonly ToolbarItem[] = [
    { value: "undo", label: "Undo" },
    { value: "redo", label: "Redo" },
    { value: "sep-1", label: "", disabled: true },
    { value: "cut", label: "Cut" },
    { value: "copy", label: "Copy" },
    { value: "paste", label: "Paste" },
  ];
  return (
    <div className="flex flex-col gap-2">
      <Toolbar label="Edit" items={items} onAction={setLog} />
      <p className="font-mono text-[11px] text-muted-foreground">last: {log}</p>
    </div>
  );
}

function TreeDemo() {
  const [selected, setSelected] = useState("readme.md");
  const items: readonly TreeItem[] = [
    {
      id: "src",
      label: "src",
      children: [
        {
          id: "components",
          label: "components",
          children: [
            { id: "button.ts", label: "button.ts" },
            { id: "tree.ts", label: "tree.ts" },
          ],
        },
        { id: "index.ts", label: "index.ts" },
      ],
    },
    { id: "docs", label: "docs", children: [{ id: "guide.md", label: "guide.md" }] },
    { id: "readme.md", label: "readme.md" },
  ];
  return (
    <Tree
      label="Project files"
      items={items}
      defaultExpanded={["src", "components"]}
      selected={selected}
      onSelect={setSelected}
    />
  );
}

export {
  AccordionDemo,
  CalendarDemo,
  ColorDemo,
  CommandDemo,
  NumberInputDemo,
  OTPDemo,
  RatingDemo,
  ResizableDemo,
  SegmentedDemo,
  SliderDemo,
  SwitchDemo,
  TabsDemo,
  TokenInputDemo,
  ToolbarDemo,
  TreeDemo,
};
