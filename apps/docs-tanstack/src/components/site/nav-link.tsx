import { Link } from "fumadocs-core/framework";
import type { ComponentProps } from "react";

/**
 * fumadocs' Link, with TanStack Router's `activeOptions` forwarded.
 *
 * The adapter's Link spreads its props onto TanStack Router's Link, which is
 * where `activeOptions` is read - but its own props type only names the anchor's,
 * so the option is passed through one component instead of cast at every call
 * site.
 *
 * `exact` is the option the site chrome needs. TanStack Router marks a link
 * active when the current URL starts with its href, so /docs would be "current"
 * on every docs page and /for/react on every React component page. The chrome
 * works out the current entry itself (site-header.tsx's isCurrent,
 * sidebar.tsx's isActive) and writes `aria-current` from that, so the router
 * must not add a second one: two `aria-current="page"` links in one nav is
 * invalid, and the stylesheet paints both (.site-nav-link[aria-current="page"]).
 * With `exact`, the router and the chrome agree, and where they do not, the
 * chrome's answer is the only one on the element.
 */
type NavLinkProps = ComponentProps<typeof Link> & {
  activeOptions?: { exact?: boolean };
};

export function NavLink({ activeOptions, ...props }: NavLinkProps) {
  const forwarded: Record<string, unknown> = activeOptions === undefined ? {} : { activeOptions };
  return <Link {...forwarded} {...props} />;
}
