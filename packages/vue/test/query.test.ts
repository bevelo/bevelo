import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick, ref } from "vue";
import { QueryClient, createManualClock } from "@bevelo/query";
import {
  VueQueryPlugin,
  provideQueryClient,
  useInfiniteQuery,
  useIsFetching,
  useIsMutating,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "../src/query";

afterEach(() => {
  document.body.replaceChildren();
});

const flush = async (): Promise<void> => {
  await new Promise((r) => setTimeout(r, 15));
  await nextTick();
};

describe("@bevelo/vue query adapter", () => {
  it("provides client via VueQueryPlugin and reacts to key getter changes", async () => {
    const client = new QueryClient({ clock: createManualClock(1000) });
    const fetcher = vi.fn(async (id: number) => `item-${id}`);

    const App = defineComponent({
      setup() {
        const id = ref(1);
        const query = useQuery(() => ({
          queryKey: ["item", id.value] as const,
          queryFn: () => fetcher(id.value),
        }));
        const fetching = useIsFetching();
        return () =>
          h("div", [
            h("span", { "data-val": true }, query.data.value ?? "pending"),
            h("span", { "data-fetching": true }, String(fetching.value)),
            h("button", { onClick: () => (id.value = 2) }, "switch"),
          ]);
      },
    });

    const wrapper = mount(App, {
      global: {
        plugins: [[VueQueryPlugin, { queryClient: client }]],
      },
    });
    await flush();

    expect(wrapper.find("[data-val]").text()).toBe("item-1");
    await wrapper.find("button").trigger("click");
    await flush();
    expect(wrapper.find("[data-val]").text()).toBe("item-2");
    expect(fetcher).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });

  it("supports provideQueryClient, useInfiniteQuery, useQueries, and useMutation", async () => {
    const client = new QueryClient({ clock: createManualClock(1000) });

    const Child = defineComponent({
      setup() {
        const injected = useQueryClient();
        expect(injected).toBe(client);

        const inf = useInfiniteQuery(() => ({
          queryKey: ["vue-inf"],
          initialPageParam: 1,
          queryFn: async ({ pageParam }) => `page-${pageParam}`,
          getNextPageParam: (_l, _a, last) => (last < 2 ? last + 1 : undefined),
        }));

        const sum = useQueries(() => ({
          queries: [
            { queryKey: ["v", 1], queryFn: async () => 3 },
            { queryKey: ["v", 2], queryFn: async () => 4 },
          ],
          combine: (list) => list.reduce((a, b) => a + (Number(b.data) || 0), 0),
        }));

        const mut = useMutation({
          mutationFn: async (v: string) => `done:${v}`,
        });
        const mutating = useIsMutating();

        return () =>
          h("div", [
            h("span", { "data-pages": true }, (inf.data.value?.pages ?? []).join(",")),
            h("span", { "data-sum": true }, String(sum.value)),
            h("span", { "data-mut": true }, `${mut.data.value ?? "idle"}:${mutating.value}`),
            h("button", { "data-next": true, onClick: () => void inf.fetchNextPage() }, "next"),
            h("button", { "data-run": true, onClick: () => mut.mutate("vue") }, "run"),
          ]);
      },
    });

    const Root = defineComponent({
      setup() {
        provideQueryClient(client);
        return () => h(Child);
      },
    });

    const wrapper = mount(Root);
    await flush();

    expect(wrapper.find("[data-pages]").text()).toBe("page-1");
    expect(wrapper.find("[data-sum]").text()).toBe("7");

    await wrapper.find("[data-next]").trigger("click");
    await wrapper.find("[data-run]").trigger("click");
    await flush();

    expect(wrapper.find("[data-pages]").text()).toBe("page-1,page-2");
    expect(wrapper.find("[data-mut]").text()).toBe("done:vue:0");
    wrapper.unmount();
  });
});
