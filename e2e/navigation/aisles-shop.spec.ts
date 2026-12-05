import { expect, test, type Page } from "@playwright/test";

const night = new Date("2026-12-03T21:40:00");

async function arrive(page: Page) {
  await page.clock.install({ time: night });
  await page.goto("/demos/four-layouts");
  await expect(page.getByText("You’re on a phone. It’s Thursday, 9:40 at night.")).toBeVisible();
  await page.getByRole("button", { name: "Go in and look around" }).click();
}

const shop = (page: Page) => page.locator(".aisles");
const guess = (page: Page) => page.locator(".guess-name");

async function look(page: Page, product: string, seconds: number) {
  await page.getByRole("button", { name: product, exact: true }).click();
  await page.clock.runFor(seconds * 1000);
}
const back = (page: Page) => page.getByRole("button", { name: "Back to living room" }).click();

test("the shop never offers a choice of shopper", async ({ page }) => {
  await arrive(page);
  await expect(shop(page)).toHaveAttribute("data-shelf", "browse");
  await expect(page.getByRole("button", { name: /in a hurry|comparing|just looking|buying a gift/i })).toHaveCount(0);
});

test("going in and out of two products turns the shelf into a spec sheet", async ({ page }) => {
  await arrive(page);
  await look(page, "Velvet Lounge Sofa", 9);
  await back(page);
  await expect(shop(page)).toHaveAttribute("data-shelf", "browse");
  await look(page, "Modern Leather Sectional", 12);
  await back(page);
  await expect(shop(page)).toHaveAttribute("data-shelf", "compare");
  await expect(page.getByRole("status")).toContainText("You went in and out of products. So the shop is now a spec sheet");
});

test("two things in the cart change the guess at once and the shelf on the way back", async ({ page }) => {
  await arrive(page);
  await look(page, "Marble Side Table", 5);
  await page.getByRole("button", { name: "Add to cart" }).click();
  await back(page);
  await look(page, "Arc Floor Lamp", 5);
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(guess(page)).toContainText("In a hurry");
  await expect(shop(page)).toHaveAttribute("data-shelf", "browse");
  await back(page);
  await expect(shop(page)).toHaveAttribute("data-shelf", "hurry");
  await expect(page.getByRole("status")).toContainText("You put two things in the cart");
});

test("a search for a gift lays out a gift table, and leaving forgets it", async ({ page }) => {
  await arrive(page);
  await page.getByRole("textbox", { name: "Search Haven" }).fill("wedding present");
  await page.getByRole("textbox", { name: "Search Haven" }).press("Enter");
  await expect(shop(page)).toHaveAttribute("data-shelf", "gift");
  await page.getByRole("button", { name: "Why?" }).click();
  await expect(page.getByText("That sounds like a gift.")).toBeVisible();
  await page.getByRole("button", { name: "Leave, and come back as a stranger" }).click();
  await expect(shop(page)).toHaveAttribute("data-shelf", "browse");
});

test("the page says what the demo is before the shop starts, and gets out of the way inside", async ({ page }) => {
  await page.goto("/demos/four-layouts");
  const about = page.getByRole("region", { name: "About this demo" });
  await expect(about).toContainText("Aisles is an online store prototype I built in 2026");
  const [intro, title] = [await about.boundingBox(), await page.getByRole("heading", { level: 1 }).boundingBox()];
  expect(intro!.y + intro!.height).toBeLessThanOrEqual(title!.y);
  // Only the browser can write this line, so the button works once it shows.
  await expect(page.getByText(/You’re on a (phone|computer)\. It’s/)).toBeVisible();
  await page.getByRole("button", { name: "Go in and look around" }).click();
  await expect(about).toHaveCount(0);
  await expect(shop(page)).toHaveAttribute("data-shelf", "browse");
});

test("someone who only scrolls still sees all four pages, and the nine chapters are one link away", async ({ page }) => {
  await page.goto("/demos/four-layouts");
  await expect(page.locator(".four > li")).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole("link", { name: "Read how Aisles worked" }).click();
  await expect(page).toHaveURL(/\/demos\/four-layouts\/record$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("inferred");
});
