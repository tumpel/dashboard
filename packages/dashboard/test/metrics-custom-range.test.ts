import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, type TestContext, test } from "node:test";
import { clockLabel, localInput, windowFor, zoned } from "../src/metrics.ts";
import { fireEvent, renderAppWithClient, screen, unregisterDom, waitFor } from "./app.ts";

const WAIT = { timeout: 20_000 };
const OFFSET = -new Date("2026-11-15T13:02:11Z").getTimezoneOffset();

const open = async (t: TestContext): Promise<{ from: string | null; to: string | null }[]> => {
  const windows: { from: string | null; to: string | null }[] = [];
  const controlPlane = createServer((request, response) => {
    const { pathname, searchParams } = new URL(request.url ?? "/", "http://127.0.0.1");
    if (pathname === "/v1/metrics") windows.push({ from: searchParams.get("from"), to: searchParams.get("to") });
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
  return windows;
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

test("a page left open applies a newer range, keeps it on a refresh, and a preset then fetches the newest data", async (t) => {
  let now = Date.parse("2026-11-15T13:02:11Z");
  t.mock.method(Date, "now", () => now);
  const windows = await open(t);
  await screen.findByText("No metrics in this range", {}, WAIT);

  now = Date.parse("2026-11-15T14:02:11Z");
  document.dispatchEvent(new Event("visibilitychange"));
  await screen.findByText(new RegExp(`Updated ${clockLabel(now, OFFSET)}`), {}, WAIT);
  fireEvent.click(screen.getByRole("button", { name: "Range: Last 24 hours" }));
  fireEvent.click(await screen.findByRole("button", { name: "Custom range" }, WAIT));
  fireEvent.click(await apply());
  const applied = {
    from: zoned(Date.parse("2026-11-14T14:03:00Z"), OFFSET),
    to: zoned(Date.parse("2026-11-15T14:02:00Z"), OFFSET),
  };
  await waitFor(() => assert.deepEqual(windows.at(-1), applied), WAIT);

  fireEvent.click(await screen.findByRole("button", { name: "Range: Custom range" }, WAIT));
  fireEvent.click(await screen.findByRole("button", { name: "Custom range" }, WAIT));
  const ended = localInput(Date.parse("2026-11-15T15:02:00Z"), OFFSET);
  fireEvent.change(await screen.findByLabelText("To", {}, WAIT), { target: { value: ended } });
  assert.equal((await apply()).disabled, true);
  now = Date.parse("2026-11-15T15:02:11Z");
  document.dispatchEvent(new Event("visibilitychange"));
  await waitFor(async () => assert.equal((await apply()).disabled, false), WAIT);
  assert.ok(screen.getByRole("button", { name: "Range: Custom range" }));
  fireEvent.click(screen.getByRole("button", { name: "Last hour" }));
  await waitFor(() => assert.deepEqual(windows.at(-1), windowFor("1h", now, OFFSET)), WAIT);
  await screen.findByText("No metrics in this range", {}, WAIT);
});
