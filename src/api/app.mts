import { Elysia } from "elysia";
import { cors } from "@elysiajs/cors";
import { openapi } from "@elysiajs/openapi";
import { tracePlugin } from "./plugins/trace.plugin.mts";
import { topicsRouter } from "./topics/router.mts";
import { videosRouter } from "./videos/router.mts";
import { runsRouter } from "./runs/router.mts";
import { ratingsRouter } from "./ratings/router.mts";
import { statsRouter } from "./stats/router.mts";

const apiRoutes = new Elysia({ prefix: "/v1" })
  .use(topicsRouter)
  .use(videosRouter)
  .use(runsRouter)
  .use(ratingsRouter)
  .use(statsRouter);

export function createApp() {
  return new Elysia()
    .use(cors({ origin: ["http://localhost:4200"] }))
    .use(openapi({ path: "/swagger" }))
    .use(tracePlugin)
    .get("/", () => new Response(null, { status: 302, headers: { Location: "/swagger" } }))
    .get("/health", () => ({ status: "ok" }))
    .get("/ready", async ({ set }) => {
      try {
        const { db } = await import("../repository/db.mts");
        db.$client.run("SELECT 1");
        return { status: "ready", db: "ok" };
      } catch {
        set.status = 503;
        return { status: "not-ready", db: "failed" };
      }
    })
    .use(apiRoutes);
}
