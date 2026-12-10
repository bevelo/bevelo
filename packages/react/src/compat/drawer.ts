// Compatibility type names for this entry.

import { drawerPrimitive } from "@bevelo/core/primitives/drawer";
import type {
  PrimitiveDrawerApi,
  PrimitiveDrawerDismissReason,
  PrimitiveDrawerOptions,
  PrimitiveDrawerSnapReason,
  PrimitiveDrawerState,
} from "@bevelo/core/primitives/drawer";
import type { SnapPoint } from "@bevelo/core/foundation/popups";
import type { ComponentProps } from "react";
import type {
  DismissAttemptDetails,
  DrawerContent,
  DrawerOutlet,
} from "../drawer";

export interface SheetPhysics {
  readonly response: number;
  readonly dampingRatio: number;
  readonly momentumDampingRatio: number;
  readonly projectionRate: number;
  readonly minFlingVelocity: number;
  readonly skipSnapPoints: boolean;
  readonly rubberBand: number;
  readonly rubberBandDimension: number | null;
  readonly touchSlop: number;
  readonly mouseSlop: number;
  readonly dim: number;
  readonly velocityHorizon: number;
}

export type DrawerDriver = "pointer" | "scroll-snap" | "auto";
export type DrawerKeyframes = Readonly<Record<string, readonly (string | number)[]>>;

export type DrawerApi = PrimitiveDrawerApi;
export type DrawerOptions = PrimitiveDrawerOptions;
export type DrawerPrimitive = typeof drawerPrimitive;
export type DrawerState = PrimitiveDrawerState;
export type DrawerBackdropState = PrimitiveDrawerState;
export type DrawerContentState = PrimitiveDrawerState;
export type DrawerHandleState = PrimitiveDrawerState;
export type DrawerOutletState = PrimitiveDrawerState;
export type DrawerDismissReason = PrimitiveDrawerDismissReason;
export type DrawerOpenChangeReason = PrimitiveDrawerDismissReason;
export type DrawerPayloadChangeReason = "trigger-press" | "shortcut" | "imperative";
export type DrawerSnapPointChangeReason = PrimitiveDrawerSnapReason;
export type DrawerDismissAttemptDetails = DismissAttemptDetails;
export type DrawerContentProps = ComponentProps<typeof DrawerContent>;
export type DrawerOutletProps = ComponentProps<typeof DrawerOutlet>;

export type { SnapPoint };

/** Physics presets for a sheet drawer. */
export const sheetPhysics = {
  ios: {
    response: 0.34,
    dampingRatio: 1,
    momentumDampingRatio: 0.88,
    projectionRate: 0.99,
    minFlingVelocity: 0.5,
    skipSnapPoints: true,
    rubberBand: 1.9,
    rubberBandDimension: 24,
    touchSlop: 8,
    mouseSlop: 4,
    dim: 0.2,
    velocityHorizon: 70,
  },
} satisfies Readonly<Record<string, SheetPhysics>>;
