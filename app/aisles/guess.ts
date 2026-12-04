/**
 * The Aisles prototype's own guessing rules and weights, ported from its archived source
 * (src/lib/signals/inference.ts). `tests/aisles-guess.test.mjs` holds odds computed by the
 * original engine, so a changed weight fails there.
 *
 * Left out: return visits, campaign links, promo codes, loyalty, the chat box and cart
 * removals. Its rule for looks under three seconds is out too, because the prototype never
 * recorded a look that short.
 */
export const SHOPPERS = ["browse", "hurry", "compare", "gift"] as const;
export type Shopper = (typeof SHOPPERS)[number];
type Nudge = Partial<Record<Shopper, number>>;

export type Visit = {
  phone: boolean;
  hour: number;
  day: number;
  referrer: string;
  search: string;
  searches: number;
  views: number;
  backs: number;
  adds: number;
  /** Times the shelf was reached by going in or coming back. */
  arrivals: number;
  /** Milliseconds spent on each product, only for looks over three seconds. */
  dwell: number[];
  sawAll: boolean;
};

export type Arrival = Pick<Visit, "phone" | "hour" | "day" | "referrer">;

export const newVisit = (arrival: Arrival): Visit => ({
  ...arrival,
  search: "",
  searches: 0,
  views: 0,
  backs: 0,
  adds: 0,
  arrivals: 1,
  dwell: [],
  sawAll: false,
});

const FROM_PICTURES = /pinterest|instagram|houzz/i;
const FROM_DEALS = /slickdeals|retailmenot|honey|google\.com\/shopping/i;
const FROM_REVIEWS = /wirecutter|consumerreports|reddit/i;

export function knownSource(referrer: string) {
  if (FROM_PICTURES.test(referrer)) return "a site full of pictures";
  if (FROM_DEALS.test(referrer)) return "a deals site";
  if (FROM_REVIEWS.test(referrer)) return "a reviews site";
  return null;
}

type Rule = {
  id: string;
  weight: number;
  test: (visit: Visit) => Nudge | false;
  /** Shown beside the action that set it off. */
  says: string;
  /** Shown when it decided the page. */
  because: string;
};

const RULES: Rule[] = [
  {
    id: "deal words",
    weight: 0.9,
    test: (v) => /cheap|budget|deal|dorm|under \$|affordable|sale|discount|clearance/i.test(v.search) && { hurry: 0.4 },
    says: "Those are bargain words.",
    because: "You searched with bargain words",
  },
  {
    id: "research words",
    weight: 0.9,
    test: (v) => /review|compare|spec|vs\b|rating|best|versus|dimension|material/i.test(v.search) && { compare: 0.4 },
    says: "Those are the words of someone comparing.",
    because: "You searched like someone comparing",
  },
  {
    id: "gift words",
    weight: 0.9,
    test: (v) => /gift|birthday|anniversary|present|for him|for her|housewarming|wedding/i.test(v.search) && { gift: 0.5 },
    says: "That sounds like a gift.",
    because: "You searched for a gift",
  },
  {
    id: "idea words",
    weight: 0.8,
    test: (v) => /browse|explore|inspiration|ideas|modern|style|aesthetic|cozy/i.test(v.search) && { browse: 0.3 },
    says: "That sounds like someone after ideas.",
    because: "You searched for ideas",
  },
  {
    id: "from pictures",
    weight: 0.7,
    test: (v) => FROM_PICTURES.test(v.referrer) && { browse: 0.3 },
    says: "You came from a site full of pictures",
    because: "You came from a site full of pictures",
  },
  {
    id: "from deals",
    weight: 0.7,
    test: (v) => FROM_DEALS.test(v.referrer) && { hurry: 0.3 },
    says: "You came from a deals site",
    because: "You came from a deals site",
  },
  {
    id: "from reviews",
    weight: 0.7,
    test: (v) => FROM_REVIEWS.test(v.referrer) && { compare: 0.3 },
    says: "You came from a reviews site",
    because: "You came from a reviews site",
  },
  {
    id: "phone at night",
    weight: 0.5,
    test: (v) => v.phone && (v.hour >= 20 || v.hour <= 5) && { hurry: 0.1 },
    says: "A phone, at night: perhaps in a hurry",
    because: "You’re on a phone, at night",
  },
  {
    id: "desk by day",
    weight: 0.4,
    test: (v) => !v.phone && v.day >= 1 && v.day <= 5 && v.hour >= 9 && v.hour <= 17 && { compare: 0.1 },
    says: "A computer, in working hours: perhaps comparing",
    because: "You’re on a computer, in working hours",
  },
  {
    id: "two adds",
    weight: 0.7,
    test: (v) => v.adds >= 2 && { hurry: 0.3 },
    says: "Two things in the cart: you know what you want.",
    because: "You put two things in the cart",
  },
  {
    id: "two backs",
    weight: 0.6,
    test: (v) => v.backs >= 2 && { compare: 0.3 },
    says: "In and out of products: you’re weighing them up.",
    because: "You went in and out of products",
  },
  {
    id: "two searches",
    weight: 0.6,
    test: (v) => v.searches >= 2 && { hurry: 0.15, compare: 0.15 },
    says: "A second search: you’re narrowing it down.",
    because: "You searched more than once",
  },
  {
    id: "four views",
    weight: 0.5,
    test: (v) => v.views >= 4 && { compare: 0.25 },
    says: "Four products opened: you’re being thorough.",
    because: "You opened four products",
  },
  {
    id: "long look",
    weight: 0.6,
    test: (v) => v.dwell.some((ms) => ms >= 15000) && { compare: 0.25 },
    says: "A long look: you’re reading the details.",
    because: "You took a long look at something",
  },
  {
    id: "quick looks",
    weight: 0.5,
    test: (v) => {
      const average = v.dwell.reduce((sum, ms) => sum + ms, 0) / (v.dwell.length || 1);
      return v.views >= 3 && average > 0 && average <= 8000 && { hurry: 0.2 };
    },
    says: "Three quick looks: you’re scanning.",
    because: "You looked at three things quickly",
  },
  {
    id: "one room",
    weight: 0.5,
    test: (v) => v.arrivals >= 3 && { hurry: 0.2 },
    says: "Back in the same room again: you’re focused.",
    because: "You kept coming back to the same room",
  },
  {
    id: "all the way down",
    weight: 0.5,
    test: (v) => v.sawAll && { browse: 0.15, compare: 0.15 },
    says: "You’re taking it all in.",
    because: "You looked all the way down the page",
  },
];

/** How likely each shopper is before anything is known. */
const START: Record<Shopper, number> = { browse: 0.375, hurry: 0.25, compare: 0.25, gift: 0.125 };
const START_STRENGTH = 0.3;
const SHARPNESS = 0.5;

export type Hit = Pick<Rule, "id" | "says" | "because" | "weight"> & { nudge: Nudge };
export type Guess = { odds: Record<Shopper, number>; top: Shopper; hits: Hit[] };

export function guess(visit: Visit): Guess {
  const hits: Hit[] = [];
  for (const { id, weight, test, says, because } of RULES) {
    const nudge = test(visit);
    if (nudge) hits.push({ id, weight, says, because, nudge });
  }

  const scores = SHOPPERS.map((shopper) => {
    const start = Math.log(START[shopper]) * START_STRENGTH;
    const score = hits.reduce((sum, hit) => sum + (hit.nudge[shopper] ?? 0) * hit.weight, start);
    return Math.exp(score / SHARPNESS);
  });
  const total = scores.reduce((sum, score) => sum + score, 0);
  const odds = Object.fromEntries(
    SHOPPERS.map((shopper, index) => [shopper, scores[index] / total]),
  ) as Record<Shopper, number>;
  const top = SHOPPERS.reduce((best, shopper) => (odds[shopper] > odds[best] ? shopper : best));

  return { odds, top, hits };
}

/** The behavior that did most to put the current guess in front. */
export function decidedBy({ top, hits }: Guess) {
  const pull = (hit: Hit) => (hit.nudge[top] ?? 0) * hit.weight;
  const strongest = hits.filter((hit) => pull(hit) > 0).sort((a, b) => pull(b) - pull(a))[0];
  return strongest?.because ?? "You gave it nothing to go on";
}
