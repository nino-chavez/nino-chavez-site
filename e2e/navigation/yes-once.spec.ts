import { expect, type Page, test } from "@playwright/test";

const pairing = (page: Page, number: number) => page.locator(".pairing").nth(number);
const view = (page: Page) => page.locator(".yes-once");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const sentEmails = (page: Page) => page.locator(".sent .mini");

async function arrive(page: Page) {
  await page.goto("/demos/yes-once");
  // The server renders the shop, so wait until a tap does something.
  await expect(async () => {
    await pairing(page, 0).click();
    await expect(pairing(page, 0)).toHaveAttribute("aria-pressed", "true", { timeout: 300 });
  }).toPass();
}

test("the page says what the demo is before the shop starts, and steps aside once it does", async ({ page }) => {
  await page.goto("/demos/yes-once");
  const about = page.getByRole("region", { name: "About this demo" });
  await expect(about).toContainText("It isn’t a live product");
  const [intro, title] = [await about.boundingBox(), await page.getByRole("heading", { level: 1 }).boundingBox()];
  expect(intro!.y + intro!.height).toBeLessThanOrEqual(title!.y);
  await arrive(page);
  await expect(page.locator(".previews .slot.full")).toBeInViewport({ ratio: 0.8 });
  await expect(button(page, "Go live for a pretend day")).toBeInViewport({ ratio: 1 });
});

test("one yes fills the email it fits and no other, and can be taken back", async ({ page }) => {
  await arrive(page);
  await expect(page.locator(".previews .slot.full")).toHaveCount(1);
  await expect(page.locator(".previews .slot.full")).toContainText("Cake stand");
  await expect(page.locator(".stage h2")).toHaveText("1 yes fills 4 of 12 orders");
  await pairing(page, 0).click();
  await expect(page.locator(".previews .slot.full")).toHaveCount(0);
});

test("the day runs by itself and fills only what the yes allows", async ({ page }) => {
  test.setTimeout(60_000);
  await arrive(page);
  await button(page, "Go live for a pretend day").click();
  await expect(page.getByRole("heading", { name: "Closing time" })).toBeVisible({ timeout: 40_000 });
  await expect(page.locator(".totals .big")).toHaveText(["1", "4", "0"]);
  await expect(page.locator(".sent .mini.filled")).toHaveCount(4);
  await expect(page.locator(".days [data-you]")).toContainText("4 of 12 filled");
});

test("changing a pairing halfway leaves sent emails as they were", async ({ page }) => {
  await arrive(page);
  await button(page, "Go live for a pretend day").click();
  await expect(sentEmails(page)).toHaveCount(2, { timeout: 10_000 });
  await button(page, "Pause").click();
  const count = await sentEmails(page).count();
  await pairing(page, 0).click();
  await pairing(page, 1).click();
  await expect(sentEmails(page)).toHaveCount(count);
  await expect(page.locator(".sent .mini.filled")).toHaveCount(1);
  await sentEmails(page).first().click();
  await expect(page.locator(".reason")).toHaveText("You said: when someone buys a cake tin, suggest the cake stand.");
  await button(page, "Back").click();
  await button(page, "Go live again").click();
  await button(page, "Skip to closing time").click();
  await expect(sentEmails(page)).toHaveCount(12);
  await expect(page.locator(".totals .big")).toHaveText(["2", String(await page.locator(".sent .mini.filled").count()), "0"]);
});

test("taking back the only pairing halfway still shows it in the totals", async ({ page }) => {
  await arrive(page);
  await button(page, "Go live for a pretend day").click();
  await expect(sentEmails(page)).toHaveCount(1, { timeout: 10_000 });
  await pairing(page, 0).click();
  await button(page, "Go live again").click();
  await button(page, "Skip to closing time").click();
  await expect(page.locator(".totals .big")).toHaveText(["1", "1", "0"]);
  await expect(page.locator(".days [data-you]")).toContainText("Cake tin, then cake stand. 1 of 12 filled");
});

test("with nothing approved, every email still goes out empty and says why", async ({ page }) => {
  await arrive(page);
  await pairing(page, 0).click();
  await expect(page.locator(".stage .note")).toContainText("all 12 emails still go out");
  await button(page, "Go live and add nothing").click();
  await button(page, "Skip to closing time").click();
  await expect(page.locator(".totals .big")).toHaveText(["0", "0", "0"]);
  await sentEmails(page).nth(3).click();
  await expect(page.locator(".now")).toContainText("It adds nothing");
});

test("a draft reaches the email only after an OK, and nothing scrolls sideways", async ({ page }) => {
  await arrive(page);
  const email = page.locator(".drafted .mail");
  await expect(email).toContainText("You might also like");
  await page.getByRole("button", { name: /For when the cake comes out/ }).click();
  await expect(email).toContainText("For when the cake comes out");
  await expect(page.locator(".draft.stopped")).toContainText("20% off");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

// The deploy waits for this suite, so the placeholder cannot go live. It can still be merged by hand: do not merge until this passes.
test("the credit line is the real one", async ({ page }) => {
  await page.goto("/demos/yes-once");
  await expect(page.locator(".credit")).toBeVisible();
  await expect(page.locator(".credit")).not.toContainText("Credit goes here");
});
