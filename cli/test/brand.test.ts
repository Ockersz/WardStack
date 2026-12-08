import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  brandTheme,
  contrast,
  logoText,
  readableForeground,
  sidebarBackground,
  titleCase,
  toProjectName,
  validateBrandName,
  validateHexColor,
  validateProjectName,
} from "../src/brand.js";

describe("project names", () => {
  it("accepts valid npm names", () => {
    for (const n of ["my-app", "acme.ops", "a1_b2", "x"]) assert.equal(validateProjectName(n), undefined, n);
  });
  it("rejects invalid npm names", () => {
    for (const n of ["", "My-App", "-app", ".app", "my app", "a/b", "x".repeat(215)]) assert.ok(validateProjectName(n), n);
  });
  it("derives a valid name from any directory", () => {
    assert.equal(toProjectName("  My Cool App!! "), "my-cool-app");
    assert.equal(toProjectName("--__"), "wardstack-app");
    assert.equal(validateProjectName(toProjectName("Ünïcødé Shop")), undefined);
  });
});

describe("brand names", () => {
  it("accepts ordinary names, including unicode and punctuation", () => {
    for (const n of ["SparkleClean Ops", "Müller & Söhne", "O'Brien (North), Inc.", "Café-24"]) {
      assert.equal(validateBrandName(n), undefined, n);
    }
  });
  it("rejects characters that could break generated TypeScript or Markdown", () => {
    for (const n of ['Acme"; process.exit()', "Acme`${x}`", "Back\\slash", "new\nline", "<script>", "", "x".repeat(61)]) {
      assert.ok(validateBrandName(n), JSON.stringify(n));
    }
  });
  it("makes title case and logo initials", () => {
    assert.equal(titleCase("sparkle-clean_ops"), "Sparkle Clean Ops");
    assert.equal(logoText("SparkleClean Ops"), "SO");
    assert.equal(logoText("acme"), "AC");
    assert.equal(logoText("& ()"), "WS");
  });
});

describe("colors", () => {
  it("validates 6-digit hex only", () => {
    assert.equal(validateHexColor("#0f766e"), undefined);
    assert.equal(validateHexColor("#ABCDEF"), undefined);
    for (const c of ["0f766e", "#fff", "#0f766", "#gggggg", "red", "#0f766e; x"]) assert.ok(validateHexColor(c), c);
  });
  it("picks a readable foreground", () => {
    assert.equal(readableForeground("#0f766e"), "#ffffff");
    assert.equal(readableForeground("#000000"), "#ffffff");
    assert.equal(readableForeground("#ffff00"), "#0f172a");
    assert.equal(readableForeground("#ffffff"), "#0f172a");
  });
  it("computes WCAG contrast", () => {
    assert.ok(Math.abs(contrast("#000000", "#ffffff") - 21) < 0.01);
    assert.equal(contrast("#123456", "#123456"), 1);
  });
  it("always produces a dark sidebar that light text can sit on", () => {
    for (const c of ["#ffffff", "#ffff00", "#0f766e", "#7c3aed", "#000000"]) {
      const bg = sidebarBackground(c);
      assert.match(bg, /^#[0-9a-f]{6}$/);
      assert.ok(contrast(bg, "#f8fafc") >= 4.5, `${c} -> ${bg}`);
    }
  });
  it("builds a theme with a normalized primary", () => {
    const t = brandTheme(" #0F766E ");
    assert.equal(t.primary, "#0f766e");
    assert.equal(t.primaryForeground, "#ffffff");
    assert.equal(t.sidebarForeground, "#f8fafc");
  });
});
