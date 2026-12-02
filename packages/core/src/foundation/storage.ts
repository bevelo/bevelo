// Re-exports the storage domain's surface from storage/index.ts, so an import of
// `./storage` from inside the package resolves to the whole folder.
//
// Internal module: not a public subpath.
export * from "./storage/index";
