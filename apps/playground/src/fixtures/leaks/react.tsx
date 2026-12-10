// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "@bevelo/react/accordion"
import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
} from "@bevelo/react/autocomplete"
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@bevelo/react/collapsible"
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@bevelo/react/combobox"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@bevelo/react/dialog"
import {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
  DrawerTrigger,
} from "@bevelo/react/drawer"
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@bevelo/react/hover-card"
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@bevelo/react/menu"
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from "@bevelo/react/popover"
import {
  Resizable,
  ResizableHandle,
  ResizablePanel,
} from "@bevelo/react/resizable"
import {
  ScrollArea,
  ScrollAreaContent,
  ScrollAreaScrollbar,
  ScrollAreaThumb,
  ScrollAreaViewport,
} from "@bevelo/react/scroll-area"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@bevelo/react/select"
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from "@bevelo/react/slider"
import {
  Tabs,
  TabsIndicator,
  TabsList,
  TabsPanel,
  TabsTab,
} from "@bevelo/react/tabs"
import { Toolbar, ToolbarButton } from "@bevelo/react/toolbar"
import { Tooltip, TooltipContent, TooltipTrigger } from "@bevelo/react/tooltip"
import { Tree } from "@bevelo/react/tree"
import { Waterfall } from "@bevelo/react/waterfall"
import { useState } from "react"
import { createRoot } from "react-dom/client"
import {
  exposeLayers,
  leakComponent,
  leakTreeItems,
  leakWaterfallItems,
  perfItems,
} from "../../../tests/fixtures/perf"

// One component for the leak specs, picked with ?component=, and a button
// that mounts and unmounts it. The scroll area hides its scrollbars soon after
// the pointer leaves, so the spec sees them show and hide without waiting long.
const items = perfItems(3)
const lines = perfItems(30)

const components = {
  menu: () => (
    <Menu>
      <MenuTrigger>Open</MenuTrigger>
      <MenuContent className="popup">
        {items.map((item) => (
          <MenuItem key={item.value} className="item" value={item.value}>
            {item.label}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  ),
  select: () => (
    <Select defaultValue={items[0].value}>
      <SelectTrigger aria-label="Open" className="trigger">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="popup list-popup">
        {items.map((item) => (
          <SelectItem
            key={item.value}
            className="item"
            value={item.value}
            label={item.label}
          >
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  ),
  combobox: () => (
    <Combobox>
      <ComboboxInput aria-label="Open" className="input" />
      <ComboboxContent className="popup list-popup">
        <ComboboxList>
          {items.map((item) => (
            <ComboboxItem
              key={item.value}
              className="item"
              value={item.value}
              label={item.label}
            >
              {item.label}
            </ComboboxItem>
          ))}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  ),
  autocomplete: () => (
    <Autocomplete>
      <AutocompleteInput aria-label="Open" className="input" />
      <AutocompleteContent className="popup list-popup">
        <AutocompleteList>
          {items.map((item) => (
            <AutocompleteItem
              key={item.value}
              className="item"
              value={item.label}
            >
              {item.label}
            </AutocompleteItem>
          ))}
        </AutocompleteList>
      </AutocompleteContent>
    </Autocomplete>
  ),
  popover: () => (
    <Popover>
      <PopoverTrigger>Open</PopoverTrigger>
      <PopoverContent className="popup" aria-label="Details">
        Details.
        <PopoverClose>Close</PopoverClose>
      </PopoverContent>
    </Popover>
  ),
  dialog: () => (
    <Dialog>
      <DialogTrigger>Open</DialogTrigger>
      <DialogContent className="dialog">
        <DialogTitle className="title">Delete it?</DialogTitle>
        <DialogDescription className="description">
          This can't be undone.
        </DialogDescription>
        <DialogClose>Cancel</DialogClose>
      </DialogContent>
    </Dialog>
  ),
  drawer: () => (
    <Drawer>
      <DrawerTrigger>Open</DrawerTrigger>
      <DrawerBackdrop className="backdrop" />
      <DrawerContent className="dialog">
        <DrawerTitle className="title">Move goal</DrawerTitle>
        <DrawerDescription className="description">
          Set your daily goal.
        </DrawerDescription>
        <DrawerClose>Cancel</DrawerClose>
      </DrawerContent>
    </Drawer>
  ),
  tooltip: () => (
    <Tooltip>
      <TooltipTrigger>Open</TooltipTrigger>
      <TooltipContent className="tooltip">A hint.</TooltipContent>
    </Tooltip>
  ),
  "hover-card": () => (
    <HoverCard delay={0}>
      <HoverCardTrigger href="#profile">Open</HoverCardTrigger>
      <HoverCardContent className="hover-card-content">
        A profile.
      </HoverCardContent>
    </HoverCard>
  ),
  slider: () => (
    <Slider name="volume" defaultValue={50}>
      <SliderControl className="slider-control">
        <SliderTrack className="slider-track">
          <SliderIndicator className="slider-indicator" />
          <SliderThumb className="slider-thumb" aria-label="Volume" />
        </SliderTrack>
      </SliderControl>
    </Slider>
  ),
  accordion: () => (
    <Accordion>
      <AccordionItem value="first">
        <AccordionHeader>
          <AccordionTrigger className="accordion-trigger">
            Open
          </AccordionTrigger>
        </AccordionHeader>
        <AccordionPanel className="accordion-panel">An answer.</AccordionPanel>
      </AccordionItem>
      <AccordionItem value="second">
        <AccordionHeader>
          <AccordionTrigger className="accordion-trigger">
            Second
          </AccordionTrigger>
        </AccordionHeader>
        <AccordionPanel className="accordion-panel">
          Another answer.
        </AccordionPanel>
      </AccordionItem>
    </Accordion>
  ),
  collapsible: () => (
    <Collapsible>
      <CollapsibleTrigger>Open</CollapsibleTrigger>
      <CollapsiblePanel className="collapsible-panel">
        Details.
      </CollapsiblePanel>
    </Collapsible>
  ),
  tabs: () => (
    <Tabs className="tabs" defaultValue={items[0].value}>
      <TabsList className="tablist" aria-label="Pages">
        {items.map((item) => (
          <TabsTab key={item.value} className="tab" value={item.value}>
            {item.label}
          </TabsTab>
        ))}
        <TabsIndicator className="indicator" />
      </TabsList>
      {items.map((item) => (
        <TabsPanel key={item.value} className="panel" value={item.value}>
          {item.label} content.
        </TabsPanel>
      ))}
    </Tabs>
  ),
  toolbar: () => (
    <Toolbar className="toolbar" aria-label="Formatting">
      {items.map((item) => (
        <ToolbarButton key={item.value}>{item.label}</ToolbarButton>
      ))}
    </Toolbar>
  ),
  tree: () => (
    <Tree className="tree" aria-label="Files" items={leakTreeItems()} />
  ),
  waterfall: () => (
    <Waterfall
      className="waterfall"
      aria-label="Trace"
      items={leakWaterfallItems()}
    />
  ),
  resizable: () => (
    <Resizable className="resizable">
      <ResizablePanel id="first" defaultSize={50} className="resizable-panel" />
      <ResizableHandle className="resizable-handle" aria-label="Handle" />
      <ResizablePanel
        id="second"
        defaultSize={50}
        className="resizable-panel"
      />
    </Resizable>
  ),
  "scroll-area": () => (
    <ScrollArea className="scroll-area" scrollHideDelay={50}>
      <ScrollAreaViewport
        className="scroll-area-viewport"
        role="region"
        aria-label="Items"
      >
        <ScrollAreaContent>
          {lines.map((line) => (
            <p key={line.value} className="scroll-area-item">
              {line.label}
            </p>
          ))}
        </ScrollAreaContent>
      </ScrollAreaViewport>
      <ScrollAreaScrollbar className="scroll-area-scrollbar">
        <ScrollAreaThumb className="scroll-area-thumb" />
      </ScrollAreaScrollbar>
    </ScrollArea>
  ),
}

function Fixture() {
  const [mounted, setMounted] = useState(true)
  const Component = components[leakComponent()]
  return (
    <div className="fixture">
      <button>Before</button>
      {mounted && <Component />}
      <button onClick={() => setMounted((value) => !value)}>Toggle</button>
    </div>
  )
}

function mount(root: HTMLElement) {
  exposeLayers()
  createRoot(root).render(<Fixture />)
}

export { mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "leaks",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: leaks",
  source: "source-kit:apps/playground/src/fixtures/leaks/react.tsx",
};
