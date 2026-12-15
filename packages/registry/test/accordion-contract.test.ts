import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dir, "..", "..", "..");
const packageRoot = path.resolve(repoRoot, "packages/registry");
const accordionFile = path.resolve(packageRoot, "src/ui/accordion/Accordion.astro");
const accordionContentFile = path.resolve(
  packageRoot,
  "src/ui/accordion/AccordionContent.astro",
);
const accordionItemFile = path.resolve(
  packageRoot,
  "src/ui/accordion/AccordionItem.astro",
);
const accordionTriggerFile = path.resolve(
  packageRoot,
  "src/ui/accordion/AccordionTrigger.astro",
);
const uiPackageRoot = path.resolve(repoRoot, "packages/ui");
const uiAccordionContentFile = path.resolve(
  uiPackageRoot,
  "src/components/accordion/AccordionContent.astro",
);
const uiAccordionItemFile = path.resolve(
  uiPackageRoot,
  "src/components/accordion/AccordionItem.astro",
);
const uiAccordionTriggerFile = path.resolve(
  uiPackageRoot,
  "src/components/accordion/AccordionTrigger.astro",
);
const registryFile = path.resolve(repoRoot, "apps/web/public/r/accordion.json");
const styleRegistryFile = path.resolve(
  repoRoot,
  "apps/web/public/r/styles/bejamas-juno/accordion.json",
);

type RegistryItem = {
  files?: Array<{
    path?: string;
    content?: string;
  }>;
};

function getRegistryContent(registryPath: string, pathname: string) {
  const source = fs.readFileSync(registryPath, "utf8");
  const item = JSON.parse(source) as RegistryItem;
  const file = item.files?.find((entry) => entry.path === pathname);

  expect(file?.content).toBeString();

  return file?.content ?? "";
}

// Variants end at a ":" outside brackets, so "[&:hover]:mt-2" and
// "data-open:[margin-top:-7px]" both resolve to their last segment.
function baseUtility(token: string) {
  let depth = 0;
  let start = 0;

  for (let index = 0; index < token.length; index += 1) {
    const char = token[index];

    if (char === "[" || char === "(") depth += 1;
    else if (char === "]" || char === ")") depth -= 1;
    else if (char === ":" && depth === 0) start = index + 1;
  }

  return token.slice(start).replace(/^!|!$/g, "");
}

// Margin and padding on the block axis, and any border width on it. Horizontal
// sides and border colors or styles do not change the animated height.
const verticalBoxUtility =
  /^-?(?:(?:m|my|mt|mb|mbs|mbe|p|py|pt|pb|pbs|pbe)-|border(?:-(?:y|t|b|bs|be))?(?:$|-[\d[(]))/;
// The registry build writes a raw declaration as an arbitrary property.
const verticalBoxProperty =
  /^\[(?:(?:margin|padding)(?:-(?:top|bottom|block(?:-start|-end)?))?|border(?:-(?:top|bottom|block(?:-start|-end)?))?(?:-width)?):/;

function changesPanelHeight(token: string) {
  const utility = baseUtility(token);

  if (/-0$/.test(utility)) return false;

  return verticalBoxUtility.test(utility) || verticalBoxProperty.test(utility);
}

describe("accordion compatibility contract", () => {
  test("registry source supports Base UI-style root options", () => {
    const source = fs.readFileSync(accordionFile, "utf8");

    expect(source).toContain("defaultValue?: string | string[]");
    expect(source).toContain("collapsible = true");
    expect(source).toContain("const rootDefaultValue");
    expect(source).toContain("data-default-value={rootDefaultValue}");
    expect(source).toContain("createAccordion(root)");
    expect(source).not.toContain("data-default-value-json");
    expect(source).not.toContain("parseDefaultValue");
    expect(source).not.toContain("parseBooleanDataAttribute");
    expect(source).not.toContain("data-enhanced");
    expect(source).not.toContain('data-defaultValue={defaultValue}');
  });

  test("registry source content uses shadcn-style height animation hooks", () => {
    const contentSource = fs.readFileSync(accordionContentFile, "utf8");
    const itemSource = fs.readFileSync(accordionItemFile, "utf8");
    const triggerSource = fs.readFileSync(accordionTriggerFile, "utf8");

    expect(contentSource).toContain('class="cn-accordion-content overflow-hidden"');
    expect(contentSource).toContain("hidden");
    expect(contentSource).toContain("h-(--accordion-panel-height)");
    expect(contentSource).toContain("data-ending-style:h-0");
    expect(contentSource).toContain("data-starting-style:h-0");
    expect(contentSource).not.toContain("grid-rows-[0fr]");
    expect(contentSource).not.toContain("--radix-accordion-content-height");
    expect(contentSource).not.toContain("data-open:animate-accordion-down");

    expect(itemSource).not.toContain("open?: boolean");
    expect(itemSource).toContain('data-slot="accordion-item"');

    expect(triggerSource).toContain("group-aria-expanded/accordion-trigger:hidden");
    expect(triggerSource).toContain("group-aria-expanded/accordion-trigger:inline");
    expect(triggerSource).toContain("aria-disabled:pointer-events-none");
    expect(triggerSource).not.toContain("group-open/accordion");
    expect(triggerSource).not.toContain("rounded-md py-4 text-left text-sm font-medium hover:underline");
  });

  test("ui source keeps the Juno-styled classes inline", () => {
    const contentSource = fs.readFileSync(uiAccordionContentFile, "utf8");
    const itemSource = fs.readFileSync(uiAccordionItemFile, "utf8");
    const triggerSource = fs.readFileSync(uiAccordionTriggerFile, "utf8");

    expect(itemSource).toContain('class={cn("border-b", className)}');

    expect(triggerSource).toContain("rounded-md py-4 text-left text-sm font-medium hover:underline");
    expect(triggerSource).toContain("**:data-[slot=accordion-trigger-icon]:ml-auto");
    expect(triggerSource).toContain("aria-disabled:pointer-events-none");

    expect(contentSource).toContain("data-open:animate-accordion-down");
    expect(contentSource).toContain("data-closed:animate-accordion-up");
    expect(contentSource).toContain("text-sm overflow-hidden");
    expect(contentSource).toContain("h-(--accordion-panel-height)");
    expect(contentSource).toContain("pt-0 pb-4");
    expect(contentSource).not.toContain("--radix-accordion-content-height");
  });

  test("the animated panel carries no margin, vertical padding or border", () => {
    // Shipped styles keep the panel box-neutral, so they also open without a
    // jump under keyframes that animate only the height.
    const panelClasses = (source: string) =>
      source.match(
        /data-slot="accordion-content"\s+hidden\s+class="([^"]*)"/,
      )?.[1] ?? "";

    for (const style of ["juno", "luma", "lyra", "maia", "mira", "nova", "vega"]) {
      const classes = panelClasses(
        getRegistryContent(
          path.resolve(
            repoRoot,
            `apps/web/public/r/styles/bejamas-${style}/accordion.json`,
          ),
          "ui/accordion/AccordionContent.astro",
        ),
      );

      expect(classes).toContain("overflow-hidden");
      expect(classes.split(/\s+/).filter(changesPanelHeight)).toEqual([]);
    }
  });

  test("the panel guard tells height-changing utilities from neutral ones", () => {
    const heightChanging = [
      "-mt-[7px]",
      "mt-2",
      "my-[7px]!",
      "!-mt-[7px]",
      "data-open:pb-4",
      "[&:hover]:pt-2",
      "mbs-2",
      "-mbe-2",
      "pbs-2",
      "pbe-2",
      "border",
      "border-2",
      "border-y",
      "border-t",
      "border-b-2",
      "border-bs",
      "[margin-top:-7px]",
      "data-open:[margin-top:-7px]",
      "[padding-block:4px]",
      "[border-top:1px_solid]",
      "[border-width:1px]",
    ];
    const neutral = [
      "px-4",
      "mx-auto",
      "ms-2",
      "pe-2",
      "mt-0",
      "pt-0",
      "border-0",
      "border-x",
      "border-l",
      "border-r-2",
      "border-primary",
      "border-t-primary",
      "border-dashed",
      "[margin-left:4px]",
      "[padding-inline:4px]",
      "[border-color:red]",
      "text-xs/relaxed",
      "overflow-hidden",
      "data-open:animate-accordion-down",
    ];

    expect(heightChanging.filter((token) => !changesPanelHeight(token))).toEqual([]);
    expect(neutral.filter(changesPanelHeight)).toEqual([]);
  });

  test("unframed accordions keep a bottom border on the final item", () => {
    const compiledCss = fs.readFileSync(
      path.resolve(
        repoRoot,
        "packages/create-config/src/generated/compiled-style-css.js",
      ),
      "utf8",
    );

    for (const style of ["juno", "lyra", "nova", "vega"]) {
      const source = getRegistryContent(
        path.resolve(
          repoRoot,
          `apps/web/public/r/styles/bejamas-${style}/accordion.json`,
        ),
        "ui/accordion/AccordionItem.astro",
      );

      expect(source).toContain('class={cn("border-b", className)}');
      expect(source).not.toContain("not-last:border-b");
      expect(compiledCss).toContain(`.style-${style} .cn-accordion-item {`);
      expect(compiledCss).not.toContain(
        `.style-${style} .cn-accordion-item:not(:last-child)`,
      );
    }

    for (const style of ["luma", "maia", "mira"]) {
      const source = getRegistryContent(
        path.resolve(
          repoRoot,
          `apps/web/public/r/styles/bejamas-${style}/accordion.json`,
        ),
        "ui/accordion/AccordionItem.astro",
      );

      expect(source).toContain("not-last:border-b");
    }

    expect(
      getRegistryContent(registryFile, "ui/accordion/AccordionItem.astro"),
    ).toContain('class={cn("border-b", className)}');
  });

  test("published registry payloads stay aligned with the accordion contract", () => {
    const registryAccordion = getRegistryContent(
      registryFile,
      "ui/accordion/Accordion.astro",
    );
    const registryContent = getRegistryContent(
      registryFile,
      "ui/accordion/AccordionContent.astro",
    );
    const registryItem = getRegistryContent(
      registryFile,
      "ui/accordion/AccordionItem.astro",
    );
    const registryTrigger = getRegistryContent(
      registryFile,
      "ui/accordion/AccordionTrigger.astro",
    );
    const styleAccordion = getRegistryContent(
      styleRegistryFile,
      "ui/accordion/Accordion.astro",
    );
    const styleContent = getRegistryContent(
      styleRegistryFile,
      "ui/accordion/AccordionContent.astro",
    );

    expect(registryAccordion).toContain("defaultValue?: string | string[]");
    expect(registryAccordion).toContain("const rootDefaultValue");
    expect(registryAccordion).toContain("data-default-value={rootDefaultValue}");
    expect(registryAccordion).toContain("createAccordion(root)");
    expect(registryAccordion).not.toContain("data-default-value-json");
    expect(registryAccordion).not.toContain("data-enhanced");
    expect(registryAccordion).not.toContain("AccordionItem open");

    expect(registryContent).toContain("data-open:animate-accordion-down");
    expect(registryContent).toContain("hidden");
    expect(registryContent).toContain("h-(--accordion-panel-height)");
    expect(registryContent).toContain("pt-0 pb-4");
    expect(registryContent).not.toContain("grid-rows-[0fr]");
    expect(registryContent).not.toContain("--radix-accordion-content-height");

    expect(registryItem).not.toContain("open?: boolean");
    expect(registryTrigger).toContain("rounded-md py-4 text-left text-sm font-medium hover:underline");

    expect(styleAccordion).toContain("const rootDefaultValue");
    expect(styleAccordion).toContain("data-default-value={rootDefaultValue}");
    expect(styleAccordion).toContain("createAccordion(root)");
    expect(styleAccordion).not.toContain("data-default-value-json");
    expect(styleAccordion).not.toContain("data-enhanced");
    expect(styleContent).toContain("data-open:animate-accordion-down");
    expect(styleContent).toContain("hidden");
    expect(styleContent).toContain("h-(--accordion-panel-height)");
    expect(styleContent).toContain("data-ending-style:h-0");
    expect(styleContent).toContain("data-starting-style:h-0");
    expect(styleContent).not.toContain("grid-rows-[0fr]");
    expect(styleContent).not.toContain("--radix-accordion-content-height");
  });
});
