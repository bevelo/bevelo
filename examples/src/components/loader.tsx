import { Loader, Spinner } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "loader",
  title: "Loader",
  description:
    "A delayed loading indicator: nothing appears for the first few hundred milliseconds, then a spinner fades in and stays until the work finishes. The delay is the whole point — a spinner that appears for 40ms reads as a flicker, not as progress.",
  notes: [
    "delay (default 300ms) is how long loading must last before anything is shown. A request that finishes inside the window shows no indicator at all, which is the correct answer for fast work.",
    "loading is the state; the component owns the delay timer and the fade, and onVisibleChange reports when the indicator actually became visible so a host can measure perceived latency.",
    "schedule is injectable, so a test drives the delay with a scripted clock instead of waiting in real time. Omitted, the platform's timers are used.",
    "The label is announced once when the indicator appears, not on every frame. A loader that announced continuously would talk over the page.",
    "Use Spinner directly for work whose duration you already know is long; use Loader when the request may finish instantly.",
  ],
  examples: [
    {
      id: "loader-delayed",
      title: "Nothing for 300ms",
      description:
        "loading is on, but the first frames show nothing. The spinner appears only once the delay has elapsed, which is what stops a fast request from flashing.",
      render() {
        return (
          <div className="row">
            <Loader loading label="Loading results" />
            <span>The indicator joins after the delay.</span>
          </div>
        );
      },
    },
    {
      id: "loader-sizes",
      title: "Sizes",
      description:
        "The indicator inside the loader is a Spinner, so the sizes and the reduced-motion behaviour are the spinner's.",
      render() {
        return (
          <div className="row">
            <Loader loading size="sm" label="Saving" />
            <Loader loading size="md" label="Saving" />
            <Loader loading size="lg" label="Saving" />
          </div>
        );
      },
    },
    {
      id: "loader-idle",
      title: "Not loading",
      description:
        "loading={false} renders nothing at all — not a hidden element, nothing. A host can always mount the loader and switch the flag, and the idle state costs no layout.",
      render() {
        return (
          <div className="row">
            <Loader loading={false} label="Loading" />
            <span>Loaded.</span>
          </div>
        );
      },
    },
  ],
};
