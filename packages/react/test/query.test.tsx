import { Component, Suspense, act, createElement, useCallback, useState } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { QueryClient, createManualClock, dehydrate } from "@bevelo/query";
import type { MutationCacheSnapshot } from "@bevelo/query";
import {
  HydrationBoundary,
  QueryClientProvider,
  QueryErrorResetBoundary,
  useInfiniteQuery,
  useIsFetching,
  useIsMutating,
  useMutation,
  useMutationState,
  useQueries,
  useQuery,
  useSuspenseQuery,
} from "../src/query";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root: ReturnType<typeof createRoot> | undefined;

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.innerHTML = "";
});

function render(node: ReactNode): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

const flush = async (): Promise<void> => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 10));
  });
};

class TestErrorBoundary extends Component<
  { readonly fallback: (reset: () => void) => ReactNode; readonly onReset?: () => void; readonly children?: ReactNode },
  { readonly hasError: boolean }
> {
  override state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  override componentDidCatch(_error: Error, _info: ErrorInfo) {}
  override render() {
    if (this.state.hasError) {
      return this.props.fallback(() => {
        this.props.onReset?.();
        this.setState({ hasError: false });
      });
    }
    return this.props.children;
  }
}

describe("@bevelo/react query adapter", () => {
  it("hydrates SSR data, fetches queries, deduplicates reads, and tracks fetching count", async () => {
    const clock = createManualClock(1000);
    const serverClient = new QueryClient({ clock });
    await serverClient.fetchQuery({ queryKey: ["greeting"], queryFn: async () => "hello-ssr" });
    const dehydrated = dehydrate(serverClient);

    const browserClient = new QueryClient({ clock });
    const fetchTodo = vi.fn(async (id: number) => `todo-${id}`);

    function App() {
      const [id, setId] = useState(1);
      const hydrated = useQuery({
        queryKey: ["greeting"],
        staleTime: 60_000,
        queryFn: async () => "fresh",
      });
      const todo = useQuery({
        queryKey: ["todo", id],
        queryFn: () => fetchTodo(id),
      });
      const fetching = useIsFetching();
      return createElement(
        "div",
        null,
        createElement("span", { "data-hydrated": true }, hydrated.data ?? ""),
        createElement("span", { "data-todo": true }, todo.data ?? "loading"),
        createElement("span", { "data-fetching": true }, String(fetching)),
        createElement(
          "button",
          {
            type: "button",
            onClick: () => setId(2),
          },
          "next",
        ),
      );
    }

    const host = render(
      createElement(
        QueryClientProvider,
        { client: browserClient },
        createElement(HydrationBoundary, { state: dehydrated }, createElement(App)),
      ),
    );
    await flush();

    expect(host.querySelector("[data-hydrated]")?.textContent).toBe("hello-ssr");
    expect(host.querySelector("[data-todo]")?.textContent).toBe("todo-1");

    act(() => {
      host.querySelector("button")?.click();
    });
    await flush();
    expect(host.querySelector("[data-todo]")?.textContent).toBe("todo-2");
    expect(fetchTodo).toHaveBeenCalledTimes(2);
  });

  it("supports useInfiniteQuery, useQueries, useMutation, useIsMutating, and useMutationState", async () => {
    const client = new QueryClient({ clock: createManualClock(1000) });

    function Dashboard() {
      const feed = useInfiniteQuery({
        queryKey: ["feed"],
        initialPageParam: 1,
        queryFn: async ({ pageParam }) => `p${pageParam}`,
        getNextPageParam: (_l, _a, p) => (p < 3 ? p + 1 : undefined),
      });
      const total = useQueries({
        queries: [
          { queryKey: ["n", 1], queryFn: async () => 10 },
          { queryKey: ["n", 2], queryFn: async () => 20 },
        ],
        combine: (list) => list.reduce((acc, item) => acc + (Number(item.data) || 0), 0),
      });
      const mut = useMutation<string, Error, string>({
        mutationKey: ["save"],
        mutationFn: async (v) => `saved:${v}`,
      });
      const mutating = useIsMutating({ mutationKey: ["save"] });
      const states = useMutationState({ filters: { mutationKey: ["save"] }, select: (s) => s.status });
      const rawStates = useMutationState({ filters: { mutationKey: ["save"] } });

      return createElement(
        "div",
        null,
        createElement("span", { "data-pages": true }, (feed.data?.pages ?? []).join(",")),
        createElement("span", { "data-total": true }, String(total)),
        createElement("span", { "data-mut": true }, mut.data ?? "idle"),
        createElement("span", { "data-mut-count": true }, `${mutating}:${states.join(",")}`),
        createElement(
          "span",
          { "data-mut-state-shape": true },
          rawStates.length === 0 ? "empty" : `${String("mutate" in rawStates[0]!)}:${String(rawStates[0]!.isSuccess)}`,
        ),
        createElement("button", { "data-more": true, onClick: () => void feed.fetchNextPage() }, "more"),
        createElement("button", { "data-save": true, onClick: () => mut.mutate("ok") }, "save"),
      );
    }

    const host = render(createElement(QueryClientProvider, { client }, createElement(Dashboard)));
    await flush();

    expect(host.querySelector("[data-pages]")?.textContent).toBe("p1");
    expect(host.querySelector("[data-total]")?.textContent).toBe("30");

    await act(async () => {
      host.querySelector<HTMLButtonElement>("[data-more]")?.click();
      host.querySelector<HTMLButtonElement>("[data-save]")?.click();
    });
    await flush();

    expect(host.querySelector("[data-pages]")?.textContent).toBe("p1,p2");
    expect(host.querySelector("[data-mut]")?.textContent).toBe("saved:ok");
    expect(host.querySelector("[data-mut-count]")?.textContent).toBe("0:success");
    expect(host.querySelector("[data-mut-state-shape]")?.textContent).toBe("false:true");
  });

  it("reprojects mutation state when the select identity changes", async () => {
    const client = new QueryClient({ clock: createManualClock(1000) });

    function Selector() {
      const mut = useMutation<string, Error, string>({
        mutationKey: ["select-save"],
        mutationFn: async (v) => `saved:${v}`,
      });
      const [mode, setMode] = useState<"status" | "data">("status");
      const select = useCallback(
        (state: MutationCacheSnapshot<unknown, unknown, unknown, unknown>) => (mode === "status" ? state.status : state.data),
        [mode],
      );
      const states = useMutationState({ filters: { mutationKey: ["select-save"] }, select });
      return createElement(
        "div",
        null,
        createElement("span", { "data-selected-mutation": true }, states.join(",")),
        createElement("button", { "data-save-select": true, onClick: () => mut.mutate("ok") }, "save"),
        createElement("button", { "data-toggle-select": true, onClick: () => setMode("data") }, "toggle"),
      );
    }

    const host = render(createElement(QueryClientProvider, { client }, createElement(Selector)));
    await act(async () => {
      host.querySelector<HTMLButtonElement>("[data-save-select]")?.click();
    });
    await flush();
    expect(host.querySelector("[data-selected-mutation]")?.textContent).toBe("success");

    act(() => {
      host.querySelector<HTMLButtonElement>("[data-toggle-select]")?.click();
    });
    expect(host.querySelector("[data-selected-mutation]")?.textContent).toBe("saved:ok");
  });

  it("suspends with useSuspenseQuery and resets errors via QueryErrorResetBoundary", async () => {
    const client = new QueryClient({ clock: createManualClock(1000) });
    let shouldFail = true;

    function Profile() {
      const q = useSuspenseQuery({
        queryKey: ["profile"],
        retry: 0,
        queryFn: async () => {
          if (shouldFail) throw new Error("network down");
          return "Alice";
        },
      });
      return createElement("span", { "data-profile": true }, q.data);
    }

    const host = render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(QueryErrorResetBoundary, {
          children: ({ reset }) =>
            createElement(
              TestErrorBoundary,
              {
                onReset: reset,
                fallback: (retryBoundary) =>
                  createElement("button", { "data-retry": true, onClick: retryBoundary }, "retry"),
              },
              createElement(Suspense, { fallback: createElement("span", null, "loading...") }, createElement(Profile)),
            ),
        }),
      ),
    );
    await flush();
    await flush();

    expect(host.querySelector("[data-retry]")?.textContent).toBe("retry");
    shouldFail = false;

    act(() => {
      host.querySelector<HTMLButtonElement>("[data-retry]")?.click();
    });
    await flush();
    await flush();

    expect(host.querySelector("[data-profile]")?.textContent).toBe("Alice");
  });
});
