import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

// Compiles every `ts` and `tsx` fence in the documentation and the skills
// against the built packages, so an example cannot drift from the API it shows.
// Intent's validator cannot do this for the skills: it compiles each package's
// `src` without the `src/*` paths, so every Frame export it sees is `any`.
//
// The fence properties are Intent's: `no-check` skips a fence, and
// `expect-error` or `expect-error=TS2339` requires it to fail with those codes.
// A fence that Intent rejects only because the library is `any` to it keeps
// `no-check` and is marked `<!-- snippet: check -->` on the line before, so it
// is checked here.
//
// The documentation compiles as one program, and each skill as another, as the
// application it describes. A fence that opens with `// <path>.ts` is that file
// for the other fences of its page or skill, which import it by that path.
// `scripts/snippets/` holds the application modules a skill imports without
// showing them, and the names a documentation excerpt takes from the code
// around it.

const workspace = fileURLToPath(new URL("..", import.meta.url));
const output = path.join(workspace, ".artifacts", "snippets");
const declarations = path.join(workspace, "scripts", "snippets");
const CHECK = "<!-- snippet: check -->";
const MODULE_HEADER = /^\/\/ ([\w/.-]+\.tsx?)\b/;
const EXPECT_ERROR = /^expect-error(?:="?(TS\d+(?:,TS\d+)*)"?)?$/;
const SKIPPED = ["node_modules", "dist", ".artifacts", "coverage"];

// Every published entry, read from each package's own `exports`, so a new
// package is checked without being listed here.
const entryName = (packageName, subpath) => {
  if (subpath === ".") {
    return packageName;
  }

  return `${packageName}/${subpath.slice("./".length)}`;
};

const entries = Object.fromEntries(
  ["packages", "packages/adapters"].flatMap((group) =>
    readdirSync(path.join(workspace, group))
      .filter((directory) =>
        existsSync(path.join(workspace, group, directory, "package.json")),
      )
      .flatMap((directory) => {
        const manifest = JSON.parse(
          readFileSync(
            path.join(workspace, group, directory, "package.json"),
            "utf8",
          ),
        );

        return Object.entries(manifest.exports).map(([subpath, target]) => [
          entryName(manifest.name, subpath),
          [path.join(workspace, group, directory, target.types)],
        ]);
      }),
  ),
);

const listMarkdown = (directory) =>
  readdirSync(path.join(workspace, directory), { withFileTypes: true }).flatMap(
    (entry) => {
      const relative = path.join(directory, entry.name);

      if (entry.isDirectory()) {
        return SKIPPED.includes(entry.name) ? [] : listMarkdown(relative);
      }

      return entry.name.endsWith(".md") ? [relative] : [];
    },
  );

const readSnippets = (file) => {
  const lines = readFileSync(path.join(workspace, file), "utf8").split("\n");
  const snippets = [];
  let open = null;

  for (const [index, line] of lines.entries()) {
    if (open === null) {
      const fence = line.match(/^```(tsx?)(?:\s+(.*))?$/);

      if (fence === null) {
        continue;
      }

      const properties = (fence[2] ?? "").split(/\s+/);

      const before = lines
        .slice(0, index)
        .findLast((text) => text.trim() !== "")
        ?.trim();

      const expectError = properties
        .map((property) => property.match(EXPECT_ERROR))
        .find((match) => match !== null);

      open = {
        file,
        line: index + 1,
        extension: fence[1],
        skipped: properties.includes("no-check") && before !== CHECK,
        expectedErrors:
          expectError === undefined ? null : (expectError[1]?.split(",") ?? []),
        body: [],
      };
      continue;
    }

    if (line.startsWith("```")) {
      snippets.push(open);
      open = null;
      continue;
    }

    open.body.push(line);
  }

  return snippets;
};

const markdown = listMarkdown("packages");

const documentation = [
  "README.md",
  ...listMarkdown("docs"),
  ...markdown.filter((file) => path.basename(file) === "README.md"),
];

// `packages/react/skills/react-widgets/references/x.md` belongs to the skill in
// `packages/react/skills/react-widgets`.
const skills = Object.groupBy(
  markdown.filter((file) => file.includes(`${path.sep}skills${path.sep}`)),
  (file) => file.match(/^.+?[\\/]skills[\\/][^\\/]+/)[0],
);

const options = {
  target: ts.ScriptTarget.ES2022,
  lib: ["lib.es2023.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  jsx: ts.JsxEmit.ReactJSX,
  strict: true,
  noUncheckedIndexedAccess: true,
  exactOptionalPropertyTypes: true,
  verbatimModuleSyntax: true,
  skipLibCheck: true,
  noEmit: true,
  types: [],
};

// The programs share the library and package declarations, so each is parsed
// once.
const host = ts.createCompilerHost(options);
const parsed = new Map();
const getSourceFile = host.getSourceFile.bind(host);

host.getSourceFile = (fileName, ...rest) => {
  if (fileName.startsWith(output)) {
    return getSourceFile(fileName, ...rest);
  }

  if (!parsed.has(fileName)) {
    parsed.set(fileName, getSourceFile(fileName, ...rest));
  }

  return parsed.get(fileName);
};

const failures = [];
let checked = 0;
let skipped = 0;

const slug = (file) => file.replace(/[^a-zA-Z0-9]+/g, "_");

// Writes the fences of one page or skill into `directory`, a module fence at
// its own path. The first fence for a path, whatever its extension, is that
// module; a later one is an ordinary fence.
const writeSnippets = (directory, files) => {
  const modules = new Set();

  return files.flatMap(readSnippets).flatMap((snippet) => {
    if (snippet.skipped) {
      skipped += 1;

      return [];
    }

    const module = snippet.body[0]?.match(MODULE_HEADER)?.[1];
    const key = module?.replace(/\.tsx?$/, "");
    const isModule = key !== undefined && !modules.has(key);

    if (isModule) {
      modules.add(key);
    }

    const target = path.join(
      directory,
      isModule
        ? module
        : `${slug(snippet.file)}__L${snippet.line}.${snippet.extension}`,
    );

    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(
      target,
      `// ${snippet.file}:${snippet.line}\n${snippet.body.join("\n")}\nexport {};\n`,
    );

    return [{ ...snippet, path: target }];
  });
};

const locate = (snippets, diagnostic) => {
  const snippet = snippets.find(
    (candidate) => candidate.path === diagnostic.file?.fileName,
  );

  if (snippet === undefined) {
    return path.relative(workspace, diagnostic.file?.fileName ?? "tsc");
  }

  const { line } = diagnostic.file.getLineAndCharacterOfPosition(
    diagnostic.start ?? 0,
  );

  // Line 0 of the written file is the `// file:line` header.
  return `${snippet.file}:${snippet.line + line}`;
};

const verify = ({ snippets, rootNames, paths }) => {
  const program = ts.createProgram({
    rootNames: [...snippets.map((snippet) => snippet.path), ...rootNames],
    options: { ...options, paths },
    host,
  });

  const diagnostics = ts.getPreEmitDiagnostics(program);

  checked += snippets.length;

  for (const diagnostic of diagnostics) {
    const snippet = snippets.find(
      (candidate) => candidate.path === diagnostic.file?.fileName,
    );

    if (snippet === undefined || snippet.expectedErrors === null) {
      failures.push(
        `${locate(snippets, diagnostic)}: TS${diagnostic.code} ${ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")}`,
      );
    }
  }

  for (const snippet of snippets) {
    if (snippet.expectedErrors === null) {
      continue;
    }

    const reported = new Set(
      diagnostics
        .filter((diagnostic) => diagnostic.file?.fileName === snippet.path)
        .map((diagnostic) => `TS${diagnostic.code}`),
    );

    const isExpected =
      reported.size > 0 &&
      snippet.expectedErrors.every((code) => reported.has(code));

    if (!isExpected) {
      failures.push(
        `${snippet.file}:${snippet.line}: expected ${snippet.expectedErrors.join(", ") || "an error"}, but got ${[...reported].join(", ") || "none"}`,
      );
    }
  }
};

rmSync(output, { recursive: true, force: true });

// Each page is a directory of its own, so its `./frame` is its own module.
verify({
  snippets: documentation.flatMap((file) =>
    writeSnippets(path.join(output, "docs", slug(file)), [file]),
  ),
  rootNames: [path.join(declarations, "ambient.d.ts")],
  paths: { ...entries, "src/*": [path.join(declarations, "src", "*")] },
});

for (const [skill, files] of Object.entries(skills)) {
  const directory = path.join(output, "skills", path.basename(skill));

  verify({
    snippets: writeSnippets(directory, files),
    rootNames: [],
    paths: {
      ...entries,
      "src/*": [
        path.join(directory, "src", "*"),
        path.join(declarations, "src", "*"),
      ],
    },
  });
}

const fileCount = documentation.length + Object.values(skills).flat().length;

if (failures.length > 0) {
  process.stderr.write(`${failures.join("\n")}\n`);
  process.stderr.write(
    `\nSome of the ${checked} snippets do not compile as marked.\n`,
  );
  process.exit(1);
}

process.stdout.write(
  `${checked} snippets compile as marked across ${fileCount} files. ${skipped} no-check fences skipped.\n`,
);
