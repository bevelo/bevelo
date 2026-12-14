// Mutation entries and the mutation cache.
import { matchesMutationFilter, serializeKey } from "../../pure/key";
import { initialMutationState, reduceMutationState } from "../../pure/state";
import type { MutationAction } from "../../pure/state";
import type {
  MutationCacheConfig,
  MutationEntryState,
  MutationFilter,
  MutationMeta,
  MutationSpec,
} from "../../pure/types";
import type { ClockTimerHandle } from "../drivers";
import { notifyManager } from "../manager/notify";
import { createTaskRunner } from "../runner";
import type { TaskRunner } from "../runner";
import { DEFAULT_GC_TIME_MS, defaultEnv, isEnv, notifyEach, type CacheRuntimeEnv } from "./shared";

export interface MutationObserverListener<TData = unknown, TError = Error, TVariables = void, TContext = unknown> {
  onMutationUpdate(action: MutationAction<TData, TError, TVariables, TContext>): void;
}

/** Single mutation invocation tracked in `MutationCache`. */
export class MutationEntry<TData = unknown, TError = Error, TVariables = void, TContext = unknown> {
  readonly mutationId: number;
  readonly mutationHash: string | undefined;
  readonly #cache: MutationCache;
  #env: CacheRuntimeEnv;
  #opts: MutationSpec<TData, TError, TVariables, TContext>;
  #state: MutationEntryState<TData, TError, TVariables, TContext>;
  readonly #watchers = new Set<MutationObserverListener<TData, TError, TVariables, TContext>>();
  #runner: TaskRunner<TData> | undefined;
  #gcTimer: ClockTimerHandle | undefined;
  #counted = false;

  constructor(
    cacheOrConfig:
      | MutationCache
      | {
          readonly mutationId: number;
          readonly mutationCache: MutationCache;
          readonly options: MutationSpec<TData, TError, TVariables, TContext>;
          readonly state?: MutationEntryState<TData, TError, TVariables, TContext> | undefined;
        },
    env?: CacheRuntimeEnv,
    mutationId?: number,
    options?: MutationSpec<TData, TError, TVariables, TContext>,
    seededState?: MutationEntryState<TData, TError, TVariables, TContext>,
  ) {
    if (cacheOrConfig instanceof MutationCache) {
      this.#cache = cacheOrConfig;
      if (env === undefined || mutationId === undefined || options === undefined) {
        throw new TypeError("MutationEntry requires cache, environment, mutationId, and options");
      }
      this.#env = env;
      this.mutationId = mutationId;
      this.#opts = options;
      this.#state = seededState ?? initialMutationState<TData, TError, TVariables, TContext>();
    } else {
      this.#cache = cacheOrConfig.mutationCache;
      this.#env = cacheOrConfig.mutationCache.getRuntimeEnv();
      this.mutationId = cacheOrConfig.mutationId;
      this.#opts = cacheOrConfig.options;
      this.#state = cacheOrConfig.state ?? initialMutationState<TData, TError, TVariables, TContext>();
    }
    this.mutationHash = this.#opts.mutationKey !== undefined ? serializeKey(this.#opts.mutationKey) : undefined;
    this.syncMutatingCount();
  }

  setRuntimeEnv(env: CacheRuntimeEnv): void {
    this.#env = env;
  }

  get options(): MutationSpec<TData, TError, TVariables, TContext> {
    return this.#opts;
  }

  /** Replaces mutation options, matching TanStack's `Mutation.setOptions` surface. */
  setOptions(options: MutationSpec<TData, TError, TVariables, TContext>): void {
    this.#opts = options;
  }

  get meta(): MutationMeta | undefined {
    return this.options.meta;
  }

  getObserversCount(): number {
    return this.#watchers.size;
  }

  syncMutatingCount(forceFalse = false): void {
    const pending = !forceFalse && this.#state.status === "pending";
    if (pending === this.#counted) return;
    this.#counted = pending;
    this.#cache.adjustMutatingCount(pending ? 1 : -1);
  }

  get state(): MutationEntryState<TData, TError, TVariables, TContext> {
    return this.#state;
  }

  addWatcher(listener: MutationObserverListener<TData, TError, TVariables, TContext>): void {
    this.#watchers.add(listener);
    if (this.#gcTimer !== undefined) {
      this.#gcTimer.cancel();
      this.#gcTimer = undefined;
    }
  }

  /** Alias of `addWatcher` matching TanStack's `Mutation.addObserver` surface. */
  addObserver(listener: MutationObserverListener<TData, TError, TVariables, TContext>): void {
    this.addWatcher(listener);
  }

  removeWatcher(listener: MutationObserverListener<TData, TError, TVariables, TContext>): void {
    this.#watchers.delete(listener);
    this.scheduleGc();
  }

  /** Alias of `removeWatcher` matching TanStack's `Mutation.removeObserver` surface. */
  removeObserver(listener: MutationObserverListener<TData, TError, TVariables, TContext>): void {
    this.removeWatcher(listener);
  }

  /** Clears the pending GC timer, matching TanStack's `Removable.destroy`. */
  destroy(): void {
    if (this.#gcTimer !== undefined) {
      this.#gcTimer.cancel();
      this.#gcTimer = undefined;
    }
  }

  scheduleGc(): void {
    if (this.#gcTimer !== undefined) {
      this.#gcTimer.cancel();
      this.#gcTimer = undefined;
    }
    if (this.#watchers.size > 0 || this.#env.clock.isServer) return;
    const gcMs = this.options.gcTime ?? DEFAULT_GC_TIME_MS;
    if (!Number.isFinite(gcMs)) return;
    this.#gcTimer = this.#env.clock.setTimeout(() => {
      this.#gcTimer = undefined;
      if (this.#watchers.size === 0 && this.#state.status !== "pending") {
        this.#cache.remove(this as unknown as MutationEntry<unknown, unknown, unknown, unknown>);
      }
    }, gcMs);
  }

  #dispatch(action: MutationAction<TData, TError, TVariables, TContext>): void {
    this.#state = reduceMutationState(this.#state, action);
    this.syncMutatingCount();
    if (this.#watchers.size > 0 || this.#cache.hasListeners()) {
      this.#env.scheduler.batch(() => {
        notifyEach(this.#watchers, (l) => l.onMutationUpdate(action));
        this.#cache.emit({
          type: "updated",
          mutation: this as unknown as MutationEntry<unknown, unknown, unknown, unknown>,
          action: action as MutationAction<unknown, unknown, unknown, unknown>,
        });
      });
    }
    this.#env.onActivity?.();
  }

  continue(): Promise<unknown> {
    return this.#runner ? this.#runner.continue() : Promise.resolve();
  }

  async execute(variables: TVariables): Promise<TData> {
    const fn = this.options.mutationFn;
    if (!fn) throw new Error("Missing mutationFn");

    const runExecution = async (): Promise<TData> => {
      let context: TContext | undefined;
      if (this.#state.status !== "pending") {
        this.#dispatch({ type: "pending", variables, context: undefined, submittedAt: this.#env.clock.now() });
      }
      try {
        if (this.#cache.config.onMutate) {
          context = (await this.#cache.config.onMutate(variables, this)) as TContext | undefined;
          if (context !== this.#state.context) this.#dispatch({ type: "context", context });
        }
        if (this.options.onMutate) {
          context = await this.options.onMutate(variables);
          if (context !== this.#state.context) this.#dispatch({ type: "context", context });
        }
        const runner = createTaskRunner<TData, TError>({
          fn: () => fn(variables),
          clock: this.#env.clock,
          online: this.#env.online,
          ...(this.options.networkMode !== undefined ? { networkMode: this.options.networkMode } : {}),
          retry: this.options.retry ?? 0,
          ...(this.options.retryDelay !== undefined ? { retryDelay: this.options.retryDelay } : {}),
          onFail: (_c, error) => this.#dispatch({ type: "fail", error }),
          onPause: () => this.#dispatch({ type: "pause" }),
          onContinue: () => this.#dispatch({ type: "continue" }),
        });
        this.#runner = runner;
        const data = await runner.start();
        if (this.#cache.config.onSuccess) await this.#cache.config.onSuccess(data, variables, context, this);
        if (this.options.onSuccess) await this.options.onSuccess(data, variables, context as TContext);
        if (this.#cache.config.onSettled) await this.#cache.config.onSettled(data, null, variables, context, this);
        if (this.options.onSettled) await this.options.onSettled(data, null, variables, context);
        this.#dispatch({ type: "success", data });
        return data;
      } catch (error) {
        const typedError = error as TError;
        if (this.#cache.config.onError) await this.#cache.config.onError(typedError, variables, context, this);
        if (this.options.onError) await this.options.onError(typedError, variables, context);
        if (this.#cache.config.onSettled) await this.#cache.config.onSettled(undefined, typedError, variables, context, this);
        if (this.options.onSettled) await this.options.onSettled(undefined, typedError, variables, context);
        this.#dispatch({ type: "error", error: typedError });
        throw error;
      } finally {
        this.#runner = undefined;
        this.scheduleGc();
      }
    };

    const scopeId = this.options.scope?.id;
    return scopeId ? this.#cache.runInScope(scopeId, runExecution) : runExecution();
  }
}

export type MutationCacheEvent =
  | { readonly type: "added"; readonly mutation: MutationEntry<unknown, unknown, unknown, unknown> }
  | { readonly type: "removed"; readonly mutation: MutationEntry<unknown, unknown, unknown, unknown> }
  | { readonly type: "updated"; readonly mutation: MutationEntry<unknown, unknown, unknown, unknown>; readonly action: MutationAction<unknown, unknown, unknown, unknown> };

/** Central repository for mutations with per-scope serial queueing. */
export class MutationCache {
  readonly config: MutationCacheConfig;
  readonly #entries = new Set<MutationEntry<unknown, unknown, unknown, unknown>>();
  readonly #listeners = new Set<(event: MutationCacheEvent) => void>();
  readonly #scopes = new Map<string, Promise<unknown>>();
  #env: CacheRuntimeEnv;
  #nextId = 1;
  #mutatingCount = 0;

  constructor(configOrEnv: MutationCacheConfig | CacheRuntimeEnv = {}, envOverride?: CacheRuntimeEnv) {
    if (isEnv(configOrEnv)) {
      this.config = {};
      this.#env = configOrEnv;
    } else {
      this.config = configOrEnv;
      this.#env = envOverride ?? defaultEnv();
    }
  }

  /** Attaches the owning `QueryClient` runtime environment. */
  bindRuntime(env: CacheRuntimeEnv): void {
    this.#env = env;
    for (const m of this.#entries) m.setRuntimeEnv(env);
  }

  /** Returns the active cache runtime environment for direct Mutation construction. */
  getRuntimeEnv(): CacheRuntimeEnv {
    return this.#env;
  }

  get mutatingCount(): number {
    return this.#mutatingCount;
  }

  hasListeners(): boolean {
    return this.#listeners.size > 0;
  }

  /** Alias of `emit` matching TanStack's `MutationCache.notify` surface. */
  notify(event: MutationCacheEvent): void {
    this.emit(event);
  }

  /** Subscribable hook invoked when a listener subscribes. */
  protected onSubscribe(): void {}

  /** Subscribable hook invoked when a listener unsubscribes. */
  protected onUnsubscribe(): void {}

  adjustMutatingCount(delta: number): void {
    this.#mutatingCount += delta;
  }

  emit(event: MutationCacheEvent): void {
    if (this.#listeners.size === 0) return;
    this.#env.scheduler.batch(() => notifyEach(this.#listeners, (l) => notifyManager.wrapNotify(() => l(event))));
  }

  subscribe(listener: (event: MutationCacheEvent) => void): () => void {
    this.#listeners.add(listener);
    this.onSubscribe();
    return () => {
      this.#listeners.delete(listener);
      this.onUnsubscribe();
    };
  }

  build<TData, TError, TVariables, TContext>(
    options: MutationSpec<TData, TError, TVariables, TContext>,
    seededState?: MutationEntryState<TData, TError, TVariables, TContext>,
  ): MutationEntry<TData, TError, TVariables, TContext> {
    const mutation = new MutationEntry<TData, TError, TVariables, TContext>(
      this,
      this.#env,
      this.#nextId++,
      options,
      seededState,
    );
    const erased = mutation as unknown as MutationEntry<unknown, unknown, unknown, unknown>;
    this.add(erased);
    return mutation;
  }

  /** Adds an existing mutation entry, emitting TanStack's `added` event. */
  add<TData, TError, TVariables, TContext>(
    mutation: MutationEntry<TData, TError, TVariables, TContext>,
  ): void {
    const erased = mutation as unknown as MutationEntry<unknown, unknown, unknown, unknown>;
    if (this.#entries.has(erased)) return;
    this.#entries.add(erased);
    this.emit({ type: "added", mutation: erased });
    this.#env.onActivity?.();
  }

  /** Whether the scoped mutation may start, matching TanStack's serial scope gate. */
  canRun<TData, TError, TVariables, TContext>(
    mutation: MutationEntry<TData, TError, TVariables, TContext>,
  ): boolean {
    const scopeId = mutation.options.scope?.id;
    if (typeof scopeId !== "string") return true;
    const erased = mutation as unknown as MutationEntry<unknown, unknown, unknown, unknown>;
    for (const entry of this.#entries) {
      if (entry.options.scope?.id !== scopeId) continue;
      if (entry.state.status === "pending") return entry === erased;
    }
    return true;
  }

  /** Continues the next paused mutation in the same scope, if any. */
  runNext<TData, TError, TVariables, TContext>(
    mutation: MutationEntry<TData, TError, TVariables, TContext>,
  ): Promise<unknown> {
    const scopeId = mutation.options.scope?.id;
    if (typeof scopeId !== "string") return Promise.resolve();
    const erased = mutation as unknown as MutationEntry<unknown, unknown, unknown, unknown>;
    for (const entry of this.#entries) {
      if (entry === erased || entry.options.scope?.id !== scopeId) continue;
      if (entry.state.isPaused) return entry.continue();
    }
    return Promise.resolve();
  }

  remove(mutation: MutationEntry<unknown, unknown, unknown, unknown>): void {
    if (!this.#entries.delete(mutation)) return;
    mutation.syncMutatingCount(true);
    this.emit({ type: "removed", mutation });
    this.#env.onActivity?.();
  }

  clear(): void {
    for (const m of Array.from(this.#entries)) this.remove(m);
  }

  getAll(): readonly MutationEntry<unknown, unknown, unknown, unknown>[] {
    return [...this.#entries];
  }

  find(filter?: MutationFilter): MutationEntry<unknown, unknown, unknown, unknown> | undefined {
    return this.#search(filter, true)[0];
  }

  findAll(filter?: MutationFilter): readonly MutationEntry<unknown, unknown, unknown, unknown>[] {
    if (!filter) return this.getAll();
    return this.#search(filter, false);
  }

  #search(filter: MutationFilter | undefined, firstOnly: boolean): MutationEntry<unknown, unknown, unknown, unknown>[] {
    const exactHash = filter?.mutationKey !== undefined && filter.exact === true ? serializeKey(filter.mutationKey) : undefined;
    const out: MutationEntry<unknown, unknown, unknown, unknown>[] = [];
    for (const m of this.#entries) {
      if (
        matchesMutationFilter(
          { mutationKey: m.options.mutationKey, mutationHash: m.mutationHash, state: m.state, meta: m.options.meta, options: m.options },
          filter,
          exactHash,
        )
      ) {
        out.push(m);
        if (firstOnly) break;
      }
    }
    return out;
  }

  async resumePausedMutations(): Promise<void> {
    const paused = [...this.#entries].filter((m) => m.state.isPaused);
    await Promise.all(paused.map((m) => m.continue()));
  }

  runInScope<T>(scopeId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.#scopes.get(scopeId);
    const next = prev ? prev.catch(() => undefined).then(fn) : fn();
    const cleanup = next.catch(() => undefined).finally(() => {
      if (this.#scopes.get(scopeId) === cleanup) this.#scopes.delete(scopeId);
    });
    this.#scopes.set(scopeId, cleanup);
    return next;
  }
}
