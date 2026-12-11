import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { bindFocusRestoration } from "@bevelo/core";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@bevelo/react";

type Screen = "root" | "type" | "editor";

function ScreenHeader({ title, onBack }: { readonly title: string; readonly onBack: () => void }) {
  return (
    <div className="e2e-property-screen-header">
      <button type="button" data-screen-back="" onClick={onBack}>
        Back
      </button>
      <strong>{title}</strong>
    </div>
  );
}

function PropertyMenuPilot() {
  const [open, setOpen] = useState(false);
  const [screen, setScreen] = useState<Screen>("root");
  const [type, setType] = useState("Select");
  const [action, setAction] = useState("none");
  const [namesOpen, setNamesOpen] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [source, setSource] = useState("Tasks");
  const rootRef = useRef<HTMLDivElement | null>(null);
  const screensRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const element = screensRef.current;
    if (element === null) return;
    const restoration = bindFocusRestoration(element, { itemSelector: '[role^="menuitem"]' });
    return () => restoration.dispose();
  }, [open]);

  const focusFirstMenuItem = (): void => {
    rootRef.current?.querySelector<HTMLElement>("[data-value=\"ai-autofill\"]")?.focus();
  };

  const closeForAction = (value: string): void => {
    setAction(value);
    setOpen(false);
  };

  const chooseType = (value: string): void => {
    setType(value);
    setScreen("root");
  };

  return (
    <>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) setScreen("root");
        }}
      >
        <PopoverTrigger data-property-trigger="">Open property</PopoverTrigger>
        <PopoverContent
          label="Property"
          className="e2e-property-popup"
          initialFocus='[data-value="ai-autofill"]'
          side="bottom"
          align="start"
          data-property-popup=""
        >
          <div className="e2e-property-screens" data-property-screens="" ref={screensRef} tabIndex={-1}>
          {screen === "root" ? (
            <div data-property-root="" ref={rootRef}>
              <div className="e2e-property-rename-row">
                <Popover open={namesOpen} onOpenChange={setNamesOpen}>
                  <PopoverTrigger data-item-names-trigger="">Names</PopoverTrigger>
                  <PopoverContent
                    label="Item names"
                    className="e2e-property-flyout"
                    side="right"
                    align="start"
                    data-item-names-popup=""
                  >
                    <label className="e2e-property-field">
                      Singular name
                      <input aria-label="Singular name" defaultValue="Person" />
                    </label>
                    <label className="e2e-property-field">
                      Plural name
                      <input aria-label="Plural name" defaultValue="People" />
                    </label>
                    <button type="button" data-close-item-names="" onClick={() => setNamesOpen(false)}>
                      Done
                    </button>
                  </PopoverContent>
                </Popover>
                <input
                  aria-label="Property name"
                  data-rename-input=""
                  defaultValue="Status"
                  onKeyDown={(event) => {
                    if (event.key === "ArrowDown") {
                      event.preventDefault();
                      focusFirstMenuItem();
                    }
                  }}
                />
              </div>
              <Menu
                defaultOpen
                onOpenChange={(next) => {
                  if (!next) setOpen(false);
                }}
                onAction={(value) => {
                  if (value === "change-type") {
                    setAction(value);
                    setScreen("type");
                    return;
                  }
                  if (value === "edit-property") {
                    setAction(value);
                    setScreen("editor");
                    return;
                  }
                  if (value === "choose-source") {
                    setAction(value);
                    setSourceOpen(true);
                    return;
                  }
                  if (value === "visible") {
                    setAction(value);
                    return;
                  }
                  closeForAction(value);
                }}
              >
                <MenuContent inline>
                  <MenuItem value="ai-autofill">AI autofill</MenuItem>
                  <MenuItem kind="checkbox" value="visible" closeOnSelect={false}>
                    Visible in table
                  </MenuItem>
                  <MenuSeparator />
                  <MenuSub>
                    <MenuSubTrigger value="insert">Insert</MenuSubTrigger>
                    <MenuSubContent className="e2e-property-submenu">
                      <MenuItem value="insert-left">Insert left</MenuItem>
                      <MenuItem value="insert-right">Insert right</MenuItem>
                    </MenuSubContent>
                  </MenuSub>
                  <MenuItem value="change-type" closeOnSelect={false}>
                    Change type
                  </MenuItem>
                  <MenuItem value="edit-property" closeOnSelect={false}>
                    Edit property
                  </MenuItem>
                  <MenuItem value="choose-source" closeOnSelect={false}>
                    Choose source
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem value="duplicate">Duplicate</MenuItem>
                  <MenuItem value="delete" destructive>
                    Delete
                  </MenuItem>
                </MenuContent>
              </Menu>
              <Popover open={sourceOpen} onOpenChange={setSourceOpen}>
                <PopoverContent
                  label="Choose source"
                  className="e2e-property-flyout e2e-property-search-flyout"
                  side="right"
                  align="start"
                  anchor={() => rootRef.current?.querySelector<HTMLElement>('[data-value="choose-source"]') ?? undefined}
                  initialFocus="[data-source-search]"
                  finalFocus="[data-value='choose-source']"
                  data-source-popup=""
                >
                  <Command
                    onRun={(value) => {
                      setSource(value);
                      setAction(`source:${value}`);
                      setSourceOpen(false);
                    }}
                  >
                    <CommandInput aria-label="Search sources" data-source-search="" />
                    <CommandEmpty>No sources found.</CommandEmpty>
                    <CommandList>
                      <CommandItem value="Tasks">Tasks</CommandItem>
                      <CommandItem value="People">People</CommandItem>
                      <CommandItem value="Projects">Projects</CommandItem>
                      <CommandItem value="Notes">Notes</CommandItem>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>
          ) : null}

          {screen === "type" ? (
            <div data-type-screen="">
              <ScreenHeader title="Change type" onBack={() => setScreen("root")} />
              <Command onRun={chooseType}>
                <CommandInput aria-label="Search property types" data-type-search="" autoFocus />
                <CommandEmpty>No property types found.</CommandEmpty>
                <CommandList>
                  <CommandItem value="Text">Text</CommandItem>
                  <CommandItem value="Number">Number</CommandItem>
                  <CommandItem value="Select">Select</CommandItem>
                  <CommandItem value="Date">Date</CommandItem>
                  <CommandItem value="Person">Person</CommandItem>
                </CommandList>
              </Command>
            </div>
          ) : null}

          {screen === "editor" ? (
            <div data-editor-screen="">
              <ScreenHeader title="Edit property" onBack={() => setScreen("root")} />
              <label className="e2e-property-field">
                Description
                <input aria-label="Property description" defaultValue="Shown in every row" />
              </label>
              <button type="button" data-save-property="" onClick={() => closeForAction("save-property")}>
                Save property
              </button>
            </div>
          ) : null}
          </div>
        </PopoverContent>
      </Popover>
      <button type="button" data-outside-action="">
        Outside action
      </button>
      <output data-state-text="">
        open:{String(open)} screen:{screen} type:{type} source:{source} action:{action} names:{String(namesOpen)}
      </output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<PropertyMenuPilot />);
}
