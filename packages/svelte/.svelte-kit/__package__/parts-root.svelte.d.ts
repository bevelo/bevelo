import type { Snippet } from "svelte";
import type { PrimitiveFactory, PrimitiveOptions } from "@bevelo/core";
type $$ComponentProps = {
    factory: PrimitiveFactory<PrimitiveOptions, unknown, unknown>;
    portalled?: boolean;
    as?: string;
    children?: Snippet;
    [key: string]: unknown;
};
declare const PartsRoot: import("svelte").Component<$$ComponentProps, {}, "">;
type PartsRoot = ReturnType<typeof PartsRoot>;
export default PartsRoot;
