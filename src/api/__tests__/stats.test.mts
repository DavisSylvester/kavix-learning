import { describe, it, expect, afterAll } from "bun:test";
import { createApp } from "../app.mts";

describe("Stats endpoint", () => {
  const server = createApp().listen(0);
  const port = server.server!.port;
  const base = `http://localhost:${port}`;

  afterAll(() => server.stop(true));

  it("GET /v1/stats returns 200 with all stat fields", async () => {
    const res = await fetch(`${base}/v1/stats`);
    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(typeof body["totalVideos"]).toBe("number");
    expect(typeof body["totalTopics"]).toBe("number");
    expect(typeof body["totalRatings"]).toBe("number");
    expect(typeof body["runsToday"]).toBe("number");
    expect(typeof body["videosDiscoveredToday"]).toBe("number");
    expect(typeof body["avgRating"]).toBe("number");
  });
});
