import { useRef, useState } from "react";
import { NavigationMenu } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

interface NavigationMenuHandle {
  api: {
    open(id: string, options?: { focus?: boolean }): void;
    close(options?: { focus?: boolean }): void;
    openId(): string | undefined;
    focusItem(id: string): void;
  };
}

export const doc: ComponentDoc = {
  name: "navigation-menu",
  title: "Navigation menu",
  description:
    "A bar of section triggers, each opening a page-level region. It is a menubar with panels rather than a drawer: one panel is open at a time, its content is page content, and opening it does not trap focus.",
  spec: "APG: Menu and Menubar (disclosure navigation)",
  keyboard: [
    { keys: "ArrowLeft / ArrowRight", does: "In a horizontal bar, move focus between section triggers, wrapping at the ends. A vertical bar moves on ArrowUp and ArrowDown instead." },
    { keys: "Home / End", does: "Move focus to the first or last trigger." },
    { keys: "ArrowDown (horizontal) / ArrowRight (vertical)", does: "Open the focused section's panel and move focus into its first tabbable element." },
    { keys: "Enter / Space", does: "Open the focused section's panel and move focus into it." },
    { keys: "Escape", does: "Close the open panel from anywhere in the layer and return focus to its trigger." },
  ],
  notes: [
    "One panel is open at a time. A pointer open — hover after hoverDelay (120 ms by default) or a click — does not move focus; a key open (Enter, Space or the orientation's open arrow) moves focus into the panel's first tabbable element.",
    "openId makes the panel controlled; when it is absent the bar keeps its own value. onOpenChange reports the id, or undefined when the panel closes.",
    "Panels are regions, not menus: they are labelled by their trigger, announced as a landmark, and contain page content. There is no focus trap, so Tab leaves the panel into the page.",
    "Every panel exists in the DOM so aria-controls names a real element, but content is rendered only while open, so a closed panel holds nothing focusable. The bar owns the trigger and panel ids (a module counter).",
    "The panel is portalled and positioned below its trigger; the host's stylesheet decides how it looks. The bundled example stylesheet lays menubars out horizontally only, so orientation vertical changes the keys, not the layout.",
    "A press outside the nav closes the panel without moving focus; Escape moves focus back to the trigger.",
  ],
  examples: [
    {
      id: "navigation-menu-basic",
      title: "Basic",
      description:
        "Three sections, each with a panel of page links. A click, Enter or ArrowDown opens a panel; hovering opens it after the delay; Escape closes it and returns focus to the trigger.",
      render() {
        const [openId, setOpenId] = useState<string | undefined>(undefined);
        return (
          <div className="stack">
            <NavigationMenu
              label="Documentation"
              items={[
                {
                  id: "learn",
                  label: "Learn",
                  content: [
                    { tag: "p", children: ["Start here, then read the guides in order."] },
                    { tag: "a", attrs: { href: "#learn-getting-started" }, children: ["Getting started"] },
                    { tag: "a", attrs: { href: "#learn-tokens" }, children: ["Design tokens"] },
                  ],
                },
                {
                  id: "components",
                  label: "Components",
                  content: [
                    { tag: "p", children: ["Every component, with its props and examples."] },
                    { tag: "a", attrs: { href: "#components-listbox" }, children: ["Listbox"] },
                    { tag: "a", attrs: { href: "#components-menu" }, children: ["Menu"] },
                  ],
                },
                {
                  id: "about",
                  label: "About",
                  content: [{ tag: "p", children: ["A small kit built on one runtime, with a React adapter only."] }],
                },
              ]}
              onOpenChange={setOpenId}
            />
            <p data-log className="muted">open: {openId ?? "none"}</p>
          </div>
        );
      },
    },
    {
      id: "navigation-menu-controlled",
      title: "Controlled",
      description:
        "With openId passed in, hovering and pressing report a requested value but the panel only changes when the host writes it back. The buttons here are the host.",
      render() {
        const navRef = useRef<NavigationMenuHandle | null>(null);
        const [openId, setOpenId] = useState<string | undefined>("components");
        return (
          <div className="stack">
            <NavigationMenu
              ref={navRef}
              label="Documentation"
              openId={openId}
              onOpenChange={setOpenId}
              items={[
                {
                  id: "learn",
                  label: "Learn",
                  content: [{ tag: "a", attrs: { href: "#learn" }, children: ["Getting started"] }],
                },
                {
                  id: "components",
                  label: "Components",
                  content: [{ tag: "a", attrs: { href: "#components" }, children: ["All components"] }],
                },
              ]}
            />
            <div className="row">
              <button type="button" onClick={() => navRef.current?.api.open("learn", { focus: true })}>
                Open Learn and focus it
              </button>
              <button type="button" onClick={() => navRef.current?.api.close({ focus: true })}>
                Close
              </button>
            </div>
            <p data-log className="muted">open: {openId ?? "none"}</p>
          </div>
        );
      },
    },
    {
      id: "navigation-menu-instant-hover",
      title: "Instant hover",
      description:
        "hoverDelay 0 opens on the first pointerenter instead of after the default 120 ms, which is useful for a bar whose panels are cheap to build.",
      render() {
        const [openId, setOpenId] = useState<string | undefined>(undefined);
        return (
          <div className="stack">
            <NavigationMenu
              label="Support"
              hoverDelay={0}
              items={[
                {
                  id: "help",
                  label: "Help",
                  content: [{ tag: "p", children: ["Hovering this trigger opens the panel immediately."] }],
                },
                {
                  id: "contact",
                  label: "Contact",
                  content: [{ tag: "p", children: ["Panel content is only rendered while open."] }],
                },
              ]}
              onOpenChange={setOpenId}
            />
            <p data-log className="muted">open: {openId ?? "none"}</p>
          </div>
        );
      },
    },
    {
      id: "navigation-menu-vertical",
      title: "Vertical",
      description:
        "orientation vertical swaps the arrow pair to Up and Down and opens on ArrowRight. The keys follow the axis that points into the panel.",
      render() {
        const [openId, setOpenId] = useState<string | undefined>(undefined);
        return (
          <div className="stack">
            <NavigationMenu
              label="Settings"
              orientation="vertical"
              items={[
                {
                  id: "account",
                  label: "Account",
                  content: [{ tag: "a", attrs: { href: "#account" }, children: ["Profile and sign-in"] }],
                },
                {
                  id: "billing",
                  label: "Billing",
                  content: [{ tag: "a", attrs: { href: "#billing" }, children: ["Invoices and payment"] }],
                },
                {
                  id: "security",
                  label: "Security",
                  content: [{ tag: "p", children: ["Two-factor authentication, sessions and recovery keys."] }],
                },
              ]}
              onOpenChange={setOpenId}
            />
            <p data-log className="muted">open: {openId ?? "none"}</p>
          </div>
        );
      },
    },
  ],
};