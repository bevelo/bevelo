/** @stable */
import type { ReactNode } from "react";
// Subpath entry for `@bevelo/react/primitive`, adding the headless parts
// factory alongside the primitive element utilities without introducing a
// circular import inside `./primitive`.
export * from "./primitive";
export { createParts, usePart } from "./headless";
export type {
  HeadlessPartComponent,
  HeadlessPartProps,
  HeadlessParts,
  HeadlessRootProps,
  HeadlessRootPropsOf,
  PartHandle,
} from "./headless";

export { mergeProps, renderElement } from "./primitive";
export { usePrimitive } from "./headless";
export type { PartProps, RenderProp } from "./primitive";
export type { HeadlessHandle as PrimitiveHandle } from "./headless";
export type Parts = Record<string, (props: Record<string, unknown>) => ReactNode>;
export type PartComponent = (props: Record<string, unknown>) => ReactNode;
export type GenericPartComponent<
  Props extends object = Record<string, unknown>,
  State = unknown,
> = (props: Props, state: State) => ReactNode;
