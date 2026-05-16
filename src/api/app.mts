import { Elysia } from "elysia";
import { cors } from "@elysiajs/cors";
import { openapi } from "@elysiajs/openapi";
import { tracePlugin } from "./plugins/trace.plugin.mts";
import { topicsRouter } from "./topics/router.mts";
import { videosRouter } from "./videos/router.mts";

const apiRoutes = new Elysia({ prefix: "/v1" })
  .use(topicsRouter)
  .use(videosRouter);

// eslint-disable-next-line @typescript-eslint/explicit-module-boundary-types
export function createApp() {
  return new Elysia()
    .use(cors({ origin: ["http://localhost:4200"] }))
    .use(openapi({ path: "/swagger" }))
    .use(tracePlugin)
    .get("/", () => new Response(null, { status: 302, headers: { Location: "/swagger" } }))
    .get("/health", () => ({ status: "ok" }))
    .get("/ready", async () => {
      const { db } = await import("../repository/db.mts");
      db.$client.run("SELECT 1");
      return { status: "ready", db: "ok" };
    })
    .use(apiRoutes);
}
