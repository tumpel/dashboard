import assert from "node:assert/strict";
import { test } from "node:test";
import { arrange, type BrowserSort, bySoonest, byText, byTime, orderAfter, rangeText } from "../src/list-search.ts";

test("pressing a column title turns its order around and then returns to the order the table opens with", () => {
  const name = byText("Name", "Persona");
  const updated = byTime("Updated", "Updated");

  assert.equal(orderAfter(name, "UpdatedDescending", "UpdatedDescending"), "NameAscending");
  assert.equal(orderAfter(name, "NameAscending", "UpdatedDescending"), "NameDescending");
  assert.equal(orderAfter(name, "NameDescending", "UpdatedDescending"), "UpdatedDescending");

  assert.equal(orderAfter(updated, "UpdatedDescending", "UpdatedDescending"), "UpdatedAscending");
  assert.equal(orderAfter(updated, "UpdatedAscending", "UpdatedDescending"), "UpdatedDescending");
});

test("a table that sorts in the browser searches without case and keeps empty values last in both directions", () => {
  interface Secret {
    name: string;
    expires?: number;
  }
  const secrets: Secret[] = [{ name: "NO_EXPIRY" }, { name: "Late", expires: 20 }, { name: "Soon", expires: 3 }];
  const sorts: Record<string, BrowserSort<Secret>> = {
    expires: { ...bySoonest("Expires", "Expires"), value: ({ expires }) => expires },
  };
  const namesIn = (order: string, search = "") =>
    arrange(secrets, { order, search }, sorts, ({ name }) => name).items.map(({ name }) => name);

  assert.deepEqual(namesIn("ExpiresAscending"), ["Soon", "Late", "NO_EXPIRY"]);
  assert.deepEqual(namesIn("ExpiresDescending"), ["Late", "Soon", "NO_EXPIRY"]);
  assert.deepEqual(namesIn("ExpiresAscending", "late"), ["Late"]);
});

test("the range of a page never goes past the total, also after rows before the page were deleted", () => {
  const range = (before: number, rows: number, total?: number) =>
    rangeText({ items: Array.from({ length: rows }), nextCursor: null, before, total });

  assert.equal(range(25, 12, 37), "26 to 37 of 37");
  assert.equal(range(25, 12, 30), "19 to 30 of 30");
  assert.equal(range(25, 12), "26 to 37");
});
