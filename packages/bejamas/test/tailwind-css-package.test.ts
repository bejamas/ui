import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dir, "..", "..", "..");
const bejamasPackageJson = readFileSync(
  path.resolve(repoRoot, "packages/bejamas/package.json"),
  "utf8",
);
const bejamasTailwindCss = readFileSync(
  path.resolve(repoRoot, "packages/bejamas/src/tailwind.css"),
  "utf8",
);
const bejamasPackageTailwindCss = readFileSync(
  path.resolve(repoRoot, "packages/bejamas/tailwind.css"),
  "utf8",
);
const shadcnTailwindCss = readFileSync(
  new URL(import.meta.resolve("shadcn/tailwind.css")),
  "utf8",
);

describe("bejamas tailwind.css package asset", () => {
  test("exports the tailwind.css subpath", () => {
    expect(bejamasPackageJson).toContain('"./tailwind.css"');
    expect(bejamasPackageJson).toContain('"./tailwind.css": "./tailwind.css"');
    expect(bejamasPackageJson).toContain('"tailwind.css"');
    expect(bejamasPackageJson).toContain('"src/tailwind.css"');
  });

  test("publishes a root tailwind.css entrypoint", () => {
    expect(bejamasPackageTailwindCss.trim()).toBe('@import "./src/tailwind.css";');
  });

  test("preserves the vendored shadcn tailwind.css source and appends Bejamas additions", () => {
    expect(bejamasTailwindCss.startsWith(shadcnTailwindCss.trimEnd())).toBe(
      true,
    );
    expect(bejamasTailwindCss).toContain("@custom-variant slot-siblings");
  });

  test("the accordion keyframes that win grow the panel's box from zero", () => {
    // The vendored shadcn keyframes animate only the height. The last
    // definition of a name wins, so the Bejamas ones must come after them.
    const downStart = bejamasTailwindCss.lastIndexOf("@keyframes accordion-down");
    const upStart = bejamasTailwindCss.lastIndexOf("@keyframes accordion-up");

    expect(downStart).toBeGreaterThan(shadcnTailwindCss.trimEnd().length);
    expect(upStart).toBeGreaterThan(downStart);

    const down = bejamasTailwindCss.slice(downStart, upStart);
    const up = bejamasTailwindCss.slice(
      upStart,
      bejamasTailwindCss.indexOf("@keyframes", upStart + 1),
    );
    const closedFrames = [down.slice(0, down.indexOf("to {")), up.slice(up.indexOf("to {"))];
    const openFrames = [down.slice(down.indexOf("to {")), up.slice(0, up.indexOf("to {"))];

    for (const frame of closedFrames) {
      expect(frame).toContain("height: 0;");
      expect(frame).toContain("margin-block: 0;");
      expect(frame).toContain("padding-block: 0;");
      expect(frame).toContain("border-block-width: 0;");
    }

    for (const frame of openFrames) {
      expect(frame).toContain("height: var(--radix-accordion-content-height, auto);");
      expect(frame).not.toContain("margin-block");
      expect(frame).not.toContain("padding-block");
      expect(frame).not.toContain("border-block-width");
    }

    // The inner element sizes itself with --accordion-panel-height. Left at the
    // measured value, padding on the panel grows the measurement every frame.
    for (const frame of [...closedFrames, ...openFrames]) {
      expect(frame).toContain("--accordion-panel-height: auto;");
    }
  });
});
