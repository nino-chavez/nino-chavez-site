import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// Decks bring their own palette, and two of them are light. arena-contrast.spec.ts skips the story
// surface, so this covers the lead paragraphs, which shell typography once repainted cream on cream.
type Story = { kind: "session" | "technique"; slug: string };
const { sessions, techniques }: { sessions: Story[]; techniques: Story[] } = JSON.parse(readFileSync("app/demo-stories.json", "utf8"));
// The Aisles deck moved to its record page; /demos/four-layouts is the shop and has no story surface.
const sessionRoute = (slug: string) => slug === "four-layouts" ? "/demos/four-layouts/record" : `/demos/${slug}`;
const routes = [...sessions.map(({ slug }) => sessionRoute(slug)), ...techniques.map(({ slug }) => `/demos/applied/${slug}`)];

test("every deck's lead paragraphs keep 4.5:1 contrast and the deck's own styles", async ({ page }) => {
  test.setTimeout(240_000);
  expect(sessions.length).toBeGreaterThan(0);
  const failures: string[] = [];
  for (const route of routes) {
    await page.goto(route);
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const result = await page.evaluate(() => {
        const parse = (value: string) => (value.match(/[\d.]+/g) ?? []).map(Number);
        const over = ([r, g, b, a = 1]: number[], under: number[]) => [r, g, b].map((channel, index) => channel * a + under[index] * (1 - a));
        const luminance = (color: number[]) => {
          const [r, g, b] = color.map((value) => { const c = value / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const surface = document.querySelector(".demo-story-surface");
        const ledes = [...(surface?.querySelectorAll(".lede") ?? [])];
        const bad: string[] = [];
        // Links take the deck's accent, which nc-demos owns; this covers the running text around them.
        const texts = ledes.flatMap((lede) => [lede, ...lede.querySelectorAll("*")]).filter((element) => element.textContent?.trim() && !element.closest("a"));
        for (const element of texts) {
          const layers: number[][] = [];
          for (let node: Element | null = element; node; node = node.parentElement) {
            const layer = parse(getComputedStyle(node).backgroundColor);
            layers.push(layer);
            if ((layer[3] ?? 1) === 1) break;
          }
          const background = layers.reverse().reduce((under, layer) => over(layer, under), [255, 255, 255]);
          const [high, low] = [luminance(over(parse(getComputedStyle(element).color), background)), luminance(background)].sort((a, b) => b - a);
          const ratio = (high + 0.05) / (low + 0.05);
          if (ratio < 4.5) bad.push(`${ratio.toFixed(2)} ${element.tagName} "${element.textContent?.trim().slice(0, 40)}"`);
        }
        // Dark decks can pass on contrast while wearing shell typography, so also look for the cause.
        const visit = (rules: CSSRuleList) => {
          for (const rule of rules) {
            if (rule instanceof CSSStyleRule) {
              const { selectorText } = rule;
              if (selectorText.includes(".lede") && !selectorText.startsWith(".demo-story-surface") && ledes.some((lede) => lede.matches(selectorText))) bad.push(`shell rule "${selectorText.slice(0, 60)}" reaches the deck`);
            } else if (rule instanceof CSSGroupingRule) visit(rule.cssRules);
          }
        };
        for (const sheet of document.styleSheets) visit(sheet.cssRules);
        return { count: ledes.length, bad };
      });
      if (!result.count) failures.push(`${route} at ${width}px: no lead paragraphs found`);
      failures.push(...result.bad.map((item) => `${route} at ${width}px: ${item}`));
    }
  }
  expect(failures).toEqual([]);
});
