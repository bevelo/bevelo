// The storage domain's public subpath. It was one file until the domain grew a
// versioned store, a migration chain and a namespacing rule; the stable pair
// (createPreferences, memoryStorage) moved to storage/preferences.ts unchanged,
// and this file keeps the subpath every importer already resolves — the package
// manifest still points "./foundation/storage" here, so nothing that imports the
// domain had to move.
//
// The stable names are in storage/preferences.ts, tagged @stable there. Everything
// else the folder exports is @experimental and lives beside it.
//
// Internal module: not a public subpath.
export * from "./storage/index";
