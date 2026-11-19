// Light-DOM part adoption: the web adapter's composition surface.
//
// A host writes the parts it wants to own as direct children of the custom
// element, marked `data-part`:
//
//   <ui-button>
//     <span data-part="label">Save</span>
//   </ui-button>
//
// On connect each marked element is moved to the position the component's own
// part occupies and the kit's element is concealed — not removed, because the
// patcher keeps writing to it and `bindPartProjection` reads its description
// live. The host element then carries exactly what a part is: the contract
// attributes and the listeners, kept current by `watchParts`. On disconnect
// the projection restores the host element's own values, the concealment
// lifts, and the element moves back to the custom element.
//
// The scan is direct children only: a `data-part` nested inside other host
// markup stays content, which keeps the rule a host can predict — parts are
// siblings of the component's element, content is everything else.
//
// @experimental — the composition surface follows the component.

import {
  FOREIGN_NODE,
  bindPartProjection,
  descriptionOf,
  watchParts,
} from "@ui-kit/core";
import type { PartProjection } from "@ui-kit/core";

/** One adopted part: the host element, the concealed kit element, the projection. */
export interface AdoptedPart {
  readonly host: Element;
  readonly kit: Element;
  readonly projection: PartProjection;
}

// The concealment is the `hidden` attribute itself: base.css already gives
// `[hidden]` `display: none !important`, which is the one rule that beats a
// component's own display value — and the patcher never touches it, because
// no description declares it.

/**
 * Adopts the custom element's direct `data-part` children into the instance's
 * part tree. Returns what was adopted so `disconnectedCallback` can restore.
 *
 * `root` is the instance's element — the tree parts resolve against. `host`
 * is the custom element itself; only its direct children are candidates, so
 * the instance's own rendered parts (deeper in the tree) are never matched.
 */
export function adoptParts(root: Element, host: Element): AdoptedPart[] {
  // Kit parts by name, in document order: a repeated part name pairs with
  // repeated host elements in the order both appear.
  const queues = new Map<string, Element[]>();
  for (const kit of Array.from(root.querySelectorAll("[data-part]"))) {
    const name = kit.getAttribute("data-part");
    if (name === null) {
      continue;
    }
    const queue = queues.get(name);
    if (queue === undefined) {
      queues.set(name, [kit]);
    } else {
      queue.push(kit);
    }
  }

  const adopted: AdoptedPart[] = [];
  for (const child of Array.from(host.children)) {
    const name = child.getAttribute("data-part");
    if (name === null) {
      continue;
    }
    const kit = queues.get(name)?.shift();
    if (kit === undefined) {
      // No kit part by that name: the element stays an ordinary child and the
      // content adoption below treats it like any other host markup.
      continue;
    }
    kit.before(child);
    kit.setAttribute("hidden", "");
    // Foreign to the renderer: the patcher's positional reconciliation must
    // not count this node — it owns no description slot.
    child.setAttribute(FOREIGN_NODE, "");
    const projection = bindPartProjection(child, {
      resolve: () => {
        // The kit element is concealed, not detached: the patcher keeps it
        // current, so its description stays live.
        const description = descriptionOf(kit);
        return description === undefined ? undefined : { ...description };
      },
      watch: (sync) => watchParts(root, sync),
    });
    adopted.push({ host: child, kit, projection });
  }
  return adopted;
}

/** Restores what `adoptParts` took: projections off, concealment lifted, hosts home. */
export function restoreParts(adopted: readonly AdoptedPart[], host: Element): void {
  for (const part of adopted) {
    part.projection.dispose();
    part.kit.removeAttribute("hidden");
    part.host.removeAttribute(FOREIGN_NODE);
    host.append(part.host);
  }
}

