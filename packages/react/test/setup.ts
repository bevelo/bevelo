// React 19 only wraps updates in act() when the test environment says so; one
// setup file sets the flag for every suite.
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
