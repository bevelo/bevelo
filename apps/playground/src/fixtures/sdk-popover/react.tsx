// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import { createPopoverController } from "@bevelo/react/popover";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@bevelo/react/menu"
import {
  Popover,
  PopoverArrow,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverShortcut,
  PopoverTitle,
  PopoverTrigger,
} from "@bevelo/react/popover"
import * as React from "react"
import { createRoot } from "react-dom/client"
import {
  nestedPopoverOptions,
  popoverContentOptions,
  popoverFixture,
  popoverOptions,
  popoverParts,
} from "../../../tests/fixtures/popover"

const controller = createPopoverController()
const nestedController = createPopoverController()

const parts = popoverParts()

function Fixture() {
  const [action, setAction] = React.useState("")
  const [triggerShown, setTriggerShown] = React.useState(true)
  const options = popoverOptions()
  return (
    <div className="fixture">
      <button>Before</button>
      <Popover controller={controller} {...options}>
        {triggerShown && (
          <PopoverTrigger
            shortcut={
              parts.shortcut ? popoverFixture.shortcut.trigger : undefined
            }
          >
            {popoverFixture.trigger}
            {parts.shortcut && <PopoverShortcut />}
          </PopoverTrigger>
        )}
        <PopoverContent
          className="popup"
          offset={8}
          {...popoverContentOptions()}
        >
          <PopoverArrow className="arrow" />
          {parts.title && (
            <PopoverTitle className="title">
              {popoverFixture.title}
            </PopoverTitle>
          )}
          <PopoverDescription className="description">
            {popoverFixture.description}
          </PopoverDescription>
          <label className="field">
            {popoverFixture.field}
            <input
              defaultValue={popoverFixture.defaultValue}
              autoFocus={parts.autoFocus}
            />
          </label>
          <div className="actions">
            <button onClick={() => setAction("save")}>
              {popoverFixture.action}
              {parts.shortcut && (
                <PopoverShortcut shortcut={popoverFixture.shortcut.save} />
              )}
            </button>
            <PopoverClose>{popoverFixture.close}</PopoverClose>
            {parts.removable && (
              <button onClick={() => setTriggerShown(false)}>
                {popoverFixture.remove}
              </button>
            )}
          </div>
          {parts.menu && (
            <Menu container={options.container} onAction={setAction}>
              <MenuTrigger>{popoverFixture.menu.trigger}</MenuTrigger>
              <MenuContent className="popup">
                {popoverFixture.menu.items.map((item) => (
                  <MenuItem
                    key={item.value}
                    value={item.value}
                    className="item"
                  >
                    {item.label}
                  </MenuItem>
                ))}
              </MenuContent>
            </Menu>
          )}
          {parts.nested && (
            <Popover controller={nestedController} {...nestedPopoverOptions()}>
              {parts.nestedTrigger ? (
                <PopoverTrigger>{popoverFixture.nested.trigger}</PopoverTrigger>
              ) : (
                <button onClick={() => nestedController.open()}>
                  {popoverFixture.nested.trigger}
                </button>
              )}
              <PopoverContent className="popup">
                <PopoverTitle className="title">
                  {popoverFixture.nested.title}
                </PopoverTitle>
                <button onClick={() => setAction("archive")}>
                  {popoverFixture.nested.action}
                </button>
              </PopoverContent>
            </Popover>
          )}
        </PopoverContent>
      </Popover>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
      <button onClick={() => controller.open()}>Open with controller</button>
      {parts.shortcut && (
        <PopoverTrigger
          controller={controller}
          shortcut={popoverFixture.shortcut.remote.keys}
        >
          {popoverFixture.shortcut.remote.trigger}
          <PopoverShortcut />
        </PopoverTrigger>
      )}
    </div>
  )
}

function mount(root: HTMLElement) {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>
  )
}

export { Fixture, mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "sdk-popover",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: popover",
  source: "source-kit:apps/playground/src/fixtures/popover/react.tsx",
};
