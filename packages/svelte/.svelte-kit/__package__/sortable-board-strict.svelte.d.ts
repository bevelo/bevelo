import type { PrimitiveSortableBoardContainerInput } from "@bevelo/core/primitives/sortable-board-strict";
type $$ComponentProps = {
    containers: readonly PrimitiveSortableBoardContainerInput[];
    multiSelect?: boolean;
    selectedIds?: readonly string[];
    activationDistance?: number;
    settleDurationMs?: number;
    activationDelayMs?: number;
    handleOnly?: boolean;
    dragOverlay?: boolean;
    disabled?: boolean;
    label?: string;
    id?: string;
    keyboardInstructions?: string;
    reducedMotion?: boolean;
    onBoardChange?: (containers: readonly PrimitiveSortableBoardContainerInput[]) => void;
    onSelectionChange?: (ids: string[]) => void;
};
interface $$__sveltets_2_IsomorphicComponent<Props extends Record<string, any> = any, Events extends Record<string, any> = any, Slots extends Record<string, any> = any, Exports = {}, Bindings = string> {
    new (options: import('svelte').ComponentConstructorOptions<Props>): import('svelte').SvelteComponent<Props, Events, Slots> & {
        $$bindings?: Bindings;
    } & Exports;
    (internal: unknown, props: Props & {
        $$events?: Events;
        $$slots?: Slots;
    }): Exports & {
        $set?: any;
        $on?: any;
    };
    z_$$bindings?: Bindings;
}
type $$__sveltets_2_PropsWithChildren<Props, Slots> = Props & (Slots extends {
    default: any;
} ? Props extends Record<string, never> ? any : {
    children?: any;
} : {});
declare const SortableBoardStrict: $$__sveltets_2_IsomorphicComponent<$$__sveltets_2_PropsWithChildren<$$ComponentProps, {
    default: {};
}>, {
    [evt: string]: CustomEvent<any>;
}, {
    default: {};
}, {}, "">;
type SortableBoardStrict = InstanceType<typeof SortableBoardStrict>;
export default SortableBoardStrict;
