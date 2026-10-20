import { describe, it, expect } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { createApp } from "../../server/src/app.js";
import { loadServerConfig } from "../../server/src/config.js";

describe("Backend Server Startup & Lifecycle", () => {
  it("successfully binds to a local port, serves HTTP request, and closes cleanly", async () => {
    const config = loadServerConfig({
      NODE_ENV: "test",
      PORT: "0", // 0 binds to a random free ephemeral port
      HOST: "127.0.0.1",
    });

    const app = createApp(config);

    // Start server on ephemeral port
    const server = await new Promise<http.Server>((resolve, reject) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
      s.on("error", reject);
    });

    try {
      const address = server.address() as AddressInfo;
      expect(address).toBeDefined();
      expect(address.port).toBeGreaterThan(0);
      expect(address.address).toBe("127.0.0.1");

      // Verify HTTP GET request directly against the listening socket
      const responseData = await new Promise<{ statusCode?: number; body: string }>((resolve, reject) => {
        http
          .get(`http://127.0.0.1:${address.port}/api/health`, (res) => {
            let data = "";
            res.on("data", (chunk) => (data += chunk));
            res.on("end", () => resolve({ statusCode: res.statusCode, body: data }));
          })
          .on("error", reject);
      });

      expect(responseData.statusCode).toBe(200);
      const parsed = JSON.parse(responseData.body);
      expect(parsed.status).toBe("ok");
      expect(parsed.service).toBe("tejvion-core");
    } finally {
      // Clean shutdown
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });
});
