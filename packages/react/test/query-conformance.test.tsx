import { Component, Suspense, act, createElement, useContext, useState } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vite-plus/test";
import { createManualClock } from "@bevelo/query";
import {
  HydrationBoundary,
  IsRestoringProvider,
  QueryClient,
  QueryClientContext,
  QueryClientProvider,
  QueryErrorResetBoundary,
  QueryObserver,
  dehydrate,
  hydrate,
  infiniteQueryOptions,
  keepPreviousData,
  mutationOptions,
  queryOptions,
  replaceEqualDeep,
  skipToken,
  useInfiniteQuery,
  useMutation,
  useMutationState,
  usePrefetchInfiniteQuery,
  usePrefetchQuery,
  useQueries,
  useQuery,
  useQueryErrorResetBoundary,
  useSuspenseInfiniteQuery,
  useSuspenseQueries,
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

const flush = async (ms = 12): Promise<void> => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
};

class ErrorTrap extends Component<
  { readonly fallback: (msg: string, reset: () => void) => ReactNode; readonly onReset?: () => void; readonly children?: ReactNode },
  { readonly error: Error | null }
> {
  override state: { readonly error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override componentDidCatch(_error: Error, _info: ErrorInfo) {}
  override render() {
    if (this.state.error !== null) {
      return this.props.fallback(this.state.error.message, () => {
        this.props.onReset?.();
        this.setState({ error: null });
      });
    }
    return this.props.children;
  }
}

describe("@bevelo/react query conformance", () => {
  it("supports single-entry imports, optimistic key transitions without stale flash, and keepPreviousData", async () => {
    const client = new QueryClient({ clock: createManualClock(1_000) });
    const renderedFrames: string[] = [];

    function ClientContextProbe() {
      const ctx = useContext(QueryClientContext);
      return createElement("span", { "data-ctx": true }, ctx === client ? "ok" : "missing");
    }

    function KeyTransitionView() {
      const [id, setId] = useState(1);
      const plain = useQuery({
        queryKey: ["plain-item", id],
        queryFn: async () => {
          await new Promise((r) => setTimeout(r, 15));
          return `val-${id}`;
        },
      });
      const sticky = useQuery({
        queryKey: ["sticky-item", id],
        placeholderData: keepPreviousData,
        queryFn: async () => {
          await new Promise((r) => setTimeout(r, 15));
          return `sval-${id}`;
        },
      });
      renderedFrames.push(
        `id=${id}|plain=${plain.status}:${plain.data ?? "u"}|sticky=${sticky.data ?? "u"}:ph=${sticky.isPlaceholderData}`,
      );
      return createElement(
        "div",
        null,
        createElement(ClientContextProbe),
        createElement("span", { "data-plain": true }, `${plain.status}:${plain.fetchStatus}:${plain.data ?? "none"}`),
        createElement("span", { "data-sticky": true }, `${sticky.data ?? "none"}:${sticky.isPlaceholderData}`),
        createElement("button", { "data-next": true, onClick: () => setId(2) }, "next"),
      );
    }

    const host = render(
      createElement(QueryClientProvider, { client }, createElement(KeyTransitionView)),
    );
    await flush(30);
    expect(host.querySelector("[data-ctx]")?.textContent).toBe("ok");
    expect(host.querySelector("[data-plain]")?.textContent).toBe("success:idle:val-1");
    expect(host.querySelector("[data-sticky]")?.textContent).toBe("sval-1:false");

    renderedFrames.length = 0;
    act(() => {
      host.querySelector<HTMLButtonElement>("[data-next]")?.click();
    });
    // The synchronous render on id=2 MUST show plain pending/u (no stale val-1 flash) and sticky ph=true.
    expect(renderedFrames[0]).toBe("id=2|plain=pending:u|sticky=sval-1:ph=true");

    await flush(30);
    expect(host.querySelector("[data-plain]")?.textContent).toBe("success:idle:val-2");
    expect(host.querySelector("[data-sticky]")?.textContent).toBe("sval-2:false");
  });

  it("infers heterogeneous tuple types in useQueries and supports useSuspenseQueries & useSuspenseInfiniteQuery", async () => {
    const client = new QueryClient({ clock: createManualClock(1_000) });

    const countOpt = queryOptions({
      queryKey: ["count-opt"] as const,
      queryFn: async () => 7,
    });
    const infOpt = infiniteQueryOptions({
      queryKey: ["suspense-inf"] as const,
      initialPageParam: 1,
      queryFn: async ({ pageParam }) => `page-${pageParam}`,
      getNextPageParam: () => undefined,
    });

    function TupleCheck() {
      const results = useQueries({
        queries: [
          countOpt,
          { queryKey: ["label"], queryFn: async () => "ready" },
        ],
      });
      expectTypeOf(results[0].data).toEqualTypeOf<number | undefined>();
      expectTypeOf(results[1].data).toEqualTypeOf<string | undefined>();
      return createElement("span", { "data-tuple": true }, `${results[0].data ?? 0}:${results[1].data ?? "-"}`);
    }

    function SuspenseView() {
      const [first, second] = useSuspenseQueries({
        queries: [
          { queryKey: ["sq", 1], queryFn: async () => 100 },
          { queryKey: ["sq", 2], queryFn: async () => "two" },
        ],
      });
      const inf = useSuspenseInfiniteQuery(infOpt);
      return createElement(
        "span",
        { "data-suspense": true },
        `${first.data}:${second.data}:${inf.data?.pages.join(",") ?? ""}`,
      );
    }

    const host = render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(TupleCheck),
        createElement(
          Suspense,
          { fallback: createElement("span", null, "loading") },
          createElement(SuspenseView),
        ),
      ),
    );
    await flush(25);
    await flush(25);

    expect(host.querySelector("[data-tuple]")?.textContent).toBe("7:ready");
    expect(host.querySelector("[data-suspense]")?.textContent).toBe("100:two:page-1");
  });

  it("supports 0-arg mutate, throwOnError on useMutation/useInfiniteQuery, select on useInfiniteQuery, and IsRestoringProvider", async () => {
    const client = new QueryClient({ clock: createManualClock(1_000) });
    const mutFn = vi.fn(async () => {
      throw new Error("mut-boom");
    });

    function MutationRunner() {
      const mut = useMutation(
        mutationOptions({
          mutationKey: ["void-mut"],
          mutationFn: mutFn,
          throwOnError: true,
        }),
      );
      const states = useMutationState({ filters: { mutationKey: ["void-mut"] }, select: (s) => s.status });
      return createElement(
        "button",
        { "data-fire": true, "data-states": states.join(","), onClick: () => mut.mutate() },
        "fire",
      );
    }

    function InfiniteSelected() {
      const inf = useInfiniteQuery({
        queryKey: ["inf-selected"],
        initialPageParam: 1,
        queryFn: async ({ pageParam }) => [pageParam, pageParam + 10],
        getNextPageParam: (_l, _a, p) => (p < 2 ? p + 1 : undefined),
        select: (data) => data.pages.flat(),
      });
      return createElement(
        "span",
        { "data-inf-sel": true },
        `${(inf.data ?? []).join(",")}:next=${inf.hasNextPage}`,
      );
    }

    function PrefetchAndReset() {
      usePrefetchQuery({ queryKey: ["pre-q"], queryFn: async () => "pre" });
      usePrefetchInfiniteQuery({
        queryKey: ["pre-inf"],
        initialPageParam: 0,
        queryFn: async () => "p0",
        getNextPageParam: () => undefined,
      });
      const boundary = useQueryErrorResetBoundary();
      return createElement("span", { "data-reset-ready": true }, typeof boundary.reset);
    }

    const obs = new QueryObserver(client, { queryKey: ["obs-smoke"], queryFn: async () => "obs" });
    expect(obs.getCurrentResult().status).toBe("pending");
    obs.destroy();

    expect(replaceEqualDeep({ a: [1, 2] }, { a: [1, 2] })).not.toBeUndefined();
    const skippedOpt = queryOptions({ queryKey: ["skip-k"], queryFn: skipToken });
    expect(skippedOpt.queryFn).toBe(skipToken);

    const restoringFetcher = vi.fn(async () => "restored-later");
    function RestoringProbe() {
      const q = useQuery({ queryKey: ["restoring-q"], queryFn: restoringFetcher });
      return createElement("span", { "data-restoring": true }, q.fetchStatus);
    }

    const host = render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(
          QueryErrorResetBoundary,
          {
            children: ({ reset }) =>
              createElement(
                ErrorTrap,
                {
                  onReset: reset,
                  fallback: (msg) => createElement("span", { "data-err": true }, msg),
                },
                createElement(MutationRunner),
              ),
          },
        ),
        createElement(InfiniteSelected),
        createElement(PrefetchAndReset),
        createElement(
          IsRestoringProvider,
          { value: true },
          createElement(RestoringProbe),
        ),
        createElement(HydrationBoundary, { state: dehydrate(client) }),
      ),
    );
    await flush(25);

    expect(host.querySelector("[data-inf-sel]")?.textContent).toBe("1,11:next=true");
    expect(host.querySelector("[data-reset-ready]")?.textContent).toBe("function");
    expect(restoringFetcher).not.toHaveBeenCalled();
    expect(client.getQueryData(["pre-q"])).toBe("pre");
    expect(client.getQueryData(["pre-inf"])).toEqual({ pages: ["p0"], pageParams: [0] });

    const snap = dehydrate(client);
    const other = new QueryClient();
    hydrate(other, snap);
    expect(other.getQueryData(["pre-q"])).toBe("pre");

    act(() => {
      host.querySelector<HTMLButtonElement>("[data-fire]")?.click();
    });
    await flush(25);
    expect(host.querySelector("[data-err]")?.textContent).toBe("mut-boom");

    const sup = useSuspenseQuery;
    expect(typeof sup).toBe("function");
  });
});
