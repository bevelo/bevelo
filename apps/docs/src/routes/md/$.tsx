import { markdownResponse } from "@/lib/markdown-response.server";
import { splatSlug } from "@/lib/slug";
import { createFileRoute } from "@tanstack/react-router";

/** /md/<slug>: one docs page as Markdown, which /docs/<slug>.md is rewritten to. */
export const Route = createFileRoute("/md/$")({
  server: {
    handlers: {
      GET: ({ params }) => markdownResponse(splatSlug(params._splat)),
    },
  },
});
