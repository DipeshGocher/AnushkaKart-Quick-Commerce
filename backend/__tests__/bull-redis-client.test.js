/**
 * The queue connections must connect at once. With lazyConnect, Bull waits for its listening connection
 * to become ready, sends nothing on it, and so never takes a single job (no notification was ever sent).
 */
import { describe, it, expect } from "@jest/globals";
import { createBullRedisClient } from "../app/config/redis.js";

describe("createBullRedisClient", () => {
  it.each(["client", "subscriber", "bclient"])("%s connects without waiting for a first command", (type) => {
    for (const config of [{ host: "127.0.0.1", port: 1 }, "redis://127.0.0.1:1"]) {
      const client = createBullRedisClient(type, config);
      try {
        expect(client.options.lazyConnect).toBe(false);
        expect(client.status).not.toBe("wait");
        // Bull refuses a listening connection that has the ready check on
        if (type !== "client" && typeof config === "string") expect(client.options.enableReadyCheck).toBe(false);
      } finally {
        client.disconnect();
      }
    }
  });
});
