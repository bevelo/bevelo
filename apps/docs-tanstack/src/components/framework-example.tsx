"use client";

import { liveEntry } from "@/lib/framework-live";
import type { FrameworkId } from "@/lib/framework-meta";
import { useEffect, useRef, useState } from "react";

/**
 * One framework's compiled example, mounted for real.
 *
 * The compiled module (scripts/generate-framework-examples.mjs) exports
 * mount(element) -> cleanup: Vue's createApp, Solid's render, Svelte's mount,
 * with that framework's runtime bundled in. It is loaded inside an effect, never
 * during render, so no Vue/Solid/Svelte tree is ever server-rendered: the server
 * pass renders the sentence below the stage and nothing else, and the framework
 * instance is created in the browser only when its tab is opened.
 *
 * The mount target is a div the React tree never puts children in. A framework
 * that owns its DOM may replace its container's content (Vue does), so React must
 * own a separate node beside it rather than a note and the component sharing one.
 */

export type FrameworkExampleStatus = "waiting" | "mounted" | "unavailable" | "failed";

export interface FrameworkExampleProps {
  component: string;
  framework: FrameworkId;
  variant: string;
}

/** Empty the mount target of the previous framework's DOM and markers. */
function clear(element: HTMLElement): void {
  element.replaceChildren();
  element.removeAttribute("data-v-app");
  delete (element as { __vue_app__?: unknown }).__vue_app__;
}

export function FrameworkExample({ component, framework, variant }: FrameworkExampleProps) {
  const host = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<FrameworkExampleStatus>("waiting");

  useEffect(() => {
    const element = host.current;
    if (element === null) {
      return;
    }
    const entry = liveEntry(component, framework, variant);
    if (entry === undefined) {
      setStatus("unavailable");
      return;
    }
    let mounted = true;
    let cleanup: (() => void) | undefined;
    // A remount (tab switched away and back, or React's development double
    // effect) starts from an empty target; the previous cleanup has run. The
    // marker is cleared too: a framework that reports itself on its container
    // (Vue writes data-v-app) must not leave the previous framework's mark on
    // the element the next one mounts into.
    clear(element);
    setStatus("waiting");
    entry
      .load()
      .then((module) => {
        if (!mounted) {
          return;
        }
        cleanup = module.mount(element);
        element.dataset.framework = framework;
        element.dataset.liveFramework = "mounted";
        setStatus("mounted");
      })
      .catch((error: unknown) => {
        if (!mounted) {
          return;
        }
        console.warn("ui-kit docs: the " + framework + " example " + component + "/" + variant + " failed to mount.", error);
        setStatus("failed");
      });
    return () => {
      mounted = false;
      cleanup?.();
      clear(element);
      delete element.dataset.liveFramework;
    };
  }, [component, framework, variant]);

  const note =
    status === "mounted"
      ? undefined
      : status === "unavailable"
        ? "The docs have no " + framework + " example for " + component + " (" + variant + ") yet."
        : status === "failed"
          ? "The " + framework + " example could not be mounted here; its source is in the panel below."
          : "The " + framework + " example mounts in your browser.";

  return (
    <div className="docs-framework-live" data-framework={framework} data-live-status={status}>
      {note === undefined ? null : (
        <p className="docs-example-error" role="note">
          {note}
        </p>
      )}
      {/* keyed by framework: a different framework gets a fresh node, so no
          framework's expando or marker can be inherited from the tab before it. */}
      <div key={framework} ref={host} className="docs-framework-mount" data-framework-mount={framework} />
    </div>
  );
}
