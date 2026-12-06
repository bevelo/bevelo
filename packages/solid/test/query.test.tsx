import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { QueryClient, createManualClock } from "@bevelo/query";
import {
  QueryClientProvider,
  createInfiniteQuery,
  createIsFetching,
  createIsMutating,
  createMutation,
  createQueries,
  createQuery,
} from "../src/query";

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

const flush = async (): Promise<void> => {
  await new Promise((r) => setTimeout(r, 15));
};

describe("@bevelo/solid query adapter", () => {
  it("provides client and reacts cleanly to reactive accessor key switches and mutations", async () => {
    const client = new QueryClient({ clock: createManualClock(1000) });
    const fetcher = vi.fn(async (id: number) => `solid-${id}`);
    const host = document.createElement("div");
    document.body.append(host);

    function App() {
      const [id, setId] = createSignal(1);
      const q = createQuery(() => ({
        queryKey: ["solid", id()] as const,
        queryFn: () => fetcher(id()),
      }));
      const inf = createInfiniteQuery(() => ({
        queryKey: ["solid-inf"],
        initialPageParam: 1,
        queryFn: async ({ pageParam }) => `sp-${pageParam}`,
        getNextPageParam: (_l, _a, last) => (last < 2 ? last + 1 : undefined),
      }));
      const total = createQueries(() => ({
        queries: [
          { queryKey: ["s", 1], queryFn: async () => 5 },
          { queryKey: ["s", 2], queryFn: async () => 6 },
        ],
        combine: (items) => items.reduce((a, b) => a + (Number(b.data) || 0), 0),
      }));
      const mut = createMutation(() => ({
        mutationFn: async (v: string) => `mut:${v}`,
      }));
      const fetching = createIsFetching();
      const mutating = createIsMutating();

      return (
        <div>
          <span data-q>{q.data ?? "pending"}</span>
          <span data-pages>{(inf.data?.pages ?? []).join(",")}</span>
          <span data-total>{String(total())}</span>
          <span data-mut>{mut.data ?? "idle"}</span>
          <span data-counts>{`${fetching()}:${mutating()}`}</span>
          <button data-switch onClick={() => setId(2)}>switch</button>
          <button data-more onClick={() => void inf.fetchNextPage()}>more</button>
          <button data-run onClick={() => mut.mutate("yes")}>run</button>
        </div>
      );
    }

    dispose = render(() => (
      <QueryClientProvider client={client}>
        <App />
      </QueryClientProvider>
    ), host);

    await flush();
    expect(host.querySelector("[data-q]")?.textContent).toBe("solid-1");
    expect(host.querySelector("[data-pages]")?.textContent).toBe("sp-1");
    expect(host.querySelector("[data-total]")?.textContent).toBe("11");

    host.querySelector<HTMLButtonElement>("[data-switch]")?.click();
    host.querySelector<HTMLButtonElement>("[data-more]")?.click();
    host.querySelector<HTMLButtonElement>("[data-run]")?.click();
    await flush();

    expect(host.querySelector("[data-q]")?.textContent).toBe("solid-2");
    expect(host.querySelector("[data-pages]")?.textContent).toBe("sp-1,sp-2");
    expect(host.querySelector("[data-mut]")?.textContent).toBe("mut:yes");
    expect(host.querySelector("[data-counts]")?.textContent).toBe("0:0");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
