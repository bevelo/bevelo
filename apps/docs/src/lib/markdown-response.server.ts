import { pageMarkdown } from "./page-markdown.server";

// The response the /md routes send. It lives beside pageMarkdown rather than in a
// route file because two routes serve it - /md and /md/<slug> - and the Next app
// had the same body once per handler.
//
// The headers are the ones the Next route set: Markdown's own type, and
// "must-revalidate" so a crawler re-reads a page it already has rather than
// trusting a copy of a document that changes when the registry does.

const HEADERS = {
  "content-type": "text/markdown; charset=utf-8",
  "cache-control": "public, max-age=0, must-revalidate",
} as const;

/** One page as Markdown, or a 404 body for a page the content does not have. */
export function markdownResponse(slug: string[]): Response {
  const markdown = pageMarkdown(slug);
  if (markdown === undefined) {
    return new Response("Not found", { status: 404 });
  }
  return new Response(markdown, { headers: HEADERS });
}
