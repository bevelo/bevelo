import { pageTitle, SITE_DESCRIPTION } from "@/lib/site";
import { Sink } from "@/sink/sink";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/sink")({
  head: () => ({
    meta: [
      { title: pageTitle("Sink") },
      {
        name: "description",
        content:
          "Interactive interfaces built on Bevelo, tagged with the components each one uses.",
      },
      { property: "og:title", content: pageTitle("Sink") },
      { property: "og:description", content: SITE_DESCRIPTION },
    ],
  }),
  component: SinkPage,
});

function SinkPage() {
  return (
    <div className="relative flex flex-1 flex-col">
      <Sink />
    </div>
  );
}
