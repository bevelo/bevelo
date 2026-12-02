// The sink: bento tiles that each exercise one family of the kit at once.
//
// Ported from the reference docs' sink (ui-sdk-repo/apps/docs/app/sink): the
// tile shape is bento/types.ts, the frame (stage, error boundary, copy, uses
// tags) is bento/tile.tsx, and every family list below adapts
// tiles/forms.tsx, overlays.tsx, collections.tsx, motion.tsx, drag.tsx,
// language.tsx and reference.tsx. The demos are rewritten against @bevelo/react
// because the stack differs, not the ideas; each tile keeps the reference's id,
// lead-in title and tone where the idea survived the port.
//
// Two deliberate differences from the reference: uses tags are written by hand
// next to the demo instead of being read from a generated file
// (bento/uses.generated.ts), because this kit has no tile-uses script; and the
// registry is one module rather than a folder per family, because these demos
// are small enough to read together.
//
// One more, and it is the visible one: the reference's tiles this kit cannot
// build yet are kept in the grid as planned slots with an empty stage, rather
// than dropped, so the taxonomy stays whole. See the planned block before the
// registry.

import { Component, useEffect, useMemo, useRef, useState } from "react";
import type {
  ComponentType,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from "react";
import { announce, createGridFocus, formatFileSize, formatNumber } from "@bevelo/core";
import type { Child } from "@bevelo/core";
import type {
  AnnouncePriority,
  GridFocus,
  TableColumn,
  TableRow,
  TimelineItem,
  Token,
  TreeItem,
} from "@bevelo/core";
import {
  Accordion,
  AlertDialog,
  Autocomplete,
  Avatar,
  Button,
  Carousel,
  Checkbox,
  CheckboxGroup,
  Collapsible,
  Combobox,
  Command,
  DateInput,
  DatePicker,
  Dialog,
  DialogActions,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
  Drawer,
  FileInput,
  HoverCard,
  Input,
  Listbox,
  Menu,
  MenuContent,
  MenuGroup,
  MenuItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
  Menubar,
  Meter,
  NavigationMenu,
  NumberInput,
  OtpInput,
  Pagination,
  PasswordInput,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Progress,
  Rating,
  Resizable,
  ScrollArea,
  SegmentedControl,
  createInputController,
  createMenuController,
  createScrollAreaController,
  createVirtualListController,
  Select,
  Slider,
  Sortable,
  Switch,
  Table,
  Tabs,
  Textarea,
  Timeline,
  TokenInput,
  Toggle,
  ToggleGroup,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  Tree,
  VirtualList,
  toChildren,
} from "@bevelo/react";
// This app declares its dependencies on the adapters, not on the primitive
// packages, so the demos reach the primitives the way the kit does internally:
// through their source modules, the same relative-import seam the docs site uses
// for packages/styles.
// be the other way, and is out of this change's file scope.
import { animate, createScheduler, easeOutCubic } from "@bevelo/motion";
import {
  createPointerSensor,
  dropIndexAt,
  moveWithin,
  rectContains,
  rectIntersection,
  reorder,
  spatialMove,
  systemClock,
} from "@bevelo/dnd";
import type { Point, PointerSensorState, Rect } from "@bevelo/dnd";
import {
  addDays,
  dateOrder,
  formatDate,
  formatDateInput,
  generateMonthGrid,
  parseDateInput,
  weekdayNames,
} from "@bevelo/date";
import type { Weekday } from "@bevelo/date";
import { createShortcuts, formatShortcut } from "@bevelo/shortcuts";
import type { ShortcutInfo, Shortcuts } from "@bevelo/shortcuts";
import { Filter, matches } from "./filter";

/** How much of the grid a tile takes: one cell, two columns, two rows, or two by two. */
import { tiles as motionTiles } from "./tiles-motion";
import { formTiles } from "./tiles-forms";

export type TileSize = "s" | "wide" | "tall" | "large";

/** The tile's ground. Demos read the --tile-* variables, so they work on every tone. */
export type TileTone =
  | "white"
  | "paper"
  | "ink"
  | "blueprint"
  | "signal"
  | "sage"
  | "sky"
  | "butter";

/** The family a tile belongs to; the filter chips are exactly this list. */
export type TileFamily =
  | "forms"
  | "overlays"
  | "collections"
  | "motion"
  | "drag"
  | "language"
  | "reference";

export interface Tile {
  /** Unique, kebab-case, prefixed by its family, like "forms-checkout". */
  id: string;
  /** The bold run-in lead, one to four words ending with a period: "Pay the fare." */
  title: string;
  /** The quiet continuation: one short sentence. */
  blurb: string;
  family: TileFamily;
  size?: TileSize;
  tone?: TileTone;
  /**
   * The names a reader can search for. On a built tile these are the kit's own
   * names; on a planned tile they are the reference's, which is usually the
   * primitive this kit still lacks.
   */
  uses: readonly string[];
  /**
   * Marks a taxonomy slot the reference fills and this kit does not: the tile is
   * named, framed and searchable, but there is no demo to run. Planned tiles show
   * an empty stage and skip the error boundary, because nothing can fail.
   */
  planned?: true;
  /** The demo. Absent on a planned tile, which has no stage content to run. */
  Demo?: ComponentType;
}

/** The families, in the order the filter lists them. */
export const families: readonly { id: TileFamily; label: string }[] = [
  { id: "forms", label: "Forms" },
  { id: "overlays", label: "Overlays" },
  { id: "collections", label: "Collections" },
  { id: "motion", label: "Motion" },
  { id: "drag", label: "Drag" },
  { id: "language", label: "Language" },
  { id: "reference", label: "Reference" },
];

/**
 * The planned chip's value. Planned is not a family, because it cuts across all
 * of them; it is one more chip, and the scope test decides what it means.
 */
const PLANNED_CHIP = "planned";

/** What the filter offers: the seven families, then the planned tiles. */
const chips: readonly { id: string; label: string }[] = [
  ...families,
  { id: PLANNED_CHIP, label: "Planned" },
];

const cabinOptions = [
  { value: "inside", label: "Inside" },
  { value: "balcony", label: "Balcony" },
  { value: "suite", label: "Suite" },
];

const airportNames = ["Lisbon", "Porto", "Madrid", "Seville", "Bilbao", "Faro"];

const alertItems = [
  { id: "delays", label: "Delays", description: "Gate changes and late departures." },
  { id: "offers", label: "Offers", description: "A price drop on a saved route." },
  { id: "weather", label: "Weather", description: "Storms on the day you fly." },
  { id: "quiet", label: "Nothing routine", description: "Only what needs an answer." },
];

const amenityOptions = [
  { value: "wifi", label: "Wi-Fi" },
  { value: "pool", label: "Pool" },
  { value: "gym", label: "Gym" },
  { value: "desk", label: "Desk" },
  { value: "breakfast", label: "Breakfast" },
];

const chapters = [
  {
    value: "arrival",
    label: "1. Arrival",
    content: ["The harbour is a ten-minute walk from the terminal. Ferries leave from quay four."],
  },
  {
    value: "rooms",
    label: "2. Rooms",
    content: ["Rooms face either the water or the courtyard; the courtyard is quieter at night."],
  },
  {
    value: "food",
    label: "3. Food",
    content: ["Breakfast runs until eleven. The bakery on the corner opens at six."],
  },
  {
    value: "departure",
    label: "4. Departure",
    content: ["Check out by noon. Left luggage is free for the rest of the day."],
  },
];

const invoiceColumns: readonly TableColumn[] = [
  { id: "name", header: "Customer", sortable: true, width: 170 },
  { id: "amount", header: "Amount", kind: "number", sortable: true, width: 100 },
  { id: "date", header: "Issued", kind: "date", sortable: true, width: 110 },
];

const invoiceRows: readonly TableRow[] = [
  { id: "inv-1", cells: ["Ada Lovelace", "£1,240.00", "2026-03-04"] },
  { id: "inv-2", cells: ["Grace Hopper", "£980.00", "2026-02-18"] },
  { id: "inv-3", cells: ["Alan Turing", "£720.00", "2026-01-30"] },
];

const projectTree = [
  {
    id: "src",
    label: "src",
    children: [
      { id: "button.ts", label: "button.ts" },
      { id: "tree.ts", label: "tree.ts" },
    ],
  },
  {
    id: "docs",
    label: "docs",
    children: [{ id: "guide.md", label: "guide.md" }],
  },
  { id: "readme.md", label: "readme.md" },
];

const fruitOptions = [
  { value: "apple", label: "Apple" },
  { value: "pear", label: "Pear" },
  { value: "plum", label: "Plum" },
  { value: "cherry", label: "Cherry" },
];

const planRows = [
  { id: "guide", label: "Draft the guide" },
  { id: "tokens", label: "Audit the tokens" },
  { id: "motion", label: "Tune the motion" },
];

/**
 * The date shape the date fields take. Mirrored here for the same reason the
 * examples mirror it: a tile imports the React adapter, not the date package.
 */
interface CivilDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

const stops = [
  { id: "harbour", title: "Harbour", description: "Boats every twenty minutes.", time: "09:10" },
  {
    id: "bakery",
    title: "Bakery",
    description: "Cardamom buns, if you are early.",
    time: "10:05",
    status: "active" as const,
  },
  { id: "museum", title: "Museum", description: "Closed on Mondays.", time: "11:30" },
];

const cities = ["Lisbon", "Lisboa", "Porto", "Madrid", "Seville", "Bilbao"];

/** Case- and accent-insensitive matching, the reference's city search rule. */
const fold = (text: string): string =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const civil = (year: number, month: number, day: number): CivilDate => ({ year, month, day });

/**
 * A visible name for a control. A kit component names itself for assistive
 * technology through its label prop, but draws no label of its own — a field is
 * the host's job — so a tile that shows a labelled control supplies the name.
 */
function TileField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="tile-field">
      <span className="tile-label">{label}</span>
      {children}
    </div>
  );
}

/* ---------------------------------------------------------------------------
   forms — adapted from the reference's tiles/forms.tsx
   --------------------------------------------------------------------------- */

function Checkout() {
  const [nights, setNights] = useState(3);
  const [cabin, setCabin] = useState("balcony");
  const rate = cabin === "suite" ? 420 : cabin === "balcony" ? 310 : 240;
  return (
    <div className="tile-form">
      <TileField label="Passenger">
        <Input label="Passenger" defaultValue="Ada Lovelace" autocomplete="name" />
      </TileField>
      <div className="tile-row">
        <TileField label="Nights">
          <NumberInput
            label="Nights"
            defaultValue={3}
            min={1}
            max={14}
            onValueChange={(value) => setNights(value ?? 1)}
          />
        </TileField>
        <TileField label="Cabin">
          <Select
            label="Cabin"
            options={cabinOptions}
            defaultValue="balcony"
            onValueChange={(value) => {
              if (typeof value === "string") {
                setCabin(value);
              }
            }}
          />
        </TileField>
      </div>
      <p className="tile-note">{nights + " nights, cabin chosen"}</p>
      <p className="tile-big">{"£" + (nights * rate).toLocaleString("en-GB")}</p>
      <Button label="Pay deposit" onPress={() => undefined} />
    </div>
  );
}

function Verify() {
  const [code, setCode] = useState("");
  return (
    <div className="tile-form tile-centre">
      <TileField label="Verification code">
        <OtpInput label="Verification code" onValueChange={setCode} />
      </TileField>
      <p className="tile-note" data-log>
        {code === "" ? "six digits, any order" : "typed " + code.length + " of 6"}
      </p>
    </div>
  );
}

function FlightSearch() {
  const [picked, setPicked] = useState("nothing chosen");
  return (
    <div className="tile-form">
      <TileField label="Airport">
        <Autocomplete label="Airport" options={airportNames} onValueChange={setPicked} />
      </TileField>
      <p className="tile-note" data-log>
        {picked}
      </p>
    </div>
  );
}

function Alerts() {
  const [chosen, setChosen] = useState<string[]>(["delays"]);
  return (
    <div className="tile-form">
      <TileField label="Alerts">
        <CheckboxGroup label="Alerts" items={alertItems} value={chosen} onValueChange={setChosen} />
      </TileField>
      <p className="tile-note">
        {chosen.length === 0 ? "nothing selected" : chosen.length + " of " + alertItems.length + " on"}
      </p>
    </div>
  );
}

function NewPassword() {
  const [length, setLength] = useState(0);
  const [hasDigit, setHasDigit] = useState(false);
  return (
    <div className="tile-form">
      <TileField label="New password">
        <PasswordInput
          label="New password"
          onValueChange={(value) => {
            setLength(value.length);
            setHasDigit(/\d/.test(value));
          }}
        />
      </TileField>
      <ul className="tile-rules">
        <li data-met={length >= 10}>At least ten characters</li>
        <li data-met={hasDigit}>One digit</li>
      </ul>
    </div>
  );
}

function Nights() {
  const [nights, setNights] = useState(2);
  return (
    <div className="tile-form tile-centre">
      <p className="tile-note">Stay a little longer</p>
      <NumberInput
        label="Nights"
        defaultValue={2}
        min={1}
        max={9}
        onValueChange={(value) => setNights(value ?? 1)}
      />
      <p className="tile-big">{nights}</p>
    </div>
  );
}

function Amenities() {
  const [chosen, setChosen] = useState<string[]>([]);
  return (
    <div className="tile-form">
      <TileField label="Must-haves">
        <Select
          label="Must-haves"
          multiple
          options={amenityOptions}
          placeholder="Choose any"
          onValueChange={(value) => setChosen(Array.isArray(value) ? value : [])}
        />
      </TileField>
      <p className="tile-note">{chosen.length === 0 ? "no must-haves yet" : chosen.join(", ")}</p>
    </div>
  );
}

function AutoCheckIn() {
  return (
    <div className="tile-form tile-centre">
      <Switch label="Check in on time" defaultChecked onCheckedChange={() => undefined} />
      <p className="tile-note">We file the boarding pass for you.</p>
    </div>
  );
}

function FareRange() {
  const [fare, setFare] = useState(180);
  return (
    <div className="tile-form tile-centre">
      <p className="tile-note">Most you will pay</p>
      <p className="tile-big">{"£" + fare}</p>
      <Slider
        label="Fare ceiling"
        defaultValue={180}
        min={60}
        max={600}
        step={20}
        onValueChange={setFare}
      />
    </div>
  );
}

function RequestNote() {
  return (
    <div className="tile-form">
      <Textarea
        label="Note for the hotel"
        placeholder="Late arrival, a cot, anything else"
        rows={3}
        maxLength={80}
        showCount
        autoResize
      />
    </div>
  );
}

/** Cabin fares, in the order the reference offered them. */
const cabinFares: Readonly<Record<string, number>> = {
  inside: 240,
  balcony: 310,
  suite: 420,
};

function Cabin() {
  const [cabin, setCabin] = useState("balcony");
  const label = cabinOptions.find((option) => option.value === cabin)?.label ?? "Cabin";
  return (
    <div className="tile-form">
      <TileField label="Cabin">
        <SegmentedControl
          label="Cabin"
          value={cabin}
          items={cabinOptions}
          onValueChange={setCabin}
        />
      </TileField>
      <p className="tile-big">
        {"£" + (cabinFares[cabin] ?? 0)}
        <span className="tile-unit"> a night</span>
      </p>
      <p className="tile-note" data-log>
        {label + " cabin, priced as you pick"}
      </p>
    </div>
  );
}

const roomOptions = [
  { value: "single", label: "Single · £96" },
  { value: "double", label: "Double · £128" },
  { value: "suite", label: "Suite · £210" },
];

const roomRates: Readonly<Record<string, number>> = { single: 96, double: 128, suite: 210 };

function RoomType() {
  const [room, setRoom] = useState("double");
  const label = roomOptions.find((option) => option.value === room)?.label ?? "Room";
  return (
    <div className="tile-form">
      <TileField label="Room">
        <Select
          label="Room"
          options={roomOptions}
          value={room}
          onValueChange={(value) => {
            if (typeof value === "string") {
              setRoom(value);
            }
          }}
        />
      </TileField>
      <p className="tile-big">{"£" + (roomRates[room] ?? 0)}</p>
      <p className="tile-note" data-log>
        {label + " picked"}
      </p>
    </div>
  );
}

function Bags() {
  const [bags, setBags] = useState(1);
  const [priority, setPriority] = useState(false);
  const fee = bags * 24 + (priority ? 18 : 0);
  return (
    <div className="tile-form">
      <TileField label="Checked bags">
        <NumberInput
          label="Checked bags"
          value={bags}
          min={0}
          max={4}
          onValueChange={(value) => setBags(value ?? 0)}
        />
      </TileField>
      <Checkbox label="Priority handling" checked={priority} onCheckedChange={setPriority} />
      <p className="tile-note" data-log>
        {"£" + fee + " for " + bags + (bags === 1 ? " bag" : " bags")}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   overlays — adapted from the reference's tiles/overlays.tsx
   --------------------------------------------------------------------------- */

function Invite() {
  const [sent, setSent] = useState(false);
  return (
    <div className="tile-form tile-centre">
      <Dialog>
        <DialogTrigger>
          <button type="button" className="tile-trigger">
            Invite people
          </button>
        </DialogTrigger>
        <DialogContent>
          <DialogTitle>Invite to the trip</DialogTitle>
          <DialogDescription>They join with the role you pick below.</DialogDescription>
          <div className="tile-form">
            <TileField label="Email">
              <Input label="Email" type="email" placeholder="name@example.com" />
            </TileField>
          </div>
          <DialogActions>
            <DialogClose>Cancel</DialogClose>
            <Button label="Send invite" onPress={() => setSent(true)} />
          </DialogActions>
        </DialogContent>
      </Dialog>
      <p className="tile-note" data-log>
        {sent ? "one invite sent" : "no invite sent"}
      </p>
    </div>
  );
}

function DeleteTrip() {
  const [answer, setAnswer] = useState("nothing answered");
  const [open, setOpen] = useState(false);
  return (
    <div className="tile-form tile-centre">
      <button type="button" className="tile-trigger" onClick={() => setOpen(true)}>
        Delete the trip
      </button>
      <AlertDialog
        open={open}
        onOpenChange={setOpen}
        label="Delete the trip"
        description="The itinerary, notes and saved fares go with it."
        confirmLabel="Delete"
        cancelLabel="Keep"
        onConfirm={() => setAnswer("deleted")}
        onCancel={() => setAnswer("kept")}
        children={["This cannot be undone."]}
      />
      <p className="tile-note" data-log>
        {answer}
      </p>
    </div>
  );
}

function Schedule() {
  const [at, setAt] = useState("no time picked");
  return (
    <div className="tile-form tile-centre">
      <Popover placement="top">
        <PopoverTrigger>
          <button type="button" className="tile-trigger">
            Pick a time
          </button>
        </PopoverTrigger>
        <PopoverContent label="Departure date">
          <div className="tile-form">
            <TileField label="Date">
              <DatePicker
                label="Date"
                defaultValue={civil(2026, 4, 12)}
                onValueChange={(date) => {
                  if (date !== undefined) {
                    setAt(date.day + "/0" + date.month);
                  }
                }}
              />
            </TileField>
          </div>
        </PopoverContent>
      </Popover>
      <p className="tile-note" data-log>
        {at}
      </p>
    </div>
  );
}

function Review() {
  return (
    <div className="tile-row tile-centre">
      <Tooltip content="Approve the change">
        <TooltipTrigger>
          <button type="button" className="tile-trigger">
            Approve
          </button>
        </TooltipTrigger>
        <TooltipContent>Approve the change</TooltipContent>
      </Tooltip>
      <Tooltip content="Ask for one more pass">
        <TooltipTrigger>
          <button type="button" className="tile-trigger">
            Request changes
          </button>
        </TooltipTrigger>
        <TooltipContent>Ask for one more pass</TooltipContent>
      </Tooltip>
    </div>
  );
}

function Palette() {
  const [open, setOpen] = useState(false);
  const [last, setLast] = useState("nothing run");
  return (
    <div className="tile-form tile-centre">
      <button type="button" className="tile-trigger" onClick={() => setOpen(true)}>
        Open commands
      </button>
      <p className="tile-note" data-log>
        {last}
      </p>
      <Command
        open={open}
        onOpenChange={setOpen}
        onRun={setLast}
        groups={[
          {
            id: "trip",
            label: "Trip",
            items: [
              { id: "add-day", label: "Add a day", shortcut: "mod+d" },
              { id: "share", label: "Share itinerary" },
            ],
          },
          {
            id: "view",
            label: "View",
            items: [{ id: "map", label: "Show the map" }],
          },
        ]}
      />
    </div>
  );
}

function BuildLog() {
  const [open, setOpen] = useState(false);
  return (
    <div className="tile-form tile-centre">
      <button type="button" className="tile-trigger" onClick={() => setOpen(true)}>
        Pull up the log
      </button>
      <Drawer
        open={open}
        onOpenChange={setOpen}
        side="bottom"
        size={220}
        label="Build log"
        description="The last run, newest line last."
        children={["12:04 started", "12:05 329 modules transformed", "12:06 done in 283ms"]}
      />
    </div>
  );
}

function ReviewCard() {
  const [open, setOpen] = useState(false);
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  return (
    <div className="tile-form tile-centre">
      <button
        type="button"
        className="tile-trigger"
        ref={setTrigger}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      >
        Atlas Print
      </button>
      <HoverCard
        open={open}
        label="Atlas Print"
        anchor={() => trigger ?? undefined}
        placement="bottom"
        onOpenChange={setOpen}
        children={[
          {
            tag: "p",
            children: ["A two-person print shop. Invoices are sent on the first working day."],
          },
        ]}
      />
      <p className="tile-note">Hover or focus the name.</p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Three overlays the kit's menu, menubar, navigation-menu and tree primitives
   can now carry: an editor's menu bar, a workspace sidebar, and a file tree
   with a context menu.
   --------------------------------------------------------------------------- */

/** The code sheet the menu bar edits. */
const editorLines = [
  "export async function GET(req, { params }: Ctx) {",
  "  const project = await db.project.findUnique({",
  "    where: { slug: params.slug },",
  "  })",
  "  if (!project) return notFound()",
  "  return json(project, cache('5m'))",
];

/** The bar's menus, in the order the reference's editor listed them. */
const editorBar = [
  { value: "file", label: "File" },
  { value: "edit", label: "Edit" },
  { value: "view", label: "View" },
];

/** What File and Edit hold; the View menu is built from the toggles instead. */
function editorCommands(menu: string): ReactNode {
  if (menu === "edit") {
    return (
      <>
        <MenuItem value="undo" shortcut="mod+z">
          Undo
        </MenuItem>
        <MenuItem value="redo" shortcut="mod+shift+z">
          Redo
        </MenuItem>
        <MenuSeparator />
        <MenuItem value="find" shortcut="mod+shift+f">
          Find in project
        </MenuItem>
      </>
    );
  }
  if (menu === "file") {
    return (
      <>
        <MenuItem value="new-file" shortcut="mod+n">
          New file
        </MenuItem>
        <MenuSub>
          <MenuSubTrigger value="open">Open recent</MenuSubTrigger>
          <MenuSubContent>
            <MenuItem value="recent-route">api/projects.ts</MenuItem>
            <MenuItem value="recent-layout">web/layout.tsx</MenuItem>
            <MenuItem value="recent-infra">infra/main.tf</MenuItem>
          </MenuSubContent>
        </MenuSub>
        <MenuSeparator />
        <MenuItem value="save" shortcut="mod+s">
          Save
        </MenuItem>
      </>
    );
  }
  return null;
}

/** What each command reports when it runs. */
const commandNotes: Readonly<Record<string, string>> = {
  "new-file": "New file",
  "recent-route": "Opened api/projects.ts",
  "recent-layout": "Opened web/layout.tsx",
  "recent-infra": "Opened infra/main.tf",
  save: "Saved route.ts",
  undo: "Undid change",
  redo: "Redid change",
  find: "Searching project",
};

function Editor() {
  const [openMenu, setOpenMenu] = useState("");
  const [minimap, setMinimap] = useState(true);
  const [wrap, setWrap] = useState(false);
  const [numbers, setNumbers] = useState(true);
  const [density, setDensity] = useState("comfortable");
  const [last, setLast] = useState("nothing run yet");
  const [menu] = useState(() => createMenuController());
  const bar = useRef<HTMLDivElement | null>(null);

  // The View menu's checkboxes are controlled: the sheet behind the menu is the
  // state, so the menu cannot show a tick the page does not have.
  const viewItems = (): ReactNode => (
    <>
      <MenuItem value="minimap" kind="checkbox" checked={minimap}>
        Minimap
      </MenuItem>
      <MenuItem value="wrap" kind="checkbox" checked={wrap}>
        Word wrap
      </MenuItem>
      <MenuItem value="numbers" kind="checkbox" checked={numbers}>
        Line numbers
      </MenuItem>
      <MenuSeparator />
      <MenuGroup label="Density">
        <MenuItem value="compact" kind="radio" checked={density === "compact"}>
          Compact
        </MenuItem>
        <MenuItem value="comfortable" kind="radio" checked={density === "comfortable"}>
          Comfortable
        </MenuItem>
      </MenuGroup>
    </>
  );

  const run = (id: string): void => {
    if (id === "minimap") {
      setMinimap((value) => !value);
      setLast("Minimap " + (minimap ? "off" : "on"));
      return;
    }
    if (id === "wrap") {
      setWrap((value) => !value);
      setLast("Word wrap " + (wrap ? "off" : "on"));
      return;
    }
    if (id === "numbers") {
      setNumbers((value) => !value);
      setLast("Line numbers " + (numbers ? "off" : "on"));
      return;
    }
    if (id === "compact" || id === "comfortable") {
      setDensity(id);
      setLast(id + " density");
      return;
    }
    setLast(commandNotes[id] ?? id);
  };

  const items = openMenu === "view" ? viewItems() : editorCommands(openMenu);
  const menuLabel = editorBar.find((entry) => entry.value === openMenu)?.label ?? "Menu";

  return (
    <div className="ed">
      <div className="ed-bar" ref={bar}>
        <span className="ed-wordmark">relay</span>
        <Menubar
          label="Editor"
          items={editorBar}
          expanded={openMenu}
          onMenuOpen={(value) => {
            const next = openMenu === value ? "" : value;
            setOpenMenu(next);
            // The bar renders the triggers, so the panel opens anchored to the
            // button the bar reported.
            const anchor = bar.current?.querySelector<HTMLElement>(
              '[role="menuitem"][data-value="' + next + '"]',
            );
            if (next !== "" && anchor) {
              menu.open({ anchor });
            }
          }}
          onMenuClose={() => setOpenMenu("")}
        />
      </div>
      <Menu
        controller={menu}
        open={openMenu !== ""}
        label={menuLabel}
        onAction={run}
        onOpenChange={(open) => {
          if (!open) {
            setOpenMenu("");
          }
        }}
      >
        <MenuContent>{items}</MenuContent>
      </Menu>
      <div
        className="ed-sheet"
        data-numbers={numbers ? "true" : "false"}
        data-wrap={wrap ? "true" : "false"}
        data-density={density}
      >
        {numbers ? (
          <pre className="ed-gutter" aria-hidden="true">
            {editorLines.map((_line, index) => index + 1).join("\n")}
          </pre>
        ) : null}
        <pre className="ed-code">{editorLines.join("\n")}</pre>
        {minimap ? <span className="ed-minimap" aria-hidden="true" /> : null}
      </div>
      <p className="tile-note" data-log>
        {openMenu === "" ? last : last + " · " + menuLabel.toLowerCase() + " menu"}
      </p>
    </div>
  );
}

/** One section of the workspace sidebar and the destinations it opens. */
const workspaceSections = [
  {
    id: "projects",
    label: "Projects",
    entries: [
      { id: "northwind-web", label: "Northwind web", detail: "12 open" },
      { id: "atlas-api", label: "Atlas API", detail: "3 open" },
      { id: "field-notes", label: "Field notes", detail: "archived" },
    ],
  },
  {
    id: "deploys",
    label: "Deployments",
    entries: [
      { id: "staging", label: "Staging", detail: "52s ago" },
      { id: "production", label: "Production", detail: "2h ago" },
    ],
  },
  {
    id: "team",
    label: "Team",
    entries: [
      { id: "diego", label: "Diego Alvarez", detail: "owner" },
      { id: "noor", label: "Noor Haddad", detail: "reviewer" },
    ],
  },
];

function WorkspaceSidebar() {
  const [current, setCurrent] = useState("Northwind web");
  const [open, setOpen] = useState("projects");
  const items = workspaceSections.map((section) => ({
    id: section.id,
    label: section.label,
    content: toChildren(
      <div className="ws-panel">
        <p className="ws-panel-title">{section.label}</p>
        <ul className="ws-list">
          {section.entries.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                className="ws-link"
                data-current={entry.label === current ? "true" : undefined}
                onClick={() => setCurrent(entry.label)}
              >
                <span className="ws-link-name">{entry.label}</span>
                <span className="ws-link-detail">{entry.detail}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>,
    ),
  }));

  return (
    <div className="ws">
      <div className="ws-workspace">
        <span className="ws-ws-name">Northwind</span>
        <span className="ws-ws-plan">Pro workspace</span>
      </div>
      <NavigationMenu
        label="Workspace"
        orientation="vertical"
        items={items}
        onOpenChange={(id) => setOpen(id ?? "none")}
      />
      <p className="tile-note" data-log>
        {current + " · " + open + " section open"}
      </p>
      <div className="ws-user">
        <Avatar name="Diego Alvarez" size="sm" />
        <span className="ws-ws-text">
          <span className="ws-user-name">Diego Alvarez</span>
          <span className="ws-user-role">Owner</span>
        </span>
      </div>
    </div>
  );
}

/** The files the tree starts with; only leaf files can be deleted. */
const fileSeed: readonly TreeItem[] = [
  {
    id: "infra",
    label: "infra",
    expanded: true,
    children: [
      { id: "dockerfile", label: "Dockerfile" },
      { id: "deploy", label: "deploy.yml" },
      { id: "schema", label: "schema.prisma" },
    ],
  },
  {
    id: "docs",
    label: "docs",
    children: [{ id: "readme", label: "README.md" }],
  },
];

/** The menu's commands, with the glyph that stands in for an icon. */
const fileActions: ReactNode = (
  <>
    <MenuItem value="open" icon={<span className="ft-icon" aria-hidden="true">{"\u2192"}</span>}>
      Open
    </MenuItem>
    <MenuItem value="copy" icon={<span className="ft-icon" aria-hidden="true">{"\u29c9"}</span>}>
      Copy path
    </MenuItem>
    <MenuItem
      value="duplicate"
      icon={<span className="ft-icon" aria-hidden="true">{"\u29c9"}</span>}
    >
      Duplicate
    </MenuItem>
    <MenuSeparator />
    <MenuItem value="trash" icon={<span className="ft-icon" aria-hidden="true">{"\u00d7"}</span>}>
      Move to trash
    </MenuItem>
  </>
);

/** Rewrites the list that holds one id, leaving every other branch alone. */
function editLeaves(
  nodes: readonly TreeItem[],
  id: string,
  update: (siblings: readonly TreeItem[], index: number) => readonly TreeItem[],
): readonly TreeItem[] {
  const index = nodes.findIndex((node) => node.id === id);
  if (index >= 0) {
    return update(nodes, index);
  }
  return nodes.map((node) =>
    node.children === undefined
      ? node
      : { ...node, children: editLeaves(node.children, id, update) },
  );
}

/** The label of one row, wherever it sits. */
function treeLabel(nodes: readonly TreeItem[], id: string): string {
  for (const node of nodes) {
    if (node.id === id) {
      return node.label;
    }
    if (node.children !== undefined) {
      const found = treeLabel(node.children, id);
      if (found !== "") {
        return found;
      }
    }
  }
  return "";
}

/** A copy's name: deploy.yml becomes deploy-copy.yml. */
function copyName(label: string): string {
  const dot = label.lastIndexOf(".");
  return dot > 0
    ? label.slice(0, dot) + "-copy" + label.slice(dot)
    : label + "-copy";
}

function FileTree() {
  const [files, setFiles] = useState<readonly TreeItem[]>(fileSeed);
  const [selected, setSelected] = useState("dockerfile");
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [note, setNote] = useState("Right-click a file");
  const [menu] = useState(() => createMenuController());
  const root = useRef<HTMLDivElement | null>(null);

  /** Opens the menu on the row under the pointer, or under focus for a key. */
  const openOn = (target: EventTarget | null): boolean => {
    const row = target instanceof Element ? target.closest('[role="treeitem"]') : null;
    if (!(row instanceof HTMLElement)) {
      return false;
    }
    const id = row.dataset["id"];
    if (id === undefined) {
      return false;
    }
    setSelected(id);
    setMenuFor(id);
    menu.open({ anchor: row });
    return true;
  };

  const act = (action: string, id: string): void => {
    const label = treeLabel(files, id);
    if (action === "open") {
      setNote("Opened " + label);
      return;
    }
    if (action === "copy") {
      setNote("Copied infra/" + label);
      return;
    }
    if (action === "duplicate") {
      setFiles((current) =>
        editLeaves(current, id, (siblings, index) =>
          siblings.flatMap((node, position) =>
            position === index
              ? [node, { ...node, id: node.id + "-copy", label: copyName(node.label) }]
              : [node],
          ),
        ),
      );
      setNote("Duplicated " + label);
      return;
    }
    if (action === "trash") {
      setFiles((current) =>
        editLeaves(current, id, (siblings, index) =>
          siblings.filter((_node, position) => position !== index),
        ),
      );
      setNote("Moved " + label + " to trash");
    }
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) {
      return;
    }
    event.preventDefault();
    openOn(document.activeElement);
  };

  return (
    <div
      className="ft"
      ref={root}
      onContextMenu={(event) => {
        if (openOn(event.target)) {
          event.preventDefault();
        }
      }}
      onKeyDown={onKeyDown}
    >
      <p className="ft-head">
        <span className="ft-folder" aria-hidden="true" />
        infra
        <span className="ft-hint">Shift+F10</span>
      </p>
      <Tree
        label="Infra files"
        items={files}
        defaultExpanded={["infra"]}
        selected={selected}
        onSelect={setSelected}
      />
      <Menu
        controller={menu}
        open={menuFor !== null}
        label={menuFor === null ? "File" : treeLabel(files, menuFor)}
        onAction={(action) => {
          if (menuFor !== null) {
            act(action, menuFor);
          }
        }}
        onOpenChange={(open) => {
          if (!open) {
            setMenuFor(null);
          }
        }}
      >
        <MenuContent>{fileActions}</MenuContent>
      </Menu>
      <output className="ft-note">{note}</output>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   collections — adapted from the reference's tiles/collections.tsx
   --------------------------------------------------------------------------- */

function BookContents() {
  return (
    <Accordion id="sink-book-contents" type="multiple" defaultValue={["arrival"]} items={chapters} />
  );
}

function Library() {
  const [sorted, setSorted] = useState("nothing sorted");
  return (
    <div className="tile-form">
      <Table
        label="Invoices"
        columns={invoiceColumns}
        rows={invoiceRows}
        onSortChange={(sort) =>
          setSorted(sort === undefined ? "unsorted" : sort.id + " " + sort.direction)
        }
      />
      <p className="tile-note" data-log>
        {sorted}
      </p>
    </div>
  );
}

function ProjectTree() {
  const [selected, setSelected] = useState("readme.md");
  return (
    <div className="tile-form">
      <Tree
        label="Project files"
        items={projectTree}
        defaultExpanded={["src", "docs"]}
        selected={selected}
        onSelect={setSelected}
      />
    </div>
  );
}

function AccountTabs() {
  return (
    <Tabs
      label="Account"
      defaultValue="profile"
      items={[
        {
          value: "profile",
          label: "Profile",
          content: ["Your name and photo, shown wherever you comment."],
        },
        {
          value: "notify",
          label: "Alerts",
          content: ["Mentions arrive at once; the digest waits for the morning."],
        },
        {
          value: "billing",
          label: "Billing",
          content: ["Three seats in use. The next invoice is in April."],
        },
      ]}
    />
  );
}

function Pages() {
  const [page, setPage] = useState(3);
  return (
    <div className="tile-form tile-centre">
      <Pagination page={page} pageCount={8} onPageChange={setPage} />
      <p className="tile-note" data-log>
        {"page " + page + " of 8"}
      </p>
    </div>
  );
}

function Order() {
  const [chosen, setChosen] = useState<string[]>(["apple"]);
  return (
    <div className="tile-form">
      <Listbox
        label="Fruit to order"
        multiple
        options={fruitOptions}
        defaultValue={["apple"]}
        onValueChange={(next) => setChosen(Array.isArray(next) ? next : [])}
      />
      <p className="tile-note">{chosen.length + " chosen"}</p>
    </div>
  );
}

function Stops() {
  return <Timeline label="Stops" items={stops} />;
}

/** Ten thousand tracks, named from a short rotation of artists. */
const trackArtists = [
  "Aphex Twin",
  "Autechre",
  "Boards of Canada",
  "Burial",
  "Four Tet",
  "Jon Hopkins",
];

function TenThousand() {
  const listElement = useRef<HTMLElement | null>(null);
  const list = useMemo(() => createVirtualListController(), []);
  const [draft, setDraft] = useState("1");
  const [rendered, setRendered] = useState("");

  // The component owns its window; the host only reads it. Watching the
  // scroller's own data-visible attribute is how the tile proves the maths
  // without a second copy of the range.
  useEffect(() => {
    const root = listElement.current;
    if (root === null) {
      return;
    }
    const read = (): void => setRendered(root.getAttribute("data-visible") ?? "");
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ["data-visible"] });
    return () => observer.disconnect();
  }, []);

  const jump = (): void => {
    const parsed = Number.parseInt(draft, 10);
    if (!Number.isFinite(parsed)) {
      return;
    }
    const index = Math.min(9999, Math.max(0, parsed - 1));
    list.scrollToIndex(index, "start");
  };

  return (
    <div className="tile-form">
      <div className="tile-row" style={{ justifyContent: "stretch" }}>
        <Input
          label="Jump to track"
          value={draft}
          inputMode="numeric"
          onValueChange={setDraft}
          onEnter={jump}
        />
        <Button label="Jump" onPress={jump} />
      </div>
      <VirtualList
        ref={listElement}
        controller={list}
        label="Tracks"
        count={10000}
        itemSize={26}
        height={150}
        renderRow={(index) => (
          <span className="tile-track">
            <b>{String(index + 1).padStart(4, "0")}</b>
            {" " + (trackArtists[index % trackArtists.length] ?? "Unknown")}
          </span>
        )}
      />
      <p className="tile-note" data-log>
        {rendered === "" ? "window not measured yet" : "rendered rows " + rendered}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   The long scroll surface and the token field: the two collections demos whose
   primitives this kit already had (scroll-area, token-input) but never showed.
   --------------------------------------------------------------------------- */

/** Four verses of the song the scroller holds. */
const lyricsVerses = [
  {
    id: "verse-1",
    title: "Verse 1",
    lines: [
      { id: "l1", text: "Four in the morning, northbound on the coast road" },
      { id: "l2", text: "headlights folding into the rain" },
      { id: "l3", text: "you said the ferry leaves at seven" },
      { id: "l4", text: "so we drove the long way round again" },
    ],
  },
  {
    id: "verse-2",
    title: "Verse 2",
    lines: [
      { id: "l5", text: "The radio kept losing the station" },
      { id: "l6", text: "between the tunnels and the sea" },
      { id: "l7", text: "and every town we passed through" },
      { id: "l8", text: "kept a light on just for me" },
    ],
  },
  {
    id: "chorus",
    title: "Chorus",
    lines: [
      { id: "l9", text: "So hold the wheel a little longer" },
      { id: "l10", text: "hold the map against the glass" },
      { id: "l11", text: "the morning is a harbour" },
      { id: "l12", text: "and the harbour never lasts" },
    ],
  },
  {
    id: "verse-3",
    title: "Verse 3",
    lines: [
      { id: "l13", text: "By the quay the gulls were sleeping" },
      { id: "l14", text: "and the ticket desk was closed" },
      { id: "l15", text: "we drank the coffee from the machine" },
      { id: "l16", text: "and watched the water come and go" },
    ],
  },
];

function Lyrics() {
  const [saved, setSaved] = useState<readonly string[]>([]);
  const toggle = (id: string): void =>
    setSaved((current) =>
      current.includes(id) ? current.filter((line) => line !== id) : [...current, id],
    );

  return (
    <div className="ly">
      <p className="ly-head">
        <span className="ly-title">Four in the Morning, Northbound</span>
        <span className="ly-artist">Wren &amp; the Tidelines</span>
      </p>
      <div className="ly-scroll">
        {/* The scroller's content is a description tree, so the verses are plain
            elements: a kit button cannot live inside the scroll area's own DOM,
            and a plain button with an onClick is what the renderer can patch. */}
        <ScrollArea label="Lyrics" orientation="vertical">
          {lyricsVerses.map((verse) => (
            <section key={verse.id} className="ly-verse">
              <h4 className="ly-sticky">{verse.title}</h4>
              {verse.lines.map((line) => (
                <p key={line.id} className="ly-line" data-saved={saved.includes(line.id) ? "true" : undefined}>
                  <span className="ly-text">{line.text}</span>
                  <button
                    type="button"
                    className="ly-save"
                    aria-label={"Save the line: " + line.text}
                    // Description content writes attributes as given, so a
                    // boolean would become an empty attribute, not "false".
                    aria-pressed={saved.includes(line.id) ? "true" : "false"}
                    onClick={() => toggle(line.id)}
                  >
                    {saved.includes(line.id) ? "\u2605" : "\u2606"}
                  </button>
                </p>
              ))}
            </section>
          ))}
        </ScrollArea>
      </div>
      <p className="tile-note" data-log>
        {saved.length === 0
          ? "no line saved"
          : saved.length === 1
            ? "1 line saved"
            : saved.length + " lines saved"}
      </p>
    </div>
  );
}

/** The chapters a question can point at, as token suggestions. */
const chapterNames = chapters.map((chapter) => chapter.label);

function ChapterPrompt() {
  const [tokens, setTokens] = useState<readonly Token[]>([]);
  const [asked, setAsked] = useState("type a chapter, press Enter, then Ask");

  const ask = (): void => {
    if (tokens.length === 0) {
      setAsked("asked about the whole book");
      return;
    }
    setAsked(
      tokens.length === 1
        ? "asked about " + (tokens[0]?.label ?? "a chapter")
        : "asked about " + tokens.length + " chapters",
    );
  };

  return (
    <div className="tile-form">
      <span className="tile-label">A Thousand Small Weathers</span>
      <TokenInput
        label="Question about the book"
        placeholder="Type to add a chapter"
        tokens={tokens}
        suggestions={chapterNames}
        onTokensChange={setTokens}
      />
      <div className="cp-foot">
        <Button label="Ask" onPress={ask} />
        <p className="tile-note" data-log>
          {asked}
        </p>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   motion — adapted from the reference's tiles/motion.tsx
   --------------------------------------------------------------------------- */

function throwSlide(fare: string, unit: string): Child {
  // A slide with a size of its own. A carousel sized by a two-word slide is a
  // 36px strip, and its 36px overlay arrows then cover the words they sit over.
  return {
    tag: "div",
    attrs: { class: "throw-slide" },
    children: [
      { tag: "span", attrs: { class: "throw-fare" }, children: [fare] },
      { tag: "span", attrs: { class: "throw-unit" }, children: [unit] },
    ],
  };
}

function Throw() {
  const [index, setIndex] = useState(0);
  return (
    <div className="tile-form tile-centre">
      <Carousel
        label="Fares"
        children={[throwSlide("£180", "return"), throwSlide("£240", "return"), throwSlide("£310", "return")]}
        onIndexChange={setIndex}
        loop
      />
      <p className="tile-note" data-log>
        {"slide " + (index + 1) + " of 3"}
      </p>
    </div>
  );
}

function Gauge() {
  const [quarter, setQuarter] = useState("1");
  const percent = Number(quarter) * 25;
  return (
    <div className="tile-form">
      <Meter value={71} label="Storage used" valueText="14.2 GB of 20 GB" />
      <p className="tile-big">
        14.2<span className="tile-unit"> GB</span>
      </p>
      <Progress label="Upload" value={percent} showValue />
      <SegmentedControl
        label="Quarter"
        value={quarter}
        items={[
          { value: "1", label: "25%" },
          { value: "2", label: "50%" },
          { value: "3", label: "75%" },
          { value: "4", label: "100%" },
        ]}
        onValueChange={setQuarter}
      />
    </div>
  );
}

function Reveal() {
  return (
    <Collapsible
      id="sink-reveal"
      defaultOpen
      label="Release notes"
      children={[
        "1.4: keyboard table for every disclosure.",
        "1.3: ids are stable for the life of the instance.",
      ]}
    />
  );
}

function Dock() {
  const [range, setRange] = useState("week");
  return (
    <div className="tile-form tile-centre">
      <SegmentedControl
        label="Range"
        value={range}
        items={[
          { value: "day", label: "Day" },
          { value: "week", label: "Week" },
          { value: "month", label: "Month" },
        ]}
        onValueChange={setRange}
      />
      <p className="tile-note" data-log>
        {"last " + range}
      </p>
    </div>
  );
}

/** The three cards on the canvas, in the order they are laid out. */
const canvasCards = ["a", "b", "c"] as const;

function MotionCanvas() {
  const [picked, setPicked] = useState<string>("a");
  const [radius, setRadius] = useState(14);
  const canvas = useRef<HTMLDivElement | null>(null);
  // The values the last motion landed on, so the next one starts where the eye
  // last saw the card instead of snapping back to the stylesheet's default.
  const scales = useRef<Record<string, number>>({ a: 1, b: 0.78, c: 0.78 });
  const shownRadius = useRef(14);

  // The driver is the only piece that knows the user's motion preference, which
  // is why animate takes one instead of reading matchMedia itself.
  const driver = useMemo(
    () => ({
      scheduler: createScheduler(),
      reducedMotion: () =>
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    }),
    [],
  );

  const cards = (): HTMLElement[] => {
    const root = canvas.current;
    return root === null
      ? []
      : Array.from(root.querySelectorAll<HTMLElement>("[data-shape]"));
  };

  useEffect(() => {
    for (const card of cards()) {
      const id = card.dataset.shape ?? "";
      const target = id === picked ? 1 : 0.78;
      const from = scales.current[id] ?? 1;
      scales.current[id] = target;
      animate({
        from,
        to: target,
        spring: { stiffness: 320, damping: 24 },
        driver,
        onUpdate: (value) => {
          card.style.transform = "scale(" + value.toFixed(4) + ")";
        },
      });
    }
  }, [driver, picked]);

  useEffect(() => {
    const from = shownRadius.current;
    shownRadius.current = radius;
    const nodes = cards();
    animate({
      from,
      to: radius,
      durationMs: 180,
      easing: easeOutCubic,
      driver,
      onUpdate: (value) => {
        for (const node of nodes) {
          node.style.borderRadius = value.toFixed(2) + "px";
        }
      },
    });
  }, [driver, radius]);

  const board = {
    tag: "div",
    attrs: { class: "motion-canvas-board" },
    children: canvasCards.map((id) => ({
      tag: "button",
      key: id,
      attrs: {
        type: "button",
        class: "motion-canvas-shape",
        "data-shape": id,
        "data-selected": id === picked ? "true" : undefined,
        "aria-pressed": id === picked ? "true" : "false",
        "aria-label": "Card " + id.toUpperCase(),
      },
      on: {
        click: () => setPicked(id),
      },
      children: [id.toUpperCase()],
    })),
  };

  const inspector = {
    tag: "div",
    attrs: { class: "motion-canvas-inspector" },
    children: [
      { tag: "span", attrs: { class: "tile-label" }, children: ["Selected"] },
      { tag: "span", attrs: { class: "motion-canvas-name" }, children: [picked.toUpperCase()] },
      { tag: "span", attrs: { class: "tile-note" }, children: [radius + "px radius"] },
    ],
  };

  return (
    <div className="tile-form">
      <div className="motion-canvas" ref={canvas}>
        <Resizable
          label="Canvas split"
          panels={[
            { id: "board", defaultSize: 66, min: 40 },
            { id: "inspector", defaultSize: 34, min: 20 },
          ]}
          children={[board, inspector]}
        />
      </div>
      <TileField label="Corner radius">
        <Slider
          label="Corner radius"
          min={2}
          max={28}
          value={radius}
          onValueChange={setRadius}
        />
      </TileField>
      <p className="tile-note" data-log>
        {picked.toUpperCase() + " selected · " + radius + "px"}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Three motion demos: a timeline whose selection animates the detail pane, a
   page theme preview, and an outline re-nested by dragging sideways.
   --------------------------------------------------------------------------- */

/** One booking in the studio's day. */
interface StudioSlot {
  readonly id: string;
  readonly time: string;
  readonly title: string;
  readonly who: string;
  readonly detail: string;
}

/** A tuple, so the first slot is known to exist and the pane never falls back
 * to a placeholder card. */
const studioSlots: readonly [StudioSlot, ...StudioSlot[]] = [
  {
    id: "warm-up",
    time: "09:00",
    title: "Warm-up",
    who: "Ada",
    detail: "Two hours on the drum room; doors open at eight.",
  },
  {
    id: "track-a",
    time: "11:30",
    title: "Track A",
    who: "Bo",
    detail: "Vocal booth, bright chain, four takes before lunch.",
  },
  {
    id: "mixdown",
    time: "15:00",
    title: "Mixdown",
    who: "Cy",
    detail: "Stems to the desk; no overdubs after this pass.",
  },
];

function StudioBookings() {
  const [picked, setPicked] = useState("track-a");
  const pickedIndex = Math.max(
    0,
    studioSlots.findIndex((slot) => slot.id === picked),
  );
  const detail = studioSlots[pickedIndex] ?? studioSlots[0];
  const detailNode = useRef<HTMLElement | null>(null);
  const driver = useMemo(
    () => ({
      scheduler: createScheduler(),
      reducedMotion: () =>
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    }),
    [],
  );

  // The pane is described by the split's own child list, so the reference is how
  // motion reaches it: the description renderer hands back the node it patched.
  useEffect(() => {
    const node = detailNode.current;
    if (node === null) {
      return;
    }
    animate({
      from: 0,
      to: 1,
      durationMs: 220,
      easing: easeOutCubic,
      driver,
      onUpdate: (value) => {
        node.style.opacity = value.toFixed(3);
        node.style.transform = "translateY(" + ((1 - value) * 6).toFixed(2) + "px)";
      },
    });
  }, [driver, picked]);

  const slots = {
    tag: "div",
    attrs: {
      class: "tl-slots",
      role: "group",
      "aria-label": "Pick a booking",
    },
    children: studioSlots.map((slot) => ({
      tag: "button",
      key: slot.id,
      attrs: {
        type: "button",
        class: "tl-slot",
        "data-current": slot.id === picked ? "" : undefined,
        "aria-pressed": String(slot.id === picked),
      },
      on: { click: () => setPicked(slot.id) },
      children: [
        { tag: "span", attrs: { class: "tl-time" }, children: [slot.time] },
        {
          tag: "span",
          attrs: { class: "tl-name" },
          children: [slot.title + " · " + slot.who],
        },
      ],
    })),
  };

  const copy = {
    tag: "div",
    attrs: { class: "tl-detail" },
    ref: (element: Element | null) => {
      detailNode.current = element instanceof HTMLElement ? element : null;
    },
    children: [
      { tag: "span", attrs: { class: "tl-detail-who" }, children: [detail.who] },
      { tag: "span", attrs: { class: "tl-detail-text" }, children: [detail.detail] },
    ],
  };

  const rail: TimelineItem[] = studioSlots.map((slot, index) => ({
    id: slot.id,
    title: slot.title,
    description: slot.time + " · " + slot.who,
    status: index < pickedIndex ? "complete" : index === pickedIndex ? "active" : "pending",
  }));

  return (
    <div className="tl">
      <div className="tl-split">
        <Resizable
          label="Studio split"
          panels={[
            { id: "slots", defaultSize: 44, min: 28 },
            { id: "detail", defaultSize: 56, min: 28 },
          ]}
          children={[slots, copy]}
        />
      </div>
      <Timeline label="Studio day" items={rail} />
      <p className="tile-note" data-log>
        {detail.time + " " + detail.title + " · " + (pickedIndex + 1) + " of " + studioSlots.length}
      </p>
    </div>
  );
}

/** The page schemes the tile can force; auto clears the override. */
const pageSchemes = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "auto", label: "Auto" },
];

function PageTheme() {
  const [scheme, setScheme] = useState("auto");
  // The page's own attribute before this tile touched it, so unmounting puts the
  // document back the way it found it; and the value this tile last wrote, so a
  // theme chosen elsewhere while the tile was mounted is left alone.
  const previous = useRef<string | null>(null);
  const applied = useRef<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (previous.current === null) {
      previous.current = root.dataset["theme"] ?? "";
    }
    if (scheme === "auto") {
      delete root.dataset["theme"];
      applied.current = null;
      return;
    }
    root.dataset["theme"] = scheme;
    applied.current = scheme;
  }, [scheme]);

  useEffect(
    () => () => {
      const root = document.documentElement;
      const before = previous.current ?? "";
      const last = applied.current;
      const current = root.dataset["theme"] ?? "";
      if (last !== null && current !== last) {
        return;
      }
      if (before === "") {
        delete root.dataset["theme"];
      } else {
        root.dataset["theme"] = before;
      }
    },
    [],
  );

  return (
    <div className="tile-form">
      <SegmentedControl
        label="Page theme"
        value={scheme}
        items={pageSchemes}
        onValueChange={setScheme}
      />
      <div className="th-card">
        <span className="th-bar" aria-hidden="true" />
        <span className="th-text">
          <span className="th-title">Sunday market run</span>
          <span className="th-meta">Sat 9:30 · Mercado</span>
        </span>
      </div>
      <p className="tile-note" data-log>
        {scheme === "auto" ? "following the system" : "page forced " + scheme}
      </p>
    </div>
  );
}

/** One row of the layer outline: its depth is what nesting means. */
interface OutlineRow {
  readonly id: string;
  readonly label: string;
  readonly depth: number;
}

const outlineSeed: readonly OutlineRow[] = [
  { id: "hero", label: "Hero section", depth: 0 },
  { id: "headline", label: "Headline", depth: 1 },
  { id: "subhead", label: "Subhead", depth: 1 },
  { id: "art", label: "Artwork", depth: 2 },
  { id: "footer", label: "Footer", depth: 0 },
];

/** The deepest nesting the tile allows; four columns of indent is the stage. */
const MAX_DEPTH = 3;

function nestDepth(depth: number): number {
  return Math.min(MAX_DEPTH, Math.max(0, depth));
}

function LayerOutline() {
  const [rows, setRows] = useState<readonly OutlineRow[]>(outlineSeed);
  const [active, setActive] = useState("art");
  // The pointer sensor is the kit's drag reducer; the tile applies the sideways
  // distance itself, because a depth is a whole number and a tree reorder is not
  // what this list holds.
  const sensor = useMemo(
    () => createPointerSensor({ activationDistance: 3, clock: systemClock }),
    [],
  );
  const drag = useRef<{
    id: string;
    from: number;
    startX: number;
    pointerId: number;
    state: PointerSensorState | undefined;
  } | null>(null);

  const begin = (row: OutlineRow) => (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) {
      return;
    }
    const started = sensor(undefined, {
      type: "pointerdown",
      id: row.id,
      pointerId: event.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
    drag.current = {
      id: row.id,
      from: row.depth,
      startX: event.clientX,
      pointerId: event.pointerId,
      state: started.state,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const move = (event: ReactPointerEvent<HTMLElement>): void => {
    const current = drag.current;
    if (current === null || current.pointerId !== event.pointerId) {
      return;
    }
    const result = sensor(current.state, {
      type: "pointermove",
      pointerId: event.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
    current.state = result.state;
    const steps = Math.round((event.clientX - current.startX) / 22);
    const next = nestDepth(current.from + steps);
    setRows((list) =>
      list.map((row) => (row.id === current.id ? { ...row, depth: next } : row)),
    );
  };

  const end = (event: ReactPointerEvent<HTMLElement>): void => {
    const current = drag.current;
    if (current === null) {
      return;
    }
    drag.current = null;
    sensor(current.state, {
      type: event.type === "pointercancel" ? "pointercancel" : "pointerup",
      pointerId: current.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
  };

  const nudge = (event: ReactKeyboardEvent<HTMLButtonElement>, id: string): void => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) {
      return;
    }
    event.preventDefault();
    setRows((list) =>
      list.map((row) => (row.id === id ? { ...row, depth: nestDepth(row.depth + step) } : row)),
    );
  };

  return (
    <div className="tile-form">
      <div className="ol" role="list" aria-label="Layer outline">
        {rows.map((row) => (
          <div
            key={row.id}
            className="ol-row"
            role="listitem"
            data-depth={row.depth}
            data-active={row.id === active ? "true" : undefined}
            style={{ paddingInlineStart: 4 + row.depth * 18 }}
          >
            <span
              className="ol-grip"
              aria-hidden="true"
              onPointerDown={begin(row)}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
            />
            <button
              type="button"
              className="ol-name"
              onClick={() => setActive(row.id)}
              onKeyDown={(event) => nudge(event, row.id)}
            >
              {row.label}
            </button>
          </div>
        ))}
      </div>
      <p className="tile-note" data-log>
        {active + " · depth " + (rows.find((row) => row.id === active)?.depth ?? 0)}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   drag — adapted from the reference's tiles/drag.tsx
   --------------------------------------------------------------------------- */

function Sidebar() {
  return (
    <div className="tile-embed">
      <Resizable
        label="Editor layout"
        panels={[
          { id: "sidebar", defaultSize: 32, min: 16 },
          { id: "main", defaultSize: 68 },
        ]}
        children={["List", "Detail"]}
      />
    </div>
  );
}

function ReorderTabs() {
  const [rows, setRows] = useState(planRows);
  return (
    <div className="tile-form">
      <Sortable
        label="Steps"
        orientation="horizontal"
        items={rows}
        onReorder={(ids) =>
          setRows((current) => ids.flatMap((id) => current.filter((row) => row.id === id)))
        }
      />
      <p className="tile-note">{rows.map((row) => row.label.split(" ")[0]).join(" → ")}</p>
    </div>
  );
}

function Rank() {
  const [rows, setRows] = useState(planRows);
  return (
    <div className="tile-form">
      <Sortable
        label="Layers"
        items={rows}
        onReorder={(ids) =>
          setRows((current) => ids.flatMap((id) => current.filter((row) => row.id === id)))
        }
      />
    </div>
  );
}

/** Two mini windows: where they sit, and how big they are. */
interface MiniWindow {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const initialWindows: readonly MiniWindow[] = [
  { id: "notes", x: 8, y: 10, w: 172, h: 104 },
  { id: "preview", x: 132, y: 92, w: 176, h: 102 },
];

/** Keeps one window on the stage without letting it collapse. */
function clampWindow(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function DragWindows() {
  const [windows, setWindows] = useState<readonly MiniWindow[]>(initialWindows);
  const [activeId, setActiveId] = useState(initialWindows[0]?.id ?? "");
  // The sensor is a pure reducer: it turns pointer events into drag events, so
  // the tile feeds it and applies the deltas itself instead of wiring a listener
  // per window.
  const sensor = useMemo(
    () => createPointerSensor({ activationDistance: 3, clock: systemClock }),
    [],
  );
  const gesture = useRef<{
    kind: "move" | "resize";
    id: string;
    pointerId: number;
    state: PointerSensorState | undefined;
  } | null>(null);

  const begin =
    (kind: "move" | "resize", id: string) => (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0) {
        return;
      }
      const at = { x: event.clientX, y: event.clientY };
      const started = sensor(undefined, {
        type: "pointerdown",
        id,
        pointerId: event.pointerId,
        at,
      });
      gesture.current = {
        kind,
        id,
        pointerId: event.pointerId,
        state: started.state,
      };
      setActiveId(id);
      event.currentTarget.setPointerCapture(event.pointerId);
      event.preventDefault();
    };

  const move = (event: ReactPointerEvent<HTMLElement>): void => {
    const current = gesture.current;
    if (current === null || current.pointerId !== event.pointerId) {
      return;
    }
    const result = sensor(current.state, {
      type: "pointermove",
      pointerId: event.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
    current.state = result.state;
    for (const emitted of result.emit ?? []) {
      if (emitted.type !== "move") {
        continue;
      }
      setWindows((list) =>
        list.map((item) => {
          if (item.id !== current.id) {
            return item;
          }
          if (current.kind === "move") {
            // The stage is 210px tall and starts empty; keep the window inside it
            // without letting it slide under the clipped edge.
            return {
              ...item,
              x: clampWindow(item.x + emitted.by.x, 0, Math.max(0, 354 - item.w)),
              y: clampWindow(item.y + emitted.by.y, 0, Math.max(0, 202 - item.h)),
            };
          }
          return {
            ...item,
            w: clampWindow(item.w + emitted.by.x, 150, 260),
            h: clampWindow(item.h + emitted.by.y, 84, 190),
          };
        }),
      );
    }
  };

  const end = (event: ReactPointerEvent<HTMLElement>): void => {
    const current = gesture.current;
    if (current === null) {
      return;
    }
    gesture.current = null;
    sensor(current.state, {
      type: event.type === "pointercancel" ? "pointercancel" : "pointerup",
      pointerId: current.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
  };

  return (
    <div className="tile-form">
      <div className="drag-stage">
        {windows.map((item) => (
          <div
            key={item.id}
            className="drag-window"
            data-window={item.id}
            data-active={item.id === activeId ? "true" : undefined}
            style={{
              left: item.x,
              top: item.y,
              width: item.w,
              height: item.h,
              zIndex: item.id === activeId ? 2 : 1,
            }}
          >
            <div
              className="drag-window-bar"
              data-handle="move"
              onPointerDown={begin("move", item.id)}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
            >
              <span>{item.id}</span>
              <span className="drag-window-dots" aria-hidden="true" />
            </div>
            <div className="drag-window-body">
              <Resizable
                direction="vertical"
                label={item.id + " panes"}
                panels={[
                  { id: "body", defaultSize: 68, min: 40 },
                  { id: "foot", defaultSize: 32, min: 18 },
                ]}
                children={["Preview", "Log"]}
              />
            </div>
            <span
              className="drag-window-resize"
              data-handle="resize"
              onPointerDown={begin("resize", item.id)}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
            />
          </div>
        ))}
      </div>
      <p className="tile-note" data-log>
        {"two windows · " + activeId + " in front"}
      </p>
    </div>
  );
}

/** A marquee's rectangle, in the stage's own coordinates. */
interface LassoBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const lassoCards = Array.from({ length: 24 }, (_, index) => "p" + String(index + 1));

function Lasso() {
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [box, setBox] = useState<LassoBox | null>(null);
  const surface = useRef<HTMLDivElement | null>(null);
  const sensor = useMemo(
    () => createPointerSensor({ activationDistance: 3, clock: systemClock }),
    [],
  );
  const drag = useRef<{
    pointerId: number;
    state: PointerSensorState | undefined;
    start: Point;
    last: Point;
    keep: boolean;
  } | null>(null);

  /** The rectangle between two points, relative to the stage's top-left corner. */
  const boxBetween = (from: Point, to: Point): LassoBox => {
    const origin = surface.current?.getBoundingClientRect();
    const left = origin?.left ?? 0;
    const top = origin?.top ?? 0;
    return {
      x: Math.min(from.x, to.x) - left,
      y: Math.min(from.y, to.y) - top,
      width: Math.abs(from.x - to.x),
      height: Math.abs(from.y - to.y),
    };
  };

  const down = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) {
      return;
    }
    const at = { x: event.clientX, y: event.clientY };
    const started = sensor(undefined, {
      type: "pointerdown",
      id: "lasso",
      pointerId: event.pointerId,
      at,
    });
    drag.current = {
      pointerId: event.pointerId,
      state: started.state,
      start: at,
      last: at,
      keep: event.shiftKey,
    };
    setBox(null);
    if (!event.shiftKey) {
      setSelected([]);
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const move = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const current = drag.current;
    if (current === null || current.pointerId !== event.pointerId) {
      return;
    }
    const result = sensor(current.state, {
      type: "pointermove",
      pointerId: event.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
    current.state = result.state;
    for (const emitted of result.emit ?? []) {
      if (emitted.type !== "move") {
        continue;
      }
      current.last = {
        x: current.last.x + emitted.by.x,
        y: current.last.y + emitted.by.y,
      };
    }
    if (current.state?.phase !== "active") {
      return;
    }
    setBox(boxBetween(current.start, current.last));
  };

  const up = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const current = drag.current;
    if (current === null || current.pointerId !== event.pointerId) {
      return;
    }
    drag.current = null;
    sensor(current.state, {
      type: event.type === "pointercancel" ? "pointercancel" : "pointerup",
      pointerId: event.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
    setBox(null);
    const root = surface.current;
    if (root === null) {
      return;
    }
    const rect = boxBetween(current.start, current.last);
    if (rect.width < 3 || rect.height < 3) {
      return;
    }
    const origin = root.getBoundingClientRect();
    const candidates = Array.from(root.querySelectorAll<HTMLElement>("[data-card]")).map(
      (node) => {
        const bounds = node.getBoundingClientRect();
        return {
          id: node.dataset.card ?? "",
          rect: {
            x: bounds.left - origin.left,
            y: bounds.top - origin.top,
            width: bounds.width,
            height: bounds.height,
          },
        };
      },
    );
    const hits: string[] = [];
    for (const candidate of candidates) {
      // rectIntersection ranks a list and answers with the winner, because a drag
      // picks one drop target. A lasso asks a different question — "is this card
      // in the box at all" — so every card is asked alone and a returned
      // collision means membership.
      const hit = rectIntersection({
        active: { id: "lasso", rect },
        candidates: [candidate],
      });
      if (hit !== undefined) {
        hits.push(hit.id);
      }
    }
    setSelected((previous) => (current.keep ? [...new Set([...previous, ...hits])] : hits));
  };

  return (
    <div className="tile-form">
      <div
        className="lasso-stage"
        ref={surface}
        data-lasso-surface=""
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <div className="lasso-grid">
          {lassoCards.map((id) => (
            <span
              key={id}
              className="lasso-card"
              data-card={id}
              data-selected={selected.includes(id) ? "true" : undefined}
            >
              {id.slice(1)}
            </span>
          ))}
        </div>
        {box === null ? null : (
          <span
            className="lasso-box"
            aria-hidden="true"
            style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
          />
        )}
      </div>
      <p className="tile-note" data-log>
        {selected.length === 0
          ? "drag a box across the cards"
          : selected.length + " cards selected"}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   language — adapted from the reference's tiles/language.tsx
   --------------------------------------------------------------------------- */

function CitySearch() {
  const [picked, setPicked] = useState("nothing chosen");
  return (
    <div className="tile-form">
      <TileField label="City">
        <Autocomplete
          label="City"
          options={cities}
          filter={(option, query) => fold(option).includes(fold(query))}
          onValueChange={setPicked}
        />
      </TileField>
      <p className="tile-note" data-log>
        {picked + " — accents ignored"}
      </p>
    </div>
  );
}

function NumberFormat() {
  const [value, setValue] = useState<number | undefined>(12.5);
  return (
    <div className="tile-form tile-centre">
      <TileField label="Price">
        <NumberInput
          label="Price"
          value={value}
          step={0.5}
          min={0}
          format={(next) => "£" + next.toFixed(2)}
          parse={(text) => {
            const parsed = Number(text.replace(/[^0-9.]/g, ""));
            return Number.isFinite(parsed) ? parsed : undefined;
          }}
          onValueChange={setValue}
        />
      </TileField>
      <p className="tile-note" data-log>
        {value === undefined ? "empty" : value.toFixed(2)}
      </p>
    </div>
  );
}

function Stay() {
  const [checkIn, setCheckIn] = useState<CivilDate>(civil(2026, 4, 12));
  const [checkOut, setCheckOut] = useState<CivilDate>(civil(2026, 4, 15));
  const nights = Math.round(
    (Date.UTC(checkOut.year, checkOut.month - 1, checkOut.day) -
      Date.UTC(checkIn.year, checkIn.month - 1, checkIn.day)) /
      86400000,
  );
  return (
    <div className="tile-form">
      <div className="tile-row">
        <TileField label="Check in">
          <DatePicker
            label="Check in"
            defaultValue={checkIn}
            onValueChange={(date) => {
              if (date !== undefined) {
                setCheckIn(date);
              }
            }}
          />
        </TileField>
        <TileField label="Check out">
          <DatePicker
            label="Check out"
            defaultValue={checkOut}
            onValueChange={(date) => {
              if (date !== undefined) {
                setCheckOut(date);
              }
            }}
          />
        </TileField>
      </div>
      <p className="tile-big">
        {nights > 0 ? nights : 0}
        <span className="tile-unit"> nights</span>
      </p>
    </div>
  );
}

function Ryokan() {
  const [stars, setStars] = useState(4);
  return (
    <div className="tile-form tile-centre">
      <Rating label="Ryokan rating" value={stars} onValueChange={setStars} />
      <p className="tile-note" data-log>
        {stars + " of 5"}
      </p>
    </div>
  );
}

function RightToLeft() {
  return (
    <div dir="rtl" className="tile-form">
      <Input label="الاسم" defaultValue="ليلى" />
      <Slider label="المدى" defaultValue={40} step={10} />
      <p className="tile-note">Arrows and the drag edge follow the reading direction.</p>
    </div>
  );
}

function Departure() {
  const [typed, setTyped] = useState("2026-04-12");
  return (
    <div className="tile-form tile-centre">
      <TileField label="Departure">
        <DateInput
          label="Departure"
          locale="en-GB"
          defaultValue={civil(2026, 4, 12)}
          onInvalid={setTyped}
          onValueChange={(date) =>
            setTyped(date === undefined ? "empty" : date.day + "/0" + date.month + "/" + date.year)
          }
        />
      </TileField>
      <p className="tile-note" data-log>
        {typed}
      </p>
    </div>
  );
}

function ShortcutSheet() {
  const [paletteOn, setPaletteOn] = useState(true);
  const [last, setLast] = useState("nothing pressed yet");
  const [rows, setRows] = useState<readonly ShortcutInfo[]>([]);
  // The registry owns a document listener, so it lives in an effect rather than
  // in render: a render-phase instance would survive a StrictMode remount that
  // disposes it, leaving the sheet reading a dead registry.
  const registry = useRef<Shortcuts | null>(null);

  useEffect(() => {
    const instance = createShortcuts();
    instance.setScope("palette", true);
    instance.register("mod+k", () => setLast("opened the palette"), {
      id: "palette-open",
      description: "Open the palette",
      scope: "palette",
    });
    instance.register("mod+shift+p", () => setLast("ran a command"), {
      id: "command",
      description: "Run a command",
      scope: "palette",
    });
    instance.register("escape", () => setLast("dismissed the sheet"), {
      id: "dismiss",
      description: "Dismiss the sheet",
      scope: "palette",
    });
    instance.register("mod+enter", () => setLast("sent the message"), {
      id: "send",
      description: "Send the message",
    });
    registry.current = instance;
    setRows(instance.list());
    return () => {
      registry.current = null;
      instance.dispose();
    };
  }, []);

  useEffect(() => {
    const instance = registry.current;
    if (instance === null) {
      return;
    }
    instance.setScope("palette", paletteOn);
    // Scope is registry state, not React state, so the sheet re-reads what the
    // registry would actually dispatch after the toggle moves.
    setRows(instance.list());
  }, [paletteOn]);

  return (
    <div className="tile-form">
      <div className="shortcut-head">
        <span className="tile-label">Palette scope</span>
        <Switch ariaLabel="Palette scope" checked={paletteOn} onCheckedChange={setPaletteOn} />
      </div>
      <div className="shortcut-sheet" data-shortcut-sheet="">
        {rows.map((row) => (
          <div
            key={(row.id ?? row.keys) + row.keys}
            className="shortcut-row"
            data-shortcut={row.id ?? row.keys}
            data-enabled={row.enabled ? "true" : "false"}
          >
            <span className="shortcut-text">{row.description ?? row.keys}</span>
            <kbd className="shortcut-keys">{formatShortcut(row.keys)}</kbd>
          </div>
        ))}
      </div>
      <p className="tile-note" data-log>
        {last}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   The announcer and the scoped scheme: two language demos about what the page
   says, not about what it draws.
   --------------------------------------------------------------------------- */

/** The rate the tile converts at, and the notes it can say. */
const hkdPerPound = 10.9;
const spokenAmounts = [100, 250, 500];

function SpokenRate() {
  const [amount, setAmount] = useState(100);
  const [draft, setDraft] = useState("100");
  const [assertive, setAssertive] = useState(false);
  const [log, setLog] = useState<readonly string[]>([]);

  const money = (value: number, currency: string): string =>
    formatNumber(value, {
      locale: "en-GB",
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    });

  const say = (value: number): void => {
    if (!Number.isFinite(value) || value <= 0) {
      return;
    }
    setAmount(value);
    setDraft(String(value));
    const text =
      money(value, "GBP") + " is about " + money(value * hkdPerPound, "HKD");
    // The platform owns the live region; the tile only supplies the sentence,
    // so a screen reader hears it whether or not this tile is on screen.
    const priority: AnnouncePriority = assertive ? "assertive" : "polite";
    announce(text, { priority });
    setLog((lines) => [text, ...lines].slice(0, 2));
  };

  return (
    <div className="tile-form">
      <p className="sp-value">
        {money(amount * hkdPerPound, "HKD")}
        <span className="sp-from">from {money(amount, "GBP")}</span>
      </p>
      <div className="sp-amounts" role="group" aria-label="Amount to announce">
        {spokenAmounts.map((value) => (
          <button
            key={value}
            type="button"
            className="sp-amount"
            aria-pressed={value === amount}
            onClick={() => {
              say(value);
            }}
          >
            {money(value, "GBP")}
          </button>
        ))}
      </div>
      <Input
        label="Amount in pounds"
        inputMode="decimal"
        value={draft}
        onValueChange={setDraft}
        onEnter={() => say(Number(draft))}
      />
      <div className="sp-foot">
        <Switch
          ariaLabel="Announce assertively"
          checked={assertive}
          onCheckedChange={setAssertive}
        />
        <span className="sp-priority">
          {assertive ? "Assertive: interrupts" : "Polite: waits its turn"}
        </span>
      </div>
      <p className="tile-note" data-log>
        {log.length === 0 ? "nothing announced yet" : "last: " + (log[0] ?? "")}
      </p>
    </div>
  );
}

/** The key the scoped scheme is remembered under, in this browser only. */
const schemeKey = "sink-language-scheme";

type TileScheme = "light" | "dark" | "auto";

function SchemeScope() {
  const [scheme, setScheme] = useState<TileScheme>("light");

  // Storage is read after mount, not during render: the docs site renders the
  // same tile while its HTML is being written, where there is no window.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(schemeKey);
      if (saved === "light" || saved === "dark" || saved === "auto") {
        setScheme(saved);
      }
    } catch {
      // A private window may refuse storage; the picker still works.
    }
  }, []);

  const choose = (value: string): void => {
    if (value !== "light" && value !== "dark" && value !== "auto") {
      return;
    }
    setScheme(value);
    try {
      window.localStorage.setItem(schemeKey, value);
    } catch {
      // As above: the choice applies for this session.
    }
  };

  return (
    <div className="tile-form">
      <SegmentedControl
        label="This tile's scheme"
        value={scheme}
        items={[
          { value: "light", label: "Light" },
          { value: "dark", label: "Dark" },
          { value: "auto", label: "Auto" },
        ]}
        onValueChange={choose}
      />
      {/* data-theme is the kit's own per-section override: every token is a
          light-dark() pair, so this element and its children resolve to the
          scheme it names while the page around them keeps its own. */}
      <div className="sc-ticket" data-theme={scheme === "auto" ? undefined : scheme}>
        <span className="sc-train">Nightjet 466</span>
        <span className="sc-route">Wien Hbf → Venezia</span>
        <span className="sc-meta">Couchette 4 · 21:27</span>
      </div>
      <p className="tile-note" data-log>
        {(scheme === "auto" ? "inherits the page" : scheme) + " · remembered in this browser"}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   reference — adapted from the reference's tiles/reference.tsx
   --------------------------------------------------------------------------- */

function Settings() {
  return (
    <div className="tile-list">
      <div className="tile-list-row">
        <span className="tile-list-text">
          <strong>Wi-Fi</strong>
          <span className="tile-note">Studio 5G</span>
        </span>
        <Switch ariaLabel="Wi-Fi" defaultChecked />
      </div>
      <div className="tile-list-row">
        <span className="tile-list-text">
          <strong>Bluetooth</strong>
          <span className="tile-note">AirPods</span>
        </span>
        <Switch ariaLabel="Bluetooth" />
      </div>
    </div>
  );
}

function Storage() {
  return (
    <div className="tile-form tile-centre">
      <p className="tile-note">Using</p>
      <p className="tile-big">
        14.2<span className="tile-unit"> GB</span>
      </p>
      <Meter value={71} label="Storage used" valueText="14.2 GB of 20 GB" />
      <p className="tile-note">of 20 GB on your plan</p>
    </div>
  );
}

function Volume() {
  const [volume, setVolume] = useState(64);
  return (
    <div className="tile-form tile-centre">
      <Slider label="Volume" defaultValue={64} onValueChange={setVolume} />
      <p className="tile-big">{volume + "%"}</p>
    </div>
  );
}

function Formatting() {
  const [marks, setMarks] = useState<string[]>(["bold"]);
  const [align, setAlign] = useState<string[]>(["left"]);
  return (
    <div className="tile-form">
      <div className="tile-row">
        <ToggleGroup
          label="Text style"
          type="multiple"
          value={marks}
          items={[
            { value: "bold", label: "Bold" },
            { value: "italic", label: "Italic" },
            { value: "strike", label: "Strike" },
          ]}
          onValueChange={setMarks}
        />
        <ToggleGroup
          label="Alignment"
          value={align}
          items={[
            { value: "left", label: "Left" },
            { value: "center", label: "Middle" },
            { value: "right", label: "Right" },
          ]}
          onValueChange={setAlign}
        />
      </div>
      <p
        className="tile-sample"
        style={{
          fontWeight: marks.includes("bold") ? 600 : 400,
          fontStyle: marks.includes("italic") ? "italic" : "normal",
          textDecoration: marks.includes("strike") ? "line-through" : "none",
          textAlign: (align[0] ?? "left") as "left" | "center" | "right",
        }}
      >
        The quick brown fox
      </p>
    </div>
  );
}

function HotelSaved() {
  const [saved, setSaved] = useState(false);
  return (
    <div className="tile-form tile-centre">
      <Toggle
        label={saved ? "Saved for later" : "Save it for later"}
        pressed={saved}
        onPressedChange={setSaved}
      />
      <p className="tile-note">{saved ? "kept in your list" : "nothing kept yet"}</p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   The registry. Ported from bento/registry.ts: one list per family, interleaved
   so neighbours come from different areas.
   --------------------------------------------------------------------------- */

/* ---------------------------------------------------------------------------
   forms-promo: the field a code goes into, and the sentence a bad one gets.
   The caption, placeholder and error live on the Input itself because a field
   in this kit renders descriptions, not a React tree: there is nowhere for a
   kit Input to sit inside one, so the tile wires label and describedBy by hand.
   --------------------------------------------------------------------------- */

/** The codes the tile knows, and what each one takes off the fare. */
const promoCodes: Readonly<Record<string, string>> = {
  SPRING25: "25% off the fare",
  FAMILY10: "10% off, two passengers or more",
  NIGHT60: "60% off a departure after 22:00",
};

function Promo() {
  const [code, setCode] = useState("");
  const [applied, setApplied] = useState<string | null>(null);
  const [error, setError] = useState("");

  const apply = (): void => {
    const key = code.trim().toUpperCase();
    if (key === "") {
      setApplied(null);
      setError("Type a code first.");
      return;
    }
    const offer = promoCodes[key];
    if (offer === undefined) {
      setApplied(null);
      setError('"' + key + '" is not a code we know.');
      return;
    }
    setError("");
    setApplied(offer);
  };

  return (
    <div className="tile-form">
      <p className="tile-label">Promo code</p>
      <div className="tile-row promo-row">
        <Input
          label="Promo code"
          placeholder="SPRING25"
          value={code}
          invalid={error !== ""}
          describedBy="promo-note"
          onValueChange={(next) => {
            setCode(next);
            setApplied(null);
            setError("");
          }}
          onEnter={apply}
        />
        <Button label="Apply" onPress={apply} />
      </div>
      {error === "" ? (
        <p className="tile-note" id="promo-note" data-log>
          {applied === null ? "No code applied yet." : applied}
        </p>
      ) : (
        <p className="tile-note" id="promo-note" role="alert" data-log>
          {error}
        </p>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------
   forms-seat-map: a two-axis grid with one tab stop. The arrow keys are the grid
   engine's answer, not a handler per seat; taken seats are disabled in the engine
   too, so movement skips them rather than landing on a control that cannot focus.
   --------------------------------------------------------------------------- */

const seatRows = ["A", "B", "C", "D"] as const;
const seatColumns = 6;
const soldSeats = new Set(["A2", "B5", "C1", "D4"]);
const seatName = (row: number, column: number): string =>
  (seatRows[row] ?? "?") + String(column + 1);

function SeatMap() {
  const [chosen, setChosen] = useState("B3");
  const [tabStop, setTabStop] = useState(1 * seatColumns + 2);
  const seats = useRef<(HTMLButtonElement | null)[]>([]);
  const grid = useMemo(
    () =>
      createGridFocus({
        columns: () => seatColumns,
        rows: () => seatRows.length,
        isDisabled: (row, column) => soldSeats.has(seatName(row, column)),
      }),
    [],
  );

  useEffect(() => {
    grid.setActive(tabStop);
  }, [grid, tabStop]);

  const go = (flat: number): void => {
    setTabStop(flat);
    seats.current[flat]?.focus();
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const name = seatName(Math.floor(tabStop / seatColumns), tabStop % seatColumns);
      if (!soldSeats.has(name)) {
        setChosen(name);
      }
      return;
    }
    if (!grid.key(event.key)) {
      return;
    }
    event.preventDefault();
    const cell = grid.active();
    if (cell !== undefined) {
      go(cell.row * seatColumns + cell.column);
    }
  };

  return (
    <div className="tile-form st">
      <p className="tile-label">Cabin · pick a seat</p>
      <div className="st-cabin" role="grid" aria-label="Seat map" onKeyDown={onKeyDown}>
        {seatRows.map((rowLabel, row) => (
          <div className="st-row" role="row" key={rowLabel}>
            <span className="st-row-label" aria-hidden="true">
              {rowLabel}
            </span>
            {Array.from({ length: seatColumns }, (_, column) => {
              const flat = row * seatColumns + column;
              const name = seatName(row, column);
              const sold = soldSeats.has(name);
              return (
                <button
                  key={name}
                  ref={(element) => {
                    seats.current[flat] = element;
                  }}
                  type="button"
                  role="gridcell"
                  className="st-seat"
                  aria-label={name + (sold ? " taken" : "")}
                  aria-selected={name === chosen}
                  aria-disabled={sold ? true : undefined}
                  tabIndex={flat === tabStop ? 0 : -1}
                  data-seat={name}
                  data-sold={sold ? "true" : undefined}
                  data-picked={name === chosen ? "true" : undefined}
                  onClick={() => {
                    if (sold) {
                      return;
                    }
                    grid.setActive(flat);
                    setTabStop(flat);
                    setChosen(name);
                  }}
                >
                  {String(column + 1)}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p className="tile-note" data-log>
        {chosen + " selected · " + String(soldSeats.size) + " taken"}
      </p>
    </div>
  );
}

const forms: readonly Tile[] = [
  {
    id: "forms-checkout",
    title: "Pay for the trip.",
    blurb: "Fields, a stepper and a total that follows them.",
    family: "forms",
    size: "large",
    uses: ["Input", "NumberInput", "Select", "Button"],
    Demo: Checkout,
  },
  {
    id: "forms-verify",
    title: "Prove it's you.",
    blurb: "Six cells that report a complete code.",
    family: "forms",
    size: "wide",
    tone: "sky",
    uses: ["OtpInput"],
    Demo: Verify,
  },
  {
    id: "forms-flight-search",
    title: "Plan the route.",
    blurb: "Type a city to find an airport.",
    family: "forms",
    size: "wide",
    tone: "paper",
    uses: ["Autocomplete"],
    Demo: FlightSearch,
  },
  {
    id: "forms-alerts",
    title: "Choose your alerts.",
    blurb: "A group of boxes, each with a description.",
    family: "forms",
    size: "tall",
    uses: ["CheckboxGroup"],
    Demo: Alerts,
  },
  {
    id: "forms-new-password",
    title: "Make it strong.",
    blurb: "Rules tick off as you type.",
    family: "forms",
    tone: "paper",
    uses: ["PasswordInput"],
    Demo: NewPassword,
  },
  {
    id: "forms-nights",
    title: "Stay a little longer.",
    blurb: "A stepper that clamps to the stay.",
    family: "forms",
    tone: "butter",
    uses: ["NumberInput"],
    Demo: Nights,
  },
  {
    id: "forms-amenities",
    title: "Must-haves only.",
    blurb: "Pick several; the list sums them up.",
    family: "forms",
    tone: "sage",
    uses: ["Select"],
    Demo: Amenities,
  },
  {
    id: "forms-auto-check-in",
    title: "Check in on time.",
    blurb: "Flip it by tap, label or Space.",
    family: "forms",
    uses: ["Switch"],
    Demo: AutoCheckIn,
  },
  {
    id: "forms-fare-range",
    title: "Set a price window.",
    blurb: "A slider with a step and a ceiling.",
    family: "forms",
    tone: "ink",
    uses: ["Slider"],
    Demo: FareRange,
  },
  {
    id: "forms-requests",
    title: "Note for the hotel.",
    blurb: "Grows with your text and counts it.",
    family: "forms",
    uses: ["Textarea"],
    Demo: RequestNote,
  },
  {
    id: "forms-cabin",
    title: "Choose your cabin.",
    blurb: "Whole cards select, arrows included.",
    family: "forms",
    size: "wide",
    uses: ["SegmentedControl"],
    Demo: Cabin,
  },
  {
    id: "forms-room-type",
    title: "Choose a room.",
    blurb: "Prices ride along in the list.",
    family: "forms",
    size: "wide",
    tone: "paper",
    uses: ["Select"],
    Demo: RoomType,
  },
  {
    id: "forms-bags",
    title: "Add checked bags.",
    blurb: "Extras price themselves as you count.",
    family: "forms",
    uses: ["NumberInput", "Checkbox"],
    Demo: Bags,
  },
  {
    id: "forms-promo",
    title: "Apply a promo code.",
    blurb: "Bad codes explain themselves inline.",
    family: "forms",
    size: "wide",
    tone: "sage",
    uses: ["Input", "Button"],
    Demo: Promo,
  },
  {
    id: "forms-seat-map",
    title: "Pick a seat.",
    blurb: "Arrow through the cabin, press to choose.",
    family: "forms",
    size: "wide",
    tone: "paper",
    uses: ["createGridFocus"],
    Demo: SeatMap,
  },
];

/* ---------------------------------------------------------------------------
   overlays-deploys: a status list where every row owns its actions. The menu is
   the compound one (the parts are markers; the core menu does the work), and the
   tooltip sits on a separate button so the menu trigger keeps its own name.
   --------------------------------------------------------------------------- */

interface Deployment {
  readonly id: string;
  readonly env: string;
  readonly commit: string;
  readonly status: "live" | "building" | "failed";
  readonly when: string;
}

const deploymentRows: readonly Deployment[] = [
  { id: "web", env: "production", commit: "4f2c9a1", status: "live", when: "12m ago" },
  { id: "api", env: "production", commit: "9d13be0", status: "building", when: "just now" },
  { id: "worker", env: "staging", commit: "b7e0c44", status: "failed", when: "1h ago" },
];

/** What each command reports, for the ones that do not name their own effect. */
const deployVerbs: Readonly<Record<string, string>> = {
  redeploy: "redeploying",
  logs: "opening the logs for",
  rollback: "rolling back",
  delete: "deleting",
};

function Deploys() {
  const [note, setNote] = useState("Nothing chosen yet.");

  const act = (row: Deployment, action: string): void => {
    if (action.startsWith("promote-")) {
      setNote(row.id + " promoted to " + action.slice("promote-".length));
      return;
    }
    setNote((deployVerbs[action] ?? action) + " " + row.id);
  };

  return (
    <div className="tile-form">
      <p className="tile-label">Deployments</p>
      <ul className="dp-list">
        {deploymentRows.map((row) => (
          <li key={row.id} className="dp-row" data-status={row.status}>
            <span className="dp-what">
              <span className="dp-name">{row.id}</span>
              <span className="dp-env">{row.env}</span>
            </span>
            <span className="dp-meta">{row.commit + " · " + row.when}</span>
            <Tooltip content={"Copy the hash " + row.commit}>
              <TooltipTrigger>
                <button
                  type="button"
                  className="dp-copy"
                  aria-label={"Copy the hash " + row.commit}
                  onClick={() => setNote("copied " + row.commit)}
                >
                  ⧉
                </button>
              </TooltipTrigger>
              <TooltipContent>{"Copy " + row.commit}</TooltipContent>
            </Tooltip>
            <Menu label={"Actions for " + row.id} onAction={(action) => act(row, action)}>
              <MenuTrigger className="dp-more" aria-label={"Actions for " + row.id}>
                ⋯
              </MenuTrigger>
              <MenuContent>
                <MenuGroup label="This row">
                  <MenuItem value="redeploy" shortcut="R">
                    Redeploy
                  </MenuItem>
                  <MenuItem value="logs">Open logs</MenuItem>
                </MenuGroup>
                <MenuSeparator />
                <MenuSub>
                  <MenuSubTrigger value="promote">Promote to</MenuSubTrigger>
                  <MenuSubContent>
                    <MenuItem value="promote-staging">Staging</MenuItem>
                    <MenuItem value="promote-production">Production</MenuItem>
                  </MenuSubContent>
                </MenuSub>
                <MenuSeparator />
                <MenuItem value="rollback" disabled={row.status === "live"}>
                  Roll back
                </MenuItem>
                <MenuItem value="delete">Delete the environment</MenuItem>
              </MenuContent>
            </Menu>
          </li>
        ))}
      </ul>
      <p className="tile-note" data-log>
        {note}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   overlays-inbox: a list beside a reading pane, with the divider you drag. The
   split's content is a description tree, because the renderer owns that DOM, so
   the rows and the archive button are plain elements with click handlers.
   --------------------------------------------------------------------------- */

interface Notice {
  readonly id: string;
  readonly from: string;
  readonly subject: string;
  readonly when: string;
  readonly body: readonly string[];
}

/** A tuple, so the pane always has a notice and never falls back to a blank. */
const noticeRows: readonly [Notice, ...Notice[]] = [
  {
    id: "invite",
    from: "Ada",
    subject: "Invite accepted",
    when: "09:12",
    body: [
      "Bo accepted the invite and joined the trip.",
      "Everyone on the trip can now edit the itinerary.",
    ],
  },
  {
    id: "refund",
    from: "Billing",
    subject: "Refund on its way",
    when: "08:40",
    body: ["£84.00 goes back to the card that paid for seat 14C.", "It lands within five working days."],
  },
  {
    id: "gate",
    from: "Operations",
    subject: "Gate changed to B12",
    when: "Yesterday",
    body: ["The late arrival moved the departure to gate B12.", "Boarding starts at 18:05, not 17:50."],
  },
  {
    id: "weather",
    from: "Alerts",
    subject: "Storms on the route",
    when: "Monday",
    body: ["A front is crossing the coast on Thursday.", "We will rebook free of charge if the flight slips."],
  },
];

function ReadingInbox() {
  const [selected, setSelected] = useState(noticeRows[0].id);
  const [archived, setArchived] = useState<readonly string[]>([]);
  const current = noticeRows.find((row) => row.id === selected) ?? noticeRows[0];
  const isArchived = archived.includes(current.id);

  const list = {
    tag: "div",
    attrs: { class: "ib-list", role: "group", "aria-label": "Notices" },
    children: noticeRows.map((row) => ({
      tag: "button",
      key: row.id,
      attrs: {
        type: "button",
        class: "ib-row",
        "data-current": row.id === current.id ? "true" : undefined,
        "data-archived": archived.includes(row.id) ? "true" : undefined,
        "aria-pressed": String(row.id === current.id),
      },
      on: { click: () => setSelected(row.id) },
      children: [
        { tag: "span", attrs: { class: "ib-from" }, children: [row.from] },
        { tag: "span", attrs: { class: "ib-subject" }, children: [row.subject] },
        { tag: "span", attrs: { class: "ib-when" }, children: [row.when] },
      ],
    })),
  };

  const pane = {
    tag: "div",
    attrs: { class: "ib-read" },
    children: [
      {
        tag: "p",
        attrs: { class: "ib-read-head" },
        children: [
          { tag: "span", attrs: { class: "ib-read-subject" }, children: [current.subject] },
          { tag: "span", attrs: { class: "ib-when" }, children: [current.from + " · " + current.when] },
        ],
      },
      {
        tag: "div",
        attrs: { class: "ib-body" },
        children: current.body.map((line, index) => ({
          tag: "p",
          key: String(index),
          children: [line],
        })),
      },
      {
        tag: "button",
        attrs: {
          type: "button",
          class: "ib-archive",
          "data-archived": isArchived ? "true" : undefined,
        },
        on: {
          click: () => {
            setArchived((rows) =>
              rows.includes(current.id)
                ? rows.filter((id) => id !== current.id)
                : [...rows, current.id],
            );
          },
        },
        children: [isArchived ? "Unarchive" : "Archive"],
      },
    ],
  };

  return (
    <div className="tile-form">
      <div className="ib-split">
        <Resizable
          label="Inbox split"
          panels={[
            { id: "notices", defaultSize: 42, min: 26 },
            { id: "read", defaultSize: 58, min: 30 },
          ]}
          children={[list, pane]}
        />
      </div>
      <p className="tile-note" data-log>
        {archived.length === 0
          ? "No notice archived."
          : archived.length + " archived: " + archived.join(", ")}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Two overlays demos about the kit's smaller surfaces: the shortcut registry
   read as a key list for this machine, and the token field in front of the card
   list a token actually lives in.
   --------------------------------------------------------------------------- */

/**
 * The commands the quick-keys tile binds, in the order the list shows them.
 *
 * The chords are deliberately not the palette's own mod+k / mod+shift+p: those
 * two are already bound by the shortcut sheet and the keyboard tile, and the
 * registry resolves a collision in registration order, so a third claim on the
 * same chord would silently lose. A tile has to pick keys nobody else took.
 */
const quickKeyCommands = [
  {
    id: "palette",
    keys: "mod+/",
    description: "Show the keys",
    result: "the key list opened from anywhere on the page",
  },
  {
    id: "export",
    keys: "mod+shift+e",
    description: "Export the page",
    result: "the page was exported without leaving the keyboard",
  },
  {
    id: "new-note",
    keys: "mod+alt+n",
    description: "Start a note",
    result: "a new note opened where you were reading",
  },
] as const;

function QuickKeys() {
  const [last, setLast] = useState<number | null>(null);
  const [flash, setFlash] = useState(0);
  const [rows, setRows] = useState<readonly ShortcutInfo[]>([]);

  // The registry owns a document listener, so it lives in an effect: an instance
  // created during render would not survive a StrictMode dispose-and-remount.
  useEffect(() => {
    const instance = createShortcuts();
    quickKeyCommands.forEach((command, index) => {
      instance.register(
        command.keys,
        () => {
          setLast(index);
          setFlash((count) => count + 1);
        },
        { id: "quick-keys-" + command.id, description: command.description },
      );
    });
    // What the registry would really dispatch, rather than a second copy of it.
    setRows(instance.list());
    return () => instance.dispose();
  }, []);

  useEffect(() => {
    if (flash === 0) {
      return;
    }
    const timer = setTimeout(() => setFlash(0), 700);
    return () => clearTimeout(timer);
  }, [flash]);

  const run = (index: number): void => {
    setLast(index);
    setFlash((count) => count + 1);
  };

  // The hint is the kit's own rendering of "mod", so the note beside the list
  // cannot claim one platform while the keys under it say another.
  const paletteHint = formatShortcut(quickKeyCommands[0].keys);
  const machine = paletteHint.includes("\u2318") ? "a Mac" : "this machine";
  const shown = last === null ? undefined : quickKeyCommands[last];

  return (
    <div className="tile-form">
      <p className="qk-head">
        <span className="tile-label">Quick keys</span>
        <span className="qk-machine">{"mod is " + paletteHint.slice(0, 1) + " on " + machine}</span>
      </p>
      <ul className="qk-list">
        {quickKeyCommands.map((command, index) => (
          <li
            key={command.id}
            className="qk-row"
            data-hit={flash > 0 && last === index ? "true" : undefined}
          >
            <span className="qk-text">{command.description}</span>
            <kbd className="qk-keys">{formatShortcut(command.keys)}</kbd>
            <button
              type="button"
              className="qk-try"
              aria-label={"Try: " + command.description}
              onClick={() => run(index)}
            >
              Try
            </button>
          </li>
        ))}
      </ul>
      <output className="tile-note" data-log>
        {shown === undefined ? "press one, from anywhere on the page" : shown.result}
      </output>
      <p className="tile-note">{rows.length + " chords live in the registry"}</p>
    </div>
  );
}

/** One API token, as the card list holds it. */
interface ApiToken {
  readonly id: string;
  readonly name: string;
  readonly scopes: readonly string[];
}

const tokenSeed: readonly ApiToken[] = [
  { id: "tk_8f21", name: "Build pipeline", scopes: ["read", "write"] },
  { id: "tk_44c0", name: "Docs preview", scopes: ["read"] },
  { id: "tk_1a07", name: "Release bot", scopes: ["read", "deploy"] },
];

/** The scopes a new token can be given, offered as the field's suggestions. */
const tokenScopes = ["read", "write", "deploy", "admin"];

function Tokens() {
  const [scopes, setScopes] = useState<readonly Token[]>([]);
  const [tokens, setTokens] = useState<readonly ApiToken[]>(tokenSeed);
  const [note, setNote] = useState("pick scopes, then create a token");
  const sequence = useRef(0);

  const create = (): void => {
    const picked = scopes.map((scope) => scope.label);
    if (picked.length === 0) {
      setNote("a token needs at least one scope");
      return;
    }
    sequence.current += 1;
    const created: ApiToken = {
      id: "tk_" + String(4000 + sequence.current * 137).slice(0, 4),
      name: "New token " + String(sequence.current),
      scopes: picked,
    };
    setTokens((list) => [...list, created]);
    setScopes([]);
    setNote("created " + created.id + " with " + picked.join(", "));
  };

  const revoke = (token: ApiToken): void => {
    setTokens((list) => list.filter((row) => row.id !== token.id));
    setNote("revoked " + token.id + " · " + (tokens.length - 1) + " left");
  };

  const restore = (): void => {
    setTokens(tokenSeed);
    setNote("restored the three seeded tokens");
  };

  return (
    <div className="tile-form">
      <p className="tile-label">API tokens</p>
      <TokenInput
        label="Scopes for a new token"
        placeholder="Type to add a scope"
        tokens={scopes}
        suggestions={tokenScopes}
        onTokensChange={setScopes}
      />
      <Button label="Create token" onPress={create} />
      {tokens.length === 0 ? (
        <div className="tk-empty">
          <p className="tile-note">No active tokens</p>
          <Button label="Restore tokens" onPress={restore} />
        </div>
      ) : (
        <ul className="tk-cards">
          {tokens.map((token) => (
            <li key={token.id} className="tk-card" data-token={token.id}>
              <span className="tk-name">{token.name}</span>
              <span className="tk-id">{token.id}</span>
              <span className="tk-scopes">
                {token.scopes.map((scope) => (
                  <span key={scope} className="tk-scope">
                    {scope}
                  </span>
                ))}
              </span>
              <button
                type="button"
                className="tk-revoke"
                aria-label={"Revoke " + token.name}
                onClick={() => revoke(token)}
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="tile-note" data-log>
        {note}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   overlays-mention: a hover card anchored to a name in a sentence. The card is
   the primitive's; the paragraph keeps the mention as a real button so it can be
   focused from the keyboard, which opens the same card.
   --------------------------------------------------------------------------- */

const mentionPeople = {
  ada: {
    initials: "AL",
    name: "Ada Lovelace",
    role: "Reviewer · two changes requested",
    note: "Reviews everything before noon. Pings are answered the same day.",
  },
} as const;

function Mention() {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<HTMLButtonElement | null>(null);
  const [note, setNote] = useState("hover or focus the mention");
  const person = mentionPeople.ada;
  /** The host opens the card on hover and focus, so the host writes the note too. */
  const show = (next: boolean): void => {
    setOpen(next);
    setNote(next ? person.name + " · " + person.role : "card closed");
  };
  return (
    <div className="tile-form tile-centre mn">
      <p className="mn-copy">
        Ask{" "}
        <button
          type="button"
          className="mn-name"
          ref={setTarget}
          onMouseEnter={() => show(true)}
          onMouseLeave={() => show(false)}
          onFocus={() => show(true)}
          onBlur={() => show(false)}
        >
          @ada
        </button>{" "}
        before this ships.
      </p>
      <HoverCard
        open={open}
        label={person.name}
        anchor={() => target ?? undefined}
        placement="bottom-start"
        onOpenChange={setOpen}
        children={[
          {
            tag: "div",
            attrs: { class: "mn-card" },
            children: [
              { tag: "span", attrs: { class: "mn-avatar" }, children: [person.initials] },
              {
                tag: "span",
                attrs: { class: "mn-who" },
                children: [
                  { tag: "span", attrs: { class: "mn-name-text" }, children: [person.name] },
                  { tag: "span", attrs: { class: "mn-role" }, children: [person.role] },
                ],
              },
              { tag: "p", attrs: { class: "mn-body" }, children: [person.note] },
            ],
          },
        ]}
      />
      <p className="tile-note" data-log>
        {note}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   The second overlays batch: four reference tiles rebuilt out of the compound
   surfaces this kit has. Where the reference wrote its own popup and its own
   positioning, these use Popover and Dialog, so the focus, layer and dismissal
   behaviour stays the kit's.
   --------------------------------------------------------------------------- */

/** The regions a database can move to. The tile keeps only the id it picked. */
const moveRegions = [
  { id: "iad1", city: "Washington, D.C.", ms: "18 ms" },
  { id: "sfo1", city: "San Francisco", ms: "64 ms" },
  { id: "fra1", city: "Frankfurt", ms: "97 ms" },
  { id: "hnd1", city: "Tokyo", ms: "152 ms" },
] as const;

type MoveRegion = (typeof moveRegions)[number]["id"];

/**
 * The reference's createDialogController demo, rebuilt on the compound Dialog:
 * code opens the panel and awaits what the reader picks, and any other way of
 * closing it resolves null. The promise is the tile's own, held in a ref so a
 * re-render never loses the caller waiting on it.
 */
function MoveRegion() {
  const [region, setRegion] = useState<MoveRegion>("fra1");
  const [moving, setMoving] = useState<MoveRegion | null>(null);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("pg-main · primary · 2.4 GB");
  const waiting = useRef<((picked: MoveRegion | null) => void) | null>(null);
  const current = moveRegions.find((entry) => entry.id === region) ?? moveRegions[0];

  const settle = (picked: MoveRegion | null): void => {
    const resolve = waiting.current;
    waiting.current = null;
    resolve?.(picked);
  };

  const ask = (): Promise<MoveRegion | null> =>
    new Promise((resolve) => {
      waiting.current = resolve;
      setOpen(true);
    });

  const move = async (): Promise<void> => {
    const picked = await ask();
    if (picked === null) {
      setNote("dismissed · still " + current.id);
      return;
    }
    if (picked === region) {
      setNote("already serving from " + picked);
      return;
    }
    setMoving(picked);
    setNote("copying to " + picked + " · writes paused");
    await new Promise((resolve) => setTimeout(resolve, 900));
    setRegion(picked);
    setMoving(null);
    setNote("pg-main moved to " + picked);
  };

  return (
    <div className="tile-form mvr">
      <p className="tile-label">pg-main</p>
      <p className="tile-big mvr-city" data-moving={moving === null ? undefined : "true"}>
        {moving === null ? current.city : "Migrating…"}
      </p>
      <p className="tile-note">{moving === null ? current.id + " · primary" : "writes paused"}</p>
      <button
        type="button"
        className="tile-trigger"
        aria-haspopup="dialog"
        disabled={moving !== null}
        onClick={() => {
          void move();
        }}
      >
        Move region…
      </button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            settle(null);
          }
        }}
      >
        <DialogContent label="Move pg-main">
          <DialogTitle>Move pg-main</DialogTitle>
          <DialogDescription>Pick the region nearest your traffic.</DialogDescription>
          <ul className="mvr-list">
            {moveRegions.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  className="mvr-option"
                  data-region={entry.id}
                  data-current={entry.id === region ? "true" : undefined}
                  aria-current={entry.id === region ? "true" : undefined}
                  onClick={() => {
                    settle(entry.id);
                    setOpen(false);
                  }}
                >
                  <span className="mvr-id">{entry.id}</span>
                  <span className="mvr-name">{entry.city}</span>
                  <span className="mvr-ms">{entry.ms}</span>
                  <span className="mvr-check" aria-hidden="true">
                    {entry.id === region ? "\u2713" : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
      <p className="tile-note" data-log>
        {note}
      </p>
    </div>
  );
}

/** The four statuses the presence tile cycles through, in the reference's order. */
const presenceStates = [
  { id: "available", label: "Available", until: "" },
  { id: "focus", label: "Focusing", until: "until 15:00" },
  { id: "meeting", label: "In a meeting", until: "for 45 min" },
  { id: "away", label: "Away", until: "back Monday" },
] as const;

type PresenceId = (typeof presenceStates)[number]["id"];

/**
 * A status popup built from the compound Popover rather than a new primitive:
 * the trigger carries the dot, and the panel is a list of statuses that close it
 * by setting the host's own state.
 */
function Presence() {
  const [status, setStatus] = useState<PresenceId>("focus");
  const [open, setOpen] = useState(false);
  const current = presenceStates.find((state) => state.id === status) ?? presenceStates[0];

  return (
    <div className="tile-form tile-centre prs">
      <div className="prs-who">
        <span className="prs-avatar">
          <Avatar name="Hana Novak" size="lg" />
          <span className="prs-dot" data-status={status} aria-hidden="true" />
        </span>
        <span className="prs-text">
          <span className="prs-name">Hana Novak</span>
          <span className="tile-note">Infra · Prague</span>
        </span>
      </div>
      <Popover open={open} onOpenChange={setOpen} placement="bottom-start">
        <PopoverTrigger>
          <button type="button" className="tile-trigger prs-trigger">
            <span className="prs-dot" data-status={status} aria-hidden="true" />
            {current.label}
            {current.until === "" ? null : <span className="prs-until">{current.until}</span>}
            <span aria-hidden="true" className="prs-caret">
              {"\u25be"}
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent label="Set status">
          <div className="prs-menu">
            {presenceStates.map((state) => (
              <button
                key={state.id}
                type="button"
                className="prs-option"
                data-status={state.id}
                aria-pressed={state.id === status}
                onClick={() => {
                  setStatus(state.id);
                  setOpen(false);
                }}
              >
                <span className="prs-dot" data-status={state.id} aria-hidden="true" />
                <span className="prs-label">{state.label}</span>
                {state.until === "" ? null : <span className="prs-until">{state.until}</span>}
              </button>
            ))}
          </div>
        </PopoverContent>
      </Popover>
      <p className="tile-note" data-log>
        {"status: " + current.label}
      </p>
    </div>
  );
}

/** The five lines of the review the comment bubble hangs off. */
const reviewedLines = [
  { n: 12, kind: "", code: "export function nextDelay(attempt: number) {" },
  { n: 13, kind: "del", code: "  return BASE_MS * 2 ** attempt" },
  { n: 14, kind: "add", code: "  const raw = BASE_MS * 2 ** attempt" },
  { n: 15, kind: "add", code: "  return Math.min(raw, MAX_MS) + jitter()" },
  { n: 16, kind: "", code: "}" },
] as const;

/** The part of Textarea's instance API this tile uses. */
interface TextareaHandle {
  element: HTMLElement;
  api: { focus(): void };
}

/**
 * One comment bubble per line, each its own Popover rooted at the line button.
 * The reference positioned a detached bubble with the positioning engine; the
 * compound Popover does the same job with the layer, dismissal and placement.
 */
function LineComments() {
  const [notes, setNotes] = useState<Record<number, string>>({
    15: "Jitter fixes the thundering herd.",
  });
  const [openLine, setOpenLine] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const bubbles = useRef(new Map<number, TextareaHandle>());

  useEffect(() => {
    if (openLine === null) {
      return;
    }
    bubbles.current.get(openLine)?.api.focus();
  }, [openLine]);

  const post = (line: number): void => {
    const text = draft.trim();
    setNotes((all) => {
      const next = { ...all };
      if (text === "") {
        delete next[line];
      } else {
        next[line] = text;
      }
      return next;
    });
    setOpenLine(null);
    setDraft("");
  };

  const noteLines = Object.keys(notes);

  return (
    <div className="tile-form lnc">
      <p className="lnc-file">src/queue/backoff.ts</p>
      <ol className="lnc-code">
        {reviewedLines.map((line) => (
          <li key={line.n} data-kind={line.kind === "" ? undefined : line.kind}>
            <Popover
              open={openLine === line.n}
              onOpenChange={(next) => {
                if (next) {
                  setDraft(notes[line.n] ?? "");
                  setOpenLine(line.n);
                } else if (openLine === line.n) {
                  setOpenLine(null);
                }
              }}
              placement="bottom-end"
            >
              <PopoverTrigger>
                <button
                  type="button"
                  className="lnc-line"
                  data-line={line.n}
                  data-open={openLine === line.n ? "true" : undefined}
                  aria-label={"Line " + line.n + ": " + line.code.trim() + ". Comment"}
                >
                  <span className="lnc-n">{line.n}</span>
                  <code className="lnc-text">{line.code}</code>
                  {notes[line.n] === undefined ? null : (
                    <span className="lnc-pin" aria-hidden="true">
                      {"\u25cf"}
                    </span>
                  )}
                </button>
              </PopoverTrigger>
              <PopoverContent label={"Comment on line " + line.n}>
                <div className="lnc-bubble">
                  <Textarea
                    label={"Comment on line " + line.n}
                    placeholder="Leave a comment"
                    rows={2}
                    value={draft}
                    ref={(instance) => {
                      const handle = (instance ?? null) as TextareaHandle | null;
                      if (handle === null) {
                        bubbles.current.delete(line.n);
                      } else {
                        bubbles.current.set(line.n, handle);
                      }
                    }}
                    onValueChange={setDraft}
                  />
                  <div className="lnc-actions">
                    <button
                      type="button"
                      className="lnc-button"
                      onClick={() => {
                        setOpenLine(null);
                      }}
                    >
                      Discard
                    </button>
                    <button
                      type="button"
                      className="lnc-button"
                      data-primary="true"
                      onClick={() => {
                        post(line.n);
                      }}
                    >
                      Comment
                    </button>
                  </div>
                </div>
              </PopoverContent>
            </Popover>
          </li>
        ))}
      </ol>
      <p className="tile-note" data-log>
        {noteLines.length === 0
          ? "no notes on this file"
          : noteLines.length + " note" + (noteLines.length === 1 ? "" : "s") + " · line " + noteLines.join(", ")}
      </p>
    </div>
  );
}

/** The people an issue can be assigned to. */
const teammates = [
  { id: "amara", name: "Amara Diallo" },
  { id: "kenji", name: "Kenji Sato" },
  { id: "elif", name: "Elif Kaya" },
  { id: "owen", name: "Owen Price" },
  { id: "yusuf", name: "Yusuf Demir" },
] as const;

/**
 * Popover plus a real search field: typing narrows the list, Enter takes the
 * first name left. The reference hosted a Command palette in the popover; this
 * kit's Command is a viewport palette, so the list is the field's own.
 */
function Assignee() {
  const [who, setWho] = useState<string | null>("kenji");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const field = useMemo(() => createInputController(), []);
  const person = teammates.find((teammate) => teammate.id === who);
  const needle = query.trim().toLowerCase();
  const matches =
    needle === ""
      ? teammates
      : teammates.filter((teammate) => teammate.name.toLowerCase().includes(needle));

  useEffect(() => {
    if (!open) {
      return;
    }
    setQuery("");
    field.focus();
  }, [open]);

  const choose = (id: string | null): void => {
    setWho(id);
    setOpen(false);
  };

  return (
    <div className="tile-form asg">
      <p className="asg-id">
        <span className="asg-prio" aria-hidden="true" />
        ENG-482 · Urgent
      </p>
      <p className="asg-title">Webhook retries drop payloads</p>
      <Popover open={open} onOpenChange={setOpen} placement="bottom-start">
        <PopoverTrigger>
          <button type="button" className="asg-pick">
            <span className="asg-avatar" aria-hidden="true">
              {person === undefined ? "+" : initialsOf(person.name)}
            </span>
            {person === undefined ? "Unassigned" : person.name}
            <span className="asg-caret" aria-hidden="true">
              {"\u25be"}
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent label="Assign">
          <div className="asg-pop">
            <div className="asg-field">
              <Input
                label="Assign to"
                placeholder="Assign to…"
                value={query}
                controller={field}
                onValueChange={setQuery}
                onEnter={() => {
                  const first = matches[0];
                  choose(first === undefined ? null : first.id);
                }}
              />
            </div>
            <div className="asg-list">
              <button
                type="button"
                className="asg-option"
                data-assignee="none"
                onClick={() => {
                  choose(null);
                }}
              >
                <span className="asg-avatar" aria-hidden="true">
                  +
                </span>
                No assignee
              </button>
              {matches.map((teammate) => (
                <button
                  key={teammate.id}
                  type="button"
                  className="asg-option"
                  data-assignee={teammate.id}
                  onClick={() => {
                    choose(teammate.id);
                  }}
                >
                  <Avatar name={teammate.name} size="sm" />
                  <span className="asg-name">{teammate.name}</span>
                  {teammate.id === who ? (
                    <span className="asg-check" aria-label="Current">
                      {"\u2713"}
                    </span>
                  ) : null}
                </button>
              ))}
              {matches.length === 0 ? (
                <p className="asg-empty">No teammate by that name</p>
              ) : null}
            </div>
          </div>
        </PopoverContent>
      </Popover>
      <p className="tile-note" data-log>
        {person === undefined ? "nobody assigned" : "assigned to " + person.name}
      </p>
    </div>
  );
}

const overlays: readonly Tile[] = [
  {
    id: "overlays-invite",
    title: "Bring people in.",
    blurb: "A dialog that holds a real field.",
    family: "overlays",
    uses: ["Dialog", "Input", "Button"],
    Demo: Invite,
  },
  {
    id: "overlays-delete",
    title: "Think twice.",
    blurb: "Confirm before the trip goes.",
    family: "overlays",
    uses: ["AlertDialog"],
    Demo: DeleteTrip,
  },
  {
    id: "overlays-schedule",
    title: "Pick a time.",
    blurb: "A small form that points at its button.",
    family: "overlays",
    tone: "paper",
    uses: ["Popover", "DatePicker"],
    Demo: Schedule,
  },
  {
    id: "overlays-review",
    title: "Review by keyboard.",
    blurb: "Tooltips teach the two answers.",
    family: "overlays",
    tone: "blueprint",
    uses: ["Tooltip"],
    Demo: Review,
  },
  {
    id: "overlays-palette",
    title: "Jump anywhere.",
    blurb: "Search commands, then run one.",
    family: "overlays",
    size: "large",
    uses: ["Command"],
    Demo: Palette,
  },
  {
    id: "overlays-build-log",
    title: "Pull up the log.",
    blurb: "A sheet anchored to the bottom edge.",
    family: "overlays",
    tone: "ink",
    uses: ["Drawer"],
    Demo: BuildLog,
  },
  {
    id: "overlays-review-card",
    title: "A glance is enough.",
    blurb: "A hover card, not a tooltip.",
    family: "overlays",
    tone: "sky",
    uses: ["HoverCard"],
    Demo: ReviewCard,
  },
  {
    id: "overlays-file-tree",
    title: "Right-click works.",
    blurb: "A context menu that knows the file.",
    family: "overlays",
    tone: "paper",
    uses: ["Tree", "Menu"],
    Demo: FileTree,
  },
  {
    id: "overlays-menubar",
    title: "A real menu bar.",
    blurb: "Arrow across menus, toggle the view.",
    family: "overlays",
    size: "wide",
    tone: "paper",
    uses: ["Menubar", "Menu"],
    Demo: Editor,
  },
  {
    id: "overlays-sidebar",
    title: "Navigate the workspace.",
    blurb: "Sections open panels beside the sidebar.",
    family: "overlays",
    uses: ["NavigationMenu", "Avatar"],
    Demo: WorkspaceSidebar,
  },
  {
    id: "overlays-deploys",
    title: "Every row, its actions.",
    blurb: "Menus with submenus, named by tooltips.",
    family: "overlays",
    size: "wide",
    tone: "paper",
    uses: ["Menu", "Tooltip"],
    Demo: Deploys,
  },
  {
    id: "overlays-inbox",
    title: "Read the post.",
    blurb: "A list beside a pane, split by drag.",
    family: "overlays",
    size: "large",
    tone: "sky",
    uses: ["Resizable"],
    Demo: ReadingInbox,
  },
  {
    id: "overlays-quick-keys",
    title: "Keys for your machine.",
    blurb: "Mod is ⌘ on a Mac and Ctrl everywhere else.",
    family: "overlays",
    tone: "signal",
    uses: ["createShortcuts", "formatShortcut"],
    Demo: QuickKeys,
  },
  {
    id: "overlays-tokens",
    title: "Hand out a token.",
    blurb: "Scopes become a card you can revoke.",
    family: "overlays",
    tone: "paper",
    uses: ["TokenInput", "Button"],
    Demo: Tokens,
  },
  {
    id: "overlays-mention",
    title: "Know who's who.",
    blurb: "Pause on a mention to meet them.",
    family: "overlays",
    tone: "sky",
    uses: ["HoverCard"],
    Demo: Mention,
  },
  {
    id: "overlays-region",
    title: "Open from code.",
    blurb: "Await the region someone picks.",
    family: "overlays",
    tone: "sky",
    uses: ["Dialog"],
    Demo: MoveRegion,
  },
  {
    id: "overlays-presence",
    title: "Roll your own.",
    blurb: "A status popup from the popover parts.",
    family: "overlays",
    uses: ["Popover", "Avatar"],
    Demo: Presence,
  },
  {
    id: "overlays-line-comments",
    title: "Pin it to a line.",
    blurb: "One bubble per line, all from Popover.",
    family: "overlays",
    size: "tall",
    tone: "paper",
    uses: ["Popover", "Textarea"],
    Demo: LineComments,
  },
  {
    id: "overlays-assignee",
    title: "Assign in a keystroke.",
    blurb: "Type a name, press Enter.",
    family: "overlays",
    tone: "ink",
    uses: ["Popover", "Avatar", "Input"],
    Demo: Assignee,
  },
];

/* ---------------------------------------------------------------------------
   collections-reading-goal: one number the stepper owns, the bar that follows
   it, and the stars for the book that got you there.
   --------------------------------------------------------------------------- */

function ReadingGoal() {
  const [target, setTarget] = useState<number | undefined>(24);
  const [read, setRead] = useState(17);
  const [stars, setStars] = useState(4);
  const goal = Math.max(1, target ?? 1);
  // Lowering the target under what is already read is allowed; the bar and the
  // count stop at the goal rather than claiming more books than asked for.
  const done = Math.min(read, goal);
  return (
    <div className="tile-form">
      <p className="tile-big">
        {done}
        <span className="tile-unit"> of {goal} books</span>
      </p>
      <Progress
        label="Reading goal"
        value={done}
        max={goal}
        valueText={done + " of " + goal + " books"}
        showValue
      />
      <div className="tile-row rg-controls">
        <TileField label="Target">
          <NumberInput
            label="Books this year"
            value={target}
            min={1}
            max={99}
            onValueChange={setTarget}
          />
        </TileField>
        <Button label="Finish one" onPress={() => setRead((count) => count + 1)} />
      </div>
      <TileField label="Last book">
        <Rating label="Last book rating" value={stars} onValueChange={setStars} />
      </TileField>
      <p className="tile-note" data-log>
        {done + " of " + goal + " read · " + stars + " of 5 stars"}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   collections-folder-import: the picker and the drop zone hand files to a tree
   that sorts them into folders by type. The tree is the kit's own, so the arrow
   keys and the disclosure state come with it.
   --------------------------------------------------------------------------- */

interface ImportedFile {
  readonly id: string;
  readonly name: string;
  readonly size: number;
  readonly folder: string;
}

/** Which folder a file lands in. A picked file's type is all there is to go on. */
function folderFor(file: File): string {
  if (file.type.startsWith("image/")) {
    return "images";
  }
  if (file.type.startsWith("text/") || file.type === "application/pdf") {
    return "documents";
  }
  if (file.type.startsWith("video/") || file.type.startsWith("audio/")) {
    return "media";
  }
  return "other";
}

/** The folders the tree always offers, in this order. */
const importFolders = ["images", "documents", "media", "other"] as const;

function FolderImport() {
  const [files, setFiles] = useState<readonly ImportedFile[]>([]);
  const [note, setNote] = useState("Drop files or browse for them.");

  // Every folder is rendered even while it is empty: the tree expands by id, and
  // a folder node that only appears once a file arrives would arrive collapsed.
  const tree: readonly TreeItem[] = [
    {
      id: "import",
      label: files.length === 0 ? "no files yet" : files.length + (files.length === 1 ? " file" : " files"),
      children: importFolders.map((folder) => ({
        id: "folder-" + folder,
        label: folder,
        children: files
          .filter((file) => file.folder === folder)
          .map((file) => ({
            id: file.id,
            label: file.name + " · " + formatFileSize(file.size),
          })),
      })),
    },
  ];

  return (
    <div className="tile-form">
      <FileInput
        label="Files to import"
        multiple
        dropzone
        onFilesChange={(chosen) => {
          setFiles(
            chosen.map((file, index) => ({
              id: "f" + String(index),
              name: file.name,
              size: file.size,
              folder: folderFor(file),
            })),
          );
          setNote(
            chosen.length === 0 ? "Nothing chosen yet." : chosen.length + " file(s) ready to import",
          );
        }}
        onReject={(rejected) => {
          const first = rejected[0];
          if (first === undefined) return;
          setNote(first.file.name + " refused: " + (first.reasons.includes("file-type") ? "wrong type" : "too large"));
        }}
      />
      <div className="fi-tree">
        <Tree
          label="Imported files"
          items={tree}
          defaultExpanded={["import", ...importFolders.map((folder) => "folder-" + folder)]}
        />
      </div>
      <p className="tile-note" data-log>
        {note}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Two collections demos: the credits split (resizable panels beside a scroll
   area) and the new-releases carousel of cards.
   --------------------------------------------------------------------------- */

/** The tracks the credits split lists. */
const creditTracks = [
  "Paper Lanterns",
  "Harbour Light",
  "Eleven Summers",
  "The Long Way Round",
  "Salt & Tin",
  "Night Ferry",
  "Small Hours",
  "Paper Lanterns (reprise)",
];

/** The people behind the record, in the order the credits list them. */
const creditPeople = [
  { name: "Mira Okafor", role: "Voice, guitar" },
  { name: "Tomas Rein", role: "Bass, production" },
  { name: "Ada Lindqvist", role: "Drums, percussion" },
  { name: "Noor Haddad", role: "Strings" },
  { name: "Sam Whitlock", role: "Mixing" },
  { name: "Ines Duarte", role: "Mastering" },
  { name: "Junko Aoki", role: "Artwork" },
  { name: "Ben Achebe", role: "Liner notes" },
];

/** The initials a name is drawn with, the reference's fallback for a missing photo. */
function initialsOf(name: string): string {
  return name
    .split(" ")
    .map((part) => part.slice(0, 1))
    .join("")
    .toUpperCase();
}

function Credits() {
  const [track, setTrack] = useState(creditTracks[0] ?? "");
  const [sizes, setSizes] = useState<readonly number[]>([58, 42]);

  return (
    <div className="cr">
      <p className="cr-head">
        <span className="cr-title">Paper Lanterns</span>
        <span className="cr-sub">Mira Okafor · 8 songs</span>
      </p>
      <div className="cr-split">
        {/* A panel's content is a description tree, so the two panels are plain
            elements that scroll on their own; the kit's ScrollArea cannot be one
            of them, and the liner notes below are where that primitive goes. */}
        <Resizable
          label="Credits split"
          panels={[
            { id: "tracks", defaultSize: 58, min: 34 },
            { id: "people", defaultSize: 42, min: 26 },
          ]}
          onResize={setSizes}
          children={[
            {
              tag: "div",
              attrs: { class: "cr-pane", role: "group", "aria-label": "Tracks" },
              children: creditTracks.map((title, index) => ({
                tag: "button",
                key: title,
                attrs: {
                  type: "button",
                  class: "cr-track",
                  "data-current": title === track ? "true" : undefined,
                },
                on: { click: () => setTrack(title) },
                children: [
                  { tag: "span", attrs: { class: "cr-num" }, children: [String(index + 1)] },
                  { tag: "span", attrs: { class: "cr-name" }, children: [title] },
                ],
              })),
            },
            {
              tag: "ul",
              attrs: { class: "cr-pane cr-people", "aria-label": "Credits" },
              children: creditPeople.map((person) => ({
                tag: "li",
                key: person.name,
                attrs: { class: "cr-person" },
                children: [
                  {
                    tag: "span",
                    attrs: { class: "cr-avatar", "aria-hidden": "true" },
                    children: [initialsOf(person.name)],
                  },
                  {
                    tag: "span",
                    attrs: { class: "cr-who" },
                    children: [
                      { tag: "span", attrs: { class: "cr-person-name" }, children: [person.name] },
                      { tag: "span", attrs: { class: "cr-role" }, children: [person.role] },
                    ],
                  },
                ],
              })),
            },
          ]}
        />
      </div>
      <div className="cr-notes">
        <ScrollArea label="Liner notes" orientation="vertical">
          <p className="cr-note">
            Recorded over four nights in a converted boathouse, with the harbour doors left open
            for the third track.
          </p>
          <p className="cr-note">
            The strings on Eleven Summers were written on the ferry and played at half speed until
            they fit.
          </p>
          <p className="cr-note">
            Mastered by Ines Duarte in Lisbon, cut from the same session tapes the band drove down
            with.
          </p>
          <p className="cr-note">
            Junko Aoki's cover is a photograph of the boathouse at six in the morning, folded twice
            and reprinted.
          </p>
        </ScrollArea>
      </div>
      <p className="tile-note" data-log>
        {track + " · tracks " + (sizes[0] ?? 0) + "% · credits " + (sizes[1] ?? 0) + "%"}
      </p>
    </div>
  );
}

/** One album in the carousel; the cover is drawn from its hue. */
interface Release {
  readonly id: string;
  readonly title: string;
  readonly artist: string;
  readonly tracks: number;
  readonly hue: string;
}

const releases: readonly Release[] = [
  { id: "paper", title: "Paper Lanterns", artist: "Mira Okafor", tracks: 11, hue: "1" },
  { id: "drift", title: "Driftwood", artist: "Sable Choir", tracks: 9, hue: "2" },
  { id: "static", title: "Soft Static", artist: "Hana Vesper", tracks: 12, hue: "3" },
  { id: "marrow", title: "Marrow", artist: "The Quarry", tracks: 8, hue: "4" },
  { id: "harbour", title: "Harbour Lights", artist: "Nils & Ru", tracks: 10, hue: "5" },
  { id: "thaw", title: "Thaw", artist: "Ines Duarte", tracks: 7, hue: "6" },
];

function NewReleases() {
  const [index, setIndex] = useState(0);
  const current = releases[index];

  /** The host's own arrows, driving the carousel through its controlled index. */
  const step = (delta: number): void => {
    setIndex((current) => (current + delta + releases.length) % releases.length);
  };

  return (
    <div className="nr">
      <div className="nr-head">
        <span className="nr-title">New this Friday</span>
        <span className="nr-sub">{releases.length + " albums from artists you follow"}</span>
        <span className="nr-nav">
          <button
            type="button"
            className="nr-arrow"
            aria-label="Previous album"
            onClick={() => step(-1)}
          >
            {"\u2039"}
          </button>
          <button type="button" className="nr-arrow" aria-label="Next album" onClick={() => step(1)}>
            {"\u203a"}
          </button>
        </span>
      </div>
      <Carousel
        label="New releases"
        loop
        index={index}
        onIndexChange={setIndex}
        children={releases.map((release) => ({
          tag: "div",
          key: release.id,
          attrs: { class: "nr-slide", "data-release": release.id },
          children: [
            {
              tag: "span",
              attrs: { class: "nr-cover", "data-hue": release.hue, "aria-hidden": "true" },
              children: [
                { tag: "span", attrs: { class: "nr-cover-mark" }, children: [release.title] },
              ],
            },
            { tag: "span", attrs: { class: "nr-name" }, children: [release.title] },
            { tag: "span", attrs: { class: "nr-artist" }, children: [release.artist] },
            { tag: "span", attrs: { class: "nr-meta" }, children: [release.tracks + " tracks"] },
          ],
        }))}
      />
      <p className="tile-note" data-log>
        {current === undefined
          ? "no album on screen"
          : index + 1 + " of " + releases.length + " · " + current.title + " by " + current.artist}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   collections-seasons: one season open at a time. The accordion owns the open
   set; the note reports which of the four it holds, so opening a second one is
   visible as the first closing.
   --------------------------------------------------------------------------- */

const podcastSeasons: readonly {
  readonly value: string;
  readonly label: string;
  readonly meta: string;
  readonly episodes: readonly (readonly [string, string])[];
}[] = [
  {
    value: "s1",
    label: "Season one",
    meta: "8 episodes",
    episodes: [
      ["Low tide", "42 min"],
      ["Harbour lights", "38 min"],
      ["The ferry", "41 min"],
    ],
  },
  {
    value: "s2",
    label: "Season two",
    meta: "10 episodes",
    episodes: [
      ["Salt air", "45 min"],
      ["Night watch", "39 min"],
      ["Tide charts", "44 min"],
    ],
  },
  {
    value: "s3",
    label: "Season three",
    meta: "9 episodes",
    episodes: [
      ["Cold open", "36 min"],
      ["The long way", "48 min"],
      ["Low season", "41 min"],
    ],
  },
];

function Seasons() {
  const [open, setOpen] = useState<string[]>(["s3"]);
  const openSeason = podcastSeasons.find((season) => season.value === open[0]);
  return (
    <div className="tile-form cls">
      <span className="tile-label">Low Tide Radio</span>
      <Accordion
        id="sink-seasons"
        type="single"
        value={open}
        onValueChange={(next) => setOpen([...next])}
        items={podcastSeasons.map((season) => ({
          value: season.value,
          label: season.label + " · " + season.meta,
          content: [
            {
              tag: "ul",
              attrs: { class: "cls-list" },
              children: season.episodes.map(([title, length]) => ({
                tag: "li",
                children: [
                  { tag: "span", attrs: { class: "cls-episode" }, children: [title] },
                  { tag: "span", attrs: { class: "cls-length" }, children: [length] },
                ],
              })),
            },
          ],
        }))}
      />
      <p className="tile-note" data-log>
        {openSeason === undefined
          ? "all folded"
          : "open: " + openSeason.label + " · " + String(openSeason.episodes.length) + " episodes"}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   collections-playlist-genres: every genre picked becomes a chip the reader can
   drop again. The combobox stays the source of the pick; the chips are the list
   the tile keeps, so removing one never desynchronises the two.
   --------------------------------------------------------------------------- */

const genreOptions = [
  { value: "dream-pop", label: "Dream pop" },
  { value: "post-rock", label: "Post-rock" },
  { value: "shoegaze", label: "Shoegaze" },
  { value: "slowcore", label: "Slowcore" },
  { value: "ambient", label: "Ambient" },
];

function PlaylistGenres() {
  const [picked, setPicked] = useState<string[]>(["dream-pop", "post-rock"]);
  const [value, setValue] = useState("");
  const add = (next: string): void => {
    setValue(next);
    setPicked((current) => (current.includes(next) ? current : [...current, next]));
  };
  const labelOf = (id: string): string =>
    genreOptions.find((genre) => genre.value === id)?.label ?? id;
  return (
    <div className="tile-form cg">
      <span className="tile-label">Genres for Night Bus Mix</span>
      <Combobox
        label="Add a genre"
        value={value}
        options={genreOptions}
        onValueChange={(next) => {
          if (next !== undefined) add(next);
        }}
      />
      <div className="cg-chips" data-chips={picked.length}>
        {picked.map((id) => (
          <button
            key={id}
            type="button"
            className="cg-chip"
            data-genre={id}
            aria-label={"Remove " + labelOf(id)}
            onClick={() => {
              setPicked((current) => current.filter((genre) => genre !== id));
            }}
          >
            {labelOf(id)}
            <span aria-hidden="true">×</span>
          </button>
        ))}
      </div>
      <p className="tile-note" data-log>
        {picked.length === 0
          ? "Add a genre to fill it"
          : String(picked.length) +
            (picked.length === 1 ? " genre" : " genres") +
            " · about " +
            String(picked.length * 37 + 12) +
            " songs match"}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   The second collections batch. The tiles whose reference primitives this kit
   lacks are rebuilt from the ones it has: a host-rendered tri-state tree, a
   ScrollArea whose instance API follows the tail, inline fields, a findable
   passage, an async Autocomplete and a mention menu on the data popover.
   --------------------------------------------------------------------------- */

/** One node of the offline-sync tree; leaves carry the size they take. */
interface SyncNode {
  readonly id: string;
  readonly label: string;
  readonly mb?: number;
  readonly children?: readonly SyncNode[];
}

const syncTree: readonly SyncNode[] = [
  {
    id: "road",
    label: "Road trip",
    children: [
      { id: "road-1", label: "Highway 1", mb: 42.5 },
      { id: "road-2", label: "Desert radio", mb: 38.1 },
      { id: "road-3", label: "Ferry crossing", mb: 51.4 },
    ],
  },
  {
    id: "focus",
    label: "Focus",
    children: [
      { id: "focus-1", label: "Rain on glass", mb: 27.0 },
      { id: "focus-2", label: "Metronome", mb: 19.3 },
    ],
  },
  {
    id: "kitchen",
    label: "Sunday kitchen",
    children: [{ id: "kitchen-1", label: "Copper pots", mb: 30.2 }],
  },
];

const isBranch = (node: SyncNode): boolean =>
  node.children !== undefined && node.children.length > 0;

/** Every leaf under a node, the node itself included when it has no children. */
const leavesOf = (node: SyncNode): readonly SyncNode[] =>
  node.children === undefined ? [node] : node.children.flatMap(leavesOf);

/** A branch's state from its leaves: on, off, or mixed when only some are on. */
function checkedState(node: SyncNode, checked: readonly string[]): "on" | "off" | "mixed" {
  const leaves = leavesOf(node);
  const count = leaves.filter((leaf) => checked.includes(leaf.id)).length;
  if (count === 0) {
    return "off";
  }
  return count === leaves.length ? "on" : "mixed";
}

/** Toggling a branch takes all of its leaves with it; a leaf toggles alone. */
function toggleChecked(node: SyncNode, checked: readonly string[]): readonly string[] {
  const ids = leavesOf(node).map((leaf) => leaf.id);
  const rest = checked.filter((id) => !ids.includes(id));
  return checkedState(node, checked) === "on" ? rest : [...rest, ...ids];
}

/**
 * The reference's treeCheckedStates demo, with the host rendering the rows: this
 * kit's Tree has no checkbox column, so the rows are the tile's and each one is
 * a Checkbox whose mixed state is the branch's computed one.
 */
function OfflineSync() {
  const [checked, setChecked] = useState<readonly string[]>(["road-1", "road-3", "focus-1"]);
  const [expanded, setExpanded] = useState<readonly string[]>(["road"]);
  const rows: { node: SyncNode; depth: number }[] = [];
  const walk = (nodes: readonly SyncNode[], depth: number): void => {
    for (const node of nodes) {
      rows.push({ node, depth });
      if (isBranch(node) && expanded.includes(node.id)) {
        walk(node.children ?? [], depth + 1);
      }
    }
  };
  walk(syncTree, 0);
  const leaves = syncTree.flatMap(leavesOf);
  const total = leaves.reduce(
    (sum, leaf) => (leaf.mb !== undefined && checked.includes(leaf.id) ? sum + leaf.mb : sum),
    0,
  );

  return (
    <div className="tile-form ofs" data-checked={checked.length}>
      <div className="ofs-head">
        <span className="tile-label">Keep offline</span>
        <span className="ofs-total">{total.toFixed(1)} MB</span>
      </div>
      <ul className="ofs-list" aria-label="Playlists to keep offline">
        {rows.map(({ node, depth }) => {
          const value = checkedState(node, checked);
          const branch = isBranch(node);
          const open = expanded.includes(node.id);
          return (
            <li
              key={node.id}
              className="ofs-row"
              data-row={node.id}
              data-level={depth}
              data-branch={branch ? "true" : undefined}
            >
              {branch ? (
                <button
                  type="button"
                  className="ofs-caret"
                  aria-expanded={open}
                  aria-label={(open ? "Collapse " : "Expand ") + node.label}
                  onClick={() => {
                    setExpanded((current) =>
                      current.includes(node.id)
                        ? current.filter((id) => id !== node.id)
                        : [...current, node.id],
                    );
                  }}
                >
                  {"\u203a"}
                </button>
              ) : (
                <span className="ofs-caret" aria-hidden="true" />
              )}
              <Checkbox
                label={node.label}
                checked={value === "on"}
                indeterminate={value === "mixed"}
                onCheckedChange={() => {
                  setChecked((current) => toggleChecked(node, current));
                }}
              />
              <span className="ofs-size">
                {branch
                  ? leavesOf(node).length + (leavesOf(node).length === 1 ? " song" : " songs")
                  : node.mb === undefined
                    ? ""
                    : node.mb.toFixed(1) + " MB"}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="tile-note" data-log>
        {total.toFixed(1) + " MB · " + checked.length + " of " + leaves.length + " songs kept offline"}
      </p>
    </div>
  );
}

/** The names the copy log walks through, newest last. */
const copiedFiles = [
  ["Disc 1/01 Harbour Light.flac", "38.2 MB"],
  ["Disc 1/02 Paper Lanterns.flac", "41.7 MB"],
  ["Disc 1/03 Eleven Summers.flac", "36.4 MB"],
  ["Disc 1/04 Tram Lines.flac", "44.0 MB"],
  ["Disc 2/01 Smoke Signals.flac", "35.5 MB"],
  ["Disc 2/02 The Long Way Down.flac", "48.3 MB"],
  ["Disc 2/03 Tidepool.flac", "31.9 MB"],
  ["Disc 2/04 Allotment.flac", "26.7 MB"],
  ["booklet.pdf", "12.4 MB"],
] as const;

/** One log line: a file, a time, and whether it was skipped as a duplicate. */
function copyLine(index: number) {
  const entry = copiedFiles[index % copiedFiles.length] ?? ["track.flac", "0 MB"];
  const seconds = 14 * 3600 + 2 * 60 + index * 3;
  const time = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
  const skipped = index % 7 === 5;
  return {
    id: index,
    time,
    name: entry[0],
    size: skipped ? "exists" : entry[1],
    skipped,
  };
}

/**
 * A stick-to-bottom log out of the ScrollArea's own instance API: the tile
 * clamps a scroll request to the bottom while it is following, stops following
 * the moment the reader scrolls up, and hands back a Jump to latest button.
 */
function SyncLog() {
  const area = useMemo(() => createScrollAreaController(), []);
  const [count, setCount] = useState(9);
  const [following, setFollowing] = useState(true);
  const lastY = useRef(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setCount((value) => (value >= 120 ? value : value + 1));
    }, 1100);
    return () => clearInterval(timer);
  }, []);

  // The tail: while following, every new line asks for the bottom. The request
  // is clamped by the component, so the tile needs no measurement of its own.
  useEffect(() => {
    if (following) {
      area.scrollTo({ y: Number.MAX_SAFE_INTEGER });
    }
  }, [count, following]);

  const lines = useMemo(
    () => Array.from({ length: count }, (_, index) => copyLine(count - Math.min(count, 120) + index)),
    [count],
  );

  const jump = (): void => {
    setFollowing(true);
    area.scrollTo({ y: Number.MAX_SAFE_INTEGER });
  };

  return (
    <div className="tile-form syl" data-following={following ? "true" : "false"} data-count={count}>
      <div className="syl-head">
        <span className="syl-live" data-live={following ? "true" : undefined}>
          Copying to pocket player
        </span>
        <span className="syl-count">{count + " files"}</span>
      </div>
      <div className="syl-wrap">
        <ScrollArea
          controller={area}
          label="Copy log"
          orientation="vertical"
          onScroll={(position) => {
            const up = position.y < lastY.current - 1;
            lastY.current = position.y;
            if (up) {
              setFollowing(false);
            }
          }}
        >
          {lines.map((line) => ({
            tag: "div",
            key: line.id,
            attrs: { class: "syl-line", "data-skipped": line.skipped ? "true" : undefined },
            children: [
              { tag: "span", attrs: { class: "syl-time" }, children: [line.time] },
              { tag: "span", attrs: { class: "syl-name" }, children: [line.name] },
              { tag: "span", attrs: { class: "syl-size" }, children: [line.size] },
            ],
          }))}
        </ScrollArea>
        <button
          type="button"
          className="syl-jump"
          data-visible={following ? undefined : "true"}
          onClick={jump}
        >
          Jump to latest
        </button>
      </div>
      <p className="tile-note" data-log>
        {(following ? "following the tail" : "paused while you read") + " · " + count + " files"}
      </p>
    </div>
  );
}

/** The four playlists the rename demo lists, in the reference's order. */
const playlistRows = [
  { id: "morning", name: "Morning pages", count: 24, hue: "1" },
  { id: "commute", name: "Commute (long)", count: 61, hue: "2" },
  { id: "rainy", name: "Rainy Sunday", count: 18, hue: "3" },
  { id: "kitchen", name: "Kitchen dancing", count: 33, hue: "4" },
] as const;

/**
 * Inline rename, host-owned: the button becomes an Input, Enter commits, Escape
 * puts the old name back, and the note reports which of the two happened.
 */
function RenamePlaylist() {
  const [names, setNames] = useState<Record<string, string>>(() =>
    Object.fromEntries(playlistRows.map((row) => [row.id, row.name])),
  );
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState("double-click, Enter or F2 to rename");
  const fieldElement = useRef<HTMLElement | null>(null);
  const field = useMemo(() => createInputController(), []);

  useEffect(() => {
    if (editing === null) {
      return;
    }
    const control = fieldElement.current?.querySelector("input");
    if (control === null || control === undefined) {
      return;
    }
    field.focus();
    control.select();
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        setEditing(null);
        setNote("kept the old name");
      }
    };
    control.addEventListener("keydown", onKey);
    return () => control.removeEventListener("keydown", onKey);
  }, [editing]);

  const start = (row: (typeof playlistRows)[number]): void => {
    setDraft(names[row.id] ?? row.name);
    setEditing(row.id);
    setNote("renaming " + (names[row.id] ?? row.name));
  };

  const commit = (id: string): void => {
    const name = draft.trim();
    if (name === "") {
      setEditing(null);
      return;
    }
    setNames((all) => ({ ...all, [id]: name }));
    setEditing(null);
    setNote("renamed to " + name);
  };

  return (
    <div className="tile-form rnm">
      <ul className="rnm-list">
        {playlistRows.map((row) => {
          const name = names[row.id] ?? row.name;
          return (
            <li key={row.id} className="rnm-row" data-row={row.id} data-editing={editing === row.id ? "true" : undefined}>
              <span className="rnm-cover" data-hue={row.hue} aria-hidden="true" />
              {editing === row.id ? (
                <div className="rnm-field">
                  <Input
                    label={"Rename " + name}
                    defaultValue={draft}
                    ref={fieldElement}
                    controller={field}
                    onValueChange={setDraft}
                    onEnter={() => {
                      commit(row.id);
                    }}
                  />
                </div>
              ) : (
                <button
                  type="button"
                  className="rnm-name"
                  aria-label={"Rename " + name}
                  onDoubleClick={() => {
                    start(row);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === "F2") {
                      event.preventDefault();
                      start(row);
                    }
                  }}
                >
                  <span className="rnm-text">{name}</span>
                  <span className="rnm-count">{row.count}</span>
                </button>
              )}
              <button
                type="button"
                className="rnm-pen"
                aria-label={"Rename " + name}
                tabIndex={-1}
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                onClick={() => {
                  start(row);
                }}
              >
                {"\u270e"}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="tile-note" data-log>
        {note}
      </p>
    </div>
  );
}

/** The sentence the passage hides, and the words the search field looks for. */
const passageText =
  "Under the logbook she found a brass key, cold as river stone, and a second ledger in her mother's hand.";

/**
 * A passage hidden with hidden="until-found", which Chromium's find in page
 * opens by firing beforematch. The tile's own field does the same reveal for
 * every browser, so the demo works where the attribute does not.
 */
function HiddenPassage() {
  const [shown, setShown] = useState(false);
  const [found, setFound] = useState(false);
  const [query, setQuery] = useState("");
  const [supported] = useState(() => typeof document !== "undefined" && "onbeforematch" in document.body);
  const passage = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const element = passage.current;
    if (element === null) {
      return;
    }
    if (shown) {
      element.removeAttribute("hidden");
    } else {
      element.setAttribute("hidden", supported ? "until-found" : "");
    }
  }, [shown, supported]);

  useEffect(() => {
    const element = passage.current;
    if (element === null) {
      return;
    }
    const onBeforeMatch = (): void => {
      setShown(true);
      setFound(true);
    };
    element.addEventListener("beforematch", onBeforeMatch);
    return () => element.removeEventListener("beforematch", onBeforeMatch);
  }, []);

  const search = (next: string): void => {
    setQuery(next);
    const needle = next.trim().toLowerCase();
    if (!shown && needle.length >= 4 && passageText.toLowerCase().includes(needle)) {
      setShown(true);
      setFound(true);
    }
  };

  return (
    <div className="tile-form hdp" data-found={found ? "true" : "false"}>
      <span className="tile-label">{"Chapter 7 · The Lamplighter's Ledger"}</span>
      <p className="hdp-text">Every evening Maren climbed the ninety steps and lit the lamp by hand.</p>
      <div ref={passage} className="hdp-passage" data-passage="true">
        <p className="hdp-text">{passageText}</p>
      </div>
      <Input
        label="Find in the chapter"
        placeholder={"Try \u201cbrass key\u201d"}
        value={query}
        onValueChange={search}
      />
      <p className="tile-note" data-log>
        {found
          ? "opened by the search"
          : supported
            ? "hidden until found · type \u201cbrass key\u201d"
            : "this browser can't open it by find"}
      </p>
    </div>
  );
}

/** The books the search field looks through. */
interface CatalogBook {
  readonly label: string;
  readonly author: string;
  readonly year: number;
  readonly hue: string;
}

const firstBook: CatalogBook = { label: "The Salt Archive", author: "N. Okonkwo", year: 2019, hue: "1" };

const catalog: readonly CatalogBook[] = [
  firstBook,
  { label: "Salt Roads", author: "Ines Duarte", year: 2021, hue: "2" },
  { label: "A Map of Fog", author: "Hana Mori", year: 2017, hue: "3" },
  { label: "The Borderless Room", author: "Leo Brandt", year: 2020, hue: "4" },
  { label: "Homecoming Charts", author: "Priya Raman", year: 2015, hue: "5" },
  { label: "Legend and Scale", author: "Oskar Lind", year: 2022, hue: "6" },
  { label: "Soundings", author: "Ama Owusu", year: 2018, hue: "7" },
];

/** Every book title, the Autocomplete's first unfiltered set. */
const catalogTitles = catalog.map((book) => book.label);

/**
 * Results that arrive as you type: the host owns the debounce and the status,
 * the Autocomplete owns the field, the list and the keyboard. Its own filter is
 * turned off because the results are already the filtered ones.
 */
function BookSearch() {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<readonly string[]>(catalogTitles);
  const [loading, setLoading] = useState(false);
  const [chosen, setChosen] = useState<CatalogBook>(firstBook);
  const timer = useRef<number | undefined>(undefined);

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
    },
    [],
  );

  const search = (next: string): void => {
    setQuery(next);
    setLoading(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const needle = next.trim().toLowerCase();
      setItems(
        catalog
          .filter((book) => !needle || (book.label + " " + book.author).toLowerCase().includes(needle))
          .map((book) => book.label),
      );
      setLoading(false);
    }, 320);
  };

  return (
    <div className="tile-form bks">
      <Autocomplete
        label="Find a book"
        query={query}
        options={items}
        loading={loading}
        filter={() => true}
        onQueryChange={search}
        onValueChange={(value) => {
          setQuery(value);
          const match = catalog.find((book) => book.label === value);
          if (match !== undefined) {
            setChosen(match);
          }
        }}
      />
      <div className="bks-card" aria-live="polite" data-chosen={chosen.label}>
        <span className="bks-cover" data-hue={chosen.hue} aria-hidden="true" />
        <span className="bks-text">
          <span className="bks-title">{chosen.label}</span>
          <span className="tile-note">{chosen.author + " · " + chosen.year}</span>
        </span>
      </div>
    </div>
  );
}

/** The readers a club note can mention. */
const clubReaders = [
  { id: "priya", name: "Priya Raman", hue: 20 },
  { id: "oskar", name: "Oskar Lind", hue: 200 },
  { id: "hana", name: "Hana Mori", hue: 330 },
  { id: "leo", name: "Leo Brandt", hue: 120 },
  { id: "ama", name: "Ama Owusu", hue: 60 },
] as const;

/**
 * Typing @ opens a data Popover anchored to the field, and Enter or a click
 * replaces the half-typed name with the reader's. The reference used a
 * TriggerMenu on a text field; this kit's TriggerMenu is a button menu, so the
 * trigger is the tile's own check for the @.
 */
function ClubNote() {
  const [text, setText] = useState("Finished the lighthouse chapter. ");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [note, setNote] = useState("nobody mentioned yet");
  const area = useRef<HTMLTextAreaElement | null>(null);
  const needle = query.trim().toLowerCase();
  const candidates =
    needle === ""
      ? clubReaders
      : clubReaders.filter((reader) => reader.name.toLowerCase().includes(needle));

  const update = (next: string): void => {
    setText(next);
    const match = /@([\p{L}]*)$/u.exec(next);
    if (match === null) {
      setOpen(false);
      setActive(0);
      return;
    }
    setQuery(match[1] ?? "");
    setActive(0);
    setOpen(true);
  };

  const pick = (reader: (typeof clubReaders)[number]): void => {
    const next = text.replace(/@[\p{L}]*$/u, "@" + reader.name + " ");
    setText(next);
    setOpen(false);
    setNote("mentioned " + reader.name);
    requestAnimationFrame(() => {
      const control = area.current;
      if (control === null) {
        return;
      }
      control.focus();
      control.setSelectionRange(next.length, next.length);
    });
  };

  return (
    <div className="tile-form clb">
      <div className="clb-head">
        <span className="tile-label">Tuesday book club</span>
        <span className="clb-sub">The Salt Archive · ch. 9</span>
      </div>
      <textarea
        ref={area}
        className="clb-input"
        rows={2}
        aria-label="Book club note"
        placeholder="Type @ to mention a reader"
        value={text}
        onChange={(event) => {
          update(event.target.value);
        }}
        onKeyDown={(event) => {
          if (!open) {
            return;
          }
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActive((current) => Math.min(Math.max(candidates.length - 1, 0), current + 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((current) => Math.max(0, current - 1));
          } else if (event.key === "Enter") {
            const reader = candidates[active];
            if (reader !== undefined) {
              event.preventDefault();
              pick(reader);
            }
          } else if (event.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      <Popover
        open={open && candidates.length > 0}
        placement="bottom-start"
        offset={6}
        onOpenChange={(next) => {
          if (!next) {
            setOpen(false);
          }
        }}
      >
        <PopoverContent label="Mention a reader" anchor={() => area.current}>
          <div className="clb-menu">
            {candidates.map((reader, index) => (
              <button
                key={reader.id}
                type="button"
                className="clb-option"
                data-reader={reader.id}
                data-active={index === active ? "true" : undefined}
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                onClick={() => {
                  pick(reader);
                }}
              >
                <span className="clb-initials" data-hue={String(reader.hue)} aria-hidden="true">
                  {initialsOf(reader.name)}
                </span>
                {reader.name}
              </button>
            ))}
          </div>
        </PopoverContent>
      </Popover>
      <p className="tile-note" data-log>
        {note}
      </p>
    </div>
  );
}

const collections: readonly Tile[] = [
  {
    id: "collections-book-contents",
    title: "Open the book.",
    blurb: "Several sections open at once.",
    family: "collections",
    size: "large",
    uses: ["Accordion"],
    Demo: BookContents,
  },
  {
    id: "collections-library",
    title: "Read the ledger.",
    blurb: "A sortable table, sorted by the host.",
    family: "collections",
    size: "wide",
    uses: ["Table"],
    Demo: Library,
  },
  {
    id: "collections-tree",
    title: "Walk the files.",
    blurb: "Arrow keys expand and move.",
    family: "collections",
    size: "tall",
    tone: "paper",
    uses: ["Tree"],
    Demo: ProjectTree,
  },
  {
    id: "collections-tabs",
    title: "Switch the view.",
    blurb: "One tab stop, arrows select.",
    family: "collections",
    uses: ["Tabs"],
    Demo: AccountTabs,
  },
  {
    id: "collections-pages",
    title: "Count the pages.",
    blurb: "A truncated range with ellipses.",
    family: "collections",
    size: "wide",
    tone: "butter",
    uses: ["Pagination"],
    Demo: Pages,
  },
  {
    id: "collections-order",
    title: "Order the fruit.",
    blurb: "A listbox that keeps focus on itself.",
    family: "collections",
    tone: "sage",
    uses: ["Listbox"],
    Demo: Order,
  },
  {
    id: "collections-stops",
    title: "Follow the stops.",
    blurb: "A timeline with statuses.",
    family: "collections",
    uses: ["Timeline"],
    Demo: Stops,
  },
  {
    id: "collections-ten-thousand",
    title: "Ten thousand tracks.",
    blurb: "Only the rows in view render.",
    family: "collections",
    size: "tall",
    tone: "paper",
    uses: ["VirtualList", "Input", "Button"],
    Demo: TenThousand,
  },
  {
    id: "collections-lyrics",
    title: "Scroll the lyrics.",
    blurb: "Custom thumb, fades at both edges.",
    family: "collections",
    tone: "ink",
    uses: ["ScrollArea"],
    Demo: Lyrics,
  },
  {
    id: "collections-chapter-prompt",
    title: "Ask about chapters.",
    blurb: "Chapters drop in as tokens.",
    family: "collections",
    uses: ["TokenInput", "Button"],
    Demo: ChapterPrompt,
  },
  {
    id: "collections-reading-goal",
    title: "Reading goal.",
    blurb: "A target, a bar and the stars for the book.",
    family: "collections",
    size: "wide",
    tone: "butter",
    uses: ["Progress", "NumberInput", "Rating", "Button"],
    Demo: ReadingGoal,
  },
  {
    id: "collections-folder-import",
    title: "Import in progress.",
    blurb: "Chosen files file themselves into a tree.",
    family: "collections",
    size: "large",
    tone: "paper",
    uses: ["FileInput", "Tree", "formatFileSize"],
    Demo: FolderImport,
  },
  {
    id: "collections-credits",
    title: "Read the credits.",
    blurb: "Drag the split; the liner notes scroll on their own.",
    family: "collections",
    size: "wide",
    tone: "butter",
    uses: ["Resizable", "ScrollArea"],
    Demo: Credits,
  },
  {
    id: "collections-new-releases",
    title: "Fresh this Friday.",
    blurb: "Swipe, use the arrow keys or the buttons.",
    family: "collections",
    size: "wide",
    tone: "paper",
    uses: ["Carousel"],
    Demo: NewReleases,
  },
  {
    id: "collections-seasons",
    title: "Season by season.",
    blurb: "One season open at a time.",
    family: "collections",
    tone: "paper",
    uses: ["Accordion"],
    Demo: Seasons,
  },
  {
    id: "collections-playlist-genres",
    title: "Tag a playlist.",
    blurb: "Each genre you pick becomes a chip.",
    family: "collections",
    size: "wide",
    tone: "paper",
    uses: ["Combobox"],
    Demo: PlaylistGenres,
  },
  {
    id: "collections-offline-sync",
    title: "Pick what syncs.",
    blurb: "Mixed when partly checked.",
    family: "collections",
    size: "wide",
    tone: "sage",
    uses: ["Checkbox"],
    Demo: OfflineSync,
  },
  {
    id: "collections-book-search",
    title: "Search the stacks.",
    blurb: "Results load as you type.",
    family: "collections",
    tone: "paper",
    uses: ["Autocomplete"],
    Demo: BookSearch,
  },
  {
    id: "collections-sync-log",
    title: "Follows the tail.",
    blurb: "New lines stay in view until you scroll.",
    family: "collections",
    size: "wide",
    tone: "ink",
    uses: ["ScrollArea"],
    Demo: SyncLog,
  },
  {
    id: "collections-rename",
    title: "Rename in place.",
    blurb: "Enter saves, Escape puts it back.",
    family: "collections",
    size: "wide",
    uses: ["Input"],
    Demo: RenamePlaylist,
  },
  {
    id: "collections-hidden-passage",
    title: "Found when searched.",
    blurb: "A passage hidden until something looks for it.",
    family: "collections",
    tone: "paper",
    uses: ["Input"],
    Demo: HiddenPassage,
  },
  {
    id: "collections-club-note",
    title: "Tag the club.",
    blurb: "Type @ to mention a reader.",
    family: "collections",
    tone: "paper",
    uses: ["Popover", "Avatar"],
    Demo: ClubNote,
  },
];

/* ---------------------------------------------------------------------------
   motion-stickies: sticky notes on a board. The pointer sensor is the kit's drag
   reducer, and the landing is @bevelo/motion, so a released note settles rather
   than jumps to its snapped position.
   --------------------------------------------------------------------------- */

interface Sticky {
  readonly id: string;
  readonly text: string;
  readonly x: number;
  readonly y: number;
}

const stickySeed: readonly Sticky[] = [
  { id: "ship", text: "Ship the audit", x: 12, y: 16 },
  { id: "copy", text: "Rewrite the intro", x: 124, y: 58 },
  { id: "call", text: "Call the printer", x: 232, y: 18 },
];

/** Notes land on a grid of this many pixels, so the board stays tidy. */
const stickySnap = 8;

function Stickies() {
  const [notes, setNotes] = useState<readonly Sticky[]>(stickySeed);
  const [active, setActive] = useState(stickySeed[0]?.id ?? "");
  // One map of element references: the motion below writes scale straight onto
  // the node, because a spring per frame through React state would re-render the
  // board sixty times a second.
  const nodes = useRef(new Map<string, HTMLElement>());
  const sensor = useMemo(
    () => createPointerSensor({ activationDistance: 3, clock: systemClock }),
    [],
  );
  const driver = useMemo(
    () => ({
      scheduler: createScheduler(),
      reducedMotion: () =>
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    }),
    [],
  );
  const gesture = useRef<{
    id: string;
    pointerId: number;
    state: PointerSensorState | undefined;
    startX: number;
    startY: number;
    fromX: number;
    fromY: number;
  } | null>(null);

  /** The note grows a little while held, which is what says "picked up". */
  const lift = (id: string): void => {
    const node = nodes.current.get(id);
    if (node === undefined) {
      return;
    }
    animate({
      from: 1,
      to: 1.06,
      durationMs: 120,
      easing: easeOutCubic,
      driver,
      onUpdate: (value) => {
        node.style.transform = "scale(" + value.toFixed(4) + ")";
      },
    });
  };

  /** And lands on a spring once released. */
  const settle = (id: string): void => {
    const node = nodes.current.get(id);
    if (node === undefined) {
      return;
    }
    animate({
      from: 1.06,
      to: 1,
      spring: { stiffness: 260, damping: 18 },
      driver,
      onUpdate: (value) => {
        node.style.transform = "scale(" + value.toFixed(4) + ")";
      },
    });
  };

  const begin = (note: Sticky) => (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) {
      return;
    }
    setActive(note.id);
    const started = sensor(undefined, {
      type: "pointerdown",
      id: note.id,
      pointerId: event.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
    gesture.current = {
      id: note.id,
      pointerId: event.pointerId,
      state: started.state,
      startX: event.clientX,
      startY: event.clientY,
      fromX: note.x,
      fromY: note.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
    lift(note.id);
  };

  const move = (event: ReactPointerEvent<HTMLElement>): void => {
    const current = gesture.current;
    if (current === null || current.pointerId !== event.pointerId) {
      return;
    }
    const result = sensor(current.state, {
      type: "pointermove",
      pointerId: event.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
    current.state = result.state;
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    setNotes((list) =>
      list.map((note) =>
        note.id === current.id
          ? {
              ...note,
              x: Math.max(0, current.fromX + dx),
              y: Math.max(0, current.fromY + dy),
            }
          : note,
      ),
    );
  };

  const end = (event: ReactPointerEvent<HTMLElement>): void => {
    const current = gesture.current;
    if (current === null) {
      return;
    }
    gesture.current = null;
    sensor(current.state, {
      type: event.type === "pointercancel" ? "pointercancel" : "pointerup",
      pointerId: current.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
    setNotes((list) =>
      list.map((note) =>
        note.id === current.id
          ? {
              ...note,
              x: Math.round(note.x / stickySnap) * stickySnap,
              y: Math.round(note.y / stickySnap) * stickySnap,
            }
          : note,
      ),
    );
    settle(current.id);
  };

  const nudge = (event: ReactKeyboardEvent<HTMLButtonElement>, id: string): void => {
    if (!event.altKey) {
      return;
    }
    const dx = event.key === "ArrowRight" ? stickySnap : event.key === "ArrowLeft" ? -stickySnap : 0;
    const dy = event.key === "ArrowDown" ? stickySnap : event.key === "ArrowUp" ? -stickySnap : 0;
    if (dx === 0 && dy === 0) {
      return;
    }
    event.preventDefault();
    setNotes((list) =>
      list.map((note) =>
        note.id === id
          ? { ...note, x: Math.max(0, note.x + dx), y: Math.max(0, note.y + dy) }
          : note,
      ),
    );
  };

  const shown = notes.find((note) => note.id === active);

  return (
    <div className="tile-form">
      <div className="mo-board">
        {notes.map((note) => (
          <button
            key={note.id}
            type="button"
            className="mo-note"
            data-note={note.id}
            data-active={note.id === active ? "true" : undefined}
            ref={(element) => {
              if (element === null) {
                nodes.current.delete(note.id);
              } else {
                nodes.current.set(note.id, element);
              }
            }}
            style={{ left: note.x, top: note.y }}
            onPointerDown={begin(note)}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            onKeyDown={(event) => nudge(event, note.id)}
            onClick={() => setActive(note.id)}
          >
            {note.text}
          </button>
        ))}
      </div>
      <p className="tile-note" data-log>
        {shown === undefined ? "No note picked." : shown.text + " at " + shown.x + ", " + shown.y}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   motion-frame: a canvas frame with eight handles. The kit has no free-resize
   primitive — the reference's createResize is not ours — so the geometry is the
   pointer sensor plus arithmetic, the same way DragWindows does one corner.
   --------------------------------------------------------------------------- */

interface Frame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const frameHandles = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
type FrameHandle = (typeof frameHandles)[number];

/** Which edges a handle moves: -1 is the low edge, 1 the high one, 0 neither. */
const handleEdges: Readonly<Record<FrameHandle, { x: -1 | 0 | 1; y: -1 | 0 | 1 }>> = {
  nw: { x: -1, y: -1 },
  n: { x: 0, y: -1 },
  ne: { x: 1, y: -1 },
  e: { x: 1, y: 0 },
  se: { x: 1, y: 1 },
  s: { x: 0, y: 1 },
  sw: { x: -1, y: 1 },
  w: { x: -1, y: 0 },
};

/** The smallest frame the handles allow: below this the frame is a line. */
const frameMinWidth = 72;
const frameMinHeight = 54;

function FrameResize() {
  const [frame, setFrame] = useState<Frame>({ x: 34, y: 22, w: 186, h: 118 });
  const sensor = useMemo(
    () => createPointerSensor({ activationDistance: 2, clock: systemClock }),
    [],
  );
  const gesture = useRef<{
    handle: FrameHandle;
    pointerId: number;
    state: PointerSensorState | undefined;
    startX: number;
    startY: number;
    from: Frame;
  } | null>(null);

  const begin = (handle: FrameHandle) => (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) {
      return;
    }
    const started = sensor(undefined, {
      type: "pointerdown",
      id: handle,
      pointerId: event.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
    gesture.current = {
      handle,
      pointerId: event.pointerId,
      state: started.state,
      startX: event.clientX,
      startY: event.clientY,
      from: frame,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const move = (event: ReactPointerEvent<HTMLElement>): void => {
    const current = gesture.current;
    if (current === null || current.pointerId !== event.pointerId) {
      return;
    }
    const result = sensor(current.state, {
      type: "pointermove",
      pointerId: event.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
    current.state = result.state;
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    const edges = handleEdges[current.handle];
    const from = current.from;
    let x = from.x;
    let y = from.y;
    let w = from.w;
    let h = from.h;
    if (edges.x === 1) {
      w = Math.max(frameMinWidth, from.w + dx);
    }
    if (edges.x === -1) {
      const next = Math.max(frameMinWidth, from.w - dx);
      x = from.x + (from.w - next);
      w = next;
    }
    if (edges.y === 1) {
      h = Math.max(frameMinHeight, from.h + dy);
    }
    if (edges.y === -1) {
      const next = Math.max(frameMinHeight, from.h - dy);
      y = from.y + (from.h - next);
      h = next;
    }
    setFrame({ x: Math.max(0, x), y: Math.max(0, y), w, h });
  };

  const end = (event: ReactPointerEvent<HTMLElement>): void => {
    const current = gesture.current;
    if (current === null) {
      return;
    }
    gesture.current = null;
    sensor(current.state, {
      type: event.type === "pointercancel" ? "pointercancel" : "pointerup",
      pointerId: current.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
  };

  /** Arrows size the frame, Shift moves it: one key set for both edits. */
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const step = event.shiftKey ? 16 : 4;
    const key = event.key;
    if (
      key !== "ArrowLeft" &&
      key !== "ArrowRight" &&
      key !== "ArrowUp" &&
      key !== "ArrowDown"
    ) {
      return;
    }
    event.preventDefault();
    setFrame((current) => {
      if (event.shiftKey) {
        if (key === "ArrowLeft") {
          return { ...current, x: Math.max(0, current.x - step) };
        }
        if (key === "ArrowRight") {
          return { ...current, x: current.x + step };
        }
        if (key === "ArrowUp") {
          return { ...current, y: Math.max(0, current.y - step) };
        }
        return { ...current, y: current.y + step };
      }
      if (key === "ArrowLeft") {
        return { ...current, w: Math.max(frameMinWidth, current.w - step) };
      }
      if (key === "ArrowRight") {
        return { ...current, w: current.w + step };
      }
      if (key === "ArrowUp") {
        return { ...current, h: Math.max(frameMinHeight, current.h - step) };
      }
      return { ...current, h: current.h + step };
    });
  };

  return (
    <div className="tile-form">
      <div className="fr-stage">
        <div
          className="fr-frame"
          style={{ left: frame.x, top: frame.y, width: frame.w, height: frame.h }}
          tabIndex={0}
          role="group"
          aria-label={"Frame " + frame.w + " by " + frame.h}
          onKeyDown={onKeyDown}
        >
          {frameHandles.map((handle) => (
            <span
              key={handle}
              className="fr-handle"
              data-handle={handle}
              aria-hidden="true"
              onPointerDown={begin(handle)}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
            />
          ))}
          <span className="fr-bar">Frame</span>
          <span className="fr-body">{frame.w + " × " + frame.h}</span>
        </div>
      </div>
      <p className="tile-note" data-log>
        {frame.w + " × " + frame.h + " at " + frame.x + ", " + frame.y}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Two motion demos built on one primitive each: a day whose blocks re-stack
   when the day changes, and a palette whose swatches recolour between sets.
   --------------------------------------------------------------------------- */

const dayKeys = ["mon", "tue", "wed"] as const;
type DayKey = (typeof dayKeys)[number];

/** One block on the day rail, in fractional hours from midnight. */
interface DayBlock {
  readonly id: string;
  readonly label: string;
  readonly start: number;
  readonly hours: number;
}

/** The same four projects on three days, so a day change moves them rather than
 * replacing them; only the times differ. */
const dayPlans: Readonly<Record<DayKey, readonly DayBlock[]>> = {
  mon: [
    { id: "standup", label: "Stand-up", start: 9.25, hours: 1 },
    { id: "design", label: "Design review", start: 10, hours: 2 },
    { id: "build", label: "Build clinic", start: 11, hours: 2.5 },
    { id: "ship", label: "Ship notes", start: 15, hours: 1.5 },
  ],
  tue: [
    { id: "standup", label: "Stand-up", start: 9.75, hours: 1 },
    { id: "design", label: "Design review", start: 11, hours: 1.5 },
    { id: "build", label: "Build clinic", start: 12, hours: 2 },
    { id: "ship", label: "Ship notes", start: 14.5, hours: 2 },
  ],
  wed: [
    { id: "standup", label: "Stand-up", start: 9, hours: 1 },
    { id: "design", label: "Design review", start: 9.5, hours: 3 },
    { id: "build", label: "Build clinic", start: 10.5, hours: 4 },
    { id: "ship", label: "Ship notes", start: 16, hours: 1 },
  ],
};

const dayLabels: Readonly<Record<DayKey, string>> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
};

/** The rail shows nine hours of the working day. */
const dayFrom = 9;
const dayTo = 18;

/** Where one block sits on the rail, as percentages of it. */
interface BlockLayout {
  readonly left: number;
  readonly width: number;
  readonly top: number;
  readonly height: number;
}

/**
 * The stacking rule the reference's createSpans/stackSpans encode: each block
 * takes the first lane free at its start, and every block sharing a cluster of
 * overlapping blocks gets the cluster's lane count as its width divisor.
 */
function stackBlocks(blocks: readonly DayBlock[]): {
  readonly layout: ReadonlyMap<string, BlockLayout>;
  readonly lanes: number;
} {
  const sorted = [...blocks].sort((a, b) => a.start - b.start || b.hours - a.hours);
  const laneEnds: number[] = [];
  const placed = sorted.map((block) => {
    let lane = laneEnds.findIndex((end) => end <= block.start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(0);
    }
    laneEnds[lane] = block.start + block.hours;
    return { block, lane };
  });

  // A cluster ends where no block reaches past its furthest end; the widest lane
  // in the cluster is what every block in it divides by.
  const lanesByBlock = new Map<string, number>();
  let cluster: { block: DayBlock; lane: number }[] = [];
  let reach = -Infinity;
  let widest = 1;
  const close = (): void => {
    if (cluster.length === 0) {
      return;
    }
    const lanes = Math.max(...cluster.map((entry) => entry.lane)) + 1;
    widest = Math.max(widest, lanes);
    for (const entry of cluster) {
      lanesByBlock.set(entry.block.id, lanes);
    }
    cluster = [];
    reach = -Infinity;
  };
  for (const entry of placed) {
    if (entry.block.start >= reach) {
      close();
    }
    cluster.push(entry);
    reach = Math.max(reach, entry.block.start + entry.block.hours);
  }
  close();

  const layout = new Map<string, BlockLayout>();
  for (const entry of placed) {
    const lanes = lanesByBlock.get(entry.block.id) ?? 1;
    layout.set(entry.block.id, {
      left: (entry.lane * 100) / lanes,
      width: 100 / lanes,
      top: ((entry.block.start - dayFrom) / (dayTo - dayFrom)) * 100,
      height: (entry.block.hours / (dayTo - dayFrom)) * 100,
    });
  }
  return { layout, lanes: widest };
}

/** A fractional hour as a clock reading, for the block's visible time. */
function clockOf(hour: number): string {
  const hours = Math.floor(hour);
  const minutes = Math.round((hour - hours) * 60);
  return String(hours).padStart(2, "0") + ":" + String(minutes).padStart(2, "0");
}

function DayStack() {
  const [day, setDay] = useState<DayKey>("tue");
  const [picked, setPicked] = useState("design");
  const nodes = useRef(new Map<string, HTMLElement>());
  // The layout the eye last saw, so a day change animates from it rather than
  // from wherever the stylesheet would have placed the block.
  const shown = useRef(new Map<string, BlockLayout>());
  const driver = useMemo(
    () => ({
      scheduler: createScheduler(),
      reducedMotion: () =>
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    }),
    [],
  );

  const blocks = dayPlans[day];
  const stacked = useMemo(() => stackBlocks(blocks), [blocks]);

  useEffect(() => {
    const next = stacked.layout;
    const from = shown.current;
    const paint = (progress: number): void => {
      for (const [id, target] of next) {
        const node = nodes.current.get(id);
        const start = from.get(id) ?? target;
        if (node === undefined) {
          continue;
        }
        const mix = (a: number, b: number): string =>
          (a + (b - a) * progress).toFixed(2) + "%";
        node.style.left = mix(start.left, target.left);
        node.style.top = mix(start.top, target.top);
        node.style.width = mix(start.width, target.width);
        node.style.height = mix(start.height, target.height);
      }
    };
    if (from.size === 0) {
      paint(1);
    } else {
      animate({
        from: 0,
        to: 1,
        spring: { stiffness: 220, damping: 26 },
        driver,
        onUpdate: paint,
      });
    }
    shown.current = new Map(next);
  }, [driver, stacked]);

  const current = blocks.find((block) => block.id === picked);

  return (
    <div className="dy">
      <SegmentedControl
        label="Day"
        value={day}
        items={dayKeys.map((key) => ({ value: key, label: dayLabels[key].slice(0, 3) }))}
        onValueChange={(value) => {
          const next = dayKeys.find((key) => key === value);
          if (next !== undefined) {
            setDay(next);
          }
        }}
      />
      <div className="dy-rail" role="group" aria-label={dayLabels[day] + " schedule"}>
        {blocks.map((block) => (
          <button
            key={block.id}
            type="button"
            className="dy-block"
            data-block={block.id}
            data-current={block.id === picked ? "true" : undefined}
            aria-pressed={block.id === picked ? "true" : "false"}
            aria-label={block.label + " at " + clockOf(block.start)}
            ref={(element) => {
              if (element === null) {
                nodes.current.delete(block.id);
              } else {
                nodes.current.set(block.id, element);
              }
            }}
            onClick={() => setPicked(block.id)}
          >
            <span className="dy-name">{block.label}</span>
            <span className="dy-time">{clockOf(block.start)}</span>
          </button>
        ))}
      </div>
      <p className="tile-note" data-log>
        {dayLabels[day] +
          " · " +
          blocks.length +
          " blocks · " +
          stacked.lanes +
          " lanes wide" +
          (current === undefined ? "" : " · " + current.label + " picked")}
      </p>
    </div>
  );
}

const paletteKeys = ["warm", "cool", "mono"] as const;
type PaletteKey = (typeof paletteKeys)[number];

/** One swatch per palette slot; the same slot changes colour between palettes. */
interface Swatch {
  readonly name: string;
  readonly hex: string;
}

const palettes: Readonly<Record<PaletteKey, readonly Swatch[]>> = {
  warm: [
    { name: "Ember", hex: "#e4572e" },
    { name: "Amber", hex: "#f2a541" },
    { name: "Clay", hex: "#c1666b" },
    { name: "Rust", hex: "#8c4a2f" },
    { name: "Sand", hex: "#e8c39e" },
    { name: "Plum", hex: "#6b3f4f" },
  ],
  cool: [
    { name: "Tide", hex: "#2e6f95" },
    { name: "Slate", hex: "#4a5b6b" },
    { name: "Fern", hex: "#3f7d5c" },
    { name: "Ice", hex: "#9fc4d4" },
    { name: "Ink", hex: "#1f2d3d" },
    { name: "Mist", hex: "#c3d5df" },
  ],
  mono: [
    { name: "Charcoal", hex: "#1a1a1a" },
    { name: "Graphite", hex: "#3d3d3d" },
    { name: "Pewter", hex: "#5c5c5c" },
    { name: "Ash", hex: "#7d7d7d" },
    { name: "Fog", hex: "#a3a3a3" },
    { name: "Chalk", hex: "#cfcfcf" },
  ],
};

const paletteLabels: Readonly<Record<PaletteKey, string>> = {
  warm: "Warm",
  cool: "Cool",
  mono: "Mono",
};

/** A hex colour as three channels, so two palettes can be mixed per frame. */
function channelsOf(hex: string): readonly [number, number, number] {
  const value = hex.replace("#", "");
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ];
}

function SwatchGrid() {
  const [palette, setPalette] = useState<PaletteKey>("warm");
  const [picked, setPicked] = useState(0);
  const nodes = useRef(new Map<number, HTMLElement>());
  const shown = useRef<readonly string[]>([]);
  const driver = useMemo(
    () => ({
      scheduler: createScheduler(),
      reducedMotion: () =>
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    }),
    [],
  );

  const swatches = palettes[palette];

  useEffect(() => {
    const to = swatches.map((swatch) => swatch.hex);
    const from = shown.current.length === to.length ? shown.current : to;
    const starts = from.map(channelsOf);
    const ends = to.map(channelsOf);
    const paint = (progress: number): void => {
      for (const [index, node] of nodes.current) {
        const start = starts[index];
        const end = ends[index];
        if (start === undefined || end === undefined) {
          continue;
        }
        const mix = (a: number, b: number): number => Math.round(a + (b - a) * progress);
        node.style.backgroundColor =
          "rgb(" + mix(start[0], end[0]) + " " + mix(start[1], end[1]) + " " + mix(start[2], end[2]) + ")";
      }
    };
    if (shown.current.length === 0) {
      paint(1);
    } else {
      animate({ from: 0, to: 1, durationMs: 260, easing: easeOutCubic, driver, onUpdate: paint });
    }
    shown.current = to;
  }, [driver, swatches]);

  const current = swatches[picked];

  return (
    <div className="sw">
      <SegmentedControl
        label="Palette"
        value={palette}
        items={paletteKeys.map((key) => ({ value: key, label: paletteLabels[key] }))}
        onValueChange={(value) => {
          const next = paletteKeys.find((key) => key === value);
          if (next !== undefined) {
            setPalette(next);
          }
        }}
      />
      <div className="sw-row" role="group" aria-label="Swatches">
        {swatches.map((swatch, index) => (
          <button
            key={String(index)}
            type="button"
            className="sw-swatch"
            data-swatch={index}
            data-current={index === picked ? "true" : undefined}
            aria-pressed={index === picked ? "true" : "false"}
            aria-label={swatch.name + " " + swatch.hex}
            style={{ backgroundColor: swatch.hex }}
            ref={(element) => {
              if (element === null) {
                nodes.current.delete(index);
              } else {
                nodes.current.set(index, element);
              }
            }}
            onClick={() => setPicked(index)}
          >
            <span className="sw-check" aria-hidden="true">
              {index === picked ? "\u2713" : ""}
            </span>
          </button>
        ))}
      </div>
      <p className="sw-picked">
        <span className="sw-chip" style={{ backgroundColor: current?.hex ?? "transparent" }} />
        <span className="tile-note" data-log>
          {paletteLabels[palette] +
            " · " +
            (current === undefined ? "no swatch" : current.name + " " + current.hex)}
        </span>
      </p>
      <p className="tile-note">{"the same six slots, three colour sets"}</p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   motion-split: two panes whose divider is a real separator. The sizes are the
   component's report, so the note below only shows what the drag or the arrow
   keys actually committed.
   --------------------------------------------------------------------------- */

function Split() {
  const [sizes, setSizes] = useState<number[]>([62, 38]);
  return (
    <div className="tile-form ms">
      <div className="ms-frame">
        <Resizable
          label="Workspace split"
          panels={[
            { id: "code", defaultSize: 62, min: 30 },
            { id: "preview", defaultSize: 38, min: 20 },
          ]}
          onResize={setSizes}
          children={[
            {
              tag: "div",
              attrs: { class: "ms-pane" },
              children: [
                { tag: "span", attrs: { class: "ms-pane-title" }, children: ["Code"] },
                {
                  tag: "pre",
                  attrs: { class: "ms-code" },
                  children: ["const split = " + String(Math.round(sizes[0] ?? 62)) + ";"],
                },
              ],
            },
            {
              tag: "div",
              attrs: { class: "ms-pane" },
              children: [
                { tag: "span", attrs: { class: "ms-pane-title" }, children: ["Preview"] },
                {
                  tag: "div",
                  attrs: { class: "ms-preview" },
                  children: [Math.round(sizes[0] ?? 62) + " / " + Math.round(sizes[1] ?? 38)],
                },
              ],
            },
          ]}
        />
      </div>
      <p className="tile-note" data-log>
        {(sizes[0] ?? 62).toFixed(0) + "% / " + (sizes[1] ?? 38).toFixed(0) + "% · drag the divider or use the arrows"}
      </p>
    </div>
  );
}

const motion: readonly Tile[] = [
  {
    id: "motion-throw",
    title: "Throw it.",
    blurb: "Flick to move a slide, or use the arrows.",
    family: "motion",
    tone: "signal",
    uses: ["Carousel"],
    Demo: Throw,
  },
  {
    id: "motion-gauge",
    title: "Fill the bar.",
    blurb: "A meter, a progress bar and a segmented control.",
    family: "motion",
    size: "wide",
    tone: "sky",
    uses: ["Meter", "Progress", "SegmentedControl"],
    Demo: Gauge,
  },
  {
    id: "motion-reveal",
    title: "Open the notes.",
    blurb: "A disclosure that keeps its panel mounted.",
    family: "motion",
    tone: "paper",
    uses: ["Collapsible"],
    Demo: Reveal,
  },
  {
    id: "motion-dock",
    title: "Change the range.",
    blurb: "A controlled segmented control.",
    family: "motion",
    uses: ["SegmentedControl"],
    Demo: Dock,
  },
  {
    id: "motion-canvas",
    title: "Move a shape.",
    blurb: "Select a card; the slider rounds it and the spring follows.",
    family: "motion",
    size: "wide",
    tone: "blueprint",
    uses: ["Resizable", "Slider", "animate"],
    Demo: MotionCanvas,
  },
  {
    id: "motion-timeline",
    title: "Book the studio.",
    blurb: "Pick a booking; the detail pane answers.",
    family: "motion",
    size: "wide",
    uses: ["Timeline", "Resizable", "animate"],
    Demo: StudioBookings,
  },
  {
    id: "motion-outline",
    title: "Nest a layer.",
    blurb: "Drag its grip sideways, or use the arrows.",
    family: "motion",
    uses: ["createPointerSensor", "systemClock"],
    Demo: LayerOutline,
  },
  {
    id: "motion-theme",
    title: "Try before choosing.",
    blurb: "The whole page follows the pick.",
    family: "motion",
    tone: "paper",
    uses: ["SegmentedControl"],
    Demo: PageTheme,
  },
  {
    id: "motion-stickies",
    title: "Stick it anywhere.",
    blurb: "Drag notes, or nudge with Alt and arrows.",
    family: "motion",
    size: "wide",
    tone: "paper",
    uses: ["createPointerSensor", "systemClock", "animate"],
    Demo: Stickies,
  },
  {
    id: "motion-frame",
    title: "Size the frame.",
    blurb: "Eight handles, plus the arrow keys.",
    family: "motion",
    size: "wide",
    tone: "blueprint",
    uses: ["createPointerSensor", "systemClock"],
    Demo: FrameResize,
  },
  {
    id: "motion-day",
    title: "Stack the day.",
    blurb: "Overlapping events share the width.",
    family: "motion",
    size: "tall",
    tone: "sky",
    uses: ["SegmentedControl", "animate"],
    Demo: DayStack,
  },
  {
    id: "motion-palette",
    title: "Switch the palette.",
    blurb: "Six swatches recolour between three sets.",
    family: "motion",
    tone: "paper",
    uses: ["SegmentedControl", "animate"],
    Demo: SwatchGrid,
  },
  {
    id: "motion-split",
    title: "Split the workspace.",
    blurb: "Drag the divider, or nudge it with the arrows.",
    family: "motion",
    size: "wide",
    tone: "blueprint",
    uses: ["Resizable"],
    Demo: Split,
  },
];

/* ---------------------------------------------------------------------------
   drag-timeline: a song-section rail. Dragging the playhead snaps it to the
   nearest section, and the kit's timeline below reads the same position, so the
   two cannot disagree about where the song is.
   --------------------------------------------------------------------------- */

interface SongSection {
  readonly id: string;
  readonly title: string;
  readonly at: number;
}

const songSections: readonly [SongSection, ...SongSection[]] = [
  { id: "intro", title: "Intro", at: 4 },
  { id: "verse", title: "Verse", at: 24 },
  { id: "chorus", title: "Chorus", at: 47 },
  { id: "solo", title: "Solo", at: 69 },
  { id: "outro", title: "Outro", at: 92 },
];

/** The song the rail scrubs, in seconds, for the labels. */
const songLengthSeconds = 214;

/** A position as a clock reading, since a rail's percent means nothing to a reader. */
function timeAt(percent: number): string {
  const seconds = Math.round((percent / 100) * songLengthSeconds);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

/** The section a position snaps to: the nearest one, not the one before it. */
function nearestSection(position: number): SongSection {
  let best = songSections[0];
  for (const section of songSections) {
    if (Math.abs(section.at - position) < Math.abs(best.at - position)) {
      best = section;
    }
  }
  return best;
}

function Scrub() {
  // The chorus is where the tile opens, and it is found the same way a release
  // finds it: by asking which section owns the position.
  const [at, setAt] = useState(nearestSection(47).at);
  const rail = useRef<HTMLDivElement | null>(null);
  const sensor = useMemo(
    () => createPointerSensor({ activationDistance: 2, clock: systemClock }),
    [],
  );
  const gesture = useRef<{ pointerId: number; state: PointerSensorState | undefined } | null>(null);

  /** A pointer position as a percentage of the rail, clamped to it. */
  const positionOf = (clientX: number): number => {
    const box = rail.current?.getBoundingClientRect();
    if (box === undefined || box.width === 0) {
      return at;
    }
    return Math.max(0, Math.min(100, ((clientX - box.left) / box.width) * 100));
  };

  const begin = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) {
      return;
    }
    const started = sensor(undefined, {
      type: "pointerdown",
      id: "playhead",
      pointerId: event.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
    gesture.current = { pointerId: event.pointerId, state: started.state };
    event.currentTarget.setPointerCapture(event.pointerId);
    setAt(positionOf(event.clientX));
    event.preventDefault();
  };

  const move = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const current = gesture.current;
    if (current === null || current.pointerId !== event.pointerId) {
      return;
    }
    const result = sensor(current.state, {
      type: "pointermove",
      pointerId: event.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
    current.state = result.state;
    setAt(positionOf(event.clientX));
  };

  const end = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const current = gesture.current;
    if (current === null) {
      return;
    }
    gesture.current = null;
    sensor(current.state, {
      type: event.type === "pointercancel" ? "pointercancel" : "pointerup",
      pointerId: current.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
    // Letting go is the snap: the playhead lands on the nearest section even if
    // the pointer stopped between two of them.
    setAt(nearestSection(at).at);
  };

  const step = (direction: -1 | 1): void => {
    const index = songSections.findIndex((section) => section.id === nearestSection(at).id);
    const next = songSections[Math.max(0, Math.min(songSections.length - 1, index + direction))];
    if (next !== undefined) {
      setAt(next.at);
    }
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      step(1);
      return;
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      step(-1);
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      setAt(songSections[0].at);
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      setAt(nearestSection(100).at);
    }
  };

  const current = nearestSection(at);
  const currentIndex = songSections.findIndex((section) => section.id === current.id);
  const items: TimelineItem[] = songSections.map((section, index) => ({
    id: section.id,
    title: section.title,
    description: timeAt(section.at),
    status: index < currentIndex ? "complete" : index === currentIndex ? "active" : "pending",
  }));

  return (
    <div className="tile-form">
      <div className="dt">
        <div
          className="dt-rail"
          ref={rail}
          role="slider"
          tabIndex={0}
          aria-label="Playhead"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(at)}
          aria-valuetext={current.title + " at " + timeAt(at)}
          onPointerDown={begin}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onKeyDown={onKeyDown}
        >
          {songSections.map((section) => (
            <span
              key={section.id}
              className="dt-tick"
              style={{ left: section.at + "%" }}
              aria-hidden="true"
            >
              <span className="dt-tick-label">{section.title}</span>
            </span>
          ))}
          <span
            className="dt-playhead"
            data-section={current.id}
            style={{ left: at + "%" }}
            aria-hidden="true"
          />
        </div>
        <p className="dt-time" data-log>
          {timeAt(at) + " · " + current.title}
        </p>
      </div>
      <Timeline label="Song sections" items={items} />
    </div>
  );
}

/* ---------------------------------------------------------------------------
   drag-band: a list that can be pulled past its end. The sensor decides when a
   press became a drag; past the bound the list resists asymptotically, and
   letting go springs it home.
   --------------------------------------------------------------------------- */

const bandRows = [
  { id: "b1", title: "Harbour Light", meta: "3:42" },
  { id: "b2", title: "Eleven Summers", meta: "4:08" },
  { id: "b3", title: "The Long Way Round", meta: "5:11" },
  { id: "b4", title: "Salt & Tin", meta: "3:26" },
  { id: "b5", title: "Night Ferry", meta: "4:55" },
  { id: "b6", title: "Small Hours", meta: "2:58" },
  { id: "b7", title: "Paper Lanterns", meta: "4:31" },
  { id: "b8", title: "Thaw", meta: "3:14" },
];

/** How far the band can travel before the resistance makes it feel fixed. */
const bandLimit = 90;

/**
 * What a pull of over pixels looks like after the resistance: asymptotic, so
 * the first pixels move freely and the last ones barely move at all.
 */
function resist(over: number): number {
  const size = Math.abs(over);
  return Math.sign(over) * ((size * bandLimit) / (size + bandLimit));
}

function Band() {
  const scroller = useRef<HTMLDivElement | null>(null);
  const sheet = useRef<HTMLDivElement | null>(null);
  const pull = useRef(0);
  const raw = useRef(0);
  const [shown, setShown] = useState(0);
  const [note, setNote] = useState("drag the list down at the top");
  const gesture = useRef<{
    pointerId: number;
    state: PointerSensorState | undefined;
    startY: number;
  } | null>(null);
  const sensor = useMemo(
    () => createPointerSensor({ activationDistance: 3, clock: systemClock }),
    [],
  );
  const driver = useMemo(
    () => ({
      scheduler: createScheduler(),
      reducedMotion: () =>
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    }),
    [],
  );

  /** Writes the pull straight to the node and mirrors it for the note. */
  const apply = (value: number): void => {
    pull.current = value;
    const node = sheet.current;
    if (node !== null) {
      node.style.transform = "translateY(" + value.toFixed(2) + "px)";
    }
    setShown(Math.round(Math.abs(value)));
  };

  const begin = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) {
      return;
    }
    const started = sensor(undefined, {
      type: "pointerdown",
      id: "band",
      pointerId: event.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
    gesture.current = { pointerId: event.pointerId, state: started.state, startY: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const move = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const current = gesture.current;
    const node = scroller.current;
    if (current === null || current.pointerId !== event.pointerId || node === null) {
      return;
    }
    const result = sensor(current.state, {
      type: "pointermove",
      pointerId: event.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
    current.state = result.state;
    const dy = event.clientY - current.startY;
    const atTop = node.scrollTop <= 0;
    const atEnd = node.scrollTop + node.clientHeight >= node.scrollHeight - 1;
    // Only a pull that would leave the list is resisted: inside the list the
    // browser scrolls, and taking that over would make the band feel stuck.
    const over = dy > 0 && atTop ? dy : dy < 0 && atEnd ? dy : 0;
    raw.current = over;
    apply(resist(over));
    if (over !== 0) {
      setNote("pulled " + Math.abs(Math.round(over)) + "px · resisted to " + shown + "px");
    }
  };

  const settle = (): void => {
    const pulled = Math.abs(Math.round(raw.current));
    const resisted = Math.round(Math.abs(pull.current));
    raw.current = 0;
    const from = pull.current;
    animate({
      from,
      to: 0,
      spring: { stiffness: 260, damping: 20 },
      driver,
      onUpdate: apply,
      onComplete: () => {
        apply(0);
        setNote(
          pulled === 0
            ? "no pull past the end"
            : "pulled " + pulled + "px · resisted to " + resisted + "px · sprung home",
        );
      },
    });
  };

  const end = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const current = gesture.current;
    if (current === null) {
      return;
    }
    gesture.current = null;
    sensor(current.state, {
      type: event.type === "pointercancel" ? "pointercancel" : "pointerup",
      pointerId: current.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
    settle();
  };

  /** The same pull without a pointer, for a keyboard or a test harness. */
  const nudge = (): void => {
    const to = resist(60);
    // The band remembers the pull as if a pointer had made it, so letting go
    // reports the same sentence whichever way the pull arrived.
    raw.current = 60;
    animate({
      from: 0,
      to,
      durationMs: 160,
      easing: easeOutCubic,
      driver,
      onUpdate: apply,
      onComplete: () => settle(),
    });
  };

  return (
    <div className="bd">
      <div
        className="bd-frame"
        ref={scroller}
        role="group"
        aria-label="Band list"
        data-pull={shown}
        onPointerDown={begin}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <div className="bd-sheet" ref={sheet}>
          <ul className="bd-list">
            {bandRows.map((row) => (
              <li key={row.id} className="bd-row">
                <span className="bd-title">{row.title}</span>
                <span className="bd-meta">{row.meta}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <Button label="Pull 60px" onPress={nudge} />
      <p className="tile-note" data-log>
        {note}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   drag-patch: a patch bay built on the reorder maths. Dragging a source onto a
   channel uses dropIndexAt's midpoint rule to decide which channel is under the
   pointer; dragging a channel row uses moveWithin's centre-to-centre offsets to
   preview the swap and reorder() to commit it. The cables are keyed by channel,
   so a row may move without unplugging.
   --------------------------------------------------------------------------- */

const patchSources: readonly { readonly id: string; readonly label: string }[] = [
  { id: "mic", label: "MIC" },
  { id: "gtr", label: "GTR" },
  { id: "bass", label: "BASS" },
];

const patchChannelNames = { ch1: "CH 1", ch2: "CH 2", ch3: "CH 3" } as const;
type ChannelId = keyof typeof patchChannelNames;

interface PatchCable {
  readonly source: string;
  readonly channel: ChannelId;
}

interface ChannelPreview {
  readonly from: number;
  readonly to: number;
  readonly draggedDy: number;
  readonly offsets: readonly { readonly id: ChannelId; readonly dy: number }[];
}

function PatchBay() {
  const [order, setOrder] = useState<ChannelId[]>(["ch1", "ch2", "ch3"]);
  const [cables, setCables] = useState<PatchCable[]>([{ source: "mic", channel: "ch2" }]);
  const [dragging, setDragging] = useState<string | null>(null);
  const [drop, setDrop] = useState<ChannelId | null>(null);
  const [preview, setPreview] = useState<ChannelPreview | null>(null);
  const [note, setNote] = useState("MIC into CH 2 · drag a source onto a channel");
  const rows = useRef(new Map<ChannelId, HTMLDivElement>());
  const gesture = useRef<
    | {
        readonly kind: "cable";
        readonly source: string;
        readonly pointerId: number;
        drop: ChannelId | null;
      }
    | {
        readonly kind: "channel";
        readonly from: number;
        readonly pointerId: number;
        readonly startY: number;
        readonly rects: readonly Rect[];
      }
    | null
  >(null);

  /** The rows' measured slots, in the order they are rendered. */
  const measure = (list: readonly ChannelId[]): Rect[] =>
    list.map((id) => {
      const box = rows.current.get(id)?.getBoundingClientRect();
      return box === undefined
        ? { x: 0, y: 0, width: 0, height: 0 }
        : { x: box.x, y: box.y, width: box.width, height: box.height };
    });

  /** Patching a pair that is already patched unplugs it; a channel takes one cable. */
  const patch = (source: string, channel: ChannelId): void => {
    const same = cables.some((cable) => cable.source === source && cable.channel === channel);
    const rest = cables.filter((cable) => cable.channel !== channel);
    setCables(same ? rest : [...rest, { source, channel }]);
    const label = source.toUpperCase();
    setNote(
      same
        ? label + " unplugged from " + patchChannelNames[channel]
        : label + " into " + patchChannelNames[channel],
    );
  };

  const startCable = (event: ReactPointerEvent<HTMLButtonElement>, source: string): void => {
    if (event.button !== 0) {
      return;
    }
    gesture.current = { kind: "cable", source, pointerId: event.pointerId, drop: null };
    setDragging(source);
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const moveCable = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    const current = gesture.current;
    if (current === null || current.kind !== "cable" || current.pointerId !== event.pointerId) {
      return;
    }
    // dropIndexAt answers "which gap", which is the right question for a rack
    // slot. A cable needs the channel under the pointer, so the gap narrows the
    // candidates to its two neighbours and containment picks between them.
    const point = { x: event.clientX, y: event.clientY };
    const rects = measure(order);
    const slot = dropIndexAt(rects, point, "vertical");
    const below = rects[slot];
    const above = rects[slot - 1];
    const next =
      below !== undefined && rectContains(below, point)
        ? order[slot] ?? null
        : above !== undefined && rectContains(above, point)
          ? order[slot - 1] ?? null
          : null;
    current.drop = next;
    setDrop(next);
  };

  const endCable = (_event: ReactPointerEvent<HTMLButtonElement>): void => {
    const current = gesture.current;
    if (current === null || current.kind !== "cable") {
      return;
    }
    gesture.current = null;
    if (current.drop !== null) {
      patch(current.source, current.drop);
    }
    setDragging(null);
    setDrop(null);
  };

  /** Enter or Space on a source patches it into the first free channel. */
  const keyboardPatch = (source: string): void => {
    const free = order.find((id) => !cables.some((cable) => cable.channel === id)) ?? order[0];
    if (free !== undefined) {
      patch(source, free);
    }
  };

  const startChannel = (event: ReactPointerEvent<HTMLDivElement>, from: number): void => {
    if (event.button !== 0) {
      return;
    }
    gesture.current = {
      kind: "channel",
      from,
      pointerId: event.pointerId,
      startY: event.clientY,
      rects: measure(order),
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const moveChannel = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const current = gesture.current;
    if (current === null || current.kind !== "channel" || current.pointerId !== event.pointerId) {
      return;
    }
    const raw = dropIndexAt(current.rects, { x: event.clientX, y: event.clientY }, "vertical");
    const to = Math.max(0, Math.min(order.length - 1, raw > current.from ? raw - 1 : raw));
    const move = moveWithin(current.rects, current.from, to);
    const offsets = (move?.displaced ?? []).flatMap((shift) => {
      const id = order[shift.from];
      return id === undefined ? [] : [{ id, dy: shift.dy }];
    });
    setPreview({ from: current.from, to, draggedDy: event.clientY - current.startY, offsets });
  };

  const endChannel = (_event: ReactPointerEvent<HTMLDivElement>): void => {
    const current = gesture.current;
    if (current === null || current.kind !== "channel") {
      return;
    }
    gesture.current = null;
    const to = preview?.to ?? current.from;
    const moved = order[current.from];
    if (to !== current.from && moved !== undefined) {
      setOrder((list) => reorder(list, current.from, to));
      setNote(patchChannelNames[moved] + " to slot " + String(to + 1));
    }
    setPreview(null);
  };

  const nudgeChannel = (id: ChannelId, direction: -1 | 1): void => {
    const from = order.indexOf(id);
    const to = Math.max(0, Math.min(order.length - 1, from + direction));
    if (from !== to) {
      setOrder(reorder(order, from, to));
      setNote(patchChannelNames[id] + " to slot " + String(to + 1));
    }
  };

  const draggedRow = preview === null ? null : order[preview.from] ?? null;
  const offsetFor = (id: ChannelId): number | undefined =>
    preview?.offsets.find((entry) => entry.id === id)?.dy;

  return (
    <div className="tile-form pb">
      <div className="pb-sources" role="group" aria-label="Sources">
        {patchSources.map((source) => (
          <button
            key={source.id}
            type="button"
            className="pb-source"
            data-source={source.id}
            data-dragging={dragging === source.id ? "true" : undefined}
            aria-label={source.label + " source"}
            onPointerDown={(event) => startCable(event, source.id)}
            onPointerMove={moveCable}
            onPointerUp={endCable}
            onPointerCancel={endCable}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                keyboardPatch(source.id);
              }
            }}
          >
            {source.label}
          </button>
        ))}
      </div>
      <div className="pb-rack" role="list" aria-label="Patch channels">
        {order.map((id, index) => {
          const cable = cables.find((entry) => entry.channel === id);
          const isDragged = draggedRow === id && preview !== null;
          const dy = offsetFor(id);
          return (
            <div
              key={id}
              ref={(element) => {
                if (element === null) {
                  rows.current.delete(id);
                } else {
                  rows.current.set(id, element);
                }
              }}
              className="pb-channel"
              role="listitem"
              tabIndex={0}
              aria-label={patchChannelNames[id] + (cable === undefined ? ", empty" : ", " + cable.source)}
              data-channel={id}
              data-cable={cable === undefined ? undefined : cable.source}
              data-drop={drop === id ? "true" : undefined}
              data-dragged={isDragged ? "true" : undefined}
              style={{
                transform: isDragged
                  ? "translateY(" + (preview?.draggedDy ?? 0) + "px)"
                  : dy === undefined
                    ? undefined
                    : "translateY(" + dy + "px)",
              }}
              onPointerDown={(event) => startChannel(event, index)}
              onPointerMove={moveChannel}
              onPointerUp={endChannel}
              onPointerCancel={endChannel}
              onKeyDown={(event) => {
                if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                  event.preventDefault();
                  nudgeChannel(id, event.key === "ArrowUp" ? -1 : 1);
                }
              }}
            >
              <span className="pb-grip" aria-hidden="true">
                ⋮⋮
              </span>
              <span className="pb-channel-name">{patchChannelNames[id]}</span>
              <span className="pb-led" data-on={cable === undefined ? undefined : "true"} aria-hidden="true" />
            </div>
          );
        })}
      </div>
      <p className="tile-note" data-log>
        {note}
      </p>
    </div>
  );
}

const drag: readonly Tile[] = [
  {
    id: "drag-sidebar",
    title: "Fold the sidebar.",
    blurb: "Drag the divider, or use the arrows.",
    family: "drag",
    size: "large",
    tone: "paper",
    uses: ["Resizable"],
    Demo: Sidebar,
  },
  {
    id: "drag-tabs",
    title: "Reorder the steps.",
    blurb: "Drag a row, or lift it with Space.",
    family: "drag",
    size: "wide",
    uses: ["Sortable"],
    Demo: ReorderTabs,
  },
  {
    id: "drag-rank",
    title: "Rank the layers.",
    blurb: "A vertical list that reports its order.",
    family: "drag",
    tone: "butter",
    uses: ["Sortable"],
    Demo: Rank,
  },
  {
    id: "drag-lasso",
    title: "Lasso a few cards.",
    blurb: "Drag a box; Shift adds to the set.",
    family: "drag",
    size: "large",
    uses: ["createPointerSensor", "systemClock", "rectIntersection"],
    Demo: Lasso,
  },
  {
    id: "drag-windows",
    title: "Resize the windows.",
    blurb: "Grab a bar to move one, the corner to resize it.",
    family: "drag",
    size: "large",
    tone: "sage",
    uses: ["Resizable", "createPointerSensor", "systemClock"],
    Demo: DragWindows,
  },
  {
    id: "drag-timeline",
    title: "Scrub to the chorus.",
    blurb: "The playhead snaps to each section.",
    family: "drag",
    size: "wide",
    tone: "paper",
    uses: ["Timeline", "createPointerSensor", "systemClock"],
    Demo: Scrub,
  },
  {
    id: "drag-band",
    title: "Pull past the end.",
    blurb: "It resists, then springs home.",
    family: "drag",
    tone: "signal",
    uses: ["createPointerSensor", "systemClock", "animate"],
    Demo: Band,
  },
  {
    id: "drag-patch",
    title: "Patch a cable.",
    blurb: "Drag a source into a channel, or reorder the rack.",
    family: "drag",
    size: "wide",
    tone: "paper",
    uses: ["createPointerSensor", "systemClock", "dropIndexAt", "moveWithin", "reorder"],
    Demo: PatchBay,
  },
];

/* ---------------------------------------------------------------------------
   language-typeahead: a combobox over the currency list, and a windowed rate
   table of the same list. Picking a currency scrolls the table to it, so the two
   primitives report the same selection two ways.
   --------------------------------------------------------------------------- */

interface CurrencyRow {
  readonly code: string;
  readonly name: string;
}

const currencyRows: readonly CurrencyRow[] = [
  { code: "AED", name: "UAE dirham" },
  { code: "ARS", name: "Argentine peso" },
  { code: "AUD", name: "Australian dollar" },
  { code: "BGN", name: "Bulgarian lev" },
  { code: "BRL", name: "Brazilian real" },
  { code: "CAD", name: "Canadian dollar" },
  { code: "CHF", name: "Swiss franc" },
  { code: "CLP", name: "Chilean peso" },
  { code: "CNY", name: "Chinese yuan" },
  { code: "COP", name: "Colombian peso" },
  { code: "CZK", name: "Czech koruna" },
  { code: "DKK", name: "Danish krone" },
  { code: "EGP", name: "Egyptian pound" },
  { code: "EUR", name: "Euro" },
  { code: "GBP", name: "Pound sterling" },
  { code: "HKD", name: "Hong Kong dollar" },
  { code: "HUF", name: "Hungarian forint" },
  { code: "IDR", name: "Indonesian rupiah" },
  { code: "ILS", name: "Israeli shekel" },
  { code: "INR", name: "Indian rupee" },
  { code: "ISK", name: "Icelandic krona" },
  { code: "JPY", name: "Japanese yen" },
  { code: "KRW", name: "South Korean won" },
  { code: "MAD", name: "Moroccan dirham" },
  { code: "MXN", name: "Mexican peso" },
  { code: "MYR", name: "Malaysian ringgit" },
  { code: "NGN", name: "Nigerian naira" },
  { code: "NOK", name: "Norwegian krone" },
  { code: "NZD", name: "New Zealand dollar" },
  { code: "PHP", name: "Philippine peso" },
  { code: "PLN", name: "Polish zloty" },
  { code: "RON", name: "Romanian leu" },
  { code: "SEK", name: "Swedish krona" },
  { code: "SGD", name: "Singapore dollar" },
  { code: "THB", name: "Thai baht" },
  { code: "TRY", name: "Turkish lira" },
  { code: "USD", name: "US dollar" },
  { code: "VND", name: "Vietnamese dong" },
  { code: "ZAR", name: "South African rand" },
];

/**
 * A stable number for the rate column: a hash of the code, not a quote. The tile
 * is about finding a row, and a fixed pseudo-rate keeps the rows distinct without
 * shipping an exchange-rate table that would be wrong by next week.
 */
function rateFor(code: string): string {
  let hash = 7;
  for (const character of code) {
    hash = (hash * 31 + character.charCodeAt(0)) % 9973;
  }
  return (0.5 + (hash % 2000) / 1000).toFixed(3);
}

function Typeahead() {
  const listElement = useRef<HTMLElement | null>(null);
  const list = useMemo(() => createVirtualListController(), []);
  const [value, setValue] = useState("GBP");
  const [rendered, setRendered] = useState("");

  // The window is the component's own state; the tile reads its data-visible
  // attribute rather than keeping a second copy of the range.
  useEffect(() => {
    const root = listElement.current;
    if (root === null) {
      return;
    }
    const read = (): void => setRendered(root.getAttribute("data-visible") ?? "");
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ["data-visible"] });
    return () => observer.disconnect();
  }, []);

  const choose = (next: string): void => {
    setValue(next);
    const index = currencyRows.findIndex((row) => row.code === next);
    if (index >= 0) {
      list.scrollToIndex(index, "center");
    }
  };

  return (
    <div className="tile-form">
      <TileField label="Currency">
        <Combobox
          label="Currency"
          value={value}
          options={currencyRows.map((row) => ({ value: row.code, label: row.code + " · " + row.name }))}
          onValueChange={(next) => {
            if (next !== undefined) choose(next);
          }}
        />
      </TileField>
      <VirtualList
        ref={listElement}
        controller={list}
        label="Currencies"
        count={currencyRows.length}
        itemSize={24}
        height={120}
        renderRow={(index) => {
          const row = currencyRows[index];
          if (row === undefined) {
            return undefined;
          }
          return (
            <span className="cur-row">
              <b>{row.code}</b>
              <span className="cur-name">{row.name}</span>
              <em className="cur-rate">{rateFor(row.code)}</em>
            </span>
          );
        }}
      />
      <p className="tile-note" data-log>
        {value + " · " + (rendered === "" ? "window not measured yet" : "rows " + rendered)}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   language-keyboard: a key grid you can reach with the arrows, where "up" from
   B lands on the key that looks above it, and the sheet under it is the live
   shortcut registry — the same chords work when pressed on the page.
   --------------------------------------------------------------------------- */

/** Three rows, with the gaps QWERTY has. */
const keyRows: readonly (readonly string[])[] = [
  ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"],
  ["A", "S", "D", "F", "G", "H", "J", "K", "L"],
  ["Z", "X", "C", "V", "B", "N", "M"],
];

interface KeyCommand {
  readonly keys: string;
  readonly description: string;
}

/**
 * Which keys carry a command, and the chord the registry knows each by. None of
 * these chords is mod+k: language-shortcuts registers that one on the same page,
 * and two registries claiming one chord would both fire.
 */
const keyCommands: Readonly<Record<string, KeyCommand>> = {
  K: { keys: "alt+k", description: "Open the palette" },
  S: { keys: "mod+s", description: "Save the draft" },
  J: { keys: "mod+j", description: "Toggle the sidebar" },
  B: { keys: "alt+b", description: "Bold the selection" },
};

const keyDirections: Readonly<Record<string, "up" | "down" | "left" | "right">> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

/**
 * The nearest key in one direction, by the keys' own boxes: the lateral distance
 * counts double, so Up from B lands on G rather than on V or N.
 */
function nearestInDirection(
  from: HTMLElement,
  direction: "up" | "down" | "left" | "right",
  keys: readonly HTMLElement[],
): HTMLElement | undefined {
  const origin = from.getBoundingClientRect();
  const originX = origin.left + origin.width / 2;
  const originY = origin.top + origin.height / 2;
  let best: HTMLElement | undefined;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const key of keys) {
    if (key === from) {
      continue;
    }
    const box = key.getBoundingClientRect();
    const dx = box.left + box.width / 2 - originX;
    const dy = box.top + box.height / 2 - originY;
    const forward =
      direction === "left" ? -dx : direction === "right" ? dx : direction === "up" ? -dy : dy;
    if (forward <= 1) {
      continue;
    }
    const lateral = direction === "left" || direction === "right" ? Math.abs(dy) : Math.abs(dx);
    const score = forward + lateral * 2;
    if (score < bestScore) {
      bestScore = score;
      best = key;
    }
  }
  return best;
}

function KeyGrid() {
  const [last, setLast] = useState("no command run yet");
  const [flash, setFlash] = useState("");
  const [rows, setRows] = useState<readonly ShortcutInfo[]>([]);
  const [editorOn, setEditorOn] = useState(true);
  const registry = useRef<Shortcuts | null>(null);
  const grid = useRef<HTMLDivElement | null>(null);

  // The registry lives in an effect for the same reason the shortcut sheet's
  // does: a render-phase instance would survive a StrictMode remount that
  // disposed it, leaving the tile reading a dead registry.
  useEffect(() => {
    const instance = createShortcuts();
    instance.setScope("editor", true);
    for (const [key, command] of Object.entries(keyCommands)) {
      instance.register(
        command.keys,
        () => {
          setFlash(key);
          setLast(command.description + " · " + key);
        },
        { id: "key-" + key.toLowerCase(), description: command.description, scope: "editor" },
      );
    }
    registry.current = instance;
    setRows(instance.list());
    return () => {
      registry.current = null;
      instance.dispose();
    };
  }, []);

  useEffect(() => {
    const instance = registry.current;
    if (instance === null) {
      return;
    }
    instance.setScope("editor", editorOn);
    setRows(instance.list());
  }, [editorOn]);

  // The flash is a moment, not a state: it goes out on its own.
  useEffect(() => {
    if (flash === "") {
      return;
    }
    const timer = setTimeout(() => setFlash(""), 420);
    return () => clearTimeout(timer);
  }, [flash]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const direction = keyDirections[event.key];
    const active = document.activeElement;
    if (
      direction === undefined ||
      !(active instanceof HTMLElement) ||
      active.dataset["key"] === undefined
    ) {
      return;
    }
    const keys = Array.from(grid.current?.querySelectorAll<HTMLElement>("[data-key]") ?? []);
    const next = nearestInDirection(active, direction, keys);
    if (next === undefined) {
      return;
    }
    event.preventDefault();
    next.focus();
  };

  return (
    <div className="tile-form">
      <div className="shortcut-head">
        <span className="tile-label">Editor scope</span>
        <Switch ariaLabel="Editor scope" checked={editorOn} onCheckedChange={setEditorOn} />
      </div>
      <div className="kb-grid" ref={grid} role="group" aria-label="Keyboard" onKeyDown={onKeyDown}>
        {keyRows.map((row, rowIndex) => (
          <div key={rowIndex} className="kb-row">
            {row.map((letter) => {
              const command = keyCommands[letter];
              return (
                <button
                  key={letter}
                  type="button"
                  className="kb-key"
                  data-key={letter}
                  data-bound={command === undefined ? undefined : "true"}
                  data-flash={flash === letter ? "true" : undefined}
                  aria-label={command === undefined ? letter : letter + ", " + command.description}
                  onClick={() => {
                    if (command === undefined) {
                      setLast(letter + " has no command");
                      return;
                    }
                    setFlash(letter);
                    setLast(command.description + " · " + letter);
                  }}
                >
                  {letter}
                  {command === undefined ? null : <span className="kb-dot" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <div className="shortcut-sheet" data-shortcut-sheet="">
        {rows.map((row) => (
          <div
            key={(row.id ?? row.keys) + row.keys}
            className="shortcut-row"
            data-shortcut={row.id ?? row.keys}
            data-enabled={row.enabled ? "true" : "false"}
          >
            <span className="shortcut-text">{row.description ?? row.keys}</span>
            <kbd className="shortcut-keys">{formatShortcut(row.keys)}</kbd>
          </div>
        ))}
      </div>
      <p className="tile-note" data-log>
        {last}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Two language demos: a seat map navigated by a grid tab stop, and a stop
   list deleted from a combobox with the timeline following along.
   --------------------------------------------------------------------------- */

/** The cabin: five rows of six seats, with a few already taken. */
const seatLetters = ["A", "B", "C", "D", "E", "F"] as const;
const seatTaken = ["1B", "1C", "2D", "3A", "4E", "4F", "5B"];
const seatPrice = [58, 48, 38, 28, 18];
/** Where the demo opens: a free seat in the middle of the cabin. */
const initialSeat = "3C";

/** The seat id a row and column name. */
const seatId = (row: number, column: number): string => String(row + 1) + seatLetters[column];

/** The row and column a seat id names, for the first paint and for a click. */
const seatPosition = (id: string): { row: number; column: number } => ({
  row: Number.parseInt(id, 10) - 1,
  column: seatLetters.findIndex((letter) => letter === id.slice(-1)),
});

function Seats() {
  const [chosen, setChosen] = useState(initialSeat);
  const grid = useRef<HTMLDivElement | null>(null);
  const focus = useRef<GridFocus | null>(null);

  const seatNodes = (): HTMLElement[] => {
    const node = grid.current;
    return node === null ? [] : Array.from(node.querySelectorAll<HTMLElement>("[data-seat]"));
  };

  // The engine is pure geometry, so the tile writes the one tab stop it names
  // rather than rendering tabindex from state: a re-render then cannot disagree
  // with the engine about which seat is the stop.
  const showStop = (): void => {
    const index = focus.current?.index() ?? -1;
    seatNodes().forEach((seat, seatIndex) => {
      seat.setAttribute("tabindex", seatIndex === index ? "0" : "-1");
    });
  };

  useEffect(() => {
    // One engine for both axes. Up and Down are no longer the tile's own handler,
    // and neither are Home/End (the row's ends) or PageUp/PageDown (a page of
    // rows): all of that is the engine's published movement policy.
    const engine = createGridFocus({
      columns: () => seatLetters.length,
      rows: () => seatPrice.length,
      isDisabled: (row, column) => seatTaken.includes(seatId(row, column)),
    });
    focus.current = engine;
    // Open on the chosen seat rather than on the engine's first free one.
    const { row, column } = seatPosition(initialSeat);
    engine.focus(row, column);
    showStop();
    return () => {
      focus.current = null;
    };
  }, []);

  const choose = (row: number, column: number, id: string): void => {
    setChosen(id);
    // A pointer or Enter lands on whatever was pressed; the engine follows, so
    // the next arrow starts from there and the tab stop stays where the user is.
    focus.current?.focus(row, column);
    showStop();
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const engine = focus.current;
    if (engine === null) {
      return;
    }
    // The engine answers "was this ours" even at an edge, so an arrow on the last
    // row never scrolls the page behind the cabin.
    if (!engine.key(event.key, { ctrl: event.ctrlKey, meta: event.metaKey })) {
      return;
    }
    event.preventDefault();
    const index = engine.index();
    showStop();
    seatNodes()[index]?.focus();
  };

  const rowOf = (seat: string): number => Number.parseInt(seat, 10);

  return (
    <div className="lg-seats-tile">
      <div
        className="lg-seats"
        ref={grid}
        role="group"
        aria-label="Cabin seats"
        onKeyDown={onKeyDown}
      >
        {seatPrice.flatMap((price, row) =>
          seatLetters.map((_letter, column) => {
            const id = seatId(row, column);
            const taken = seatTaken.includes(id);
            return (
              <button
                key={id}
                type="button"
                className="lg-seat"
                data-seat={id}
                data-taken={taken ? "true" : undefined}
                data-current={id === chosen ? "true" : undefined}
                disabled={taken}
                aria-pressed={id === chosen ? "true" : "false"}
                aria-label={"Seat " + id + (taken ? ", taken" : ", £" + price)}
                onClick={() => choose(row, column, id)}
              >
                {taken ? "\u00d7" : id}
              </button>
            );
          }),
        )}
      </div>
      <p className="tile-note" data-log>
        {"seat " +
          chosen +
          " · row " +
          rowOf(chosen) +
          " · £" +
          (seatPrice[rowOf(chosen) - 1] ?? 0) +
          " · " +
          (seatTaken.length + " taken")}
      </p>
      <p className="tile-note">arrows move both ways; Home/End take a row; taken seats are skipped</p>
    </div>
  );
}

/** The stops a walking tour visits, in order. */
const tourStops = [
  { value: "harbour", label: "Harbour", description: "Boats every twenty minutes.", time: "09:10" },
  { value: "bakery", label: "Bakery", description: "Cardamom buns, if you are early.", time: "10:05" },
  { value: "museum", label: "Museum", description: "Closed on Mondays.", time: "11:30" },
  { value: "market", label: "Market", description: "Fish, flowers and a very loud radio.", time: "13:00" },
  { value: "tower", label: "Tower", description: "Two hundred steps, worth all of them.", time: "15:40" },
];

function StopList() {
  const [dropped, setDropped] = useState<readonly string[]>([]);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState("");
  const [note, setNote] = useState("pick a stop to delete");

  const remaining = tourStops.filter((stop) => !dropped.includes(stop.value));
  const items: TimelineItem[] = remaining.map((stop, index) => ({
    id: stop.value,
    title: stop.label,
    description: stop.description,
    time: stop.time,
    status: index === 0 ? "active" : "pending",
  }));

  const drop = (value: string | undefined): void => {
    setPicked("");
    setQuery("");
    const index = tourStops.findIndex((stop) => stop.value === value);
    const stop = tourStops[index];
    if (stop === undefined || dropped.includes(stop.value)) {
      return;
    }
    setDropped((list) => [...list, stop.value]);
    // Where focus would land: the stop that takes this one's place, else the one
    // before it. That is the sentence the tile reports.
    const next = tourStops.slice(index + 1).find((row) => !dropped.includes(row.value));
    const before = tourStops
      .slice(0, index)
      .reverse()
      .find((row) => !dropped.includes(row.value));
    setNote(
      "removed " + stop.label + " · focus would land on " + (next?.label ?? before?.label ?? "nothing"),
    );
  };

  const restore = (): void => {
    setDropped([]);
    setNote("all " + tourStops.length + " stops are back");
  };

  return (
    <div className="ls">
      <TileField label="Delete a stop">
        <Combobox
          label="Delete a stop"
          options={remaining.map((stop) => ({ value: stop.value, label: stop.label }))}
          value={picked}
          inputValue={query}
          onInputChange={setQuery}
          onValueChange={drop}
        />
      </TileField>
      <div className="ls-timeline">
        <Timeline label="Walking tour" items={items} />
      </div>
      <div className="ls-foot">
        <Button label="Restore all" onPress={restore} />
        <p className="tile-note" data-log>
          {note}
        </p>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   language-map: arrow keys that agree with the map. The candidates are the
   cities' drawn positions, and spatialMove picks the nearest one that way.
   --------------------------------------------------------------------------- */

/** A city on the map, positioned as a percentage of the map's box. */
interface MapCity {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
}

const mapCities: readonly MapCity[] = [
  { id: "porto", name: "Porto", x: 14, y: 30 },
  { id: "bilbao", name: "Bilbao", x: 34, y: 18 },
  { id: "lisboa", name: "Lisboa", x: 22, y: 56 },
  { id: "madrid", name: "Madrid", x: 52, y: 44 },
  { id: "faro", name: "Faro", x: 28, y: 82 },
  { id: "seville", name: "Seville", x: 50, y: 78 },
  { id: "valencia", name: "Valencia", x: 74, y: 52 },
];

/** The map's own geometry, in the same percentage space the CSS positions use. */
const mapCandidates = mapCities.map((city) => ({
  id: city.id,
  rect: { x: city.x, y: city.y, width: 0, height: 0 },
}));

function CityMap() {
  const [current, setCurrent] = useState("lisboa");
  const [note, setNote] = useState("arrows pick the nearest city that way");
  const nodes = useRef(new Map<string, HTMLElement>());

  const city = mapCities.find((row) => row.id === current);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    // Enter and Space belong to the focused button itself.
    if (event.key === "Enter" || event.key === " ") {
      return;
    }
    const next = spatialMove(mapCandidates, current, event.key);
    if (next === undefined) {
      return;
    }
    event.preventDefault();
    const from = mapCities.find((row) => row.id === current);
    const to = mapCities.find((row) => row.id === next);
    setCurrent(next);
    nodes.current.get(next)?.focus();
    if (from !== undefined && to !== undefined) {
      setNote(event.key + " · " + from.name + " to " + to.name);
    }
  };

  return (
    <div className="lm">
      <div className="lm-map" role="group" aria-label="Cities" onKeyDown={onKeyDown}>
        {mapCities.map((row) => (
          <button
            key={row.id}
            type="button"
            className="lm-city"
            data-city={row.id}
            data-current={row.id === current ? "true" : undefined}
            aria-pressed={row.id === current ? "true" : "false"}
            tabIndex={row.id === current ? 0 : -1}
            style={{ left: row.x + "%", top: row.y + "%" }}
            ref={(element) => {
              if (element === null) {
                nodes.current.delete(row.id);
              } else {
                nodes.current.set(row.id, element);
              }
            }}
            onClick={() => {
              setCurrent(row.id);
              setNote(row.name + " picked");
            }}
          >
            {row.name}
          </button>
        ))}
      </div>
      <p className="tile-note" data-log>
        {(city === undefined ? "nowhere" : city.name) + " · " + note}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   language-parse-date: the same digits read three ways. The locale's field order
   comes from Intl through @bevelo/date, so the hint and the parser cannot
   disagree about which number is the month.
   --------------------------------------------------------------------------- */

const dateLocales = [
  { value: "en-US", label: "US" },
  { value: "en-GB", label: "UK" },
  { value: "ja-JP", label: "JP" },
] as const;

/** The field order as words, for the hint under the field. */
function orderWords(locale: string): string {
  return dateOrder(locale).join(" · ");
}

function ParseDate() {
  const [locale, setLocale] = useState<string>("en-US");
  const [draft, setDraft] = useState("01/02/2024");
  const parsed = parseDateInput(draft, locale);
  const example = formatDateInput({ year: 2024, month: 2, day: 1 }, locale) ?? "2024-02-01";
  const read = parsed === undefined ? "not a date" : formatDate(parsed, { locale, style: "long" });

  return (
    <div className="pd">
      <SegmentedControl
        label="Locale"
        value={locale}
        items={dateLocales.map((row) => ({ value: row.value, label: row.label }))}
        onValueChange={setLocale}
      />
      <TileField label={"A date, written " + locale}>
        <Input label={"A date, written " + locale} value={draft} onValueChange={setDraft} />
      </TileField>
      <p className="pd-order">
        <span className="tile-label">Field order</span>
        <span className="pd-words">{orderWords(locale)}</span>
        <span className="pd-example">{example}</span>
      </p>
      <p className="pd-read" data-log>
        {parsed === undefined ? draft + " · not a date in " + locale : draft + " · " + read}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   language-weeks: one month, three locales, each starting on its own weekday.
   The grid, the header and the month name all come from @bevelo/date, so what
   the tile shows is the primitive's answer rather than a hand-written table.
   --------------------------------------------------------------------------- */

interface WeekPlace {
  readonly city: string;
  readonly locale: string;
  readonly weekStartsOn: Weekday;
}

/** Lisbon is the fallback, so the first place is known to exist. */
const lisbon: WeekPlace = { city: "Lisbon", locale: "en-GB", weekStartsOn: 1 };
const weekPlaces: readonly [WeekPlace, ...WeekPlace[]] = [
  lisbon,
  { city: "Chicago", locale: "en-US", weekStartsOn: 0 },
  { city: "Cairo", locale: "ar-EG", weekStartsOn: 6 },
];

/** The month all three grids show; December 2026 starts on a Tuesday. */
const weekMonth = { year: 2026, month: 12, day: 1 } as const;

function Weeks() {
  const [placeIndex, setPlaceIndex] = useState(0);
  const place = weekPlaces[placeIndex] ?? lisbon;
  const weeks = generateMonthGrid({
    month: weekMonth,
    weekStartsOn: place.weekStartsOn,
    showOutsideDays: true,
  });
  const names = weekdayNames(place.locale, place.weekStartsOn);
  const monthTitle = formatDate(weekMonth, { locale: place.locale, style: "long" });
  const rtl = place.locale.startsWith("ar");

  return (
    <div className="lg-weeks-tile">
      <div className="lg-weeks-places" role="group" aria-label="Place">
        {weekPlaces.map((item, index) => (
          <button
            key={item.city}
            type="button"
            className="lg-weeks-place"
            aria-pressed={index === placeIndex}
            data-place={item.city}
            onClick={() => setPlaceIndex(index)}
          >
            {item.city}
          </button>
        ))}
      </div>
      <div className="lg-weeks-cal" lang={place.locale} dir={rtl ? "rtl" : "ltr"}>
        <p className="lg-weeks-month">{monthTitle}</p>
        <table className="lg-weeks-grid">
          <thead>
            <tr>
              {names.map((name, index) => (
                <th key={index} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week, weekIndex) => (
              <tr key={weekIndex}>
                {week.map((cell, cellIndex) => (
                  <td
                    key={cellIndex}
                    data-outside={cell.inMonth ? undefined : "true"}
                  >
                    {cell.date.day}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="tile-note" data-log>
        {place.city + " · first column " + (names[0] ?? "")}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   language-nights: date arithmetic behind a stepper. One number moves the
   departure date, and the trip length is addDays' answer, not a second counter.
   --------------------------------------------------------------------------- */

/** The day the traveller enters the Schengen area. */
const schengenArrival = { year: 2026, month: 5, day: 12 } as const;

function SchengenNights() {
  const [days, setDays] = useState(30);
  const leave = addDays(schengenArrival, days);
  const short = (date: { year: number; month: number; day: number }): string =>
    formatDate(date, { locale: "en-GB", style: "medium" });

  return (
    <div className="tile-form tile-centre lg-nights-tile">
      <p className="tile-label">Schengen days</p>
      <NumberInput
        label="Schengen days"
        value={days}
        min={1}
        max={90}
        onValueChange={(value) => setDays(value ?? 1)}
      />
      <p className="tile-big">{days}</p>
      <p className="tile-note" data-log>
        {"In " + short(schengenArrival) + " → out " + short(leave)}
      </p>
    </div>
  );
}

const language: readonly Tile[] = [
  {
    id: "language-city-search",
    title: "Find any city.",
    blurb: "Matches marked, accents ignored.",
    family: "language",
    size: "large",
    uses: ["Autocomplete"],
    Demo: CitySearch,
  },
  {
    id: "language-number-format",
    title: "Pick a format.",
    blurb: "A currency symbol the field can parse back.",
    family: "language",
    uses: ["NumberInput"],
    Demo: NumberFormat,
  },
  {
    id: "language-stay",
    title: "Book the stay.",
    blurb: "Two dates and a live night count.",
    family: "language",
    size: "wide",
    tone: "sky",
    uses: ["DatePicker"],
    Demo: Stay,
  },
  {
    id: "language-rating",
    title: "Rate the ryokan.",
    blurb: "Stars that report a value.",
    family: "language",
    tone: "butter",
    uses: ["Rating"],
    Demo: Ryokan,
  },
  {
    id: "language-rtl",
    title: "Read it right to left.",
    blurb: "One subtree, one direction.",
    family: "language",
    tone: "ink",
    uses: ["Input", "Slider"],
    Demo: RightToLeft,
  },
  {
    id: "language-departure",
    title: "Type or pick.",
    blurb: "A typed date in the British order.",
    family: "language",
    tone: "sage",
    uses: ["DateInput"],
    Demo: Departure,
  },
  {
    id: "language-shortcuts",
    title: "Shortcuts per platform.",
    blurb: "⌘ on a Mac, Ctrl elsewhere.",
    family: "language",
    size: "tall",
    uses: ["createShortcuts", "formatShortcut", "Switch"],
    Demo: ShortcutSheet,
  },
  {
    id: "language-announce",
    title: "Heard, not seen.",
    blurb: "What a screen reader is told.",
    family: "language",
    tone: "ink",
    uses: ["Input", "Switch", "announce", "formatNumber"],
    Demo: SpokenRate,
  },
  {
    id: "language-scheme",
    title: "Light, dark or auto.",
    blurb: "One tile's scheme, remembered here.",
    family: "language",
    uses: ["SegmentedControl"],
    Demo: SchemeScope,
  },
  {
    id: "language-typeahead",
    title: "Type to jump.",
    blurb: "Letters find the currency.",
    family: "language",
    size: "wide",
    tone: "paper",
    uses: ["Combobox", "VirtualList"],
    Demo: Typeahead,
  },
  {
    id: "language-keyboard",
    title: "Keys by position.",
    blurb: "Up from B lands where it looks.",
    family: "language",
    size: "large",
    uses: ["createShortcuts", "formatShortcut", "Switch"],
    Demo: KeyGrid,
  },
  {
    id: "language-seats",
    title: "Choose a seat.",
    blurb: "A keyboard grid that skips taken seats.",
    family: "language",
    size: "tall",
    tone: "blueprint",
    uses: ["createGridFocus"],
    Demo: Seats,
  },
  {
    id: "language-stops",
    title: "Delete, stay put.",
    blurb: "Focus lands on the next stop.",
    family: "language",
    tone: "sage",
    uses: ["Timeline", "Combobox", "Button"],
    Demo: StopList,
  },
  {
    id: "language-map",
    title: "Arrows follow the map.",
    blurb: "The nearest city that way wins.",
    family: "language",
    tone: "paper",
    uses: ["spatialMove"],
    Demo: CityMap,
  },
  {
    id: "language-parse-date",
    title: "Same digits, new date.",
    blurb: "Each locale reads its own order.",
    family: "language",
    tone: "paper",
    uses: ["dateOrder", "parseDateInput", "formatDateInput", "formatDate", "SegmentedControl", "Input"],
    Demo: ParseDate,
  },
  {
    id: "language-weeks",
    title: "Weeks start elsewhere.",
    blurb: "One month, three local grids.",
    family: "language",
    size: "wide",
    tone: "paper",
    uses: ["generateMonthGrid", "weekdayNames", "formatDate"],
    Demo: Weeks,
  },
  {
    id: "language-nights",
    title: "Count the days.",
    blurb: "A stepper doing the date maths.",
    family: "language",
    tone: "sage",
    uses: ["NumberInput", "addDays", "formatDate"],
    Demo: SchengenNights,
  },
];

const reference: readonly Tile[] = [
  {
    id: "reference-radios",
    title: "Stay connected.",
    blurb: "Two switches in a settings list.",
    family: "reference",
    uses: ["Switch"],
    Demo: Settings,
  },
  {
    id: "reference-storage",
    title: "Know your quota.",
    blurb: "A meter, not a progress bar.",
    family: "reference",
    tone: "butter",
    uses: ["Meter"],
    Demo: Storage,
  },
  {
    id: "reference-volume",
    title: "Turn it up.",
    blurb: "Drag, click or use the arrows.",
    family: "reference",
    tone: "ink",
    uses: ["Slider"],
    Demo: Volume,
  },
  {
    id: "reference-format",
    title: "One tab stop.",
    blurb: "Two toggle groups, one pressed set each.",
    family: "reference",
    tone: "paper",
    uses: ["ToggleGroup"],
    Demo: Formatting,
  },
  {
    id: "reference-save",
    title: "Save it for later.",
    blurb: "A pressed state that stays put.",
    family: "reference",
    tone: "paper",
    uses: ["Toggle"],
    Demo: HotelSaved,
  },
];

/* ---------------------------------------------------------------------------
   The planned slots. The sink carries 115 tiles across these seven families;
   this kit builds 114 of them and the remaining 1 stays in the grid empty and
   badged, because the sink exists to show the taxonomy, and a taxonomy with its
   unimplemented half deleted reads as a smaller kit than it is.
   Reference titles, blurbs and primitive lists are copied from
   ui-sdk-repo/apps/docs/app/sink/tiles/*.tsx and its bento/uses.generated.ts; the
   ids are the reference's, so every empty slot can be traced back to its demo.

   Three reference tiles are built under another name and so are not repeated:
   forms-save-hotel is "reference-save", language-phrasebook is "language-rtl"
   and motion-layers is "drag-rank". collections-now-playing, -music-folder and
   -backlog are counted as built too: collections-tabs, -tree and -pages hold
   their slots, though the demos differ.
   --------------------------------------------------------------------------- */

/**
 * The planned slots, one object per reference tile. They carry no tone and no
 * size: a tone is a ground for a demo to sit on and a size is room for it, and an
 * empty stage asked for neither — a half-screen void reads as a broken tile
 * rather than as a gap.
 */
const planned: readonly Tile[] = [
  // forms, 6 of the reference's 20.
  // overlays, 10 of the reference's 19.
  {
    id: "overlays-branch",
    title: "Menu, then dialog.",
    blurb: "Rename opens a dialog from the menu.",
    family: "overlays",
    uses: ["Dialog", "Menu", "createDialogController"],
    planned: true,
  },
  // collections, 12 of the reference's 19.
  // motion, 13 of the reference's 19.
  // drag, 4 of the reference's 8.
  // language, 10 of the reference's 19.
];

/** The planned slots of one family, in the reference's order. */
function plannedFor(family: TileFamily): readonly Tile[] {
  return planned.filter((tile) => tile.family === family);
}

/** One tile from each family in turn, so neighbours come from different areas. */
function interleave(lists: readonly (readonly Tile[])[]): readonly Tile[] {
  const out: Tile[] = [];
  const longest = Math.max(...lists.map((list) => list.length));
  for (let index = 0; index < longest; index += 1) {
    for (const list of lists) {
      const tile = list[index];
      if (tile !== undefined) {
        out.push(tile);
      }
    }
  }
  return out;
}

/** The built tiles, grouped by family, before any planned slot is appended. */
const built: Readonly<Record<TileFamily, readonly Tile[]>> = {
  // Two families are declared in this module and finished in sibling modules
  // (the motion/language and forms/drag batches were written in parallel), so
  // each family is the local list followed by that module's tiles for it.
  forms: [...forms, ...formTiles.filter((tile) => tile.family === "forms")],
  overlays,
  collections,
  motion: [...motion, ...motionTiles.filter((tile) => tile.family === "motion")],
  drag: [...drag, ...formTiles.filter((tile) => tile.family === "drag")],
  language: [...language, ...motionTiles.filter((tile) => tile.family === "language")],
  reference,
};

/** Each family's planned slots, in the reference's order. */
const plannedByFamily: Readonly<Record<TileFamily, readonly Tile[]>> = {
  forms: plannedFor("forms"),
  overlays: plannedFor("overlays"),
  collections: plannedFor("collections"),
  motion: plannedFor("motion"),
  drag: plannedFor("drag"),
  language: plannedFor("language"),
  reference: plannedFor("reference"),
};

/** Every tile, grouped by family: the built ones, then that family's planned slots. */
export const groups: Readonly<Record<TileFamily, readonly Tile[]>> = {
  forms: [...built.forms, ...plannedByFamily.forms],
  overlays: [...built.overlays, ...plannedByFamily.overlays],
  collections: [...built.collections, ...plannedByFamily.collections],
  motion: [...built.motion, ...plannedByFamily.motion],
  drag: [...built.drag, ...plannedByFamily.drag],
  language: [...built.language, ...plannedByFamily.language],
  reference: [...built.reference, ...plannedByFamily.reference],
};

/**
 * A family's tiles with its planned slots spread through them. The reference has
 * these tiles side by side in one grid, so the sink does too: an empty slot lands
 * between built tiles, where a reader looking for that primitive would expect it,
 * rather than collecting into a second grid of blanks at the bottom. Two pointers,
 * and the list that is furthest behind its share of the family goes next.
 */
function spread(builtTiles: readonly Tile[], plannedTiles: readonly Tile[]): readonly Tile[] {
  const out: Tile[] = [];
  let builtIndex = 0;
  let plannedIndex = 0;
  while (builtIndex < builtTiles.length || plannedIndex < plannedTiles.length) {
    const takeBuilt =
      builtIndex < builtTiles.length &&
      (plannedIndex >= plannedTiles.length ||
        (builtIndex + 1) * plannedTiles.length <= (plannedIndex + 1) * builtTiles.length);
    const tile = takeBuilt ? builtTiles[builtIndex] : plannedTiles[plannedIndex];
    if (tile !== undefined) {
      out.push(tile);
    }
    if (takeBuilt) {
      builtIndex += 1;
    } else {
      plannedIndex += 1;
    }
  }
  return out;
}

/**
 * The whole sink: each family's built and planned tiles spread together, then the
 * families interleaved like the reference's registry, so neighbours come from
 * different areas and a label never has three empties of its own family around it.
 */
export const tiles: readonly Tile[] = interleave(
  families.map((family) => spread(built[family.id], plannedByFamily[family.id])),
);

/** How many of the sink's tiles are planned slots with no demo behind them. */
const plannedTotal = planned.length;

/* ---------------------------------------------------------------------------
   The frame: one tile's stage, error boundary and copy. Ported from
   bento/tile.tsx, minus the reference's primitive-press filter in the footer:
   here a uses tag is a shortcut into the same keyword search.
   --------------------------------------------------------------------------- */

function TileBoundary({ id, children }: { id: string; children: ReactNode }) {
  return <TileBoundaryInner id={id}>{children}</TileBoundaryInner>;
}

/**
 * A demo that throws must not take the page with it. The reference showed the
 * failing tile's message in place of its stage; this does the same, so one broken
 * family still leaves the other tiles readable.
 */
class TileBoundaryInner extends Component<
  { id: string; children: ReactNode },
  { error: Error | null }
> {
  override state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  override render() {
    if (this.state.error !== null) {
      return (
        <p className="tile-error" role="alert">
          {this.props.id + " failed: " + this.state.error.message}
        </p>
      );
    }
    return this.props.children;
  }
}

function TileView({ tile, onUse }: { tile: Tile; onUse: (name: string) => void }) {
  const { Demo } = tile;
  const planned = tile.planned === true;
  return (
    <article
      className="tile"
      id={tile.id}
      data-size={tile.size ?? "s"}
      data-tone={tile.tone ?? "white"}
      data-family={tile.family}
      data-planned={planned ? "true" : undefined}
    >
      {planned ? (
        <div className="tile-stage tile-stage-planned">
          <span className="tile-planned-badge">Planned</span>
        </div>
      ) : (
        <div className="tile-stage">
          <TileBoundary id={tile.id}>{Demo === undefined ? null : <Demo />}</TileBoundary>
        </div>
      )}
      <footer className="tile-copy">
        <p className="tile-title">
          <strong>{tile.title}</strong> <span className="tile-blurb">{tile.blurb}</span>
        </p>
        <div className="tile-uses" aria-label="Uses">
          {tile.uses.map((name) => (
            <button
              key={name}
              type="button"
              className="tile-use"
              title={"Show every tile that uses " + name}
              onClick={() => onUse(name)}
            >
              {name}
            </button>
          ))}
        </div>
      </footer>
    </article>
  );
}

/* ---------------------------------------------------------------------------
   The sink page itself: filter state plus the grid. Both apps render this, so
   the playground and the docs cannot show different sets of tiles.
   --------------------------------------------------------------------------- */

/**
 * Does a tile survive the chips? A family chip shows that family's tiles, planned
 * or not; the planned chip shows planned tiles from every family; several chips
 * union their sets. The family half cannot go through filter.tsx's matches,
 * which asks a tile for exactly one family, and planned cuts across families, so
 * matches is asked for the keyword only, with no family list.
 */
function inScope(tile: Tile, selected: readonly string[]): boolean {
  if (selected.length === 0) {
    return true;
  }
  if (selected.some((chip) => chip === tile.family)) {
    return true;
  }
  return selected.includes(PLANNED_CHIP) && tile.planned === true;
}

export function Sink() {
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"any" | "all">("any");

  const shown = useMemo(
    () =>
      tiles.filter(
        (tile) => inScope(tile, selected) && matches(tile, { query, families: [], mode }),
      ),
    [query, selected, mode],
  );
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const tile of tiles) {
      map.set(tile.family, (map.get(tile.family) ?? 0) + 1);
    }
    map.set(PLANNED_CHIP, plannedTotal);
    return map;
  }, []);

  return (
    <div className="sink">
      <h1 className="sr-only">ui-kit sink</h1>
      <Filter
        families={chips}
        counts={counts}
        selected={selected}
        onSelectedChange={setSelected}
        query={query}
        onQueryChange={setQuery}
        mode={mode}
        onModeChange={setMode}
        shown={shown.length}
        total={tiles.length}
      />
      <p className="sink-tally">
        {plannedTotal + " of " + tiles.length + " tiles " +
          (plannedTotal === 1 ? "is" : "are") +
          " planned: named, framed, not built."}
      </p>
      <div className="bento">
        {shown.map((tile) => (
          <TileView key={tile.id} tile={tile} onUse={(name) => setQuery(name)} />
        ))}
        {shown.length === 0 ? <p className="bento-empty">No tile matches those words.</p> : null}
      </div>
    </div>
  );
}
