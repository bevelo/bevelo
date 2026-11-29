// The pure logic of the `sidebar` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// A sidebar: a collapsible navigation shell.
//
// The shell owns the open state and the landmark; the host owns everything in it
// and the control that toggles it, because the toggle lives in a header the shell
// does not render. api.toggle() reports the change, and a keyboard shortcut is the
// host's to bind: this kit's components take the document as a parameter, so a
// global Cmd+B binding inside a component would be the one global it forbids.
// The rejected alternative was the reference's provider that binds that shortcut
// itself and keeps the state in a cookie, which is two globals in a component.
//
// A collapsed offcanvas sidebar is hidden and inert rather than moved off screen:
// a nav that is still in the tab order behind the edge of the window is a keyboard
// trap nobody can see. Collapsed-to-icons keeps the content mounted, because there
// the links are still on screen; the stylesheet hides their labels.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.


export type SidebarStates = "expanded" | "collapsed";

export interface SidebarEvents {
  open: undefined;
  close: undefined;
  toggle: undefined;
  set: { open: boolean };
}

