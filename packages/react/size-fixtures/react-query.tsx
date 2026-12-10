// Minimal production usage of @bevelo/react/query matching the TanStack comparison fixture.

import { useState } from "react";
import type { JSX } from "react";
import {
  QueryClient,
  QueryClientProvider,
  keepPreviousData,
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
} from "@bevelo/react/query";

const userQuery = (id: number) =>
  queryOptions({
    queryKey: ["user", id] as const,
    staleTime: 10_000,
    placeholderData: keepPreviousData,
    queryFn: async () => ({ id, name: `User ${id}` }),
  });

function Inner(): JSX.Element {
  const [id, setId] = useState(1);
  const user = useQuery(userQuery(id));
  const feed = useInfiniteQuery({
    queryKey: ["feed", id],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => ({ items: [`item-${pageParam}`], next: pageParam < 3 ? pageParam + 1 : undefined }),
    getNextPageParam: (last) => last.next,
  });
  const save = useMutation({
    mutationFn: async (name: string) => name,
  });
  return (
    <div>
      <span>{user.data?.name}</span>
      <span>{feed.data?.pages.length ?? 0}</span>
      <button type="button" onClick={() => setId((v) => v + 1)}>
        next
      </button>
      <button type="button" onClick={() => save.mutate("Ada")}>
        save
      </button>
    </div>
  );
}

export function App(): JSX.Element {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <Inner />
    </QueryClientProvider>
  );
}
