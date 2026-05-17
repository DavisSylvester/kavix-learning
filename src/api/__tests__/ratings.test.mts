import { describe, it, expect, afterAll } from "bun:test";
import { createApp } from "../app.mts";

describe("Ratings endpoints", () => {
  const server = createApp().listen(0);
  const port = server.server!.port;
  const base = `http://localhost:${port}`;

  afterAll(() => server.stop(true));

  it("GET /v1/videos/unknown-id/ratings returns 200 with empty ratings", async () => {
    const res = await fetch(`${base}/v1/videos/unknown-id-xyz/ratings`);
    expect(res.status).toBe(200);
    const body = await res.json() as { ratings: unknown[]; averageRating: number; total: number };
    expect(body.ratings).toHaveLength(0);
    expect(body.total).toBe(0);
    expect(body.averageRating).toBe(0);
  });

  it("POST /v1/ratings returns 400 for invalid rating value", async () => {
    const res = await fetch(`${base}/v1/ratings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topicId: 1, videoId: "abc", rating: 6 }),
    });
    expect(res.status).toBe(400);
  });

  it("POST /v1/ratings returns 400 when body is missing required fields", async () => {
    const res = await fetch(`${base}/v1/ratings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ videoId: "abc" }),
    });
    expect(res.status).toBe(400);
  });
});
