import test from "node:test";
import assert from "node:assert/strict";
import { placeMatches, addrNorm } from "../js/filters.js";

const home = { UnparsedAddress: "616 Clearwater Park Road 407, West Palm Beach, FL 33401", Neighborhood: "Clearwater Park", PostalCode: "33401", County: "Palm Beach" };
const other = { UnparsedAddress: "61 Ocean Blvd, Fort Lauderdale, FL 33308", Neighborhood: "", PostalCode: "33308", County: "Broward" };

test("pasted addresses match however they are written", () => {
  for (const q of ["616 Clearwater Park Road 407, West Palm Beach, FL 33401", "616 Clearwater Park Rd #407", "616 clearwater park road unit 407",
    "616 Clearwater Park Rd Apt 407", "616 Clearwater Park Road 407 West Palm Beach Florida 33401-1234", "616 Clearw", "W Palm Beach", "334"])
    assert.ok(placeMatches(home, q), q);
});

test("numbers and single letters don't match inside other words", () => {
  assert.ok(!placeMatches(home, "16 Clearwater")); // 16 is not 616
  assert.ok(!placeMatches(home, "N Palm Beach")); // no N in the address
  assert.ok(!placeMatches(home, "33402"));
  assert.ok(placeMatches(other, "Ft Lauderdale") && placeMatches(other, "61 Ocean Boulevard"));
  assert.ok(!placeMatches(other, "616 Ocean"));
});

test("addrNorm uses one spelling", () => {
  assert.equal(addrNorm("616 Clearwater Park Road, Unit 407, Florida 33401-1234"), addrNorm("616 Clearwater Park Rd #407 FL 33401"));
  assert.equal(addrNorm("Port Saint Lucie"), addrNorm("Port St. Lucie"));
});
