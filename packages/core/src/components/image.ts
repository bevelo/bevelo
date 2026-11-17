// An image: a responsive picture with a frame, a load state and a fallback.
//
// The lifecycle is a signal rather than a machine, for the same reason avatar's is:
// loading, loaded and error are things the browser said, not decisions this
// component makes. Error is terminal — a late load from the previous source must
// not bring the picture back — and a status the host declares is a correction that
// wins. The text alternative follows the state: a picture that failed still needs
// its alternative, so the root becomes role=img named by the alt and the fallback
// (or the alt text) is painted where the picture would be. The rejected
// alternative was an empty frame: a named image containing nothing.
//
// The frame's shape is only written when both numbers are usable; a width without
// a height is an intrinsic size, not an aspect.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { defineComponent, prop, propSlot } from "../component";
import type { Slots } from "../component";
import type { Child, Description } from "../render";

export type ImageStatus = "loading" | "loaded" | "error";

export const image = defineComponent({
  name: "image",
  props: {
    /** Image URL; an empty string means "there is no picture". */
    src: prop.text(""),
    /** The image's text alternative. */
    alt: prop.text(""),
    /** Intrinsic width in pixels; 0 means unknown. */
    width: prop.number(0),
    /** Intrinsic height in pixels; 0 means unknown. */
    height: prop.number(0),
    fit: prop.choice(["cover", "contain", "fill"] as const, "cover"),
    /** Whether the browser may defer the fetch. */
    loading: prop.boolean(true),
    srcset: prop.text(""),
    sizes: prop.text(""),
    /** The host's starting lifecycle state; the image events own it after that. */
    status: prop.data<ImageStatus>(),
    onStatusChange: prop.fn<(status: ImageStatus) => void>(),
    /** Painted instead of the picture when it fails; the alt text otherwise. */
    fallback: prop.list<Child>([]),
  },
  setup({ props, scope, signal }) {
    const start = props.peek();
    const status = signal<ImageStatus>(start.status ?? (start.src === "" ? "error" : "loading"));
    // The fallback part is the `fallback` slot's node: an adapter that owns React
    // nodes mounts them there once the frame is showing the fallback.
    const slots: Slots = {};
    let lastSrc = start.src;
    let lastDeclared = start.status;
    let element: HTMLImageElement | undefined;

    const notify = (next: ImageStatus): void => {
      if (status.peek() === next) {
        return;
      }
      status.set(next);
      props.peek().onStatusChange?.(next);
    };

    const onLoad = (): void => {
      // A load after an error is a race from the previous source, not permission
      // to come back: the component promised not to retry.
      if (status.peek() === "error") {
        return;
      }
      notify("loaded");
    };
    const onError = (): void => {
      notify("error");
    };

    /** Attaches the listener pair to one image and leaves the previous one
     * alone; undefined detaches. */
    const bind = (next: HTMLImageElement | undefined): void => {
      if (element === next) {
        return;
      }
      element?.removeEventListener("load", onLoad);
      element?.removeEventListener("error", onError);
      element = next;
      element?.addEventListener("load", onLoad);
      element?.addEventListener("error", onError);
    };

    // One ref per instance: the renderer only calls a ref again when its identity
    // changes, so the listener pair is attached once and removed with the node.
    const imageRef = (node: Element | null): void => {
      bind(node instanceof HTMLImageElement ? node : undefined);
    };

    // The source is applied first and the declared status second, which is the
    // reverse of avatar's order and deliberate: a status that arrives together
    // with a new source describes the new source (a cached picture the host
    // already knows is loaded), so the declaration is the later word rather than
    // the earlier one.
    scope.effect(() => {
      const p = props();
      if (p.src !== lastSrc) {
        lastSrc = p.src;
        notify(p.src === "" ? "error" : "loading");
      }
      if (p.status !== lastDeclared) {
        lastDeclared = p.status;
        notify(p.status ?? (p.src === "" ? "error" : "loading"));
      }
    });

    return {
      slots,
      api: {
        get status(): ImageStatus {
          return status();
        },
      },
      mount(root) {
        const current = root.querySelector("img");
        if (current instanceof HTMLImageElement) {
          bind(current);
        }
        return () => {
          bind(undefined);
        };
      },
      view() {
        const p = props();
        const current = status();
        const framed = Number.isFinite(p.width) && p.width > 0 && Number.isFinite(p.height) && p.height > 0;
        const shape = framed ? "aspect-ratio: " + String(p.width) + " / " + String(p.height) : undefined;
        const failed = current === "error" || p.src === "";
        const children: Child[] = [];
        if (!failed) {
          children.push({
            tag: "img",
            attrs: {
              src: p.src,
              // An empty alt makes the picture decorative; the wrapper then has
              // no name either, which is the point of a decorative image.
              alt: p.alt,
              srcset: p.srcset === "" ? undefined : p.srcset,
              sizes: p.sizes === "" ? undefined : p.sizes,
              width: framed ? p.width : undefined,
              height: framed ? p.height : undefined,
              loading: p.loading ? "lazy" : "eager",
              decoding: "async",
              draggable: "false",
              "data-slot": "image-content",
              "data-part": "image",
              style: framed
                ? "display: block; width: 100%; height: 100%; object-fit: " + p.fit
                : "display: block; max-width: 100%; height: auto; object-fit: " + p.fit,
            },
            ref: imageRef,
          });
        } else {
          const fallbackContent: readonly Child[] =
            p.fallback.length > 0 ? p.fallback : p.alt === "" ? [] : [p.alt];
          children.push(
            propSlot(slots, "fallback", {
              tag: "span",
              attrs: {
                "data-slot": "image-fallback",
                "data-part": "fallback",
                // The alternative is the root's name in this state, so the visible
                // copy would repeat it.
                "aria-hidden": "true",
              },
              children: [...fallbackContent],
            }),
          );
        }
        return {
          tag: "div",
          attrs: {
            "data-slot": "image",
            "data-part": "frame",
            "data-state": current,
            "data-fit": p.fit,
            style: shape,
            role: failed && p.alt !== "" ? "img" : undefined,
            "aria-label": failed && p.alt !== "" ? p.alt : undefined,
          },
          children,
        };
      },
    };
  },
});
