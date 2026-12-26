import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLastSale, dorLastSale } from "../sources/lastsale.mjs";
import { lastSaleOf } from "../../../netlify/lib/sale-sources.mjs";
import { soldOk, defaults, chipsFor } from "../../../js/filters.js";

test("lastSaleOf: newest priced sale, title changes ignored", () => {
  assert.equal(lastSaleOf([
    { date: "2024-11-12", price: 100, marketSale: false },
    { date: "2017-01-05", price: 410000, marketSale: true },
    { date: "2006-03-01", price: 300000, marketSale: true },
  ]), "2017-01");
  assert.equal(lastSaleOf([{ date: "2021-10-20", price: 100, marketSale: false }]), null);
});

test("dorLastSale: tax roll sale marked approximate", () => {
  assert.equal(dorLastSale([{ year: 2025, month: 3, price: 450000, qualCode: "01" }, { year: 2026, month: 1, price: 100, qualCode: "01" }]), "~2025-03");
  assert.equal(dorLastSale([]), null);
});

test("buildLastSale: keeps known values, looks up the rest, falls back to the tax roll", async () => {
  const items = [
    { id: "A", county: "Broward", parcelId: "111", dorSales: [] },
    { id: "B", county: "Broward", parcelId: "222", dorSales: [{ year: 2025, month: 6, price: 500000, qualCode: "01" }] },
    { id: "C", county: "Miami-Dade", parcelId: "333", dorSales: [{ year: 2026, month: 2, price: 700000, qualCode: "01" }] },
    { id: "D", county: "Miami-Dade", parcelId: "444", dorSales: [] },
    { id: "E", county: "Palm Beach", parcelId: "555", dorSales: [] },
  ];
  const calls = [];
  const fetchers = {
    Broward: async (p) => { calls.push(p); return { sales: [{ date: "2025-06-10", price: 500000, marketSale: true }] }; },
    "Palm Beach": async () => { throw new Error("down"); },
  };
  const { sales, stats } = await buildLastSale(items, { A: "2012-04", Z: "2001-01" }, { fetchers, budgetMs: 5000 });
  assert.deepEqual(calls, ["222"]); // A already known
  assert.deepEqual(sales, { A: "2012-04", B: "2025-06", C: "~2026-02" });
  assert.equal(stats.known, 1);
  assert.equal(stats.lookedUp, 1);
  assert.equal(stats.failed, 1);
  assert.equal(stats.unknown, 2); // D (no fetcher, no tax roll sale) and E (lookup failed)
});

test("soldOk: Sold in needs a known year; Not sold in keeps unknown homes", () => {
  const home = (v) => ({ demo: { LastSale: v } });
  const only = { ...defaults(), soldFrom: 2022, soldTo: 2022 };
  assert.equal(soldOk(home("2022-08"), only), true);
  assert.equal(soldOk(home("2023-01"), only), false);
  assert.equal(soldOk(home(""), only), false);
  assert.equal(soldOk(home(undefined), only), false);
  const hide = { ...defaults(), soldFrom: 2025, soldMode: "hide" };
  assert.equal(soldOk(home("~2025-03"), hide), false);
  assert.equal(soldOk(home("2019-05"), hide), true);
  assert.equal(soldOk(home(undefined), hide), true);
  assert.equal(soldOk(home("2025-03"), defaults()), true);
  assert.deepEqual(chipsFor(only).map((c) => c.label), ["Last sold 2022"]);
  assert.deepEqual(chipsFor(hide).map((c) => c.label), ["Not last sold 2025 or later"]);
});
