type $$ComponentProps = {
    count: number;
    itemSize?: number;
    overscan?: number;
    height?: number;
    label?: string;
    renderRow?: (index: number) => unknown;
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
declare const VirtualListStrict: $$__sveltets_2_IsomorphicComponent<$$ComponentProps, {
    [evt: string]: CustomEvent<any>;
}, {
    row: {
        index: number;
    };
    empty: {};
}, {}, "">;
type VirtualListStrict = InstanceType<typeof VirtualListStrict>;
export default VirtualListStrict;
