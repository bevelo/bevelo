// The storage domain's public surface. One module per question — where the bytes
// live, what a key says, what a payload is, how versions move, and the store that
// puts them together — plus the stable pair this domain shipped with, unchanged.
// A component imports only the behaviour it needs; nothing in core imports this
// file, so a host that wants createPreferences does not pay for the migration
// chain.
//
// @stable

export { cookieBackend, memoryBackend, storageBackend } from "./backend";
export type {
  BackendWrite,
  CookieBackendOptions,
  CookieJar,
  MemoryBackendOptions,
  StorageBackend,
  StringStorage,
  WriteFailure,
} from "./backend";

export { encodeEnvelope, readEnvelope } from "./envelope";
export type {
  EnvelopeRead,
  EnvelopeReadOptions,
  EnvelopeRefusal,
  EnvelopeWriteOptions,
  StoredEnvelope,
} from "./envelope";

export { keyPrefix, keyWithin, namespacedKey, namespaceOf } from "./key";

export { migrate } from "./migrations";
export type { Migration, MigrationRead } from "./migrations";

export { createPreferences, memoryStorage } from "./preferences";
export type { Preferences, PreferencesOptions } from "./preferences";

export { createVersionedStore } from "./store";
export type {
  StoreReadReason,
  StoreWrite,
  VersionedRead,
  VersionedSetOptions,
  VersionedStore,
  VersionedStoreOptions,
} from "./store";
