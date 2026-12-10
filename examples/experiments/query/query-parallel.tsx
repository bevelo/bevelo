import { useEffect, useState, type JSX } from "react";
import {
  QueryClient,
  QueryClientProvider,
  QueryObserver,
  queryOptions,
  useQueries,
  useQueryClient,
} from "@bevelo/react/query";
import type { Experiment } from "../types";

const serviceMetricsOptions = (service: string, round: number) =>
  queryOptions({
    queryKey: ["service-health", service] as const,
    staleTime: 5_000,
    queryFn: async () => {
      await new Promise((r) => setTimeout(r, 15));
      return {
        service,
        latencyMs: 12 + ((service.length * 7 + round * 3) % 25),
        status: "healthy" as const,
      };
    },
  });

function QueryParallelInner(): JSX.Element {
  const client = useQueryClient();
  const [round, setRound] = useState(1);
  const [cacheCount, setCacheCount] = useState(0);

  const results = useQueries({
    queries: [
      serviceMetricsOptions("auth", round),
      serviceMetricsOptions("storage", round),
      serviceMetricsOptions("search", round),
    ],
  });

  useEffect(() => {
    const observer = new QueryObserver(client, serviceMetricsOptions("auth", round));
    const unsub = observer.subscribe(() => {
      setCacheCount(client.getQueryCache().getAll().length);
    });
    setCacheCount(client.getQueryCache().getAll().length);
    return () => {
      unsub();
      observer.destroy();
    };
  }, [client, round]);

  return (
    <div data-example="query-parallel" className="demo-stack">
      <div className="demo-toolbar">
        <button
          type="button"
          onClick={() => {
            setRound((r) => r + 1);
            void client.invalidateQueries({ queryKey: ["service-health"] });
          }}
        >
          Invalidate all ({cacheCount} cached)
        </button>
      </div>
      <div className="demo-grid">
        {results.map((res, idx) => (
          <div key={idx} className="demo-card">
            <strong>{res.data?.service ?? "loading"}</strong>
            <span>{res.data ? `${res.data.latencyMs} ms (${res.data.status})` : res.fetchStatus}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function QueryParallelDemo(): JSX.Element {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 0 } } }));
  return (
    <QueryClientProvider client={client}>
      <QueryParallelInner />
    </QueryClientProvider>
  );
}

export const experiment: Experiment = {
  id: "query-parallel",
  group: "query",
  title: "Parallel queries and QueryObserver",
  blurb: "Runs typed heterogeneous query tuples with queryOptions and live QueryObserver cache inspection.",
  tryThis: ["Click Invalidate all to watch concurrent active refetches settle together"],
  uses: ["useQueries", "queryOptions", "QueryObserver", "QueryClient"],
  Component: QueryParallelDemo,
};
