import type { Snippet } from "svelte";
import type { PrimitiveFactory, PrimitiveOptions } from "@bevelo/core";
type $$ComponentProps = {
    factory: PrimitiveFactory<PrimitiveOptions, unknown, unknown>;
    name: string;
    as?: string;
    index?: number;
    scope?: string;
    children?: Snippet;
    [key: string]: unknown;
};
declare const PartsPart: import("svelte").Component<$$ComponentProps, {}, "">;
type PartsPart = ReturnType<typeof PartsPart>;
export default PartsPart;
