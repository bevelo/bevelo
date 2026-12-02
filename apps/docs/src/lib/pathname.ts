import { useLocation } from "@tanstack/react-router";

/**
 * The path the reader asked for. Shared pages are served in place, so this is
 * the pathname itself; callers read it through this hook so a framework
 * prefix could be stripped in one place.
 */
function useDocsPathname() {
  return useLocation({ select: (location) => location.pathname });
}

export { useDocsPathname };
