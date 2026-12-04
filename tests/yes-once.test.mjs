import assert from "node:assert/strict";
import test from "node:test";
import { approvedDuring, DAY, decide, filled, match, PAIRINGS, runDay } from "../app/yes-once/shop.ts";

const everySetOfYeses = Array.from({ length: 2 ** PAIRINGS.length }, (_, bits) =>
  PAIRINGS.filter(({ id }) => bits & (1 << id)).map(({ id }) => id),
);

/** What must hold for any order and any set of yeses, written without using match(). */
function faults(run) {
  const found = [];
  for (const yes of everySetOfYeses) {
    const rules = PAIRINGS.filter(({ id }) => yes.includes(id));
    for (const { items } of DAY) {
      const possible = rules.filter((rule) => items.includes(rule.buys) && !items.includes(rule.add)).map((rule) => rule.add);
      const result = run(items, rules);
      const suggested = result.kind === "filled" ? result.pairing.add : undefined;
      if (suggested !== possible[0]) found.push({ yes, items, suggested });
    }
  }
  return found;
}

test("every suggestion comes from a yes for something in that order, in all 64 sets of yeses", () => {
  assert.equal(everySetOfYeses.length, 64);
  assert.deepEqual(faults(match), []);
});

test("the check above catches wrong rules", () => {
  const anyApproved = (_items, rules) => (rules[0] ? { kind: "filled", pairing: rules[0] } : { kind: "no-pairing", pairing: null });
  const backwards = (items, rules) => match(items, rules.map((rule) => ({ buys: rule.add, add: rule.buys })));
  const repeats = (items, rules) => {
    const pairing = rules.find((rule) => items.includes(rule.buys));
    return pairing ? { kind: "filled", pairing } : { kind: "no-pairing", pairing: null };
  };
  for (const wrong of [anyApproved, backwards, repeats]) assert.ok(faults(wrong).length > 0, wrong.name);
});

test("the same twelve orders fill only as far as the yeses reach", () => {
  assert.deepEqual([[], [0], [0, 1, 2]].map((yes) => filled(runDay(yes))), [0, 4, 8]);
  assert.ok(runDay([0, 1, 2, 3, 4, 5]).every((email) => !email.suggestion || email.approved));
});

test("a pairing taken back halfway still counts for the emails it filled", () => {
  const day = DAY.map((order, index) => decide(order, index < 2 ? [0] : []));
  assert.equal(filled(day), 1);
  assert.deepEqual(approvedDuring(day), [0]);
  assert.deepEqual(approvedDuring(runDay([])), []);
});

test("an empty space says why", () => {
  assert.equal(decide(DAY[0], []).why, "You haven’t approved anything yet.");
  assert.equal(decide(DAY[3], [0]).why, "You haven’t approved anything to go with a cake stand.");
  assert.equal(decide(DAY[7], [0]).why, "You paired a cake tin with the cake stand, and they’ve just bought both.");
});

test("when several pairings fit, the first in the shop’s order wins", () => {
  const order = { time: "1:48", items: ["rack", "tin"] };
  assert.equal(decide(order, [5, 0]).suggestion, "stand");
  assert.equal(decide(order, [5]).suggestion, "pie");
});
