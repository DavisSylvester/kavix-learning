import { createApp } from "./app.mts";
import { logger } from "../config/logger.mts";

const PORT = Number(Bun.env["PORT"] ?? 3101);

const app = createApp().listen(PORT);

logger.info(`API server running at http://localhost:${PORT}`);
logger.info(`Swagger docs at http://localhost:${PORT}/swagger`);

export type App = typeof app;
