import { useState, type JSX } from "react";
import {
  QueryClient,
  QueryClientProvider,
  keepPreviousData,
  useInfiniteQuery,
  useIsFetching,
  useMutation,
  useQueryClient,
} from "@bevelo/react/query";
import type { Experiment } from "../types";

interface FeedItem {
  readonly id: string;
  readonly category: "all" | "releases" | "rfc";
  readonly title: string;
}

interface FeedPage {
  readonly items: readonly FeedItem[];
  readonly nextCursor: number | undefined;
}

const ITEMS_BY_CATEGORY: Readonly<Record<FeedItem["category"], readonly string[]>> = {
  all: ["Engine 2.4 release notes", "Query observer sync RFC", "Canvas batching notes", "SSR hydration guide", "Scoped mutation queue", "Infinite window clamping"],
  releases: ["Engine 2.4 release notes", "Canvas batching notes", "Query 1.0 parity notes", "Zero-flash render updates"],
  rfc: ["Query observer sync RFC", "Scoped mutation queue", "Tracked property proxy RFC", "Static staleness semantics"],
};

function createDemoFeedPage(category: FeedItem["category"], cursor: number): Promise<FeedPage> {
  const source = ITEMS_BY_CATEGORY[category];
  const start = cursor * 2;
  const slice = source.slice(start, start + 2).map((title, idx) => ({
    id: `${category}-${start + idx}`,
    category,
    title,
  }));
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve({
        items: slice,
        nextCursor: start + 2 < source.length ? cursor + 1 : undefined,
      });
    }, 30);
  });
}

function QueryFeedInner(): JSX.Element {
  const queryClient = useQueryClient();
  const [category, setCategory] = useState<FeedItem["category"]>("all");
  const isFetching = useIsFetching();

  const feed = useInfiniteQuery({
    queryKey: ["demo-feed", category],
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    queryFn: ({ pageParam }) => createDemoFeedPage(category, pageParam),
    getNextPageParam: (last) => last.nextCursor,
  });

  const addItem = useMutation({
    mutationFn: async (title: string) => {
      await new Promise((r) => setTimeout(r, 20));
      return title;
    },
    onSuccess: (title) => {
      queryClient.setQueryData<readonly [string, FeedItem["category"]], { pages: FeedPage[]; pageParams: number[] }>(
        ["demo-feed", category],
        (prev) => {
          if (!prev) return prev;
          const first = prev.pages[0] ?? { items: [], nextCursor: undefined };
          const updatedFirst: FeedPage = {
            ...first,
            items: [{ id: `custom-${Date.now()}`, category, title }, ...first.items],
          };
          return { ...prev, pages: [updatedFirst, ...prev.pages.slice(1)] };
        },
      );
    },
  });

  const allItems = feed.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div data-example="query-feed" className="demo-stack">
      <div className="demo-toolbar">
        {(["all", "releases", "rfc"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            data-active={category === tab}
            onClick={() => setCategory(tab)}
          >
            {tab}
          </button>
        ))}
        <button type="button" onClick={() => addItem.mutate(`Note (${category})`)}>
          Append note
        </button>
        <button type="button" onClick={() => void queryClient.resetQueries({ queryKey: ["demo-feed"] })}>
          Reset feed
        </button>
      </div>
      <div className="demo-meta">
        <span>status: {feed.status}</span>
        <span>fetchStatus: {feed.fetchStatus}</span>
        <span>placeholder: {String(feed.isPlaceholderData)}</span>
        <span>active fetches: {isFetching}</span>
      </div>
      <ul className="demo-list">
        {allItems.map((item) => (
          <li key={item.id}>{item.title}</li>
        ))}
      </ul>
      <button
        type="button"
        disabled={!feed.hasNextPage || feed.isFetchingNextPage}
        onClick={() => void feed.fetchNextPage()}
      >
        {feed.isFetchingNextPage ? "Loading more..." : feed.hasNextPage ? "Load next page" : "No more pages"}
      </button>
    </div>
  );
}

function QueryFeedDemo(): JSX.Element {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 0 } } }));
  return (
    <QueryClientProvider client={client}>
      <QueryFeedInner />
    </QueryClientProvider>
  );
}

export const experiment: Experiment = {
  id: "query-feed",
  group: "query",
  title: "Infinite feed with keepPreviousData",
  blurb: "Switches filter keys smoothly while retaining previous pages and resetting cache state in-place.",
  tryThis: [
    "Switch categories while loading to see placeholderData keep rows visible",
    "Click Append note to mutate cache optimistically, or Reset feed to watch in-place refetch",
  ],
  uses: ["useInfiniteQuery", "keepPreviousData", "useMutation", "useIsFetching", "QueryClient"],
  Component: QueryFeedDemo,
};
