import { describe, it, expect, afterAll } from "bun:test";
import { createApp } from "../app.mts";

describe("API smoke tests", () => {
  const server = createApp().listen(0);
  const port = server.server!.port;
  const base = `http://localhost:${port}`;

  afterAll(() => server.stop(true));

  it("GET /health returns 200 with status ok", async () => {
    const res = await fetch(`${base}/health`);
    expect(res.status).toBe(200);
    const body = await res.json() as { status: string };
    expect(body.status).toBe("ok");
  });

  it("GET /ready returns 200 with db ok", async () => {
    const res = await fetch(`${base}/ready`);
    expect(res.status).toBe(200);
    const body = await res.json() as { status: string; db: string };
    expect(body.status).toBe("ready");
    expect(body.db).toBe("ok");
  });

  it("GET / redirects to /swagger", async () => {
    const res = await fetch(`${base}/`, { redirect: "manual" });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/swagger");
  });

  it("GET /swagger returns 200 HTML", async () => {
    const res = await fetch(`${base}/swagger`);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text.toLowerCase()).toContain("<!doctype html");
  });

  it("GET /v1/topics returns 200", async () => {
    const res = await fetch(`${base}/v1/topics`);
    expect(res.status).toBe(200);
    const body = await res.json() as { data: unknown[]; count: number };
    expect(Array.isArray(body.data)).toBe(true);
    expect(typeof body.count).toBe("number");
  });
});
