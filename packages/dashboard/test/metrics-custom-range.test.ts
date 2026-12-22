import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, type TestContext, test } from "node:test";
import { clockLabel, localInput } from "../src/metrics.ts";
import { fireEvent, renderAppWithClient, screen, unregisterDom } from "./app.ts";

const WAIT = { timeout: 20_000 };
const OFFSET = -new Date("2026-11-15T13:02:11Z").getTimezoneOffset();

const open = async (t: TestContext): Promise<void> => {
  const controlPlane = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://127.0.0.1");
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify(pathname === "/v1/metrics" ? { metrics: [] } : { items: [], nextCursor: null }));
  });
  await new Promise<void>((resolve) => controlPlane.listen(0, "127.0.0.1", resolve));
  const { root, client } = renderAppWithClient(
    `http://127.0.0.1:${(controlPlane.address() as AddressInfo).port}`,
    "/t/tnt_a/metrics",
  );
  t.after(async () => {
    root.unmount();
    client.clear();
    await new Promise((resolve) => setImmediate(resolve));
    controlPlane.closeAllConnections();
    await new Promise<void>((resolve) => controlPlane.close(() => resolve()));
  });
};

const apply = () => screen.findByRole<HTMLButtonElement>("button", { name: "Apply" }, WAIT);

after(() => unregisterDom());

test("the custom range form opens ready to apply from every preset, and refuses an end in the future", async (t) => {
  t.mock.method(Date, "now", () => Date.parse("2026-11-15T13:02:11Z"));
  await open(t);
  const presets = ["Last hour", "Last 6 hours", "Last 24 hours", "Last 7 days", "Last 30 days", "Last 90 days"];
  fireEvent.click(await screen.findByRole("button", { name: "Range: Last 24 hours" }, WAIT));
  for (const preset of presets) {
    fireEvent.click(await screen.findByRole("button", { name: preset }, WAIT));
    fireEvent.click(await screen.findByRole("button", { name: `Range: ${preset}` }, WAIT));
    fireEvent.click(await screen.findByRole("button", { name: "Custom range" }, WAIT));
    assert.equal((await apply()).disabled, false, preset);
  }

  fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-17T13:02" } });
  assert.equal((await apply()).disabled, true);
  await screen.findByText("No metrics in this range", {}, WAIT);
});

test("a range applied on a page that has been open for a while takes effect", async (t) => {
  let now = Date.parse("2026-11-15T13:02:11Z");
  t.mock.method(Date, "now", () => now);
  await open(t);
  await screen.findByText("No metrics in this range", {}, WAIT);
  now = Date.parse("2026-11-15T13:12:11Z");
  document.dispatchEvent(new Event("visibilitychange"));
  await screen.findByText(new RegExp(`Updated ${clockLabel(now, OFFSET)}`), {}, WAIT);

  fireEvent.click(screen.getByRole("button", { name: "Range: Last 24 hours" }));
  fireEvent.click(await screen.findByRole("button", { name: "Custom range" }, WAIT));
  fireEvent.click(await apply());

  await screen.findByRole("button", { name: "Range: Custom range" }, WAIT);
  await screen.findByText("No metrics in this range", {}, WAIT);
});

test("a page left open on a custom range takes a newer end, and a preset then shows the newest data", async (t) => {
  let now = Date.parse("2026-11-15T13:02:11Z");
  t.mock.method(Date, "now", () => now);
  await open(t);
  fireEvent.click(await screen.findByRole("button", { name: "Range: Last 24 hours" }, WAIT));
  fireEvent.click(await screen.findByRole("button", { name: "Custom range" }, WAIT));
  fireEvent.click(await apply());
  fireEvent.click(await screen.findByRole("button", { name: "Range: Custom range" }, WAIT));
  fireEvent.click(await screen.findByRole("button", { name: "Custom range" }, WAIT));
  await apply();

  now = Date.parse("2026-11-15T14:02:11Z");
  const ended = localInput(Date.parse("2026-11-15T14:02:00Z"), OFFSET);
  fireEvent.change(screen.getByLabelText("To"), { target: { value: ended } });
  assert.equal((await apply()).disabled, false);
  const future = localInput(Date.parse("2026-11-15T14:03:00Z"), OFFSET);
  fireEvent.change(screen.getByLabelText("To"), { target: { value: future } });
  assert.equal((await apply()).disabled, true);

  document.dispatchEvent(new Event("visibilitychange"));
  fireEvent.click(screen.getByRole("button", { name: "Last hour" }));
  await screen.findByText(new RegExp(`Updated ${clockLabel(now, OFFSET)}`), {}, WAIT);
  await screen.findByText("No metrics in this range", {}, WAIT);
});
