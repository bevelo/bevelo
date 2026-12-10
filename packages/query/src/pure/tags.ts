// TanStack Query-compatible data-tag symbols, unset marker, and server environment flag.
// @experimental

/** Phantom data-type symbol used by TanStack Query's `DataTag`. */
export const dataTagSymbol: unique symbol = Symbol("dataTagSymbol");
export type dataTagSymbol = typeof dataTagSymbol;

/** Phantom error-type symbol used by TanStack Query's `DataTag`. */
export const dataTagErrorSymbol: unique symbol = Symbol("dataTagErrorSymbol");
export type dataTagErrorSymbol = typeof dataTagErrorSymbol;

/** Default error-marker value used by TanStack Query's `DataTag`. */
export const unsetMarker: unique symbol = Symbol("unsetMarker");
export type UnsetMarker = typeof unsetMarker;
