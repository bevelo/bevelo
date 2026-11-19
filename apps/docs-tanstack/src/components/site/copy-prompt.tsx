import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";

// The site origin is known only in the browser; a build without one falls back
// to the dev port the docs app serves on.
const FALLBACK_ORIGIN = "http://localhost:5321";

function setupPrompt(origin: string): string {
  return [
    "Set up ui-kit in this project.",
    "",
    "1. Install @ui-kit/core and one adapter with the project's package manager: @ui-kit/react for React, @ui-kit/web for custom elements. Do not upgrade anything else.",
    "2. Read " + origin + "/llms.txt, then " + origin + "/docs/getting-started, " + origin + "/docs/react/state-and-events and " + origin + "/docs/guides/styling.",
    "3. Build the screen from the kit's components. Import from the barrel or a subpath, style with @ui-kit/styles and the data-* attributes a component sets, and keep every component's markup in its own element.",
    "4. Do not re-implement keyboard handling, focus order or ARIA for a component the kit already ships: check its docs page, then use it.",
  ].join("\n");
}

function writeClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard !== undefined) {
    return navigator.clipboard.writeText(text).then(
      () => true,
      () => false,
    );
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.className = "site-offscreen";
  document.body.append(area);
  area.select();
  const copied = document.execCommand("copy");
  area.remove();
  return Promise.resolve(copied);
}

/**
 * The blue button beside Read the Docs. It copies the same setup brief to the
 * clipboard on every page that shows it, so the button has one meaning.
 */
export function CopyPrompt({ className }: { className?: string }) {
  const [copied, setCopied] = useState(false);
  const timeout = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timeout.current), []);

  async function copy() {
    const origin = window.location.origin || FALLBACK_ORIGIN;
    if (!(await writeClipboard(setupPrompt(origin)))) {
      return;
    }
    setCopied(true);
    clearTimeout(timeout.current);
    timeout.current = setTimeout(() => setCopied(false), 1600);
  }

  return (
    <button
      type="button"
      onClick={copy}
      className={(className ?? "site-button") + " site-button-blue"}
    >
      <span className="site-button-label">Copy Prompt</span>
      {copied ? (
        <Check aria-hidden className="site-button-icon" />
      ) : (
        <Copy aria-hidden className="site-button-icon" />
      )}
      <span role="status" className="sr-only">
        {copied ? "Copied the setup prompt to your clipboard." : ""}
      </span>
    </button>
  );
}
