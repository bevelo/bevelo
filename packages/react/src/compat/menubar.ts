/**
 * Compatibility names over Bevelo's menubar.
 */
import { menubarPrimitive } from "@bevelo/core";
import type {
  PrimitiveMenubarApi,
  PrimitiveMenubarOptions,
  PrimitiveMenubarState,
} from "@bevelo/core";
import type { Controller } from "../controller";

export type MenubarOrientation = "horizontal" | "vertical";
export type MenubarOptions = PrimitiveMenubarOptions;
export type MenubarState = PrimitiveMenubarState;
export type MenubarApi = PrimitiveMenubarApi;
export type MenubarPrimitive = typeof menubarPrimitive;
export type MenubarController = Controller<PrimitiveMenubarApi>;
export interface MenubarMember {
  isOpen(): boolean;
  disabled(): boolean;
  open(options: {
    readonly focus: "first" | "last" | "popup";
    readonly reason: string;
    readonly event?: Event | undefined;
  }): void;
  close(options: {
    readonly reason: string;
    readonly event?: Event | undefined;
    readonly focus: boolean;
  }): boolean;
}
