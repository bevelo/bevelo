import { Button, Sidebar } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "sidebar",
  title: "Sidebar",
  description:
    "A collapsible navigation shell. It owns the open state and the landmark; the host owns everything inside it and the control that toggles it, because the toggle normally lives in a header the shell does not render.",
  notes: [
    "The shell renders a <nav> with an accessible name (label, default 'Navigation') when open. That is the landmark a screen reader uses to jump to the navigation, so the label must say what the links are for.",
    "collapsible=offcanvas hides and inerts the panel when closed. A nav that is merely moved off-screen is still in the tab order, which is a keyboard trap nobody can see.",
    "collapsible=icon keeps the content mounted and hides only the labels, because the icons are still on screen and still clickable.",
    "The toggle is the host's: bind Sidebar's open state to your own button. The kit takes the document as a parameter everywhere, so a component that bound Cmd+B itself would be the one global the kit forbids.",
    "open is controlled when present; defaultOpen is the uncontrolled fallback. Every request is reported through onOpenChange so the host can keep its own copy in step.",
  ],
  examples: [
    {
      id: "sidebar-basic",
      title: "Open by default",
      description:
        "A navigation shell with three links. The shell is a named navigation landmark, so a screen reader can jump straight to it.",
      render() {
        return (
          <Sidebar label="Workspace navigation">
            <ul className="stack">
              <li>Home</li>
              <li>Projects</li>
              <li>Settings</li>
            </ul>
          </Sidebar>
        );
      },
    },
    {
      id: "sidebar-collapsed",
      title: "Icon rail",
      description:
        "collapsible=icon keeps the links mounted and hides their labels, which is the state a rail is in when the window is narrow. The links are still reachable, so the landmark stays useful.",
      render() {
        return (
          <Sidebar label="Workspace navigation" collapsible="icon" defaultOpen={false}>
            <ul className="stack">
              <li>Home</li>
              <li>Projects</li>
              <li>Settings</li>
            </ul>
          </Sidebar>
        );
      },
    },
    {
      id: "sidebar-toggle",
      title: "With the host's own toggle",
      description:
        "The shell reports every open request; the button below is the host's, so the shortcut and the storage stay where the app already keeps them.",
      render() {
        return (
          <div className="stack">
            <Button label="Toggle navigation" />
            <Sidebar label="Workspace navigation" side="right">
              <ul className="stack">
                <li>Activity</li>
                <li>Members</li>
              </ul>
            </Sidebar>
          </div>
        );
      },
    },
  ],
};
