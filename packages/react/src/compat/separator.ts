/**
 * Compatibility names over Bevelo's separator.
 *
 * Every alias here points at the type that describes the same thing, so a
 * project can swap the import path and keep its annotations.
 */
import { separatorPrimitive } from "@bevelo/core";
import type {
  PrimitiveSeparatorOptions,
  PrimitiveSeparatorOrientation,
  PrimitiveSeparatorState,
} from "@bevelo/core";

export type SeparatorOptions = PrimitiveSeparatorOptions;
export type SeparatorOrientation = PrimitiveSeparatorOrientation;
export type SeparatorState = PrimitiveSeparatorState;
export type SeparatorPrimitive = typeof separatorPrimitive;
