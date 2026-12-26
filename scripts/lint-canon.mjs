import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ESLint } from "eslint";
import { workspace } from "./packages.mjs";

// Canon is a private package, so its rules come from a checkout of the owner: ASSAY_CANON=~/canon pnpm lint:canon

const checkout = process.env.ASSAY_CANON;

if (checkout === undefined) {
  console.error(
    "Set ASSAY_CANON to a built checkout of priemskiyyy/canon, for example ASSAY_CANON=~/canon pnpm lint:canon",
  );
  process.exit(1);
}

const entry = path.join(checkout, "packages/eslint-config/dist/configs.js");

if (!existsSync(entry)) {
  console.error(`${entry} does not exist. Build Canon first: pnpm build`);
  process.exit(1);
}

const { base, formatting, library, node, typeChecked, typescript } =
  await import(pathToFileURL(entry).href);

const sources = ["packages/**/src/**/*.{ts,tsx}"];

const FIXABLE = ["import-x/order", "@typescript-eslint/array-type"];

const eslint = new ESLint({
  cwd: workspace,
  // Only what cannot change a meaning. The other fixes rewrite types that users extend.
  fix:
    process.argv.includes("--fix") &&
    (({ ruleId }) => FIXABLE.includes(ruleId)),
  overrideConfigFile: true,
  overrideConfig: [
    {
      ignores: [
        "**/dist/**",
        "**/node_modules/**",
        "**/coverage/**",
        ".artifacts/**",
        // Wrong on purpose.
        "**/*.contracts.{ts,tsx}",
        "scripts/snippets/**",
        // What Uniwind generates.
        "examples/expo/src/uniwind-types.d.ts",
      ],
    },
    ...base,
    ...typescript(),
    ...typeChecked({ tsconfigRootDir: workspace, files: sources }),
    ...library({
      files: sources,
      entryPoints: [
        "packages/*/src/index.ts",
        "packages/adapters/*/src/index.ts",
        "packages/core/src/{adapter,mock,testing}.ts",
      ],
    }),
    ...node({ files: ["{scripts,evals}/**/*.mjs", "*.config.js"] }),
    formatting,
    {
      // They print what they found.
      files: ["{scripts,evals}/**/*.mjs"],
      rules: { "no-console": "off" },
    },
    {
      rules: {
        // Frame checks what its types promise: an adapter in JavaScript can answer anything. And a union ends in assertUnreachable, where the last member is known already.
        "@typescript-eslint/no-unnecessary-condition": "off",
        // `unknown` is not allowed here, so what was thrown is a type parameter, also where it is used once.
        "@typescript-eslint/no-unnecessary-type-parameters": "off",
        "@typescript-eslint/use-unknown-in-catch-callback-variable": "off",
        // Public functions say what they return, or the packed types follow the code.
        "canon/no-unnecessary-type-annotations": "off",
        // A method signature is how an adapter for one definition fits where any is accepted.
        "@typescript-eslint/method-signature-style": "off",
        // The names were there before Canon, and `forced` or `settled` read well without a prefix.
        "@typescript-eslint/naming-convention": "off",
        // What a provider threw is handed on as it was, whatever it is.
        "@typescript-eslint/only-throw-error": "off",
        "@typescript-eslint/prefer-promise-reject-errors": "off",
        // A type alias of a record cannot name itself.
        "@typescript-eslint/consistent-indexed-object-style": "off",
        // JSON.parse, a property descriptor and a prototype answer any, and each is given its type where it is read.
        "@typescript-eslint/no-unsafe-assignment": "off",
        "@typescript-eslint/no-unsafe-return": "off",
      },
    },
    {
      // They read files of this repository, which nobody else writes.
      files: ["scripts/**/*.mjs"],
      rules: {
        "regexp/no-super-linear-backtracking": "off",
        "regexp/no-unused-capturing-group": "off",
        "regexp/prefer-quantifier": "off",
        "regexp/use-ignore-case": "off",
      },
    },
    {
      // The pattern as the docs say it: letters and digits, and it starts with a letter.
      files: ["packages/core/src/utils/constants/widgetName.ts"],
      rules: { "regexp/use-ignore-case": "off" },
    },
    {
      // None of these promises rejects: each settles its request instead. `void` is not allowed here.
      files: ["packages/core/src/utils/internal/widgets/*.ts"],
      rules: { "@typescript-eslint/no-floating-promises": "off" },
    },
    {
      // `force` is an option of the caller and keeps its name, and a method of a session is called with its session.
      files: ["packages/core/src/utils/internal/widgets/WidgetRuntime.ts"],
      rules: {
        "canon/no-boolean-parameters": "off",
        "@typescript-eslint/unbound-method": "off",
      },
    },
    {
      // Each list is its owner's own, and Hermes has no toSorted.
      files: [
        "packages/core/src/mock/createMockAdapter.ts",
        "packages/core/src/utils/internal/lanes/Lane.ts",
        "packages/core/src/utils/internal/transport/SnapshotWalker.ts",
      ],
      rules: { "canon/no-array-mutation": "off" },
    },
    {
      // The call stands inside of a try, which catches what is thrown at once. And a clock that throws must not wedge whoever is observed.
      files: [
        "packages/core/src/utils/common/isolate.ts",
        "packages/core/src/utils/internal/diagnostics/Diagnostics.ts",
      ],
      rules: {
        "canon/no-promise-resolve-call": "off",
        "canon/no-swallowed-errors": "off",
      },
    },
    {
      // Whatever a provider threw becomes a text there.
      files: ["packages/adapters/expo/src/utils/toError.ts"],
      rules: { "@typescript-eslint/restrict-template-expressions": "off" },
    },
    {
      // Declaration merging needs an interface.
      files: ["packages/react/src/types/Register{,.fixture}.ts"],
      rules: {
        "canon/no-interfaces": "off",
        "@typescript-eslint/no-empty-object-type": "off",
      },
    },
    {
      // A phone without haptics or notifications is no error of the application.
      files: ["examples/expo/src/utils/{haptic,notifyOutcome}.ts"],
      rules: { "canon/no-swallowed-errors": "off" },
    },
    {
      // Metro reads it as CommonJS.
      files: ["examples/expo/metro.config.js"],
      languageOptions: {
        globals: {
          __dirname: "readonly",
          module: "writable",
          require: "readonly",
        },
      },
    },
    {
      // Every check answers a promise, also the one that asks nothing.
      files: ["packages/core/src/testing/testWidgetAdapter.ts"],
      rules: { "@typescript-eslint/require-await": "off" },
    },
    {
      files: ["**/*.test.{ts,tsx}", "**/*.fixture.{ts,tsx}"],
      rules: {
        // A request that is only started is the test, and its outcome is read later or never.
        "@typescript-eslint/no-floating-promises": "off",
        "@typescript-eslint/no-misused-promises": "off",
        "@typescript-eslint/unbound-method": "off",
        // An untyped value comes from JSON.parse, because casts are not allowed.
        "@typescript-eslint/no-unsafe-argument": "off",
        // What answers later is played by what answers at once.
        "@typescript-eslint/require-await": "off",
        "@typescript-eslint/await-thenable": "off",
        "canon/no-promise-resolve-call": "off",
        // They sort and empty lists of their own.
        "canon/no-array-mutation": "off",
        "@typescript-eslint/require-array-sort-compare": "off",
        "canon/no-short-circuit-evaluation": "off",
        // A promise names the few statuses it is about.
        "canon/no-partial-union-checks": "off",
        // A fake has the switches that its test needs.
        "canon/no-boolean-parameters": "off",
        // A constructor that throws, and an error with a getter, are the odd input.
        "no-new": "off",
        "@typescript-eslint/class-literal-property-style": "off",
      },
    },
  ],
});

const results = await eslint.lintFiles(["."]);

await ESLint.outputFixes(results);

const { format } = await eslint.loadFormatter("stylish");
const output = await format(results);

if (output !== "") {
  console.log(output);
}

if (
  results.some(
    ({ errorCount, warningCount }) => errorCount > 0 || warningCount > 0,
  )
) {
  process.exit(1);
}

console.log(`${results.length} files follow Canon.`);
