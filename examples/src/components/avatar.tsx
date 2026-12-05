import { useState } from "react";
import { Avatar } from "@bevelo/react";
import type { ComponentDoc } from "../types";

// The portrait loads from the network: if it cannot load, the component's error
// path shows the initials fallback, which is what the failed-image variant tests.
const portrait = "https://github.com/shadcn.png";

export const doc: ComponentDoc = {
  name: "avatar",
  title: "Avatar",
  description:
    "A person's picture with an initials fallback, driven by the image's own load and error events. The fallback is derived rather than configured, so a host never has to keep a second flag in sync with the picture.",
  notes: [
    "Initials are the first letter of the first and last word, uppercased; a single word keeps one letter, so Ada Lovelace is AL and Prince is P.",
    "status is a lifecycle: loading, loaded or error. error is terminal, so a late load event from an old source is ignored, while a new src starts a new attempt. A new src while the picture is loaded keeps showing it until the next one arrives.",
    "An empty src starts in error and shows the initials: there is no third state in which neither image nor fallback is shown.",
    "The initials cover every moment that is not a loaded picture: no source, downloading, and failed. Until it has loaded the image is on the page but out of sight, so it is fetched once and a cached picture replaces the initials before the first paint.",
    "The root is labelled once. alt labels it when given, otherwise name does; when name labels the root the image is decorative (alt empty and aria-hidden), and the initials are aria-hidden. A composed avatar leaves the label to the parts the host placed: their own text is what is read.",
    "onStatusChange does not fire for the initial state, only for later changes. Its details say why: image-load, image-error or src-change.",
    "size only sets data-size, and loading only switches the img between lazy and eager: the host stylesheet owns the look.",
  ],
  examples: [
    {
      id: "avatar-image",
      title: "Picture with a name",
      description:
        "When name labels the avatar the image is decorative, so a screen reader hears the person once rather than the name followed by an unlabelled image.",
      render() {
        return (
          <div className="row">
            <Avatar src={portrait} name="Ada Lovelace" alt="" size="md" />
          </div>
        );
      },
    },
    {
      id: "avatar-initials",
      title: "Initials fallback",
      description:
        "With no src the component starts in error and paints initials instead. One word gives one letter; two or more use the first and last word.",
      render() {
        return (
          <div className="row">
            <Avatar name="Ada Lovelace" />
            <Avatar name="Grace Brewster Hopper" />
            <Avatar name="Prince" />
          </div>
        );
      },
    },
    {
      id: "avatar-broken-source",
      title: "Failed image",
      description:
        "A source that cannot load moves the avatar to error and shows the fallback. The log follows onStatusChange, which reports loading then error.",
      render() {
        const [status, setStatus] = useState("loading");
        return (
          <div className="stack">
            <div className="row">
              <Avatar
                src="/a-file-that-is-not-there.png"
                name="Mira Patel"
                onStatusChange={(next) => setStatus(next)}
              />
              <p data-log>image status: {status}</p>
            </div>
            <p className="muted">On a successful image the same log would read loaded.</p>
          </div>
        );
      },
    },
    {
      id: "avatar-sizes",
      title: "Sizes",
      description:
        "size sets data-size to sm, md or lg; the stylesheet gives each value its dimensions. loading eager is useful above the fold, lazy is the default.",
      render() {
        return (
          <div className="row">
            <Avatar src={portrait} name="Ada Lovelace" size="sm" loading={false} />
            <Avatar src={portrait} name="Ada Lovelace" size="md" />
            <Avatar src={portrait} name="Ada Lovelace" size="lg" />
          </div>
        );
      },
    },
  ],
};
