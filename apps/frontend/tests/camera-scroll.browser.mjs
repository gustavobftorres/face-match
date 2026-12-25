import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { createServer } from "vite";

test("desktop camera releases page scrolling after cancel and search", async (t) => {
  const server = await createServer({ server: { host: "127.0.0.1", port: 0, hmr: false } });
  await server.listen();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(8000);
  const event = { id: "evt", slug: "festa", name: "Festa", index_status: "ready", photo_count: 42 };
  const matches = Array.from({ length: 42 }, (_, i) => ({
    file_id: String(i), file_name: i + ".jpg", confidence: 90, needs_review: i >= 30,
  }));
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/tenant/context")) {
      return route.fulfill({ json: { name: "Siqui", theme_key: "siqui", slug: "siqui", branding: {} } });
    }
    if (path.endsWith("/public/events")) return route.fulfill({ json: { events: [event] } });
    if (path.endsWith("/search")) {
      return route.fulfill({ json: { event_id: event.id, elapsed_ms: 50, total_photos: 42, matches } });
    }
    if (path.includes("/images/")) return route.fulfill({ path: "public/logo.png" });
    return route.abort();
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const openCamera = async () => {
    await button("Câmera").click();
    await page.getByRole("dialog", { name: "Tirar selfie com a câmera" }).waitFor();
    await page.waitForFunction(() => document.querySelector("video")?.videoWidth > 0);
    assert.equal(await page.evaluate(() => document.body.style.overflow), "hidden");
  };
  const expectClosed = async () => {
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await page.waitForFunction(() => document.body.style.overflow === "");
  };
  await page.goto(`http://siqui.localhost:${server.httpServer.address().port}/eventos/festa`, {
    waitUntil: "domcontentloaded",
  });
  await openCamera();
  await page.keyboard.press("Escape");
  await expectClosed();
  await openCamera();
  await button("Tirar foto").click();
  await button("Usar foto").click();
  await expectClosed();
  await page.getByRole("checkbox").check();
  await button("Buscar fotos").click();
  await button("Ver 12 possíveis fotos").click();
  await button("Ocultar 12 possíveis fotos").waitFor();
  await page.evaluate(() => globalThis.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  await page.mouse.move(600, 400);
  const start = await page.evaluate(() => globalThis.scrollY);
  await page.mouse.wheel(0, -500);
  await page.waitForFunction((y) => globalThis.scrollY <= y - 300, start);
  const afterUp = await page.evaluate(() => globalThis.scrollY);
  await page.mouse.wheel(0, 500);
  await page.waitForFunction((y) => globalThis.scrollY >= y + 250, afterUp);
});
