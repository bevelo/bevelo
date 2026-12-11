// Entity-aware multi-zone collision: stable interaction identity decides ownership before
// geometry breaks ties. This module carries no business payload and has no DOM dependency.
//
// @experimental — may change in any minor release.

import type { Point } from "@bevelo/runtime/geometry";
import { expandRect, rectContains } from "@bevelo/runtime/geometry";
import { zoneById } from "./layout";
import type { DragLayout, DragPlugin, DragSource, EntityIdentity, Zone } from "./state";
import { areaOf, distanceToFrame, insideBy } from "./zone-collision";

/** Ranks a target zone for the active source. Lower wins; null makes the zone ineligible. */
export type EntityZoneRank = (source: DragSource | undefined, target: EntityIdentity | undefined, zone: Zone) => number | null;

export interface EntityZonesOptions {
  /** Entity-aware priority. Lower rank wins; null rejects the zone. */
  readonly rank: EntityZoneRank;
  /** Tie-break inside one rank. Default "smallest". */
  readonly overlap?: "registration" | "smallest";
  /** Outside every eligible zone: no target or the nearest frame. Default none. */
  readonly outside?: "none" | "nearest";
  /** Keep the prior zone through hysteresis unless a better or smaller eligible zone wins. Default true. */
  readonly sticky?: boolean;
  /** Whether a main-axis keyboard step past a zone edge continues into the adjacent eligible zone. Default "clamp". */
  readonly mainAxisOverflow?: "clamp" | "sequence";
}

/**
 * Several zones with entity-aware ownership. The rank callback sees only stable interaction
 * identity, not business payloads. Lower rank wins; equal ranks use the same geometry rules
 * as `boardZones`. Keyboard cross-zone steps skip zones the active source cannot use.
 */
export function entityZones(options: EntityZonesOptions): DragPlugin {
  const overlap = options.overlap ?? "smallest";
  const outside = options.outside ?? "none";
  const sticky = options.sticky ?? true;
  const sequence = options.mainAxisOverflow === "sequence";
  const rankOf = (zone: Zone, source: DragSource | undefined): number | null => options.rank(source, zone.entity, zone);

  function choose(layout: DragLayout, point: Point, source: DragSource | undefined): Zone | undefined {
    let containing: Zone | undefined;
    let containingRank = 0;
    let containingArea = 0;
    let nearest: Zone | undefined;
    let nearestRank = 0;
    let nearestDistance = 0;
    let nearestArea = 0;
    for (const zone of layout.zones) {
      const rank = rankOf(zone, source);
      if (rank === null) continue;
      const area = areaOf(zone);
      if (rectContains(zone.frame, point)) {
        if (
          containing === undefined ||
          rank < containingRank ||
          (rank === containingRank && overlap === "smallest" && area < containingArea)
        ) {
          containing = zone;
          containingRank = rank;
          containingArea = area;
        }
      }
      if (outside === "nearest") {
        const distance = distanceToFrame(zone, point);
        if (
          nearest === undefined ||
          rank < nearestRank ||
          (rank === nearestRank && (distance < nearestDistance || (distance === nearestDistance && area < nearestArea)))
        ) {
          nearest = zone;
          nearestRank = rank;
          nearestDistance = distance;
          nearestArea = area;
        }
      }
    }
    return containing ?? nearest;
  }

  return {
    zoneAt(layout, point, previous, hysteresis, source) {
      const under = choose(layout, point, source);
      const prior = zoneById(layout, previous?.zoneId);
      if (!sticky || prior === undefined || under === prior) return under;
      const priorRank = rankOf(prior, source);
      if (priorRank === null) return under;
      const underRank = under === undefined ? null : rankOf(under, source);
      const better = underRank !== null && underRank < priorRank;
      const smallerContains = layout.zones.some((zone) => {
        if (zone === prior || !rectContains(zone.frame, point) || areaOf(zone) >= areaOf(prior)) return false;
        const rank = rankOf(zone, source);
        return rank !== null && rank <= priorRank;
      });
      const penetrates = underRank !== null && underRank <= priorRank && under !== undefined && insideBy(under, point, hysteresis);
      if (!better && !smallerContains && !penetrates && rectContains(expandRect(prior.frame, hysteresis), point)) return prior;
      return under;
    },
    across(layout, zone, by, source) {
      const eligible = layout.zones.filter((candidate) => rankOf(candidate, source) !== null);
      return eligible[eligible.indexOf(zone) + by];
    },
    ...(sequence ? { mainAxisSequence: true as const } : {}),
  };
}
