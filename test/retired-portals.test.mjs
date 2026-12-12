import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const mongoose = require("mongoose");
const previousSessionSameSite = process.env.SESSION_SAMESITE;
process.env.SESSION_SAMESITE = "lax";
const server = require("../server");
if (previousSessionSameSite === undefined)
  delete process.env.SESSION_SAMESITE;
else process.env.SESSION_SAMESITE = previousSessionSameSite;

let listener;

afterEach(async () => {
  if (listener) {
    await new Promise((resolve) => listener.close(resolve));
    listener = null;
  }
  vi.restoreAllMocks();
});

async function request(method, path, body) {
  listener = server.app.listen(0);
  await new Promise((resolve) => listener.once("listening", resolve));
  const { port } = listener.address();
  return fetch(`http://127.0.0.1:${port}/api/v1${path}`, {
    method,
    headers: {
      Cookie: "kquest_admin=test-admin-session",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("retired public and admin features", () => {
  it("does not publish executive rows", async () => {
    const response = await request("GET", "/public/team");
    expect(response.status).toBe(404);
  });

  it("does not expose executive placement management", async () => {
    const response = await request("PUT", "/admin/executives/exec-a/placement", {
      rowId: "row-1",
      place: 1,
    });
    expect(response.status).toBe(404);
  });

  it("does not expose executive or organizer resource collections", async () => {
    const resource = mongoose.model("Resource");
    const find = vi.spyOn(resource, "find");
    const response = await request("GET", "/admin/executive-rows");
    expect(response.status).toBe(404);
    expect(find).not.toHaveBeenCalled();
  });
});
