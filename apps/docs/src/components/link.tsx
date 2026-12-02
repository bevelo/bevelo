"use client";

// The kit's pages mark the current link themselves (aria-current, data-current).
// TanStack Router's Link also marks every ancestor of the current URL as
// aria-current="page" by default, so a section index and the page inside it both
// claim to be the page. Exact matching keeps its automatic state to links that
// really point at the page being read; everything else is ours to decide.
//
// This is fumadocs-core/framework/tanstack's Link (the href to to/search/hash
// conversion) plus activeOptions, written against the router's Link directly:
// going through the framework context would resolve back to this component.
import { Link as RouterLink, useRouter } from "@tanstack/react-router";
import type { ActiveOptions } from "@tanstack/react-router";
import type { ComponentProps } from "react";

type LinkProps = ComponentProps<"a"> & {
  prefetch?: boolean;
  activeOptions?: ActiveOptions;
};

function Link({ href = "", prefetch = true, activeOptions, ...props }: LinkProps) {
  const router = useRouter();
  if (href.startsWith("#")) {
    return <a href={href} {...props} />;
  }
  const hashIdx = href.indexOf("#");
  const path = hashIdx === -1 ? href : href.slice(0, hashIdx);
  const searchIdx = path.indexOf("?");
  const linkProps = {
    to: (searchIdx === -1 ? path : path.slice(0, searchIdx)) as never,
    ...(searchIdx === -1
      ? {}
      : { search: router.options.parseSearch(path.slice(searchIdx)) as never }),
    ...(hashIdx === -1 ? {} : { hash: href.slice(hashIdx + 1) }),
    preload: prefetch ? ("intent" as const) : false,
    activeOptions: { exact: true, ...activeOptions },
    ...props,
  } as ComponentProps<typeof RouterLink>;
  return <RouterLink {...linkProps} />;
}

export { Link };
