// Minimal query-only usage of @tanstack/react-query for bundle-size comparison.

import { useState } from "react";
import type { JSX } from "react";
import { QueryClient, QueryClientProvider, queryOptions, useQuery } from "@tanstack/react-query";

const userQuery = (id: number) =>
  queryOptions({
    queryKey: ["user", id] as const,
    staleTime: 10_000,
    queryFn: async () => ({ id, name: `User ${id}` }),
  });

function Inner(): JSX.Element {
  const [id, setId] = useState(1);
  const user = useQuery(userQuery(id));
  return (
    <div>
      <span>{user.data?.name}</span>
      <button type="button" onClick={() => setId((v) => v + 1)}>
        next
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
