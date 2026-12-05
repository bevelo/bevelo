// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  NavigationMenuViewport,
} from "@bevelo/react/navigation-menu";
import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  exposeNavigationMenuValue,
  navigationMenuFixture as fixture,
  navigationMenuLayout,
} from "../../../../../e2e/conformance/fixtures/navigation-menu";
import "../navigation-menu/styles.css";

function Fixture() {
  const layout = navigationMenuLayout();
  const [value, setValue] = React.useState<string | null>(null);
  const [completed, setCompleted] = React.useState<boolean[]>([]);
  exposeNavigationMenuValue(setValue);
  return (
    <div className="fixture">
      <button>Before</button>
      <NavigationMenu
        label="Main"
        className="nav-menu"
        hoverDelay={0}
        closeDelay={0}
        openId={value}
        onOpenChange={(next) => setValue(next ?? null)}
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
  );
}

function mount(root: HTMLElement) {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>,
  );
}

export { mount };
