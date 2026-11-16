// An avatar: an image plus an initials fallback, driven by the image's own
// load and error events.
//
// The only state the component owns is the image lifecycle. Everything else —
// name, size, which source to show — arrives as a prop, and the fallback is
// derived from it: initials are shown exactly when there is no picture to
// paint, so a host never has to keep a second flag in sync with the load state.
//
// The image lifecycle is a small machine in spirit, but a machine would add a
// state layer whose only transitions are "the browser told us something", so it
// stays a signal: loading -> loaded, loading -> error, and error is terminal.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import { initials } from "../foundation/text";
import type { Child, Description } from "../render";

// The initials rule lives in the foundation (../foundation/text), where a host
// can use it without an avatar; the name this component already published stays
// importable from here.
export { initials } from "../foundation/text";

/** What the image is doing right now. */
export type AvatarStatus = "loading" | "loaded" | "error";

/** The three sizes the stylesheet has rules for. */
export type AvatarSize = "sm" | "md" | "lg";

export const avatar = defineComponent({
  name: "avatar",
  props: {
    /** Image URL; an empty string means "there is no picture". */
    src: prop.text(""),
    /** The image's text alternative. Empty makes the image decorative. */
    alt: prop.text(""),
    /** The person's name; its initials are the fallback and its text the label. */
    name: prop.text(""),
    size: prop.choice(["sm", "md", "lg"], "md"),
    /** The host's starting lifecycle state; the image events own it after that. */
    status: prop.data<AvatarStatus>(),
    /** Whether the image is fetched lazily (the default) or eagerly. */
    loading: prop.boolean(true),
    /** Called when the image lifecycle changes, never for the initial state. */
    onStatusChange: prop.fn<(status: AvatarStatus) => void>(),
    /** Composed mode: the host places the part components, so the component
     * renders its image and its fallback as two parts at once - each carries
     * its own hidden flag - instead of choosing one of them. The React
     * composition root sets it; a host writing its own adapter sets it too. */
    parts: prop.boolean(false),
  },
  setup({ props, scope, signal }) {
    const start = props.peek();
    const status = signal<AvatarStatus>(
      start.status ?? (start.src === "" ? "error" : "loading"),
    );
    let lastSrc = start.src;
    let lastDeclared = start.status;
    let image: HTMLImageElement | undefined;

    const notify = (next: AvatarStatus): void => {
      if (status.peek() === next) {
        return;
      }
      status.set(next);
      props.peek().onStatusChange?.(next);
    };

    const onLoad = (): void => {
      // A source that errored is finished. A load event after the error is a
      // race from the previous source, not permission to go back online: the
      // component promised not to retry.
      if (status.peek() === "error") {
        return;
      }
      notify("loaded");
    };

    const onError = (): void => {
      notify("error");
    };

    const detachImage = (): void => {
      if (!image) {
        return;
      }
      image.removeEventListener("load", onLoad);
      image.removeEventListener("error", onError);
      image = undefined;
    };

    const attachImage = (element: HTMLImageElement): void => {
      if (image === element) {
        return;
      }
      detachImage();
      image = element;
      element.addEventListener("load", onLoad);
      element.addEventListener("error", onError);
    };

    // Stable identity: the renderer re-runs a ref when its identity changes, so
    // one function per instance means a listener is attached once per image
    // element and detached exactly when the element leaves the tree.
    const imageRef = (element: Element | null): void => {
      if (element instanceof HTMLImageElement) {
        attachImage(element);
      } else {
        detachImage();
      }
    };

    // A different source is a new attempt, and a host-declared status is a
    // correction of the current one. Both arrive through props, so both are
    // handled here rather than in the view, which must stay pure.
    scope.effect(() => {
      const p = props();
      if (p.status !== lastDeclared) {
        lastDeclared = p.status;
        notify(p.status ?? (p.src === "" ? "error" : "loading"));
      }
      if (p.src !== lastSrc) {
        lastSrc = p.src;
        notify(p.src === "" ? "error" : "loading");
      }
    });

    return {
      api: {
        get status(): AvatarStatus {
          return status();
        },
        get initials(): string {
          return initials(props.peek().name);
        },
      },
      mount(element) {
        const current = element.querySelector("img");
        if (current instanceof HTMLImageElement) {
          attachImage(current);
        }
        return () => {
          detachImage();
        };
      },
      view() {
        const p = props();
        const current = status();
        const namedLabel = p.alt === "" && p.name !== "";
        const label = p.alt !== "" ? p.alt : p.name;
        // No source or a failed one is exactly the case the fallback exists
        // for; there is no third state in which both would be absent.
        const showImage = p.src !== "" && current !== "error";
        const showInitials = !showImage;
        // The name labels the root only when no image alt already does: one
        // label, announced once, is what makes "AL" mean "Ada Lovelace".
        const labelledRoot = label !== "" && (!showImage || namedLabel);
        // Composed mode renders both parts at once and says which one is on
        // screen with hidden: the host commissioned both, so neither may
        // vanish from the tree - a part that disappeared would be a part the
        // host cannot place. The image's own load and error events carry the
        // lifecycle in that mode, because the <img> on screen is the host's
        // node, not this instance's.
        const composed = p.parts;
        const children: Child[] = [];

        if (showImage || (composed && p.src !== "")) {
          const image: Description = {
            tag: "img",
            attrs: {
              src: p.src,
              // alt="" plus aria-hidden when the name is the label: the picture
              // is decorative in that case, and announcing "image" after the
              // name would repeat the person without adding information.
              alt: p.alt === "" ? "" : p.alt,
              "aria-hidden": p.alt === "" ? "true" : undefined,
              loading: p.loading ? "lazy" : "eager",
              decoding: "async",
              draggable: "false",
              hidden: composed && !showImage ? true : undefined,
              "data-part": "image",
              "data-slot": "avatar-image",
            },
          };
          if (composed) {
            image.on = { load: onLoad, error: onError };
          } else {
            image.ref = imageRef;
          }
          children.push(image);
        }

        if (showInitials || composed) {
          children.push({
            tag: "span",
            attrs: {
              "data-part": "initials",
              "data-slot": "avatar-fallback",
              hidden: composed && showImage ? true : undefined,
              // The initials repeat the label the root (or the image) already
              // carries, so they are never announced twice.
              "aria-hidden": "true",
            },
            children: [initials(p.name)],
          });
        }

        return {
          tag: "div",
          attrs: {
            "data-part": "avatar",
            "data-slot": "avatar",
            "data-state": current,
            "data-size": p.size,
            role: labelledRoot ? "img" : undefined,
            "aria-label": labelledRoot ? label : undefined,
          },
          children,
        };
      },
    };
  },
});
