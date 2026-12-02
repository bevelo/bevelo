// The Svelte headless runtime: the mirror of Vue's `headless.ts`, in runes.
//
// A primitive instance is renderer-free; this module owns the three things a
// Svelte adapter needs from it:
//
// - `usePrimitive` creates the instance, keeps its options current as props
//   change (including resending `undefined` when a previously supplied prop is
//   removed), injects `idSeed`, and exposes a reactive `revision`.
// - `partProps` turns one part into spreadable element props: attributes as
//   they are, listeners as Svelte's lowercase event props, host props merged
//   with host-first listener chaining (host `preventDefault()` vetoes kit).
// - `bindPartAction` connects mounted DOM elements to Core's `bindPart` (`slot.bind`,
//   `slot.live`, and `agent.ts` registration).
//
// @internal — the adapters are the public surface.
// @experimental — the strict adapter surface follows the primitives; it becomes @stable when they do.
import { getContext, onDestroy, setContext, untrack } from "svelte";
import { createSubscriber } from "svelte/reactivity";
import { bindPart, layerRoot, unwatched } from "@bevelo/core";
const PORTAL_TARGET_KEY = Symbol("ui-kit.svelte.portal-target");
let nextSeed = 0;
/** Provide a custom portal target container for descendant Svelte overlays. */
export function setPortalTarget(target) {
    setContext(PORTAL_TARGET_KEY, target);
}
/** Read the nearest ancestor portal target, if provided during component init. */
export function getPortalTarget() {
    try {
        return getContext(PORTAL_TARGET_KEY);
    }
    catch {
        return undefined;
    }
}
/** Creates the instance and keeps it fed. The options source re-runs in an
 * effect, so any `$props` it reads stay live; an `undefined` value is absence
 * and never overrides a default, while a previously seen option that disappears
 * is resent as `undefined`. */
export function usePrimitive(primitive, options, explicitIdSeed) {
    const sanitizedExplicit = explicitIdSeed?.replace(/[^a-zA-Z0-9_-]/gu, "");
    const idSeed = sanitizedExplicit !== undefined && sanitizedExplicit !== ""
        ? sanitizedExplicit
        : `sv${(nextSeed += 1)}`;
    const seedsIds = primitive.optionNames.includes("idSeed");
    const initial = {};
    const seen = new Set();
    for (const [key, value] of Object.entries(options())) {
        if (value !== undefined) {
            seen.add(key);
            initial[key] = value;
        }
    }
    if (seedsIds && initial["idSeed"] === undefined) {
        initial["idSeed"] = idSeed;
    }
    const instance = unwatched(() => primitive(initial));
    let revision = $state(0);
    const unsubscribe = instance.subscribe(() => {
        untrack(() => {
            revision += 1;
        });
    });
    const partSubscribers = new Map();
    const trackPart = (name, address) => {
        const key = typeof address === "number"
            ? `${name}:${address}:`
            : `${name}:${address?.index ?? ""}:${address?.scope ?? ""}`;
        let subscribe = partSubscribers.get(key);
        if (subscribe === undefined) {
            subscribe = createSubscriber((update) => instance.subscribePart(name, () => update(), address));
            partSubscribers.set(key, subscribe);
        }
        subscribe();
    };
    if (typeof document !== "undefined") {
        instance.keep();
    }
    $effect(() => {
        const given = options();
        const payload = {};
        for (const key of Object.keys(given)) {
            const value = given[key];
            if (value !== undefined) {
                seen.add(key);
                payload[key] = value;
            }
        }
        for (const key of seen) {
            if (!(key in payload)) {
                payload[key] = undefined;
            }
        }
        if (seedsIds && payload["idSeed"] === undefined) {
            payload["idSeed"] = idSeed;
        }
        instance.update(payload);
    });
    onDestroy(() => {
        unsubscribe();
        partSubscribers.clear();
        instance.release();
        instance.dispose();
    });
    return {
        instance,
        api: instance.api,
        get revision() {
            return revision;
        },
        get state() {
            revision;
            return instance.part("root")?.state ?? instance.get();
        },
        part(name, address) {
            trackPart(name, address);
            return instance.part(name, address);
        },
    };
}
/** Svelte's event prop for one of the kernel's lowercase event names. */
function eventProp(name) {
    return "on" + name;
}
/**
 * One part as spreadable element props. Attributes pass as they are (dropping
 * `undefined` and `false`; `true` collapses to the empty string). Listeners
 * become Svelte event props; host listeners run first so `preventDefault()`
 * cleanly vetoes kit handlers.
 */
export function partProps(part, host = {}) {
    const props = {};
    if (part !== undefined) {
        for (const [key, value] of Object.entries(part.attrs)) {
            if (value === undefined || value === false)
                continue;
            props[key] = value === true ? "" : value;
        }
        for (const [event, listener] of Object.entries(part.on)) {
            if (typeof listener === "function") {
                props[eventProp(event)] = listener;
            }
        }
    }
    for (const [key, value] of Object.entries(host)) {
        if (value === undefined)
            continue;
        if (key === "class" && props["class"] !== undefined) {
            props["class"] = String(props["class"]) + " " + String(value);
            continue;
        }
        const existing = props[key];
        if (key.startsWith("on") && typeof value === "function" && typeof existing === "function") {
            const kit = existing;
            const hostListener = value;
            props[key] = (event) => {
                const prevented = () => event?.defaultPrevented === true;
                const wasPrevented = prevented();
                hostListener(event);
                if (!wasPrevented && prevented()) {
                    return;
                }
                kit(event);
            };
            continue;
        }
        props[key] = value;
    }
    return props;
}
/** Svelte action attaching Core's `bindPart` (`slot.bind`, `slot.live`, `agent`). */
export function bindPartAction(node, params) {
    let current = params;
    let bound = bindPart(current.handle.instance, current.name, node, current.address, { attaches: "all" });
    return {
        update(next) {
            if (next.handle !== current.handle || next.name !== current.name) {
                bound.dispose();
                current = next;
                bound = bindPart(current.handle.instance, current.name, node, current.address, { attaches: "all" });
            }
            else {
                current = next;
                bound.sync(next.address);
            }
        },
        destroy() {
            bound.dispose();
        },
    };
}
/** The portal as a Svelte action, honoring ancestor `setPortalTarget` if set. */
export function portal(node, explicit) {
    const fromContext = getPortalTarget()?.();
    const target = explicit ?? fromContext ?? layerRoot(node.ownerDocument ?? document);
    target.append(node);
    return {
        destroy() {
            node.remove();
        },
    };
}
