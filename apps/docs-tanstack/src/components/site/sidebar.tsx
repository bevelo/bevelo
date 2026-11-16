import { NavLink } from "@/components/site/nav-link";
import type { SidebarPageTreeComponents } from "fumadocs-ui/components/sidebar/page-tree";
import type * as PageTree from "fumadocs-core/page-tree";
// The framework adapter's usePathname: next/navigation's hook, answered by
// TanStack Router through fumadocs-core/framework/tanstack. Links go through
// NavLink so the router cannot mark an ancestor of the current page active as
// well; this sidebar's own isActive is the only answer to "where is the reader".
import { usePathname } from "fumadocs-core/framework";

// The reference's sidebar is words on a page: a group label, then plain links,
// with no cards, no chevrons and no room for a second row. These renderers keep
// fumadocs' page tree, drawer and active-link plumbing and change only the
// markup of a node.

function isActive(url: string, pathname: string): boolean {
  return pathname === url;
}

function Separator({ item }: { item: PageTree.Separator }) {
  return <div className="site-sidebar-label">{item.name}</div>;
}

function Item({ item }: { item: PageTree.Item }) {
  const pathname = usePathname();
  const active = isActive(item.url, pathname);
  if (item.external === true) {
    return (
      <a
        className="site-sidebar-link"
        href={item.url}
        target="_blank"
        rel="noreferrer"
        aria-current={active ? "page" : undefined}
      >
        {item.name}
      </a>
    );
  }
  return (
    <NavLink
      className="site-sidebar-link"
      href={item.url}
      aria-current={active ? "page" : undefined}
      activeOptions={{ exact: true }}
    >
      {item.name}
    </NavLink>
  );
}

function Folder({
  item,
  children,
}: {
  item: PageTree.Folder;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  return (
    <div className="site-sidebar-group">
      {item.index === undefined ? (
        <div className="site-sidebar-label">{item.name}</div>
      ) : (
        <NavLink
          className="site-sidebar-label site-sidebar-label-link"
          href={item.index.url}
          aria-current={isActive(item.index.url, pathname) ? "page" : undefined}
          activeOptions={{ exact: true }}
        >
          {item.name}
        </NavLink>
      )}
      {children}
    </div>
  );
}

/** The page-tree node renderers the docs layout hands to fumadocs' sidebar. */
export const sidebarComponents: Partial<SidebarPageTreeComponents> = {
  Item,
  Folder,
  Separator,
};
