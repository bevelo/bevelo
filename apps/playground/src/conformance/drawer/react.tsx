// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import {
  createDrawerController,
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHandle,
  DrawerOutlet,
  DrawerShortcut,
  DrawerTitle,
  DrawerTrigger,
} from "@bevelo/react/drawer";
import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  drawerFixture,
  drawerOptions,
  drawerParts,
  exposeDrawerFixture,
  recordDrawer,
} from "../../../../../e2e/conformance/fixtures/drawer";
import "./styles.css";

const controller = createDrawerController();
exposeDrawerFixture(controller);

const parts = drawerParts();

// Drawer takes the options a spec can set, except container and modal="trap-focus",
// which Bevelo does not have.
const {
  defaultOpen,
  snapPoints,
  defaultSnapPoint,
  side,
  modalAbove,
  dismissible,
  expandOnScroll,
  driver,
  modal,
  themeColor,
} = drawerOptions();
const options = {
  ...(defaultOpen === undefined ? {} : { defaultOpen }),
  ...(snapPoints === undefined ? {} : { snapPoints }),
  ...(defaultSnapPoint === undefined ? {} : { defaultSnapPoint }),
  ...(side === undefined ? {} : { side }),
  ...(modalAbove === undefined ? {} : { modalAbove }),
  ...(dismissible === undefined ? {} : { dismissible }),
  ...(expandOnScroll === undefined ? {} : { expandOnScroll }),
  ...(driver === undefined ? {} : { driver }),
  ...(themeColor === undefined ? {} : { themeColor }),
  ...(typeof modal === "boolean" ? { modal } : {}),
};

function Fixture() {
  const [action, setAction] = React.useState("");
  const [more, setMore] = React.useState(false);
  return (
    <div className="fixture">
      <button>Before</button>
      <Drawer
        controller={controller}
        {...options}
        onOpenChange={(open, reason) => recordDrawer(`drawer:${open}:${reason}`)}
        onSnapPointChange={(point, details) => recordDrawer(`${point}:${details.reason}`)}
        onDismissAttempt={(details) => recordDrawer(`attempt:${details.reason}`)}
      >
        <DrawerTrigger>{drawerFixture.trigger}</DrawerTrigger>
        {parts.outlet && (
          <DrawerOutlet
            className="outlet"
            role="region"
            aria-label={drawerFixture.outlet.label}
            controller={controller}
            keyframes={drawerFixture.outlet.keyframes}
          />
        )}
        {parts.backdrop && <DrawerBackdrop className="drawer-backdrop" />}
        <DrawerContent className="drawer">
          <DrawerHandle className="handle" aria-label={drawerFixture.handle} />
          <DrawerTitle className="title">{drawerFixture.title}</DrawerTitle>
          <DrawerDescription className="description">{drawerFixture.description}</DrawerDescription>
          {parts.field && (
            <label className="field">
              {drawerFixture.field}
              <input />
            </label>
          )}
          {parts.scroll && (
            <ul className="scroll" aria-label={drawerFixture.scroll.label} tabIndex={0}>
              {drawerFixture.scroll.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
          {parts.grow && (
            <>
              <button onClick={() => setMore(true)}>{drawerFixture.grow.button}</button>
              {more && <p className="more">{drawerFixture.grow.text}</p>}
            </>
          )}
          <div className="actions">
            <button onClick={() => setAction("submit")}>{drawerFixture.action}</button>
            <DrawerClose>{drawerFixture.close}</DrawerClose>
          </div>
          {parts.nested && (
            <Drawer onOpenChange={(open, reason) => recordDrawer(`nested:${open}:${reason}`)}>
              <DrawerTrigger>{drawerFixture.nested.trigger}</DrawerTrigger>
              {parts.backdrop && <DrawerBackdrop className="drawer-backdrop" />}
              <DrawerContent className="drawer">
                <DrawerTitle className="title">{drawerFixture.nested.title}</DrawerTitle>
                <DrawerClose>{drawerFixture.nested.close}</DrawerClose>
              </DrawerContent>
            </Drawer>
          )}
        </DrawerContent>
      </Drawer>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
      <button onClick={() => void controller.open()}>{drawerFixture.controller}</button>
      <button onClick={() => setAction("page")}>{drawerFixture.page}</button>
      {parts.shortcut && (
        <DrawerTrigger controller={controller} shortcut={drawerFixture.shortcut.keys}>
          {drawerFixture.shortcut.trigger} <DrawerShortcut />
        </DrawerTrigger>
      )}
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

export { Fixture, mount };
