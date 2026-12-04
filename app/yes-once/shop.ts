/**
 * The order-email demo. Plumbatter is made up: the shop, its prices, its pairings and its orders.
 * The matching is real and runs on whatever the visitor approves.
 */
export const PRODUCTS = {
  tin: { name: "Cake tin", price: 24 },
  stand: { name: "Cake stand", price: 38 },
  rack: { name: "Cooling rack", price: 18 },
  cutters: { name: "Cookie cutters", price: 12 },
  pin: { name: "Rolling pin", price: 22 },
  pie: { name: "Pie dish", price: 26 },
  basket: { name: "Bread basket", price: 28 },
  scraper: { name: "Dough scraper", price: 9 },
} as const;
export type ProductId = keyof typeof PRODUCTS;

/** When someone buys `buys`, suggest `add`. */
export type Pairing = { id: number; buys: ProductId; add: ProductId };
export const PAIRINGS: Pairing[] = (
  [["tin", "stand"], ["pin", "cutters"], ["basket", "scraper"], ["pie", "pin"], ["cutters", "rack"], ["rack", "pie"]] as const
).map(([buys, add], id) => ({ id, buys, add }));

export type Order = { time: string; items: ProductId[] };
export const DAY: Order[] = [
  { time: "8:12", items: ["tin"] },
  { time: "8:47", items: ["pin"] },
  { time: "9:20", items: ["basket"] },
  { time: "9:58", items: ["stand"] },
  { time: "10:31", items: ["tin"] },
  { time: "11:05", items: ["pie"] },
  { time: "11:40", items: ["pin", "cutters"] },
  { time: "12:15", items: ["tin", "stand"] },
  { time: "1:02", items: ["basket"] },
  { time: "1:48", items: ["tin", "rack"] },
  { time: "2:30", items: ["pin"] },
  { time: "3:16", items: ["tin", "scraper"] },
];

type Rule = { buys: string; add: string };
export type Match<R extends Rule> =
  | { kind: "filled"; pairing: R }
  | { kind: "already-bought"; pairing: R }
  | { kind: "no-pairing"; pairing: null };

/**
 * Choose one suggestion for one order. The first approved pairing that fits wins. A pairing fits
 * when its first product was bought and its second was not. If none fits, the space stays empty.
 */
export function match<R extends Rule>(bought: readonly string[], approved: readonly R[]): Match<R> {
  const triggered = approved.filter((pairing) => bought.includes(pairing.buys));
  if (!triggered.length) return { kind: "no-pairing", pairing: null };
  const fits = triggered.find((pairing) => !bought.includes(pairing.add));
  return fits ? { kind: "filled", pairing: fits } : { kind: "already-bought", pairing: triggered[0] };
}

export const nameOf = (id: ProductId) => PRODUCTS[id].name.toLowerCase();
const plural = (id: ProductId) => nameOf(id).endsWith("s");
export const aName = (id: ProductId) => (plural(id) ? nameOf(id) : `a ${nameOf(id)}`);
export const theName = (id: ProductId) => (plural(id) ? nameOf(id) : `the ${nameOf(id)}`);
export const join = (words: string[], last: "and" | "or") =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} ${last} ${words.at(-1)}`;

export type Email = {
  order: Order;
  kind: Match<Pairing>["kind"];
  suggestion: ProductId | null;
  pairingId: number | null;
  /** Why the space was filled or left empty, in plain words. */
  why: string;
  /** Whether the suggestion came from a pairing approved when the email was sent. */
  approved: boolean;
  /** The pairings approved when the email was sent. */
  yes: readonly number[];
};

/** Write one order's email using the pairings approved at that moment. */
export function decide(order: Order, yes: readonly number[]): Email {
  const approved = PAIRINGS.filter((pairing) => yes.includes(pairing.id));
  const { kind, pairing } = match(order.items, approved);
  const why =
    kind === "filled" ? `You said: when someone buys ${aName(pairing.buys)}, suggest ${theName(pairing.add)}.`
    : kind === "already-bought" ? `You paired ${aName(pairing.buys)} with ${theName(pairing.add)}, and they’ve just bought both.`
    : approved.length ? `You haven’t approved anything to go with ${join(order.items.map(aName), "or")}.`
    : "You haven’t approved anything yet.";
  const suggestion = kind === "filled" ? pairing.add : null;
  return {
    order,
    kind,
    suggestion,
    pairingId: pairing?.id ?? null,
    why,
    approved: approved.some((rule) => rule.add === suggestion && order.items.includes(rule.buys)),
    yes,
  };
}

export const runDay = (yes: readonly number[]) => DAY.map((order) => decide(order, yes));
/** Every pairing that was approved while any of these emails went out, even if it was later taken back. */
export const approvedDuring = (emails: readonly Email[]) => [...new Set(emails.flatMap((email) => email.yes))];
export const filled = (emails: readonly Email[]) => emails.filter((email) => email.suggestion).length;
