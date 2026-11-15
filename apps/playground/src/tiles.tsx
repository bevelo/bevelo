// The sink: bento tiles that each exercise one family of the kit at once.
//
// Ported from the reference docs' sink (ui-sdk-repo/apps/docs/app/sink): the
// tile shape is bento/types.ts, the frame (stage, error boundary, copy, uses
// tags) is bento/tile.tsx, and every family list below adapts
// tiles/forms.tsx, overlays.tsx, collections.tsx, motion.tsx, drag.tsx,
// language.tsx and reference.tsx. The demos are rewritten against @ui-kit/react
// because the stack differs, not the ideas; each tile keeps the reference's id,
// lead-in title and tone where the idea survived the port.
//
// Two deliberate differences from the reference: uses tags are written by hand
// next to the demo instead of being read from a generated file
// (bento/uses.generated.ts), because this kit has no tile-uses script; and the
// registry is one module rather than a folder per family, because these demos
// are small enough to read together.

import { Component, useMemo, useState } from "react";
import type { ComponentType, ReactNode } from "react";
import type { TableColumn, TableRow } from "@ui-kit/core";
import {
  Accordion,
  AlertDialog,
  Autocomplete,
  Button,
  Carousel,
  CheckboxGroup,
  Collapsible,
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
  HoverCard,
  Input,
  Listbox,
  Meter,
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
  SegmentedControl,
  Select,
  Slider,
  Sortable,
  Switch,
  Table,
  Tabs,
  Textarea,
  Timeline,
  Toggle,
  ToggleGroup,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  Tree,
} from "@ui-kit/react";
import { Filter, matches } from "./filter";

/** How much of the grid a tile takes: one cell, two columns, two rows, or two by two. */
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
  /** The kit names the demo actually uses, so a reader can search for them. */
  uses: readonly string[];
  Demo: ComponentType;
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

/* ---------------------------------------------------------------------------
   motion — adapted from the reference's tiles/motion.tsx
   --------------------------------------------------------------------------- */

function Throw() {
  const [index, setIndex] = useState(0);
  return (
    <div className="tile-form tile-centre">
      <Carousel label="Fares" children={["£180", "£240", "£310"]} onIndexChange={setIndex} loop />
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
];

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
];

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
];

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
];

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
];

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

/** Every tile, grouped by family. */
export const groups: Readonly<Record<TileFamily, readonly Tile[]>> = {
  forms,
  overlays,
  collections,
  motion,
  drag,
  language,
  reference,
};

/** The whole sink, interleaved like the reference's registry. */
export const tiles: readonly Tile[] = interleave(Object.values(groups));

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
  return (
    <article
      className="tile"
      id={tile.id}
      data-size={tile.size ?? "s"}
      data-tone={tile.tone ?? "white"}
      data-family={tile.family}
    >
      <div className="tile-stage">
        <TileBoundary id={tile.id}>
          <Demo />
        </TileBoundary>
      </div>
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

export function Sink() {
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"any" | "all">("any");

  const shown = useMemo(
    () => tiles.filter((tile) => matches(tile, { query, families: selected, mode })),
    [query, selected, mode],
  );
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const tile of tiles) {
      map.set(tile.family, (map.get(tile.family) ?? 0) + 1);
    }
    return map;
  }, []);

  return (
    <div className="sink">
      <h1 className="sr-only">ui-kit sink</h1>
      <Filter
        families={families}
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
      <div className="bento">
        {shown.map((tile) => (
          <TileView key={tile.id} tile={tile} onUse={(name) => setQuery(name)} />
        ))}
        {shown.length === 0 ? <p className="bento-empty">No tile matches those words.</p> : null}
      </div>
    </div>
  );
}
