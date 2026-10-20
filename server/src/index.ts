import { loadServerConfig } from "./config.js";
import { createApp } from "./app.js";

const config = loadServerConfig();
const app = createApp(config);

const server = app.listen(config.port, config.host, () => {
  console.log(`[TEJVION] Server running at http://${config.host}:${config.port}`);
  console.log(`[TEJVION] Health endpoint ready at http://${config.host}:${config.port}/api/health`);
});

// Graceful shutdown handling
function handleShutdown(signal: string) {
  console.log(`[TEJVION] Received ${signal}. Closing server gracefully...`);
  server.close(() => {
    console.log("[TEJVION] HTTP server closed.");
    process.exit(0);
  });

  // Force exit after 5 seconds if not closed
  setTimeout(() => {
    console.error("[TEJVION] Forcefully shutting down.");
    process.exit(1);
  }, 5000).unref();
}

process.on("SIGTERM", () => handleShutdown("SIGTERM"));
process.on("SIGINT", () => handleShutdown("SIGINT"));
