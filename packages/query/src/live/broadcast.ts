// Cross-tab QueryClient cache synchronization over BroadcastChannel.
// @experimental

import { serializeKey } from "../pure/key";
import type { QueryKey } from "../pure/types";
import type { QueryClient } from "./client";

export interface BroadcastChannelLike {
  postMessage(message: unknown): void;
  onmessage: ((event: { readonly data: unknown }) => void) | null;
  close(): void;
}

export interface BroadcastSyncOptions {
  readonly queryClient: QueryClient;
  readonly channelName?: string | undefined;
  readonly createChannel?: ((name: string) => BroadcastChannelLike) | undefined;
  readonly senderId?: string | undefined;
}

type SyncMessage =
  | { readonly sender: string; readonly kind: "setData"; readonly queryKey: QueryKey; readonly data: unknown; readonly updatedAt: number }
  | { readonly sender: string; readonly kind: "invalidate"; readonly queryKey: QueryKey }
  | { readonly sender: string; readonly kind: "remove"; readonly queryKey: QueryKey };

let nextFallbackSender = 1;

function generateSenderId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${nextFallbackSender++}`;
}

/** Broadcasts query data updates, invalidations, and removals across browser tabs. */
export function syncQueryClientAcrossTabs(options: BroadcastSyncOptions): () => void {
  const name = options.channelName ?? "bevelo:query-sync";
  const createChannel =
    options.createChannel ??
    (typeof BroadcastChannel !== "undefined"
      ? (n: string) => new BroadcastChannel(n) as unknown as BroadcastChannelLike
      : undefined);

  if (!createChannel) {
    return () => undefined;
  }

  const channel = createChannel(name);
  const sender = options.senderId ?? generateSenderId();
  const suppressedHashes = new Set<string>();

  const unsub = options.queryClient.getQueryCache().subscribe((event) => {
    const hash = event.query.queryHash;
    if (suppressedHashes.has(hash)) return;

    if (event.type === "updated") {
      if (event.action.type === "success" || event.action.type === "setData") {
        const msg: SyncMessage = {
          sender,
          kind: "setData",
          queryKey: event.query.queryKey,
          data: event.query.state.data,
          updatedAt: event.query.state.dataUpdatedAt,
        };
        channel.postMessage(msg);
      } else if (event.action.type === "invalidate") {
        const msg: SyncMessage = {
          sender,
          kind: "invalidate",
          queryKey: event.query.queryKey,
        };
        channel.postMessage(msg);
      }
    } else if (event.type === "removed") {
      const msg: SyncMessage = {
        sender,
        kind: "remove",
        queryKey: event.query.queryKey,
      };
      channel.postMessage(msg);
    }
  });

  channel.onmessage = (rawEvent): void => {
    const msg = rawEvent.data as Partial<SyncMessage> | null | undefined;
    if (!msg || typeof msg !== "object" || msg.sender === sender || !Array.isArray(msg.queryKey)) {
      return;
    }
    const hash = serializeKey(msg.queryKey);
    suppressedHashes.add(hash);
    try {
      if (msg.kind === "setData") {
        options.queryClient.setQueryData(msg.queryKey, msg.data, {
          updatedAt: typeof msg.updatedAt === "number" ? msg.updatedAt : undefined,
        });
      } else if (msg.kind === "invalidate") {
        void options.queryClient.invalidateQueries({ queryKey: msg.queryKey, exact: true });
      } else if (msg.kind === "remove") {
        options.queryClient.removeQueries({ queryKey: msg.queryKey, exact: true });
      }
    } finally {
      suppressedHashes.delete(hash);
    }
  };

  return () => {
    unsub();
    channel.onmessage = null;
    channel.close();
  };
}
