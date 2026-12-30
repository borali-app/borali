import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { BRAND_COLOR, PAGE_COLOR } from "./theme";

const css = readFileSync("src/app/theme.css", "utf-8");
const tokens = new Map([...css.matchAll(/^\s*(--[\w-]+):\s*([^;]+);/gm)].map(([, name, value]) => [name, value]));

function color(name: string): string {
  const value = tokens.get(name);
  if (!value) throw new Error(`${name} is not in theme.css`);
  const reference = /^var\((--[\w-]+)\)$/.exec(value);
  return reference ? color(reference[1]) : value;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(color(a)), luminance(color(b))].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

it("every text is readable on its background", () => {
  const texts = [...tokens.keys()].filter((name) => name.startsWith("--color-on-"));
  expect(texts.length).toBeGreaterThan(3);
  for (const text of texts) {
    expect(contrast(text, text.replace("--color-on-", "--color-")), text).toBeGreaterThanOrEqual(4.5);
  }
  expect(contrast("--color-attention", "--color-page")).toBeGreaterThanOrEqual(4.5);
});

it("the outlines of fields, buttons and focus show on the page", () => {
  for (const line of ["--color-line", "--color-focus"]) {
    expect(contrast(line, "--color-page"), line).toBeGreaterThanOrEqual(3);
  }
});

it("the browser bar and the installed app follow the theme", () => {
  expect(BRAND_COLOR).toBe(color("--color-brand"));
  expect(PAGE_COLOR).toBe(color("--color-page"));
});

it("the screens' styles have no color of their own", () => {
  const screens = readFileSync("src/app/globals.css", "utf-8");
  expect(screens.match(/#[0-9a-f]{3,8}\b|\b(rgb|hsl|oklch)a?\(/gi)).toBeNull();
  const used = [...screens.matchAll(/var\((--[\w-]+)/g)].map(([, name]) => name);
  expect(used.filter((name) => !tokens.has(name))).toEqual([]);
  // The palette is for theme.css alone.
  const palette = [...tokens].filter(([, value]) => value.startsWith("#")).map(([name]) => name);
  expect(used.filter((name) => palette.includes(name))).toEqual([]);
});
