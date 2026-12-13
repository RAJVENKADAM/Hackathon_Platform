import { createRequire } from "node:module";
import fs from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const apiSource = fs.readFileSync(require.resolve("../assets/js/api.js"), "utf8");

describe("API base URL normalization", () => {
  it.each([
    ["", "/api/v1"],
    ["/", "/api/v1"],
    ["/api/v1/", "/api/v1"],
    ["https://api.example.com/", "https://api.example.com/api/v1"],
    ["https://api.example.com/api/v1/", "https://api.example.com/api/v1"],
  ])("routes bidding requests through the API prefix for %s", async (baseUrl, expectedBase) => {
    const requests = [];
    const window = {
      HX: { cfg: { apiBaseUrl: baseUrl, useMock: false } },
      location: { hostname: "frontend.example" },
    };
    const context = {
      window,
      URL,
      URLSearchParams,
      File: class File {},
      fetch: async (url, init) => {
        requests.push({ url, init });
        return { ok: true, json: async () => ({}) };
      },
    };

    vm.runInNewContext(apiSource, context);
    await window.HX.api.post("/participant/bidding/round/start", { numberIndex: 2 });

    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe(
      expectedBase + "/participant/bidding/round/start",
    );
    expect(requests[0].init.method).toBe("POST");
  });
});
