// React reads this flag from the global object to decide whether `act` is
// allowed to flush updates. Declaring it once lets every test assign it
// directly, instead of casting `globalThis` at each call site.
declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

export {};
