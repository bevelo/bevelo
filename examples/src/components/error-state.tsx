import { Button, ErrorState } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "error-state",
  title: "Error state",
  description:
    "What a surface shows when a request failed. It is the empty state's sibling with two additions that matter for failure: an assertive announcement and a retry action that says what will be retried.",
  notes: [
    "title is the failure in one line, description says what to do about it. The retry button is labelled retryLabel and reports through onRetry; the component never retries on its own.",
    "The error is announced: an error that only paints on screen is invisible to a screen reader user who was not looking at that region when it arrived.",
    "A retry that will not help (a 403, a validation failure) should pass retryLabel empty and use action for the thing the user can actually do. A retry button that always fails is worse than none.",
    "headingLevel works exactly as the empty state's does, for the same outline reason.",
    "The component does not catch anything: the host decides that a request failed and renders this. Error boundaries are a different mechanism and live outside a component library.",
  ],
  examples: [
    {
      id: "error-state-retry",
      title: "With a retry",
      description:
        "A failed load with the one action that can fix it. retryLabel is the button's words, so the host can say 'Reload page' when that is what happens.",
      render() {
        return (
          <ErrorState
            title="Could not load comments"
            description="The request timed out. Check your connection and try again."
            retryLabel="Try again"
            onRetry={() => undefined}
          />
        );
      },
    },
    {
      id: "error-state-no-retry",
      title: "Without a retry",
      description:
        "A failure a retry cannot fix: the session expired, so the user has to sign in. No retry button, an action instead, so the only offered step is one that works.",
      render() {
        return (
          <ErrorState
            title="Your session expired"
            description="Sign in again to continue where you left off."
            retryLabel=""
            action={[{ tag: "span", attrs: { "data-slot": "error-action" }, children: ["Sign in"] }]}
          />
        );
      },
    },
    {
      id: "error-state-nested",
      title: "Inside a card",
      description:
        "A failure confined to one panel: headingLevel=3 keeps the page outline intact while the rest of the page keeps working.",
      render() {
        return (
          <ErrorState
            headingLevel={3}
            title="Activity is unavailable"
            description="Reviews and merges will appear here once the service is back."
            retryLabel=""
          />
        );
      },
    },
  ],
};
