/**
 * fumadocs-core's framework contract imports one type from Next:
 *
 *   import { StaticImport } from "next/dist/shared/lib/get-img-props";
 *
 * It is only the src type of the optional Image component that the Next adapter
 * supplies; every other framework - TanStack included - passes its own Image or
 * none at all. This app does not depend on Next, so the module is declared here
 * with the shape that is actually used, which keeps skipLibCheck off: the rest of
 * fumadocs' declarations are still checked, and the one Next-only import resolves.
 *
 * Next's own definition: string | { src: string; height: number; width: number;
 * blurDataURL?: string }.
 */
declare module "next/dist/shared/lib/get-img-props" {
  export type StaticImport =
    | string
    | { src: string; height: number; width: number; blurDataURL?: string };
}
