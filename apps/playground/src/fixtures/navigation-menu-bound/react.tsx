// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  NavigationMenuViewport,
} from "@bevelo/react/navigation-menu"
import * as React from "react"
import { createRoot } from "react-dom/client"
import {
  exposeNavigationMenuValue,
  navigationMenuFixture as fixture,
  navigationMenuLayout,
} from "../../../tests/fixtures/navigation-menu"

function Fixture() {
  const layout = navigationMenuLayout()
  const [value, setValue] = React.useState<string | null>(null)
  const [completed, setCompleted] = React.useState<boolean[]>([])
  exposeNavigationMenuValue(setValue)
  return (
    <div className="fixture">
      <button>Before</button>
      <NavigationMenu
        aria-label="Main"
        className="nav-menu"
        hoverDelay={0}
        closeDelay={0}
        openId={value}
        onOpenChange={(id) => setValue(id ?? null)}
        onOpenChangeComplete={(open) => setCompleted((list) => [...list, open])}
      >
        <NavigationMenuList className="nav-list">
          {fixture.items.map((item) => (
            <NavigationMenuItem key={item.value} value={item.value}>
              <NavigationMenuTrigger className="nav-trigger">
                {item.trigger}
              </NavigationMenuTrigger>
              <NavigationMenuContent className="nav-content">
                <ul>
                  {item.links.map((link) => (
                    <li key={link.href}>
                      <NavigationMenuLink href={link.href}>
                        {link.label}
                      </NavigationMenuLink>
                    </li>
                  ))}
                </ul>
              </NavigationMenuContent>
            </NavigationMenuItem>
          ))}
        </NavigationMenuList>
        {layout.viewport && <NavigationMenuViewport className="nav-viewport" />}
      </NavigationMenu>
      <button>After</button>
      <output role="status" aria-label="Completed">
        {completed.join(",")}
      </output>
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

export { mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "navigation-menu-bound",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: navigation-menu-bound",
  source: "source-kit:apps/playground/src/fixtures/navigation-menu-bound/react.tsx",
};
