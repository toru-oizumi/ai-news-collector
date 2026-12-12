import http from "node:http";
import https from "node:https";
import { afterEach, beforeEach, vi } from "vitest";

// Tests must opt into fixtures/mocks instead of contacting APIs or spending quota.
beforeEach(() => {
  const forbidden = (): never => {
    throw new Error("Network forbidden in tests: use a fixture or injected fetcher");
  };
  vi.stubGlobal("fetch", forbidden);
  vi.spyOn(http, "request").mockImplementation(forbidden);
  vi.spyOn(http, "get").mockImplementation(forbidden);
  vi.spyOn(https, "request").mockImplementation(forbidden);
  vi.spyOn(https, "get").mockImplementation(forbidden);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
