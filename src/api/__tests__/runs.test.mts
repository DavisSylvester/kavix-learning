import { describe, it, expect, afterAll } from "bun:test";
import { createApp } from "../app.mts";

describe("Runs endpoints", () => {
  const server = createApp().listen(0);
  const port = server.server!.port;
  const base = `http://localhost:${port}`;

  afterAll(() => server.stop(true));

  it("GET /v1/runs returns 200 with runs array and pagination", async () => {
    const res = await fetch(`${base}/v1/runs`);
    expect(res.status).toBe(200);
    const body = await res.json() as { data: unknown[]; count: number; page: number; pageSize: number };
    expect(Array.isArray(body.data)).toBe(true);
    expect(typeof body.count).toBe("number");
    expect(body.page).toBe(1);
    expect(body.pageSize).toBe(20);
  });

  it("GET /v1/runs?topicId=999 returns empty array", async () => {
    const res = await fetch(`${base}/v1/runs?topicId=999`);
    expect(res.status).toBe(200);
    const body = await res.json() as { data: unknown[]; count: number };
    expect(body.data).toHaveLength(0);
    expect(body.count).toBe(0);
  });

  it("GET /v1/runs/:id returns 404 for unknown id", async () => {
    const res = await fetch(`${base}/v1/runs/nonexistent-id`);
    expect(res.status).toBe(404);
  });

  it("GET /v1/runs/:id/videos returns 404 for unknown run", async () => {
    const res = await fetch(`${base}/v1/runs/nonexistent-id/videos`);
    expect(res.status).toBe(404);
  });
});
