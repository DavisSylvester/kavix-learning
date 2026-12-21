import winston from 'winston';
import { getTraceId } from './trace.mts';

const isDev: boolean = Bun.env['NODE_ENV'] !== 'production';

const addTrace: winston.Logform.FormatWrap = winston.format((info: winston.Logform.TransformableInfo) => {
  info['traceId'] = getTraceId();
  return info;
});

const devFormat: winston.Logform.Format = winston.format.printf((info: winston.Logform.TransformableInfo) => {
  const { level, message, timestamp, traceId, ...meta } = info;
  const rest: string = Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : '';
  return `${String(timestamp)} ${level} [${String(traceId)}] ${String(message)}${rest}`;
});

/** Shared Winston logger. Every entry carries the active request trace id. */
export const logger: winston.Logger = winston.createLogger({
  level: Bun.env['LOG_LEVEL'] ?? 'info',
  silent: Bun.env['NODE_ENV'] === 'test' && Bun.env['LOG_LEVEL'] === undefined,
  format: isDev
    ? winston.format.combine(addTrace(), winston.format.timestamp(), winston.format.colorize(), devFormat)
    : winston.format.combine(addTrace(), winston.format.timestamp(), winston.format.errors({ stack: true }), winston.format.json()),
  transports: [new winston.transports.Console()],
});
