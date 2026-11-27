// Campus MSOT background worker.
// Phase 1: an idle process with a structured heartbeat and graceful shutdown. pg-boss job handling
// arrives in Phase 11 (prompts.md §9); nothing is scheduled or processed yet.
import { EnvValidationError, loadServerEnv } from "@campus-msot/config/env";
import { createLogger } from "@campus-msot/core/log";

const HEARTBEAT_INTERVAL_MS = 60_000;
const SHUTDOWN_TIMEOUT_MS = 10_000;

function main(): void {
  let env;
  try {
    env = loadServerEnv();
  } catch (error) {
    if (error instanceof EnvValidationError) {
      // The message lists variable names only, never values.
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }

  const log = createLogger({ name: "worker", level: env.LOG_LEVEL });
  const startedAt = Date.now();

  const heartbeat = () =>
    log.info(
      {
        event: "worker.heartbeat",
        state: "idle",
        uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      },
      "worker idle",
    );

  log.info({ event: "worker.start", nodeEnv: env.NODE_ENV, pid: process.pid }, "worker started");
  heartbeat();
  const timer = setInterval(heartbeat, HEARTBEAT_INTERVAL_MS);

  let stopping = false;
  const shutdown = (signal: NodeJS.Signals) => {
    if (stopping) {
      log.warn({ event: "worker.shutdown.forced", signal }, "second signal received, exiting now");
      process.exit(1);
    }
    stopping = true;
    log.info({ event: "worker.shutdown", signal }, "worker stopping");
    clearInterval(timer);

    // Nothing else holds the event loop yet. In Phase 11 this is where pg-boss is stopped gracefully.
    const force = setTimeout(() => {
      log.error({ event: "worker.shutdown.timeout" }, "shutdown timed out, exiting");
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    force.unref();

    log.info({ event: "worker.stopped" }, "worker stopped");
    process.exitCode = 0;
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main();
