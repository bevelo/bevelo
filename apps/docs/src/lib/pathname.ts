import { useLocation } from "@tanstack/react-router";

/**
 * The path the reader asked for. The reference strips a `/for/<framework>`
 * prefix its rewrites add for shared pages; this app serves shared pages in
 * place for now, so the hook is the pathname itself — kept as a seam so the
 * framework lens can land without touching every caller.
 */
function useDocsPathname() {
  return useLocation({ select: (location) => location.pathname });
}

export { useDocsPathname };
