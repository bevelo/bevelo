import { frameworkLlmsText, isFrameworkLlmsSection } from "@/lib/framework-llms.server";
import { createFileRoute } from "@tanstack/react-router";

/** /docs/<framework>/llms.txt: the compact agent briefing for one adapter. */
export const Route = createFileRoute("/docs/$section/llms.txt")({
  server: {
    handlers: {
      GET: ({ params }) => {
        if (!isFrameworkLlmsSection(params.section)) {
          return new Response("Not found", { status: 404 });
        }
        return new Response(frameworkLlmsText(params.section), {
          headers: {
            "content-type": "text/markdown; charset=utf-8",
            "cache-control": "public, max-age=0, must-revalidate",
          },
        });
      },
    },
  },
});
