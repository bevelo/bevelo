import {
  createDrawerController,
  Drawer,
  DrawerBackdrop,
  DrawerContent,
  DrawerHandle,
  DrawerOutlet,
  DrawerTitle,
  DrawerTrigger,
} from "@bevelo/react/drawer";
import type { DrawerProps } from "@bevelo/react/drawer";
import * as React from "react";
import { createRoot } from "react-dom/client";
import "../drawer/styles.css";

// A drawer whose props the spec sets at run time through `window.host.set`, for
// what a host can do to an open drawer: hold a value, refuse a change, resize,
// move or remove it. The panel scrolls itself when `lines` overflow it.

interface HostState {
  readonly mounted: boolean;
  readonly second: boolean;
  /** Renders a third drawer inside a right to left part of the page. */
  readonly rtlSide: "start" | "end" | "";
  readonly outlet: boolean;
  readonly refuseClose: boolean;
  readonly refuseSnap: boolean;
  readonly lines: number;
  readonly field: boolean;
  readonly height: string;
  readonly props: Partial<DrawerProps>;
}

const controller = createDrawerController();
const log: string[] = [];

function Fixture() {
  const [state, setState] = React.useState<HostState>({
    mounted: true,
    second: false,
    rtlSide: "",
    outlet: true,
    refuseClose: false,
    refuseSnap: false,
    lines: 3,
    field: false,
    height: "",
    props: {},
  });
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    Object.assign(window, {
      host: {
        set: (patch: Partial<HostState>) => setState((current) => ({ ...current, ...patch })),
        open: () => setOpen(true),
        controller,
        log,
      },
    });
  }, []);
  // A new array on every render, as a host that writes the points inline passes.
  const snapPoints = state.props.snapPoints === undefined ? undefined : [...state.props.snapPoints];
  return (
    <div className="fixture">
      <button>Before</button>
      <button onClick={() => log.push("page")}>Page action</button>
      {state.outlet && (
        <DrawerOutlet
          data-testid="outlet"
          controller={controller}
          keyframes={{ scale: [1, 0.9] }}
        />
      )}
      {state.mounted && (
        <Drawer
          {...state.props}
          snapPoints={snapPoints}
          controller={controller}
          open={open}
          onOpenChange={(next, reason) => {
            log.push(`open:${next}:${reason}`);
            if (next || !state.refuseClose) setOpen(next);
          }}
          onDismissAttempt={(details) => log.push(`attempt:${details.reason}`)}
          onSnapPointChange={(point, details) => {
            log.push(`snap:${point}:${details.reason}`);
            if (state.refuseSnap) details.cancel();
          }}
        >
          <DrawerBackdrop className="drawer-backdrop" />
          <DrawerContent
            className="drawer"
            style={{ overflow: "auto", ...(state.height === "" ? {} : { height: state.height }) }}
          >
            <DrawerHandle className="handle" aria-label="Resize" />
            <DrawerTitle className="title">First</DrawerTitle>
            {Array.from({ length: state.lines }, (_, index) => (
              <p key={index}>Line {index + 1}</p>
            ))}
            {state.field && <input aria-label="Note" />}
          </DrawerContent>
        </Drawer>
      )}
      {state.rtlSide !== "" && (
        <div dir="rtl">
          <Drawer
            side={state.rtlSide}
            onOpenChange={(next, reason) => log.push(`rtl:${next}:${reason}`)}
          >
            <DrawerTrigger>Open rtl</DrawerTrigger>
            <DrawerContent className="drawer" style={{ width: 300 }}>
              <DrawerTitle className="title">Rtl</DrawerTitle>
            </DrawerContent>
          </Drawer>
        </div>
      )}
      {state.second && (
        <Drawer defaultOpen>
          <DrawerContent className="drawer">
            <DrawerTitle className="title">Second</DrawerTitle>
          </DrawerContent>
        </Drawer>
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
