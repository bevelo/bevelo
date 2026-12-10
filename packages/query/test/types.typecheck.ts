// Compile-time consumer contracts for query and infinite-query inference.
import { expectTypeOf } from "vite-plus/test";
import {
  infiniteQueryOptions,
  queryOptions,
  watchInfiniteQuery,
  watchQuery,
  type DataOfKey,
  type FetchDirection,
  type PageData,
  type QueryClient,
} from "../src/live/index";

declare const client: QueryClient;

const userQuery = queryOptions({
  queryKey: ["user", 1] as const,
  queryFn: async (context) => {
    expectTypeOf(context.queryKey).toEqualTypeOf<readonly ["user", 1]>();
    // @ts-expect-error ordinary query contexts do not have pagination input
    void context.pageParam;
    return { id: 1, name: "Ada" };
  },
  select: (data) => data.name,
});

expectTypeOf<DataOfKey<typeof userQuery.queryKey>>().toEqualTypeOf<{ id: number; name: string }>();

const userWatcher = watchQuery(client, userQuery);
expectTypeOf(userWatcher.get().data).toEqualTypeOf<string | undefined>();
const transportedUserKey: readonly ["user", 1] = userWatcher.getCurrentQuery().queryKey;
void transportedUserKey;

const feedQuery = infiniteQueryOptions({
  queryKey: ["feed", "main"] as const,
  initialPageParam: 0,
  queryFn: async (context) => {
    expectTypeOf(context.queryKey).toEqualTypeOf<readonly ["feed", "main"]>();
    expectTypeOf(context.pageParam).toEqualTypeOf<number>();
    expectTypeOf(context.direction).toEqualTypeOf<FetchDirection | undefined>();
    return { items: [context.pageParam] };
  },
  getNextPageParam: (_lastPage, _allPages, lastPageParam) => (lastPageParam < 3 ? lastPageParam + 1 : undefined),
});

expectTypeOf<DataOfKey<typeof feedQuery.queryKey>>().toEqualTypeOf<PageData<{ items: number[] }, number>>();

const feedWatcher = watchInfiniteQuery(client, feedQuery);
expectTypeOf(feedWatcher.get().data?.pages).toEqualTypeOf<readonly { items: number[] }[] | undefined>();
const transportedFeedKey: readonly ["feed", "main"] = feedWatcher.getCurrentQuery().queryKey;
void transportedFeedKey;

infiniteQueryOptions({
  queryKey: ["feed", "wrong"] as const,
  initialPageParam: 0,
  queryFn: async (context) => {
    // @ts-expect-error the initial page param makes pageParam a number, not a string
    const wrong: string = context.pageParam;
    return wrong;
  },
  getNextPageParam: () => undefined,
});
