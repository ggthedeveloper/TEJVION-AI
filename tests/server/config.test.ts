import { describe, it, expect } from "vitest";
import { loadServerConfig } from "../../server/src/config.js";

describe("Server Configuration & Safety Boundary", () => {
  it("uses safe default values when environment variables are omitted", () => {
    const config = loadServerConfig({});

    expect(config.port).toBe(3001);
    expect(config.host).toBe("127.0.0.1");
    expect(config.nodeEnv).toBe("development");
    expect(config.clientOrigin).toBe("http://127.0.0.1:5173");
  });

  it("safely parses valid custom PORT and HOST", () => {
    const config = loadServerConfig({
      PORT: "4000",
      HOST: "localhost",
      NODE_ENV: "production",
      CLIENT_ORIGIN: "https://my-custom-domain.local",
    });

    expect(config.port).toBe(4000);
    expect(config.host).toBe("localhost");
    expect(config.nodeEnv).toBe("production");
    expect(config.clientOrigin).toBe("https://my-custom-domain.local");
  });

  it("falls back to default port 3001 if port value is invalid or out of range", () => {
    const invalidConfigs = [
      loadServerConfig({ PORT: "-5" }),
      loadServerConfig({ PORT: "999999" }),
      loadServerConfig({ PORT: "not-a-number" }),
      loadServerConfig({ PORT: "0" }),
    ];

    for (const cfg of invalidConfigs) {
      expect(cfg.port).toBe(3001);
    }
  });

  it("never includes arbitrary secret keys or credentials in config output", () => {
    const dirtyEnv = {
      PORT: "3001",
      SECRET_KEY: "super-secret-value",
      API_KEY: "should-not-be-in-config",
      PASSWORD: "do-not-leak",
    };

    const config = loadServerConfig(dirtyEnv);
    const configKeys = Object.keys(config);

    expect(configKeys.sort()).toEqual(["clientOrigin", "host", "nodeEnv", "port"].sort());
    expect((config as unknown as Record<string, unknown>).SECRET_KEY).toBeUndefined();
    expect((config as unknown as Record<string, unknown>).API_KEY).toBeUndefined();
    expect((config as unknown as Record<string, unknown>).PASSWORD).toBeUndefined();
  });
});
