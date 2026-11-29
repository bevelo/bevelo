// React 19 only wraps updates in act() when the test environment says so.
// Individual suites used to set this flag themselves; one setup file keeps the
// warning out of the suites that forgot.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
