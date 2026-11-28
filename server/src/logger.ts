import pino, { type Logger } from "pino";

// One structured logger for the whole server.
// Development: readable lines (pino-pretty). Production: one JSON object per
// line, which Render keeps and can search. Tests: silent unless LOG_LEVEL is set.
//
// Secrets never reach the logs: the admin password header, cookies and any
// password or PIN field are replaced with "[redacted]" wherever they appear.
// Room PINs are only ever kept as a salted hash anyway (rooms/pin.ts).

export const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'req.headers["x-admin-password"]',
  "password",
  "pin",
  "*.password",
  "*.pin",
  "payload.pin",
  "body.password",
  "body.pin",
];

export function createLogger(env: string = process.env.NODE_ENV ?? "development", level?: string): Logger {
  const chosenLevel = level ?? process.env.LOG_LEVEL ?? (env === "test" ? "silent" : env === "production" ? "info" : "debug");
  return pino({
    level: chosenLevel,
    redact: { paths: REDACT_PATHS, censor: "[redacted]" },
    base: { service: "budget-draft" },
    ...(env === "development"
      ? { transport: { target: "pino-pretty", options: { colorize: true, translateTime: "HH:MM:ss", ignore: "pid,hostname,service" } } }
      : {}),
  });
}

export const logger: Logger = createLogger();
