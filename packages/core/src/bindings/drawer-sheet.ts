// The sheet a drawer runs on when it is given one: snap points, spring motion,
// drag and effects. An adapter passes `drawerSheet` as the drawer's `sheet`
// option. The primitive knows only this interface, so a drawer without a sheet
// does not ship the engine.
//
// @stable — follows semver.

import {
  bindDrawerBackdrop,
  bindDrawerSheetPanel,
  bindDrawerViewport,
  drawerExitMotion,
  drawerLayerHost,
  drawerNudge,
  drawerSnapTo,
  syncDrawerSheet,
} from "./drawer-engine";

export { clearOutlet as clearDrawerOutlet } from "./drawer-effects";

/** The engine of a drawer in sheet mode, as the primitive calls it. */
export interface DrawerSheet {
  readonly bindBackdrop: typeof bindDrawerBackdrop;
  readonly bindPanel: typeof bindDrawerSheetPanel;
  readonly bindViewport: typeof bindDrawerViewport;
  /** Reacts to a commit. */
  readonly sync: typeof syncDrawerSheet;
  readonly exitMotion: typeof drawerExitMotion;
  readonly layerHost: typeof drawerLayerHost;
  readonly nudge: typeof drawerNudge;
  readonly snapTo: typeof drawerSnapTo;
}

export const drawerSheet: DrawerSheet = {
  bindBackdrop: bindDrawerBackdrop,
  bindPanel: bindDrawerSheetPanel,
  bindViewport: bindDrawerViewport,
  sync: syncDrawerSheet,
  exitMotion: drawerExitMotion,
  layerHost: drawerLayerHost,
  nudge: drawerNudge,
  snapTo: drawerSnapTo,
};
