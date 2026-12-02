import { Timeline } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "timeline",
  title: "Timeline",
  description:
    "An ordered list of events, each with a status and an optional time, for showing how something progressed. It is presentational by design: it owns no interaction and no clock, and the host supplies every time and status.",
  notes: [
    "An item's status defaults to pending. It is rendered as a word inside the item as well as a data attribute, so the state is readable when colour is unavailable.",
    "time is display text. It is also written to the machine-readable datetime attribute only when it is ISO 8601: a date, a date-time, or a valid time of day. Anything else stays text.",
    "item.icon is decorative (its wrapper is aria-hidden) and takes DOM descriptions, not React nodes. A host that needs rich content must describe plain elements.",
    "label names the list; an empty label removes the aria-label and leaves the list unnamed. The component renders an empty ordered list for an empty items list, so an empty-state message is the host's job.",
    "Items are keyed by id, so reordering the list keeps each event's DOM node.",
  ],
  examples: [
    {
      id: "timeline-basic",
      title: "Basic",
      description:
        "A vertical timeline of a deployment. The status is the state of one step; the time is shown as text and, when it is a time of day, also as a machine-readable value.",
      render() {
        return (
          <Timeline
            label="Deployment history"
            items={[
              {
                id: "scheduled",
                title: "Release scheduled",
                description: "Tag v2.4.0 was cut from main.",
                time: "08:40",
                status: "complete",
              },
              {
                id: "migrated",
                title: "Database migrated",
                description: "Twelve migrations applied without a lock timeout.",
                time: "08:52",
                status: "complete",
              },
              {
                id: "deploying",
                title: "Deploying web",
                description: "Three of five instances are on the new build.",
                time: "09:03",
                status: "active",
              },
              { id: "verify", title: "Verify smoke tests", time: "09:15", status: "pending" },
            ]}
          />
        );
      },
    },
    {
      id: "timeline-statuses",
      title: "Every status",
      description:
        "The four statuses side by side. Each one is a word in the item as well as a data-status hook, which is what keeps the state visible without relying on colour.",
      render() {
        return (
          <Timeline
            label="Import run"
            items={[
              { id: "done", title: "Read the file", description: "18,204 rows parsed.", status: "complete" },
              { id: "running", title: "Writing contacts", description: "11,900 of 18,204 written.", status: "active" },
              { id: "queued", title: "Writing companies", description: "Waits for contacts to finish.", status: "pending" },
              { id: "failed", title: "Deduplicate", description: "Stopped: 214 rows share one email.", status: "error" },
            ]}
          />
        );
      },
    },
    {
      id: "timeline-horizontal",
      title: "Horizontal",
      description:
        "orientation=horizontal lays the events out along one axis. Only the data attribute and the stylesheet change: the list stays an ordered list of the same items.",
      render() {
        return (
          <Timeline
            label="Order stages"
            orientation="horizontal"
            items={[
              { id: "placed", title: "Placed", time: "10:02", status: "complete" },
              { id: "packed", title: "Packed", time: "13:40", status: "complete" },
              { id: "shipped", title: "Shipped", time: "17:15", status: "active" },
              { id: "delivered", title: "Delivered", status: "pending" },
            ]}
          />
        );
      },
    },
    {
      id: "timeline-times",
      title: "Machine-readable times",
      description:
        "Only ISO 8601 times become a datetime value. A date, a date-time and a time of day all qualify; words such as yesterday stay display text and get no datetime attribute.",
      render() {
        return (
          <Timeline
            label="Activity log"
            items={[
              { id: "date", title: "Workspace created", time: "2024-03-01", status: "complete" },
              {
                id: "datetime",
                title: "First deploy",
                time: "2024-03-02T09:30:00Z",
                status: "complete",
              },
              { id: "daytime", title: "Cache warmed", time: "09:30", status: "complete" },
              { id: "relative", title: "Last edit", time: "yesterday", status: "active" },
            ]}
          />
        );
      },
    },
    {
      id: "timeline-empty",
      title: "Empty",
      description:
        "No items renders an empty ordered list. The component has no empty state of its own, so the host places the message next to it, or hides the timeline.",
      render() {
        return (
          <div className="stack">
            <Timeline label="Deployment history" items={[]} />
            <p className="muted">No deployments yet. Nothing is rendered for the list itself.</p>
          </div>
        );
      },
    },
  ],
};
