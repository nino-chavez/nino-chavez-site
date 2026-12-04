import assert from "node:assert/strict";
import test from "node:test";
import { decidedBy, guess, newVisit, SHOPPERS } from "../app/aisles/guess.ts";

// Odds from the original engine (nino-chavez/aisles, src/lib/signals/inference.ts at af9ccbd),
// run on the same visits, in the order browse, hurry, compare, gift. The demo tells visitors it
// uses the prototype's own rules and weights, so these are never edited to fit a change here.
const evening = { phone: false, hour: 21, day: 4, referrer: "" };
const fromTheOriginal = [
  ["a computer at night, nothing done", {}, [0.324108, 0.254118, 0.254118, 0.167655]],
  ["a phone at night, nothing done", {"phone":true}, [0.315672, 0.273534, 0.247503, 0.163291]],
  ["a computer on a weekday afternoon", {"hour":14}, [0.317391, 0.248851, 0.269577, 0.164181]],
  ["in and out of two products", {"views":2,"backs":2,"arrivals":3,"dwell":[9000,12000]}, [0.277876, 0.266106, 0.312278, 0.143740]],
  ["two things in the cart, then back", {"views":2,"backs":2,"adds":2,"arrivals":3,"dwell":[5000,5000]}, [0.243987, 0.355610, 0.274194, 0.126210]],
  ["searched for a wedding present", {"search":"wedding present","searches":1}, [0.260389, 0.204158, 0.204158, 0.331295]],
  ["searched for a dorm room desk", {"search":"dorm room desk","searches":1}, [0.255616, 0.411742, 0.200416, 0.132226]],
  ["three quick looks", {"views":3,"backs":3,"arrivals":4,"dwell":[4000,5000,6000]}, [0.262415, 0.306939, 0.294904, 0.135743]],
  ["a long look and the whole page", {"views":1,"backs":1,"arrivals":2,"dwell":[20000],"sawAll":true}, [0.314621, 0.212319, 0.332982, 0.140078]],
  ["came from a reviews site and searched twice", {"referrer":"https://www.reddit.com/r/furniture","search":"best sofa","searches":2}, [0.185494, 0.174120, 0.544433, 0.095953]],
  ["came from a deals site", {"referrer":"https://slickdeals.net/"}, [0.286153, 0.341466, 0.224359, 0.148022]],
  ["came from a pictures site, searched for ideas", {"referrer":"https://www.pinterest.com/","search":"cozy ideas","searches":1}, [0.541168, 0.172509, 0.172509, 0.113814]],
  ["four products opened", {"views":4,"backs":4,"arrivals":5,"dwell":[9000,9000,9000,9000]}, [0.255237, 0.244427, 0.368306, 0.132030]],
];

for (const [name, visit, expected] of fromTheOriginal) {
  test(`the guess matches the prototype: ${name}`, () => {
    const { odds } = guess({ ...newVisit(evening), ...visit });
    SHOPPERS.forEach((shopper, index) => {
      assert.ok(
        Math.abs(odds[shopper] - expected[index]) < 1e-5,
        `${shopper}: ${odds[shopper].toFixed(6)}, the prototype said ${expected[index]}`,
      );
    });
  });
}

test("the reason shown is the behavior that pulled hardest toward the guess", () => {
  const bought = guess({ ...newVisit(evening), views: 2, adds: 2, backs: 2, arrivals: 3, dwell: [5000, 5000] });
  assert.equal(bought.top, "hurry");
  assert.equal(decidedBy(bought), "You put two things in the cart");
  assert.equal(decidedBy(guess(newVisit(evening))), "You gave it nothing to go on");
});
