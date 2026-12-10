// Rent the listing reports (income properties) and the rent / gross-yield filters. Never an estimate.
import { test } from "node:test";
import assert from "node:assert/strict";
import { reportedRent } from "../netlify/lib/normalize.mjs";
import { matches, defaults, grossYield, chipsFor } from "../js/filters.js";

test("reported rent: unit rents added up, else gross income ÷ 12, implausible values dropped", () => {
  assert.equal(reportedRent({ Unit_sp_1_sp_Details_co_Actual_sp_Rent: 1800, Unit_sp_2_sp_Details_co_Actual_sp_Rent2: "1650" }, 450000), 3450);
  assert.equal(reportedRent({ GrossIncome: 48000 }, 500000), 4000);
  assert.equal(reportedRent({}, 400000), null);
  assert.equal(reportedRent({ Unit_sp_1_sp_Details_co_Actual_sp_Rent: 150 }, 400000), null); // under $300
  assert.equal(reportedRent({ Unit_sp_1_sp_Details_co_Actual_sp_Rent: 36000 }, 400000), null); // yearly typed as monthly
});

const home = (rent, price = 400000) => ({ ListingId: "x", ListPrice: price, PropertyType: "Multi-Family", County: "Broward", City: "Davie",
  BedroomsTotal: 4, BathroomsTotalInteger: 2, LivingArea: 2000, demo: { StandardStatus: "Active", RentMonthly: rent } });

test("rent and gross-yield filters", () => {
  const f = { ...defaults(), rentMin: 3000 };
  assert.equal(matches(home(3200), f), true);
  assert.equal(matches(home(2500), f), false);
  assert.equal(matches(home(null), f), false); // no reported rent: not shown when filtering by rent
  assert.equal(matches(home(null), { ...defaults(), rentMin: 1 }), false);
  assert.equal(Math.round(grossYield(home(3000))), 9); // 36,000 / 400,000
  assert.equal(matches(home(3000), { ...defaults(), yieldMin: 8 }), true);
  assert.equal(matches(home(2000), { ...defaults(), yieldMin: 8 }), false);
  assert.deepEqual(chipsFor({ ...defaults(), rentMin: 3000, yieldMin: 8 }).map((c) => c.label), ["Rent $3K+/mo", "Gross yield 8%+"]);
});
