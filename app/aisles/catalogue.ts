import type { Shopper } from "./guess";

/** The prototype's own living-room sample. Haven is a fictional shop. */
export const PRODUCTS = {
  sectional: {
    name: "Modern Leather Sectional",
    price: 2499,
    specs: [["Material", "Top-grain leather"], ["Seats", "5"], ["Size", "112 × 85 in"], ["Weight", "180 lbs"]],
    description: "Clean-lined sectional in top-grain leather with reversible chaise.",
  },
  velvet: {
    name: "Velvet Lounge Sofa",
    price: 1599,
    was: 1899,
    specs: [["Material", "Performance velvet"], ["Seats", "3"], ["Size", "84 × 36 in"], ["Weight", "120 lbs"]],
    description: "Deep seat and bolster arms. Performance velvet resists stains.",
  },
  table: {
    name: "Walnut Coffee Table",
    price: 649,
    specs: [["Material", "Solid walnut"], ["Size", "48 × 24 × 16 in"], ["Weight", "45 lbs"]],
    description: "Solid walnut with waterfall edge and matte lacquer finish.",
  },
  chair: {
    name: "Linen Accent Chair",
    price: 799,
    specs: [["Material", "Belgian linen"], ["Size", "32 × 30 × 33 in"], ["Weight", "42 lbs"]],
    description: "Sculptural accent chair with winged back.",
  },
  modular: {
    name: "Modular Sofa System",
    price: 3299,
    specs: [["Material", "Bouclé fabric"], ["Seats", "6"], ["Modules", "4"], ["Weight", "210 lbs"]],
    description: "Four-piece modular system. Rearrange for any room.",
  },
  side: {
    name: "Marble Side Table",
    price: 349,
    specs: [["Material", "Marble, brass base"], ["Size", "16 × 16 × 22 in"]],
    description: "Round side table with Carrara marble top and brass pedestal.",
  },
  lamp: {
    name: "Arc Floor Lamp",
    price: 289,
    specs: [["Height", "72 in"], ["Bulb", "E26, not included"], ["Material", "Brushed steel"]],
    description: "Overarching floor lamp with linen drum shade.",
  },
} satisfies Record<string, { name: string; price: number; was?: number; specs: string[][]; description: string }>;

export type ProductId = keyof typeof PRODUCTS;

export type Layout = {
  heading: string;
  intro: string;
  sort?: string;
  hero?: { id: ProductId; label: string };
  groups: { title?: string; ids: ProductId[] }[];
  show: { description?: boolean; line?: boolean; specs?: boolean; add?: boolean };
};

/** The prototype's four fixed layouts. */
export const LAYOUTS: Record<Shopper, Layout> = {
  browse: {
    heading: "Chosen to earn their place",
    intro: "Sofas built to hold up to real life. Tables you don’t have to baby. The living room you’ll actually use.",
    hero: { id: "sectional", label: "Featured" },
    groups: [{ ids: ["modular", "velvet", "chair", "table", "side", "lamp"] }],
    show: { description: true },
  },
  hurry: {
    heading: "Living room",
    intro: "7 of 7 items",
    sort: "Price: low to high",
    groups: [{ ids: ["lamp", "side", "table", "chair", "velvet", "sectional", "modular"] }],
    show: { line: true, add: true },
  },
  compare: {
    heading: "Living room",
    intro: "7 items, sorted by detail",
    sort: "Most detailed",
    groups: [{ ids: ["sectional", "modular", "velvet", "lamp", "chair", "table", "side"] }],
    show: { specs: true },
  },
  gift: {
    heading: "Living room gifts they’ll love",
    intro: "Pieces that make a house feel like home. Thoughtful, lasting, and always appreciated.",
    hero: { id: "lamp", label: "Top pick" },
    groups: [
      { title: "$200 to $500", ids: ["side"] },
      { title: "Splurge-worthy", ids: ["table", "chair", "velvet", "sectional", "modular"] },
    ],
    show: { description: true, add: true },
  },
};

export const SHOPPER_TEXT: Record<Shopper, { name: string; lamp: string; page: string; how: string }> = {
  browse: {
    name: "Just looking",
    lamp: "Same lamp, last of 7",
    page: "a magazine: one big picture and a little story",
    how: "Wandered, or gave it nothing to go on.",
  },
  hurry: {
    name: "In a hurry",
    lamp: "Same lamp, first of 7",
    page: "a price list: cheapest first, a button on everything",
    how: "Put two things in the cart.",
  },
  compare: {
    name: "Comparing",
    lamp: "Same lamp, fourth of 7",
    page: "a spec sheet: every size, weight and material",
    how: "Went in and out of a couple of products.",
  },
  gift: {
    name: "Buying a gift",
    lamp: "Same lamp, top pick",
    page: "a gift table: one safe choice up front",
    how: "Searched for a wedding present.",
  },
};
