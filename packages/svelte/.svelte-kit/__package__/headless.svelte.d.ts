import type { PartAddress, PrimitiveFactory, PrimitiveInput, PrimitivePart } from "@bevelo/core";
/** Provide a custom portal target container for descendant Svelte overlays. */
export declare function setPortalTarget(target: () => HTMLElement | undefined): void;
/** Read the nearest ancestor portal target, if provided during component init. */
export declare function getPortalTarget(): (() => HTMLElement | undefined) | undefined;
export interface PrimitiveHandle<Api = unknown> {
    readonly instance: {
        update(options: PrimitiveInput<never>): void;
        subscribe(notify: () => void): () => void;
        subscribeLive(notify: () => void): () => void;
        subscribePart(name: string, notify: () => void, address?: number | PartAddress): () => void;
        keep(): void;
        release(): void;
        dispose(): void;
        get(): unknown;
        part(name: string, address?: number | PartAddress): PrimitivePart | undefined;
    };
    readonly api: Api;
    /** Reactive revision: read it in derived state or a template to track the machine. */
    readonly revision: number;
    /** The root part's state, or the machine state when there is no root. */
    readonly state: unknown;
    part(name: string, address?: number | PartAddress): PrimitivePart | undefined;
}
type OptionsSource = () => Record<string, unknown>;
/** Creates the instance and keeps it fed. The options source re-runs in an
 * effect, so any `$props` it reads stay live; an `undefined` value is absence
 * and never overrides a default, while a previously seen option that disappears
 * is resent as `undefined`. */
export declare function usePrimitive<Api = unknown>(primitive: PrimitiveFactory<never, unknown, Api>, options: OptionsSource, explicitIdSeed?: string): PrimitiveHandle<Api>;
/**
 * One part as spreadable element props. Attributes pass as they are (dropping
 * `undefined` and `false`; `true` collapses to the empty string). Listeners
 * become Svelte event props; host listeners run first so `preventDefault()`
 * cleanly vetoes kit handlers.
 */
export declare function partProps(part: PrimitivePart | undefined, host?: Record<string, unknown>): Record<string, unknown>;
/** Svelte action attaching Core's `bindPart` (`slot.bind`, `slot.live`, `agent`). */
export declare function bindPartAction(node: HTMLElement, params: {
    readonly handle: PrimitiveHandle<unknown>;
    readonly name: string;
    readonly address?: PartAddress;
    readonly revision?: number;
}): {
    update(next: {
        readonly handle: PrimitiveHandle<unknown>;
        readonly name: string;
        readonly address?: PartAddress;
        readonly revision?: number;
    }): void;
    destroy(): void;
};
/** The portal as a Svelte action, honoring ancestor `setPortalTarget` if set. */
export declare function portal(node: HTMLElement, explicit?: HTMLElement): {
    destroy(): void;
};
export {};
