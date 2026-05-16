import { describe, it, expect, afterAll } from "bun:test";
import { createApp } from "../app.mts";

describe("Topics CRUD — update and delete", () => {
  const server = createApp().listen(0);
  const port = server.server!.port;
  const base = `http://localhost:${port}`;

  afterAll(() => server.stop(true));

  it("PATCH /v1/topics/:id returns 404 for unknown topic", async () => {
    const res = await fetch(`${base}/v1/topics/99999`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "New Name" }),
    });
    expect(res.status).toBe(404);
  });

  it("PATCH /v1/topics/:id returns 400 when body is empty object", async () => {
    const res = await fetch(`${base}/v1/topics/1`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
  });

  it("DELETE /v1/topics/:id returns 404 for unknown topic", async () => {
    const res = await fetch(`${base}/v1/topics/99999`, {
      method: "DELETE",
    });
    expect(res.status).toBe(404);
  });
});
