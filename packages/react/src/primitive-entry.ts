// Subpath entry for `@bevelo/react/primitive`, adding the headless parts
// factory alongside the primitive element utilities without introducing a
// circular import inside `./primitive`.
export * from "./primitive";
export { createParts, usePart } from "./headless";
export type {
  HeadlessPartProps,
  HeadlessParts,
  HeadlessRootProps,
  HeadlessRootPropsOf,
} from "./headless";
