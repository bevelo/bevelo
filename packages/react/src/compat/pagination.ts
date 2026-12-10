/**
 * Compatibility names over Bevelo's pagination.
 */
import type { PaginationLink } from "../pagination";
import { paginationPrimitive } from "@bevelo/core";
import type {
  PaginationChangeReason,
  PrimitivePaginationApi,
  PrimitivePaginationOptions,
  PrimitivePaginationState,
} from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";

export type PaginationOptions = PrimitivePaginationOptions;
export type PaginationState = PrimitivePaginationState;
export type PaginationPrimitive = typeof paginationPrimitive;
export type PaginationPageChangeReason = PaginationChangeReason;
export type PaginationChangeOptions = {
  readonly reason?: PaginationChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type PaginationController = Controller<PrimitivePaginationApi>;
export type PaginationLinkProps = ComponentProps<typeof PaginationLink>;
export type PaginationRangeItem = number | "ellipsis-start" | "ellipsis-end";
export type PaginationRangeOptions = {
  readonly page: number;
  readonly pageCount: number;
  readonly siblings?: number | undefined;
  readonly boundaries?: number | undefined;
};
