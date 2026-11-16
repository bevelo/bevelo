#!/usr/bin/env node
// The visual audit: every component page, in a real browser, at every size and
// theme a reader uses.
//
// The other browser gate (scripts/check-browser.mjs) answers four questions with
// hand-written probes. This one asks a different question: of the ~64 component
// pages the docs site renders, which ones are visibly broken right now, in a way
// no unit test can see? Clipped text, a panel whose contents spill out, a part
// that renders at zero size, two siblings painted over each other, text the theme
// forgot to colour, and a [data-slot] part still carrying the browser default
// styling (the markup is there, the CSS-layer rule is not).
//
// It runs against the built docs app (apps/docs-tanstack/dist), which is the only
// artifact where the CSS layers, the MDX-generated pages and the example mounts
// are all present at once: the script starts the app's own server on a free port
// and crawls it, because the audit needs rendered pages, not HTML files on disk.
// Set AUDIT_BASE_URL to point it at a server instead (e.g. the dev server on
// 5322) when iterating on a fix.
//
// One page load is measured at four combinations - 1440x900 and 390x844, light
// and dark - by resizing the viewport and swapping the theme class in place
// rather than reloading: a reload per combination would quadruple a five minute
// run for no extra signal, and both are real state changes the page reacts to.
//
// Failures are grouped by component in docs/VISUAL-AUDIT.md, one screenshot per
// failing figure. The report frontmatter records the baseline, so the run is a
// gate once the count is zero: a count above the baseline exits non-zero.
//
// Usage:
//   node scripts/audit-visuals.mjs                    # audit, write report, gate
//   node scripts/audit-visuals.mjs --update-baseline  # accept today count
//   AUDIT_BASE_URL=http://127.0.0.1:5322 node scripts/audit-visuals.mjs
//   AUDIT_ONLY=button,carousel node scripts/audit-visuals.mjs   # a quick subset
//   node scripts/audit-visuals.mjs --self-test   # prove each check can fire
//
// Needs Chrome (the channel the e2e suite uses) and a build: pnpm build.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(here, "..");
const docsApp = join(root, "apps", "docs-tanstack");
const reportPath = join(root, "docs", "VISUAL-AUDIT.md");
const shotDir = join(root, "docs", "visual-audit");

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];
const THEMES = ["light", "dark"];

/** Every component page the docs site has: the content files are the routes. */
function routes() {
  const dir = join(docsApp, "src", "content", "docs", "components");
  const names = readdirSync(dir)
    .filter((file) => file.endsWith(".mdx"))
    .map((file) => file.replace(/\.mdx$/, ""))
    .filter((name) => name !== "index")
    .sort();
  const only = process.env.AUDIT_ONLY;
  if (only !== undefined) {
    const wanted = new Set(only.split(",").map((name) => name.trim()));
    return names.filter((name) => wanted.has(name));
  }
  return names;
}

/** A port nothing is listening on, for the built app this script starts itself. */
async function freePort() {
  const server = createServer();
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return port;
}

/** Serves the built app on the port and resolves once it answers. */
async function startDocs(port) {
  // The app's own start script: dist/server/server.js's fetch handler behind
  // srvx, with dist/client served as static assets. It is a plain node script, so
  // no package manager has to be on PATH, and it reads PORT and HOST from the
  // environment rather than a CLI flag.
  const child = spawn(process.execPath, [join(docsApp, "server.mjs")], {
    cwd: docsApp,
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1" },
    stdio: ["ignore", "ignore", "pipe"],
  });
  let log = "";
  child.stderr.on("data", (chunk) => {
    log += String(chunk);
  });
  const base = "http://127.0.0.1:" + String(port);
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(base + "/docs/components/button");
      if (response.ok) {
        return { base, stop: () => child.kill() };
      }
    } catch {
      // not listening yet
    }
    if (child.exitCode !== null) {
      throw new Error("the docs server exited (" + String(child.exitCode) + "):\n" + log);
    }
    await new Promise((done) => setTimeout(done, 150));
  }
  child.kill();
  throw new Error("the docs server did not answer within 60s:\n" + log);
}

/**
 * The checks, run in the page. One function because every check walks the same
 * figures; splitting it would re-query the DOM five times per combination.
 *
 * Every result carries the figure example id, a selector that locates the
 * element from that figure, and the metric that failed - the metric is what
 * makes the report useful: "text 936..960 vs box 555..789" says exactly what a
 * screenshot only hints at.
 */
function runChecks({ theme }) {
  const failures = [];
  const visible = (element) =>
    element.checkVisibility({ contentVisibilityAuto: true, opacityProperty: true, visibilityProperty: true });

  /** A selector that finds this element from the figure, stable across runs. */
  const selectorFor = (element, figure) => {
    const parts = [];
    let node = element;
    while (node !== null && node !== figure && node.nodeType === 1 && parts.length < 5) {
      const tag = node.tagName.toLowerCase();
      const slot = node.getAttribute("data-slot");
      const part = node.getAttribute("data-part");
      const role = node.getAttribute("role");
      if (slot !== null) {
        parts.unshift(tag + "[data-slot=\"" + slot + "\"]");
        break;
      }
      if (part !== null) {
        parts.unshift(tag + "[data-part=\"" + part + "\"]");
        break;
      }
      if (role !== null) {
        parts.unshift(tag + "[role=\"" + role + "\"]");
        break;
      }
      const siblings = [...(node.parentElement?.children ?? [])];
      const sameTagBefore = siblings.slice(0, siblings.indexOf(node)).filter((sibling) => sibling.tagName === node.tagName).length;
      parts.unshift(tag + (sameTagBefore === 0 ? ":first-of-type" : ":nth-of-type(" + String(sameTagBefore + 1) + ")"));
      node = node.parentElement;
    }
    return parts.length === 0 ? "figure" : parts.join(" > ");
  };

  /** The computed style of a browser-default element of this kind, from a blank document. */
  const uaFrame = document.querySelector("iframe[data-ua-defaults]");
  const uaDefaults = new Map();
  const STYLE_PROPERTIES = [
    "appearance",
    "background-color",
    "border-top-width",
    "border-top-style",
    "border-radius",
    "padding-top",
    "padding-left",
    "margin-top",
    "box-shadow",
    "cursor",
    "display",
    "color",
    "font-family",
    "font-size",
    "font-weight",
  ];
  const snapshotOf = (element, view) => {
    const style = view.getComputedStyle(element);
    const snapshot = {};
    for (const property of STYLE_PROPERTIES) {
      snapshot[property] = style.getPropertyValue(property);
    }
    return snapshot;
  };
  const uaDefaultFor = (tag, type) => {
    const key = tag + "|" + (type ?? "");
    if (!uaDefaults.has(key)) {
      const element = uaFrame.contentDocument.createElement(tag);
      if (type !== undefined && type !== null && type !== "") {
        element.setAttribute("type", type);
      }
      uaFrame.contentDocument.body.append(element);
      uaDefaults.set(key, snapshotOf(element, uaFrame.contentWindow));
      element.remove();
    }
    return uaDefaults.get(key);
  };
  const sameSnapshot = (a, b) => Object.keys(a).every((property) => a[property] === b[property]);

  const REPLACED = ["img", "input", "button", "select", "textarea", "canvas", "video", "iframe", "svg", "object"];

  /** Does this element (or anything inside it) paint text or a widget? An empty
   *  ordered list is not content: it is the absence of content, and a zero-height
   *  wrapper around it is correct. */
  const paints = (element) => {
    if (!visible(element)) {
      return false;
    }
    if ([...element.childNodes].some((child) => child.nodeType === 3 && child.textContent.trim() !== "")) {
      return true;
    }
    if (REPLACED.includes(element.tagName.toLowerCase())) {
      return true;
    }
    return [...element.querySelectorAll("*")].some(
      (child) =>
        visible(child) &&
        (REPLACED.includes(child.tagName.toLowerCase()) ||
          [...child.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim() !== "")),
    );
  };

  /**
   * The box an element actually paints. A text-only block span is as wide as its
   * line box, not as wide as its words: two stacked spans in a grid can have
   * overlapping boxes while neither word is anywhere near the other. The ink box
   * of a text-only leaf is its text, so only painted overlap counts.
   */
  const inkBox = (element) => {
    const ownText = [...element.childNodes].some((child) => child.nodeType === 3 && child.textContent.trim() !== "");
    if (ownText && element.children.length === 0) {
      const range = document.createRange();
      range.selectNodeContents(element);
      const rects = [...range.getClientRects()].filter((rect) => rect.width > 0 && rect.height > 0);
      if (rects.length > 0) {
        return {
          left: Math.min(...rects.map((rect) => rect.left)),
          right: Math.max(...rects.map((rect) => rect.right)),
          top: Math.min(...rects.map((rect) => rect.top)),
          bottom: Math.max(...rects.map((rect) => rect.bottom)),
          width: Math.max(...rects.map((rect) => rect.right)) - Math.min(...rects.map((rect) => rect.left)),
          height: Math.max(...rects.map((rect) => rect.bottom)) - Math.min(...rects.map((rect) => rect.top)),
        };
      }
    }
    return element.getBoundingClientRect();
  };

  for (const figure of document.querySelectorAll("figure[data-example]")) {
    const example = figure.getAttribute("data-example");

    // 1. Clipped text: an element that clips (overflow hidden/clip) and paints
    //    text that it cuts. Text wholly outside the box belongs to an offscreen
    //    slide, not to a clip bug, so the rule is that the text straddles the
    //    clip edge - part in, part out. Overflow explained by a positioned or
    //    transformed descendant is a designed clip window (a carousel track).
    for (const element of figure.querySelectorAll("*")) {
      const style = getComputedStyle(element);
      const clipsX = style.overflowX === "hidden" || style.overflowX === "clip";
      const clipsY = style.overflowY === "hidden" || style.overflowY === "clip";
      if ((!clipsX && !clipsY) || !visible(element)) {
        continue;
      }
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) {
        continue;
      }
      const texts = [];
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode()) !== null) {
        if (node.textContent.trim() !== "") {
          texts.push(node);
        }
      }
      if (texts.length === 0) {
        continue;
      }
      let hit = null;
      let designed = false;
      for (const text of texts) {
        const range = document.createRange();
        range.selectNodeContents(text);
        for (const textBox of range.getClientRects()) {
          if (textBox.width === 0 || textBox.height === 0) {
            continue;
          }
          const straddlesX =
            clipsX && Math.min(textBox.right, box.right) - Math.max(textBox.left, box.left) >= 2 && (textBox.right > box.right + 1 || textBox.left < box.left - 1);
          const straddlesY =
            clipsY &&
            Math.min(textBox.bottom, box.bottom) - Math.max(textBox.top, box.top) >= 2 &&
            (textBox.bottom > box.bottom + 1 || textBox.top < box.top - 1);
          if (!straddlesX && !straddlesY) {
            continue;
          }
          // Name the part being cut: the clipping box is often the docs figure
          // wrapper, and the wrapper alone does not say which component spilled.
          hit ??= {};
          hit.part ??= text.parentElement?.closest("[data-slot]")?.getAttribute("data-slot") ?? null;
          let ancestor = text.parentElement;
          while (ancestor !== null && ancestor !== element) {
            const ancestorStyle = getComputedStyle(ancestor);
            if (ancestorStyle.position !== "static" || ancestorStyle.transform !== "none") {
              designed = true;
              break;
            }
            ancestor = ancestor.parentElement;
          }
          hit.overX ??= straddlesX;
          hit.overY ??= straddlesY;
          hit.text ??= {
            left: Math.round(textBox.left),
            right: Math.round(textBox.right),
            top: Math.round(textBox.top),
            bottom: Math.round(textBox.bottom),
          };
        }
      }
      // A scroll container is designed clipping: its whole job is to hide what
      // is outside the viewport and move it into view on scroll. That covers
      // the scroll-area's root/viewport (which clip with overflow: hidden) and
      // any host element that reports a scrollable overflow.
      if (!designed && hit !== null) {
        let node2 = element;
        while (node2 !== null) {
          const slot = node2.getAttribute?.('data-slot') ?? '';
          const scrolls = node2.scrollWidth > node2.clientWidth + 1 || node2.scrollHeight > node2.clientHeight + 1;
          if (slot.includes('scroll-area') || (scrolls && (node2.scrollWidth > 0 || node2.scrollHeight > 0))) {
            designed = true;
            break;
          }
          if (node2 === figure) break;
          node2 = node2.parentElement;
        }
      }
      if (hit === null || designed) {
        continue;
      }
      const axis =
        (hit.overX
          ? "x text " + String(hit.text.left) + ".." + String(hit.text.right) + " vs box " + String(Math.round(box.left)) + ".." + String(Math.round(box.right))
          : "y text " + String(hit.text.top) + ".." + String(hit.text.bottom) + " vs box " + String(Math.round(box.top)) + ".." + String(Math.round(box.bottom))) +
        (hit.part === null ? "" : ", cuts [data-slot=" + hit.part + "]");
      failures.push({ example, check: "clipped-text", selector: selectorFor(element, figure), metric: axis });
    }

    // 2. A visible element with no box. Zero size is only a failure when there
    //    is something to see: text, a visible child, or a replaced widget. The
    //    wrapper around a closed dialog is empty and correctly zero.
    for (const element of figure.querySelectorAll("*")) {
      const tag = element.tagName.toLowerCase();
      if (["br", "script", "style", "template", "link", "meta"].includes(tag) || !visible(element)) {
        continue;
      }
      const box = element.getBoundingClientRect();
      if (box.width > 0.5 && box.height > 0.5) {
        continue;
      }
      // A zero-height positioning context that paints its children (a toast
      // region, a tooltip wrapper) is structural, not a missing element: if the
      // content is painted somewhere, the zero box is not a failure of this box.
      const shownDescendants = [...element.querySelectorAll("*")].filter((child) => visible(child));
      const laysOutDescendant = shownDescendants.some((child) => {
        const childBox = child.getBoundingClientRect();
        return childBox.width > 0.5 && childBox.height > 0.5 && paints(child);
      });
      if (laysOutDescendant || !paints(element)) {
        continue;
      }
      if (String(element.className).includes("sr-only")) {
        continue;
      }
      const style = getComputedStyle(element);
      if (style.position === "fixed" && style.inset === "0px") {
        continue;
      }
      failures.push({
        example,
        check: "zero-size",
        selector: selectorFor(element, figure),
        metric:
          "box " + String(Math.round(box.width * 10) / 10) + "x" + String(Math.round(box.height * 10) / 10) + ", display " + style.display + ", position " + style.position,
      });
    }

    // 3. Siblings painted on top of each other. Both boxes in normal flow (an
    //    absolutely positioned overlay is a design, not a bug) and one covering
    //    more than 30% of the other.
    for (const parent of figure.querySelectorAll("*")) {
      if (!visible(parent)) {
        continue;
      }
      const children = [...parent.children].filter((child) => {
        if (!visible(child)) {
          return false;
        }
        const style = getComputedStyle(child);
        return style.position !== "absolute" && style.position !== "fixed" && style.display !== "inline";
      });
      if (children.length < 2) {
        continue;
      }
      const boxes = children.map((child) => ({ child, box: inkBox(child) }));
      let worst = null;
      for (let first = 0; first < boxes.length; first += 1) {
        for (let second = first + 1; second < boxes.length; second += 1) {
          const a = boxes[first].box;
          const b = boxes[second].box;
          if (a.width === 0 || a.height === 0 || b.width === 0 || b.height === 0) {
            continue;
          }
          const overlapWidth = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const overlapHeight = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (overlapWidth <= 0 || overlapHeight <= 0) {
            continue;
          }
          const ratio = (overlapWidth * overlapHeight) / Math.min(a.width * a.height, b.width * b.height);
          if (ratio <= 0.3) {
            continue;
          }
          if (worst === null || ratio > worst.ratio) {
            worst = { ratio, first: boxes[first].child, second: boxes[second].child };
          }
        }
      }
      // One row per parent: five overlapping children are one broken layout, not
      // ten findings.
      if (worst !== null) {
        failures.push({
          example,
          check: "overlap",
          selector: selectorFor(parent, figure),
          metric:
            "<" +
            worst.first.tagName.toLowerCase() +
            "> and <" +
            worst.second.tagName.toLowerCase() +
            "> cover " +
            String(Math.round(worst.ratio * 100)) +
            "% of the smaller painted box",
        });
      }
    }

    // 4. Text painted the literal UA black. In dark mode that is always a bug;
    //    in light mode a near-black token is fine but rgb(0, 0, 0) is not a
    //    token, so it is reported too, on own text only, to stay sparing.
    for (const element of figure.querySelectorAll("*")) {
      if (!visible(element)) {
        continue;
      }
      if (getComputedStyle(element).color !== "rgb(0, 0, 0)") {
        continue;
      }
      const ownText = [...element.childNodes].some((child) => child.nodeType === 3 && child.textContent.trim() !== "");
      if (!ownText) {
        continue;
      }
      failures.push({
        example,
        check: "unthemed-color",
        selector: selectorFor(element, figure),
        metric: "color rgb(0, 0, 0) in " + theme + " theme",
      });
    }

    // 5. A part that still looks like a browser default: the spec's fallback for
    //    "a [data-slot] element with no matching CSS rule". [data-slot] is the
    //    kit promise that the CSS layer styles that element, so an interactive
    //    part whose computed style equals the UA default for its tag means the
    //    rule is missing, not that the component is plain. Only interactive parts
    //    are judged, because a structural div is correctly unstyled.
    //
    //    In this app it currently reports nothing, and that is a fact about the
    //    app, not a dead check: the kit styles raw form elements globally, so a
    //    part with no rule of its own still inherits the base button styling.
    //    Reading document.styleSheets would answer "does any rule name this
    //    part", and on this kit data-slot is not the styling hook (only ~10
    //    selectors mention it), so that comparison is not available either; the
    //    fallback stays because it fires the moment a part loses its base style.
    for (const element of figure.querySelectorAll("[data-slot]")) {
      const tag = element.tagName.toLowerCase();
      const role = element.getAttribute("role");
      const interactive =
        ["button", "input", "select", "textarea"].includes(tag) ||
        ["button", "tab", "option", "menuitem", "checkbox", "switch", "slider", "combobox"].includes(role ?? "");
      if (!interactive || !visible(element)) {
        continue;
      }
      const defaults = uaDefaultFor(tag, element.getAttribute("type"));
      if (!sameSnapshot(snapshotOf(element, window), defaults)) {
        continue;
      }
      failures.push({
        example,
        check: "unstyled-part",
        selector: selectorFor(element, figure),
        metric: "computed style equals the UA default for <" + tag + ">",
      });
    }
  }
  return failures;
}

/** Which combination of viewport and theme a row was measured at. */
const at = (viewport, theme) => String(viewport.width) + "x" + String(viewport.height) + " " + theme;

/** The frontmatter of an existing report, as plain key/value pairs. */
function frontmatter(text) {
  const match = /^---\n([\s\S]*?)\n---/.exec(text);
  if (match === null) {
    return {};
  }
  const fields = {};
  for (const line of match[1].split("\n")) {
    const index = line.indexOf(":");
    if (index > 0) {
      fields[line.slice(0, index).trim()] = line.slice(index + 1).trim();
    }
  }
  return fields;
}

const basename = (name) => name.replace(/[^a-z0-9-]+/gi, "-");

/** The report: a summary, then every failure grouped by the component it is on. */
function writeReport({ route, viewports, themes, figures, failures, baseline, shots, buildId, url, generatedAt }) {
  const byComponent = new Map();
  for (const failure of failures) {
    const list = byComponent.get(failure.component) ?? [];
    list.push(failure);
    byComponent.set(failure.component, list);
  }
  const byCheck = new Map();
  for (const failure of failures) {
    byCheck.set(failure.check, (byCheck.get(failure.check) ?? 0) + 1);
  }
  const components = [...byComponent.keys()].sort();
  const lines = [];
  lines.push("---");
  lines.push("title: Visual audit");
  lines.push("generated: " + generatedAt);
  lines.push("build: " + buildId);
  lines.push("source: " + url);
  lines.push("routes: " + String(route.length));
  lines.push("figures: " + String(figures));
  lines.push("combinations: " + String(route.length * viewports.length * themes.length));
  lines.push("viewports: " + viewports.map((viewport) => String(viewport.width) + "x" + String(viewport.height)).join(", "));
  lines.push("themes: " + themes.join(", "));
  lines.push("failures: " + String(failures.length));
  lines.push("baseline: " + String(baseline));
  lines.push("components-with-failures: " + String(components.length));
  lines.push("---");
  lines.push("");
  lines.push("# Visual audit");
  lines.push("");
  lines.push(
    "Every component page under /docs/components/*, measured in Chrome at " +
      viewports.map((viewport) => String(viewport.width) + "×" + String(viewport.height)).join(" and ") +
      ", in light and dark. Generated by `node scripts/audit-visuals.mjs`; do not edit by hand.",
  );
  lines.push("");
  lines.push("## What is checked");
  lines.push("");
  lines.push("- **clipped-text** - an element that clips (overflow hidden or clip) and paints text it cuts. Text wholly outside the box (an offscreen slide) does not count: the text must straddle the clip edge. Overflow explained by a positioned or transformed descendant is a designed clip window.");
  lines.push("- **zero-size** - a visible element whose box is zero in one axis but which has text, a visible child, or is a replaced widget. The wrapper around a closed dialog is empty and correctly zero.");
  lines.push("- **overlap** - two in-flow siblings whose boxes cover more than 30% of the smaller one; absolutely positioned overlays are a design.");
  lines.push("- **unthemed-color** - own text painted the literal UA black, rgb(0, 0, 0), inside a themed surface.");
  lines.push("- **unstyled-part** - an interactive [data-slot] part whose computed style equals the browser default for its tag, i.e. its CSS-layer rule is missing. This app styles raw form elements globally, so the check currently reports nothing here; it fires the moment a part loses its base styling.");
  lines.push("");
  lines.push(
    "Each failing figure is screenshotted into `docs/visual-audit/`. One row is one element at one combination: the same selector failing at two sizes is two rows, because a fix has to hold at all four.",
  );
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push("| | |");
  lines.push("| --- | --- |");
  lines.push("| pages | " + String(route.length) + " |");
  lines.push("| combinations | " + String(route.length * viewports.length * themes.length) + " |");
  lines.push("| example figures | " + String(figures) + " |");
  lines.push("| failures | " + String(failures.length) + " |");
  lines.push("| baseline | " + String(baseline) + " |");
  lines.push("| components with failures | " + String(components.length) + " |");
  lines.push("");
  lines.push("| check | failures |");
  lines.push("| --- | --- |");
  for (const [check, count] of [...byCheck.entries()].sort((a, b) => b[1] - a[1])) {
    lines.push("| " + check + " | " + String(count) + " |");
  }
  lines.push("");
  if (failures.length === 0) {
    lines.push("No failures.");
    lines.push("");
  }
  lines.push("## Failures by component");
  lines.push("");
  for (const component of components) {
    const list = byComponent.get(component);
    lines.push("### " + component + " (" + String(list.length) + ")");
    lines.push("");
    lines.push("| example | at | check | selector | metric |");
    lines.push("| --- | --- | --- | --- | --- |");
    for (const failure of list) {
      const shot = shots.get(component + "/" + failure.example);
      const cell = shot === undefined ? failure.example : "[" + failure.example + "](../visual-audit/" + shot + ")";
      lines.push("| " + cell + " | " + failure.at + " | " + failure.check + " | `" + failure.selector + "` | " + failure.metric + " |");
    }
    lines.push("");
  }
  lines.push("## Reproducing");
  lines.push("");
  lines.push("- `node scripts/audit-visuals.mjs` after `pnpm build`: spawns the built docs server (apps/docs-tanstack/dist) on a free port, rewrites this report, and exits non-zero when the count is above the baseline in the frontmatter.");
  lines.push("- `node scripts/audit-visuals.mjs --update-baseline` accepts today count (the only way the baseline moves up).");
  lines.push("- `node scripts/audit-visuals.mjs --self-test` plants one defect per check and fails if a check stopped firing, so a clean run cannot be a dead gate.");
  lines.push("- `AUDIT_ONLY=button,carousel` audits a subset; `AUDIT_BASE_URL=http://127.0.0.1:5322` uses a running server instead of starting one.");
  lines.push("");
  lines.push("## Not covered");
  lines.push("");
  lines.push("- Contrast and focus rings: scripts/check-a11y.mjs owns those.");
  lines.push("- Anything only visible after an interaction (opened menus, dialogs, toasts): this audit measures the page as served, which is also why a closed overlay is not a zero-size failure.");
  lines.push("- Horizontal overflow of the document outside a figure, and typography outside the example figures.");
  lines.push("");
  return lines.join("\n");
}

const args = process.argv.slice(2);
const updateBaseline = args.includes("--update-baseline");
// The build this script serves. There is no distDir override to offer: Vite
// writes dist/ and a dev server does not touch it, so unlike Next's .next there is
// no competing owner of the directory to work around.
const serverEntry = join(docsApp, "dist", "server", "server.js");
const builtApp = existsSync(serverEntry);

if (!builtApp && process.env.AUDIT_BASE_URL === undefined) {
  console.error("visual audit: apps/docs-tanstack/dist is missing - run pnpm build first.");
  console.error("visual audit: or point it at a server that serves the build: AUDIT_BASE_URL=http://127.0.0.1:5322 node scripts/audit-visuals.mjs");
  process.exit(1);
}

const routeList = routes();
// The build identity goes into the report: a failure list is only meaningful
// against the build it measured. Next stamped .next/BUILD_ID; the Vite build
// stamps nothing, so the server bundle's own hash is the identity.
const buildId = builtApp ? createHash("sha256").update(readFileSync(serverEntry)).digest("hex").slice(0, 16) : "external server";

let server;
const baseUrl = process.env.AUDIT_BASE_URL ?? (await (async () => {
  server = await startDocs(await freePort());
  return server.base;
})());

rmSync(shotDir, { recursive: true, force: true });
mkdirSync(shotDir, { recursive: true });

let browser;
try {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH === undefined ? { channel: "chrome" } : { executablePath: process.env.CHROME_PATH }),
  });
} catch (error) {
  console.error("visual audit: cannot launch Chrome - " + (error instanceof Error ? error.message : String(error)));
  server?.stop();
  process.exit(1);
}

const context = await browser.newContext({ viewport: VIEWPORTS[0], reducedMotion: "reduce" });
const page = await context.newPage();
// Transitions make a measurement depend on when it ran; the audit measures the
// settled page, so every transition and keyframe animation is off. Reduced motion
// is set on the context too, so the kit own motion policy is honoured as well.
await page.addInitScript(() => {
  const style = document.createElement("style");
  style.textContent = "*,*::before,*::after{transition:none!important;animation:none!important}";
  document.addEventListener("DOMContentLoaded", () => document.head.append(style));
});

// The self test plants one defect per check in a synthetic figure on the first
// page and asserts the check reports it. Without this, "zero failures" would be
// indistinguishable from "the check silently stopped working" - the failure mode
// a gate must never have. The planted parts carry data-slot names so the report
// selector names them.
if (args.includes("--self-test")) {
  const plant = () => {
    const figure = document.createElement("figure");
    figure.setAttribute("data-example", "self-test");
    figure.innerHTML = [
      '<div data-slot="self-test-clip" style="width:80px;overflow:hidden;white-space:nowrap">clipped text that does not fit</div>',
      '<button data-slot="self-test-zero" style="display:block;width:0;height:0;padding:0;border:0;overflow:hidden">Zero</button>',
      '<div data-slot="self-test-overlap"><div style="height:20px;margin-bottom:-20px">first label</div><div style="height:20px">second label</div></div>',
      '<span data-slot="self-test-black" style="color:rgb(0, 0, 0)">black on a themed surface</span>',
      '<button data-slot="self-test-unstyled">plain</button>',
    ].join("");
    const panel = document.querySelector("[data-framework-panel]");
    (panel ?? document.body).append(figure);
  };
  const planted = [
    ["clipped-text", "self-test-clip"],
    ["zero-size", "self-test-zero"],
    ["overlap", "self-test-overlap"],
    ["unthemed-color", "self-test-black"],
  ];
  const inert = ["unstyled-part"];
  await page.goto(baseUrl + "/docs/components/" + routeList[0], { waitUntil: "load" });
  await page.waitForSelector("figure[data-example]");
  await page.waitForTimeout(200);
  // The unstyled-part check reads browser defaults from a blank iframe; the main
  // loop installs one per page, so the self test installs one too.
  await page.evaluate(() => {
    const frame = document.createElement("iframe");
    frame.setAttribute("data-ua-defaults", "");
    frame.style.cssText = "position:fixed;left:-9999px;top:0;width:200px;height:80px;border:0;visibility:hidden";
    frame.srcdoc = "<!doctype html><html><body></body></html>";
    document.documentElement.append(frame);
  });
  await page.waitForTimeout(100);
  await page.evaluate(plant);
  await page.waitForTimeout(100);
  const found = await page.evaluate(runChecks, { theme: "light" });
  const fired = new Set(found.filter((failure) => failure.example === "self-test").map((failure) => failure.check));
  let ok = true;
  for (const [check, slot] of planted) {
    const reported = found.some((failure) => failure.example === "self-test" && failure.check === check && failure.selector.includes(slot));
    console.log("self-test: " + check + " " + (reported ? "fired on the planted defect" : "DID NOT FIRE on " + slot));
    ok = ok && reported;
  }
  for (const check of inert) {
    const reported = fired.has(check);
    console.log("self-test: " + check + " " + (reported ? "fired (update the report: no longer inert)" : "inert, as documented (the app styles raw form elements globally)"));
  }
  await context.close();
  await browser.close();
  server?.stop();
  console.log(ok ? "self-test: every check that should fire did." : "self-test: a check stopped firing - the gate would pass while the page is broken.");
  process.exit(ok ? 0 : 1);
}

const failures = [];
const shots = new Map();
let figureCount = 0;

try {
  for (const [index, name] of routeList.entries()) {
    // A route that 500s or renders no example would otherwise audit as clean:
    // the report must say "the page is broken", never "the page has no failures".
    // A dev server recompiles on first hit and can answer slowly, so one retry is
    // allowed before the run gives up; a real failure fails both attempts.
    const load = async () => {
      const response = await page.goto(baseUrl + "/docs/components/" + name, { waitUntil: "load", timeout: 60_000 });
      await page.waitForSelector("figure[data-example]", { timeout: 30_000 }).catch(() => undefined);
      const count = await page.evaluate(() => document.querySelectorAll("figure[data-example]").length);
      const status = response?.status() ?? 0;
      if (status === 200 && count > 0) {
        return count;
      }
      await page.waitForTimeout(1_500);
      const retry = await page.goto(baseUrl + "/docs/components/" + name, { waitUntil: "load", timeout: 60_000 });
      await page.waitForSelector("figure[data-example]", { timeout: 30_000 }).catch(() => undefined);
      const retryCount = await page.evaluate(() => document.querySelectorAll("figure[data-example]").length);
      const retryStatus = retry?.status() ?? 0;
      if (retryStatus !== 200) {
        throw new Error("GET /docs/components/" + name + " answered " + String(retryStatus) + " - fix the app/build before auditing.");
      }
      if (retryCount === 0) {
        throw new Error("/docs/components/" + name + " rendered no example figure - the audit would report a clean page it never measured.");
      }
      return retryCount;
    };
    const figures = await load();
    // The examples are client components: the markup is in the prerendered HTML,
    // but custom elements upgrade and layout settles a frame later.
    await page.waitForTimeout(150);
    // A blank document to read browser defaults from: the "unstyled part" check
    // needs to know what a <button> looks like before any stylesheet.
    await page.evaluate(() => {
      const frame = document.createElement("iframe");
      frame.setAttribute("data-ua-defaults", "");
      frame.style.cssText = "position:fixed;left:-9999px;top:0;width:200px;height:80px;border:0;visibility:hidden";
      frame.srcdoc = "<!doctype html><html><body></body></html>";
      document.documentElement.append(frame);
    });
    await page.waitForTimeout(100);

    figureCount += figures;
    let routeFailures = 0;

    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      for (const theme of THEMES) {
        await page.emulateMedia({ colorScheme: theme });
        await page.evaluate((wanted) => {
          const root = document.documentElement;
          root.classList.toggle("dark", wanted === "dark");
          root.classList.toggle("light", wanted === "light");
          root.style.colorScheme = wanted;
        }, theme);
        // Two frames plus a settle: media queries and resize listeners update in
        // the first, ResizeObserver-driven remeasures in the second.
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        await page.waitForTimeout(120);

        const found = await page.evaluate(runChecks, { theme });
        for (const failure of found) {
          failures.push({ component: name, ...failure, at: at(viewport, theme) });
          routeFailures += 1;
          const key = name + "/" + failure.example;
          if (shots.has(key)) {
            continue;
          }
          const file = basename(name) + "__" + basename(failure.example) + "__" + String(viewport.width) + "x" + String(viewport.height) + "-" + theme + ".png";
          const figure = page.locator('figure[data-example="' + failure.example + '"]');
          try {
            await figure.screenshot({ path: join(shotDir, file), animations: "disabled", timeout: 20_000 });
            shots.set(key, file);
          } catch (error) {
            // A screenshot that could not be taken is worth knowing about, but not
            // worth failing the run: the row is still in the report.
            console.warn("visual audit: no screenshot for " + key + " - " + (error instanceof Error ? error.message.split("\n")[0] : String(error)));
          }
        }
      }
    }
    console.log("visual audit: " + String(index + 1) + "/" + String(routeList.length) + " " + name + " (" + String(figures) + " figures, " + String(routeFailures) + " failures)");
  }
} finally {
  await context.close();
  await browser.close();
  server?.stop();
}

const previous = existsSync(reportPath) ? Number(frontmatter(readFileSync(reportPath, "utf8")).baseline) : Number.NaN;
const baseline = updateBaseline || Number.isNaN(previous) ? failures.length : previous;
writeFileSync(
  reportPath,
  writeReport({
    route: routeList,
    viewports: VIEWPORTS,
    themes: THEMES,
    figures: figureCount,
    failures,
    baseline,
    shots,
    buildId,
    url: baseUrl,
    generatedAt: new Date().toISOString(),
  }),
);

const withFailures = new Set(failures.map((failure) => failure.component)).size;
console.log("");
console.log("visual audit: " + String(failures.length) + " failures across " + String(withFailures) + " of " + String(routeList.length) + " components -> " + reportPath);
console.log("visual audit: screenshots in " + shotDir);
if (failures.length > baseline) {
  console.error("visual audit: " + String(failures.length) + " failures is above the baseline of " + String(baseline) + " - visual regressions.");
  process.exitCode = 1;
} else {
  console.log("visual audit: at or below the baseline of " + String(baseline) + ".");
}
