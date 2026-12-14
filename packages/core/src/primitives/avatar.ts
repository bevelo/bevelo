// The avatar primitive: an image lifecycle plus the two parts a host paints.
//
// The component is one small piece of state — the image's lifecycle — and
// everything else is derived: which of the two parts is on screen follows the
// lifecycle, the initials follow the name, and the label follows alt/name. The
// image's own load and error events move the lifecycle, which is why they are
// part listeners here instead of a ref: the adapter attaches them to whatever
// element it renders for the `image` part, so a composed avatar (the host
// places AvatarImage itself) keeps the same behaviour as the whole one.
//
// The picture is on screen only once it has loaded, and the fallback covers
// every other moment: loading, failed, and no source at all. Until then the
// image is in the page but out of sight and out of the accessibility tree,
// with a box of its own rather than `display: none`, so a lazy image still
// loads and a cached one is fetched once. Its `bind` reads the element's own
// `complete` before the first paint, so an image the browser already holds
// never flashes the fallback.
//
// What the kernel cannot do is render the fallback's text: SlotDefinition has
// no children, so a wrapper supplies `initials(name)` as the
// part's content. The api exposes the same string so both surfaces agree.
//
// `parts` selects the composed shape: both parts render, each carrying its own
// `hidden` flag, because the host placed both and neither may vanish. The
// whole shape renders only the one that is on screen. A composed avatar also
// leaves the label to the host's own parts: their text is what is read.
//
// The data model is imported, not copied: `initials` from ../foundation/text and
// `AvatarStatus`/`AvatarSize` from ./avatar-logic, so there is one initials rule
// and one union of statuses.
//
// @stable

import { initials } from "../foundation/text";
import { definePrimitive } from "../primitive";
import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import type { AttrValue } from "../description";
import type { AvatarSize, AvatarStatus, AvatarStatusChangeReason } from "./avatar-logic";

export type PrimitiveAvatarOptions = {
  /** Image URL; an empty string means "there is no picture". */
  src?: string;
  /** The image's text alternative. Empty makes the image decorative. */
  alt?: string;
  /** The person's name; its initials are the fallback and its text the label. */
  name?: string;
  size?: AvatarSize;
  /** The host's starting lifecycle state; the image events own it after that. */
  status?: AvatarStatus;
  /** Whether the image is fetched lazily (the default) or eagerly. */
  loading?: boolean;
  /** Composed mode: render both parts and mark the hidden one. */
  parts?: boolean;
  /** Called when the image lifecycle changes, never for the initial state. */
  onStatusChange?: (
    status: AvatarStatus,
    details: ChangeDetails<AvatarStatusChangeReason>,
  ) => void;
};

export type PrimitiveAvatarState = {
  status: AvatarStatus;
  src: string;
  /**
   * The last host-declared status this instance folded. It is the fold's
   * memory: a `status` prop applies once, when it changes, so it is a
   * correction rather than a value re-applied on every update.
   */
  declared: AvatarStatus | undefined;
};

export type PrimitiveAvatarApi = {
  /** The lifecycle right now. */
  readonly status: AvatarStatus;
  /** The initials the fallback shows, derived from the name. */
  readonly initials: string;
  /** The image reported that it loaded; ignored once the state is error. */
  markLoaded(event?: unknown): void;
  /** The image reported that it failed; error is terminal. */
  markError(event?: unknown): void;
};

const NO_SRC = "";

/**
 * How the image waits: out of sight and out of the layout, but with a box, so
 * `loading="lazy"` still reaches the intersection a hidden element never does.
 */
const HIDDEN_IMAGE_STYLE =
  "position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;";

/**
 * The lifecycle a fresh instance starts in.
 *
 * No source is the fallback's own case, so it starts in error rather than
 * loading: there is no third state in which neither the image nor the initials
 * would be shown.
 */
function startStatus(status: AvatarStatus | undefined, src: string): AvatarStatus {
  return status ?? (src === NO_SRC ? "error" : "loading");
}

export const avatarPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveAvatarOptions,
  PrimitiveAvatarState,
  PrimitiveAvatarApi
>({
  name: "avatar",
  defaults: { src: "", alt: "", name: "", size: "md", loading: true, parts: false },
  options: {
    src: "string",
    alt: "string",
    name: "string",
    size: "string",
    status: "string",
    loading: "boolean",
    parts: "boolean",
    onStatusChange: "callback",
  },
  state: (options) => ({
    status: startStatus(options.status, options.src ?? NO_SRC),
    src: options.src ?? NO_SRC,
    declared: options.status,
  }),
  sync: (options, state) => {
    const src = options.src ?? NO_SRC;
    const declared = options.status;
    // A different source is a new attempt; a host-declared status is a
    // correction of the current one. Both arrive as options, so both are folded
    // here; the src reset wins when the two change together.
    if (declared !== state.declared) {
      return {
        declared,
        src,
        status: startStatus(declared, src),
      };
    }
    if (src !== state.src) {
      // A loaded picture keeps showing while the next one downloads, as the
      // browser draws it until the new frame is ready: a new source is a fetch,
      // not a reason to flash the fallback. A source taken away is, so the
      // empty case still resets.
      const keepLoaded = state.status === "loaded" && src !== NO_SRC;
      return { src, status: keepLoaded ? "loaded" : startStatus(undefined, src) };
    }
    return undefined;
  },
  api: ({ get, set, options, emit }) => {
    const move = (
      next: AvatarStatus,
      reason: AvatarStatusChangeReason,
      event?: unknown,
    ): void => {
      if (get().status === next) {
        return;
      }
      set({ status: next });
      emit("onStatusChange", next, createDetails({ reason, event }));
    };
    return {
      get status() {
        return get().status;
      },
      get initials() {
        return initials(options().name ?? "");
      },
      markLoaded(event?: unknown) {
        // A source that errored is finished: a late load from the previous
        // source is a race, not permission to go back online.
        if (get().status === "error") {
          return;
        }
        move("loaded", "image-load", event);
      },
      markError(event?: unknown) {
        move("error", "image-error", event);
      },
    };
  },
  slots: (state, options) => {
    const alt = options.alt ?? "";
    const name = options.name ?? "";
    const size = options.size ?? "md";
    const composed = options.parts === true;
    const namedLabel = alt === "" && name !== "";
    const label = alt !== "" ? alt : name;
    // The picture is on screen once it has loaded, and not before: a half-drawn
    // or broken image is not a picture of the person.
    const showImage = state.status === "loaded";
    const showInitials = !showImage;
    // One label, announced once: the name labels the root only when no image
    // alt already does, and never in composed mode, where the host's own parts
    // carry the words.
    const labelledRoot = !composed && label !== "" && (!showImage || namedLabel);

    return {
      root: {
        tag: "span",
        state: () => ({
          status: state.status,
          src: state.src,
          size,
          label,
          initials: initials(name),
          showImage,
          showInitials,
        }),
        attrs: () => ({
          "data-part": "avatar",
          "data-slot": "avatar",
          "data-state": state.status,
          "data-size": size,
          role: labelledRoot ? "img" : undefined,
          "aria-label": labelledRoot ? label : undefined,
        }),
      },
      image: {
        tag: "img",
        // A source means an element, whatever it is doing: the fetch is the
        // element's, so taking it off the page while it loads or after it
        // failed would fetch again on the way back. Composed mode keeps it even
        // before the host has told the root a source, because the host
        // commissioned the part; its own props carry the src in that mode.
        when: (_current, current) =>
          (current.src ?? NO_SRC) !== NO_SRC || current.parts === true,
        state: () => ({ status: state.status, src: state.src }),
        attrs: () => {
          const attrs: Record<string, AttrValue> = {
            src: state.src,
            // alt="" plus aria-hidden when the name is the label: the picture is
            // decorative then, and announcing "image" after the name would repeat
            // the person without adding information.
            alt,
            // Out of the accessibility tree until it is the picture on screen:
            // an image still downloading or broken names nothing.
            "aria-hidden": alt === "" || !showImage ? "true" : undefined,
            loading: options.loading === false ? "eager" : "lazy",
            decoding: "async",
            draggable: "false",
            // Out of sight, and out of the layout, but with a box of its own:
            // `display: none` would keep a lazy image from ever loading.
            style: showImage ? undefined : HIDDEN_IMAGE_STYLE,
            "data-part": "image",
            "data-slot": "avatar-image",
          };
          return attrs;
        },
        on: (_current, _currentOptions, ctx) => ({
          load: (event) => ctx.api.markLoaded(event),
          error: (event) => ctx.api.markError(event),
        }),
        // What the element already knows, before the first paint: an image the
        // browser holds is loaded when it binds, and a broken one has failed,
        // so neither waits for an event that has already been and gone.
        bind: (el, ctx) => {
          const image = el as HTMLImageElement;
          if ((image.getAttribute("src") ?? "") === "" || !image.complete) {
            return undefined;
          }
          if (image.naturalWidth > 0) {
            ctx.api.markLoaded();
          } else {
            ctx.api.markError();
          }
          return undefined;
        },
      },
      initials: {
        tag: "span",
        when: () => showInitials || composed,
        state: () => ({
          status: state.status,
          initials: initials(name),
        }),
        attrs: () => ({
          "data-part": "initials",
          "data-slot": "avatar-fallback",
          hidden: composed && showImage ? true : undefined,
          // In the whole shape the initials repeat the label the root (or the
          // image) already carries, so they are never announced twice; in
          // composed mode they are the only words for the person on screen.
          "aria-hidden": composed ? undefined : "true",
        }),
      },
    };
  },
});
