import { describe, expect, it } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fonts } from "../src/catalog/fonts";
import {
  buildBaseStyleCssObject,
  buildStyleItem,
  buildStyleTokenMap,
  buildTokenMapFromCss,
  buildFontItem,
  getTemplateItemNames,
  normalizeDependenciesForInstall,
  normalizeRegistryDependenciesForInstall,
  transformRegistrySource,
} from "../scripts/build-web-style-registry";

const repoRoot = path.resolve(import.meta.dir, "..", "..", "..");

function read(relativePath: string) {
  return readFileSync(path.resolve(repoRoot, relativePath), "utf8");
}

describe("style registry build", () => {
  it("keeps the shared style item css slim", () => {
    const css = buildBaseStyleCssObject();

    expect(css).toEqual({
      '@import "tw-animate-css"': {},
      '@import "bejamas/tailwind.css"': {},
      "@layer base": {
        "*": {
          "@apply border-border outline-ring/50": {},
        },
        body: {
          "@apply bg-background text-foreground": {},
        },
      },
    });
    expect(JSON.stringify(css)).not.toContain(".cn-card");
    expect(JSON.stringify(css)).not.toContain(".cn-button");
  });

  it("emits standalone font registry items for each style bundle", async () => {
    const styleItem = await buildStyleItem({ id: "bejamas-juno", name: "juno", title: "Juno" });
    const fontItem = buildFontItem(fonts.find((font) => font.name === "font-inter")!);
    const geistMonoItem = buildFontItem(
      fonts.find((font) => font.name === "font-geist-mono")!,
    );

    expect(styleItem.files).toEqual([]);
    expect(styleItem.dependencies).toContain("bejamas");
    // bejamas runs shadcn through its own pinned npm exec; projects never
    // import it, so installing a component must not add it back.
    expect(styleItem.devDependencies ?? []).not.toContain("shadcn");
    expect(styleItem.css).toEqual(buildBaseStyleCssObject());
    expect(fontItem).toMatchObject({
      $schema: "https://ui.shadcn.com/schema/registry-item.json",
      name: "font-inter",
      type: "registry:font",
    });
    expect(fontItem).toHaveProperty("font.import", "Inter");
    expect(fontItem).toHaveProperty("font.provider", "google");
    expect(geistMonoItem).toHaveProperty("font.provider", "google");
  });

  it("flattens a rule scoped by an ancestor into an arbitrary variant", () => {
    const tokenMap = buildTokenMapFromCss(`
      .cn-thing { @apply bg-muted; }
      [data-slot="list"]:has(
          > [data-slot="indicator"]
        )
        .cn-thing {
        @apply bg-transparent hover:underline;
      }
      [data-slot="list"] > .cn-thing[data-size="sm"] { @apply px-2; }
    `);

    expect(tokenMap.get("cn-thing")).toEqual([
      "bg-muted",
      "[[data-slot=list]:has(>[data-slot=indicator])_&]:bg-transparent",
      "[[data-slot=list]:has(>[data-slot=indicator])_&]:hover:underline",
      "[[data-slot=list]>&]:data-[size=sm]:px-2",
    ]);
  });

  it("fails on a style rule it cannot flatten instead of dropping it", () => {
    expect(() =>
      buildTokenMapFromCss(".cn-thing:hover { @apply underline; }"),
    ).toThrow("cannot be flattened");
    expect(() =>
      buildTokenMapFromCss(".cn-thing + .other { @apply underline; }"),
    ).toThrow("cannot be flattened");
    expect(() =>
      buildTokenMapFromCss(".cn-list .cn-thing { @apply underline; }"),
    ).toThrow("cannot be flattened");
    expect(() =>
      buildTokenMapFromCss(".cn-thing { & > svg { @apply size-4; } }"),
    ).toThrow("cannot be flattened");
    expect(() =>
      buildTokenMapFromCss(
        "@media (width >= 40rem) { .cn-thing { @apply px-2; } }",
      ),
    ).toThrow("cannot be flattened");
    expect(() =>
      buildTokenMapFromCss(
        ".cn-thing { @media (width >= 40rem) { @apply px-2; } }",
      ),
    ).toThrow("cannot be flattened");
    expect(() =>
      buildTokenMapFromCss("--gap: 1rem; .cn-thing { @apply px-2; }"),
    ).toThrow("cannot be flattened");
  });

  it("fails on a context value that is not valid without its quotes", () => {
    // `[data-level=1]` and `[data-x=]` are selectors the browser rejects.
    for (const context of [
      '[data-level="1"]',
      '[data-x=""]',
      '[data-size="2xl"]',
      '[aria-label="Main menu"]',
      '[data-slot="tabs_list"]',
    ]) {
      expect(() =>
        buildTokenMapFromCss(`${context} .cn-thing { @apply px-2; }`),
      ).toThrow("cannot be flattened");
    }

    expect(
      buildTokenMapFromCss(
        `[data-side="-left"] .cn-thing { @apply px-2; }`,
      ).get("cn-thing"),
    ).toEqual(["[[data-side=-left]_&]:px-2"]);
  });

  it("flattens every shipped style without dropping a rule", () => {
    for (const style of [
      "juno",
      "luma",
      "lyra",
      "maia",
      "mira",
      "nova",
      "vega",
    ] as const) {
      expect(() => buildStyleTokenMap(style)).not.toThrow();
    }
  });

  it("expands style hooks in representative component sources", () => {
    const tokenMap = buildStyleTokenMap("juno");
    const button = transformRegistrySource(
      read("packages/registry/src/ui/button/Button.astro"),
      tokenMap,
    );
    const dropdownContent = transformRegistrySource(
      read("packages/registry/src/ui/dropdown-menu/DropdownMenuContent.astro"),
      tokenMap,
    );
    const tooltipContent = transformRegistrySource(
      read("packages/registry/src/ui/tooltip/TooltipContent.astro"),
      tokenMap,
    );

    expect(button).toContain('from "@/lib/utils"');
    expect(button).toContain("shadow-none hover:bg-primary/90");
    expect(button).toContain("px-3 py-2 text-sm");
    expect(button).not.toContain("cn-button-variant-default");
    expect(button).not.toContain("cn-button-size-default");
    expect(button).not.toContain('"cn-button"');

    expect(dropdownContent).toContain("cn-menu-target");
    expect(dropdownContent).toContain("cn-menu-translucent");
    expect(dropdownContent).toContain("min-w-32 rounded-md p-1 shadow-md ring-1");
    expect(dropdownContent).toContain(
      "data-[side=inline-start]:slide-in-from-right-2",
    );
    expect(dropdownContent).not.toContain("cn-dropdown-menu-content");
    expect(dropdownContent).not.toContain("cn-dropdown-menu-content-logical");

    expect(tooltipContent).toContain('data-slot="tooltip-arrow"');
    expect(tooltipContent).toContain("data-[side=inline-start]:slide-in-from-right-2");
    expect(tooltipContent).toContain("data-[state=delayed-open]:animate-in");
    expect(tooltipContent).toContain("data-open:pointer-events-auto");
    expect(tooltipContent).toContain("data-[side=inline-end]:translate-x-[1.5px]");
    expect(tooltipContent).toContain("data-[side=top]:-bottom-1");
    expect(tooltipContent).toContain("data-[side=bottom]:-top-1");
    expect(tooltipContent).not.toContain("top-1/2!");
    expect(tooltipContent).not.toContain("translate-y-[calc(-50%-2px)]");
    expect(tooltipContent).not.toContain("tooltip-indicator");
    expect(tooltipContent).not.toContain("cn-tooltip-content");
    expect(tooltipContent).not.toContain("cn-tooltip-arrow");
  });

  it("converts raw style declarations into inline arbitrary utilities", () => {
    const tokenMap = buildStyleTokenMap("juno");
    const tabsIndicator = tokenMap.get("cn-tabs-list-variant-indicator");

    expect(tabsIndicator).toContain(
      "[--tabs-indicator-radius:calc(var(--radius)_-_2px)]",
    );
  });

  it("keeps internal semantic icon runtime out of public install registry", async () => {
    const itemNames = await getTemplateItemNames();
    const dialog = JSON.parse(
      read("apps/web/public/r/styles/bejamas-juno/dialog.json"),
    ) as { registryDependencies?: string[] };
    const command = JSON.parse(
      read("apps/web/public/r/styles/bejamas-juno/command.json"),
    ) as { dependencies?: string[] };

    expect(itemNames).not.toContain("icon");
    expect(itemNames).not.toContain("icons");
    expect(
      normalizeRegistryDependenciesForInstall("dialog", ["index", "icon", "utils"]),
    ).toEqual(["index", "utils"]);
    expect(
      normalizeDependenciesForInstall([
        "@data-slot/command",
        "@lucide/astro",
        "@bejamas/semantic-icons",
      ]),
    ).toEqual(["@data-slot/command"]);
    expect(
      normalizeDependenciesForInstall([
        "@data-slot/collapsible",
        "@data-slot/collapsible@^1.1.1",
        "@data-slot/collapsible",
      ]),
    ).toEqual(["@data-slot/collapsible@^1.1.1"]);

    expect(
      existsSync(
        path.resolve(repoRoot, "apps/web/public/r/styles/bejamas-juno/icon.json"),
      ),
    ).toBe(false);
    expect(
      existsSync(
        path.resolve(repoRoot, "apps/web/public/r/styles/bejamas-juno/icons.json"),
      ),
    ).toBe(false);
    expect(dialog.registryDependencies).not.toContain("icon");
    expect(command.dependencies).not.toContain("@lucide/astro");
    expect(
      read("apps/web/public/r/styles/bejamas-juno/command.json"),
    ).not.toContain("@bejamas/semantic-icons");
  });
});
