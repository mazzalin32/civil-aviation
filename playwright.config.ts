import { defineConfig } from "@playwright/test";

/**
 * End-to-end suite (e2e/). Runs against a running app — local by default, or the live site:
 *   npm run test:e2e                                              (http://localhost:3000)
 *   E2E_BASE_URL=https://civil-aviation.vercel.app npm run test:e2e
 * Uses the Chrome already installed on the machine (channel "chrome"), so no browser download.
 * Serial on purpose: the lifecycle spec creates and then removes its own test records, and
 * the live site shouldn't be hit with parallel sign-ins.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    channel: "chrome",
    headless: true,
    viewport: { width: 1280, height: 900 },
    actionTimeout: 20_000,
    navigationTimeout: 60_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // Voice notes and video calls: a fake camera/mic (a beep + test pattern), permission granted.
    permissions: ["microphone", "camera"],
    launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
  },
});
