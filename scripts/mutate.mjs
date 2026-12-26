import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { clearTimeout, setTimeout } from "node:timers";
import { mutants } from "./mutants.mjs";
import { workspace } from "./packages.mjs";

// `pnpm test:mutation expo` runs only the mistakes that say so, or that are in a file with that name.
const [, , wanted = ""] = process.argv;

// How long all tests of a package may take before any mistake is planted, also on a slow machine.
const BASELINE_PATIENCE = 300_000;

// Tests that hang on a mistake have noticed it. On a slow machine a run is slow without hanging, so the first run of its package says what is too long.
const getPatience = (took) => Math.max(60_000, took * 3);

for (const { file, find, describes } of mutants) {
  const places =
    readFileSync(path.join(workspace, file), "utf8").split(find).length - 1;

  if (places !== 1) {
    console.error(
      `"${describes}" fits ${places} places in ${file}. It has to fit one:\n${find}`,
    );
    process.exit(1);
  }
}

// Vitest writes its report into one file for all runs unless it is told otherwise.
const reports = mkdtempSync(path.join(tmpdir(), "frame-mutants-"));

const running = new Set();

// Each run is a process group of its own, so one that hangs would outlive this script.
process.on("exit", () => {
  for (const pid of running) {
    process.kill(-pid, "SIGKILL");
  }

  rmSync(reports, { recursive: true, force: true });
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(1));
}

const readFailures = (report) => {
  try {
    return JSON.parse(readFileSync(report, "utf8")).testResults.flatMap(
      ({ assertionResults }) =>
        assertionResults
          .filter(({ status }) => status === "failed")
          .map(({ fullName, failureMessages }) => ({
            fullName,
            ranOutOfTime: failureMessages.every((message) =>
              message.includes("timed out in"),
            ),
          })),
    );
  } catch {
    return null;
  }
};

// A mistake runs the tests of the package it is in.
const getProject = (file) => {
  const [, group, adapter] = file.split("/");

  return group === "adapters" ? adapter : group;
};

const run = (project, number, patience, more = []) =>
  new Promise((resolve) => {
    const report = path.join(reports, `${project}-${number}.json`);

    const child = spawn(
      "node_modules/.bin/vitest",
      [
        "run",
        "--config",
        "scripts/mutate.config.mjs",
        "--project",
        project,
        "--reporter",
        "json",
        "--outputFile",
        report,
        // One red test has noticed it.
        "--bail",
        "1",
        // The laws play thousands of stories, and stop at the first promise that breaks. A mistake needs a test of its own.
        "--exclude",
        "**/laws/**",
        "--maxWorkers",
        "1",
        ...more,
      ],
      {
        cwd: workspace,
        env: { ...process.env, FRAME_MUTANT: number },
        stdio: "ignore",
        detached: true,
      },
    );

    running.add(child.pid);

    const started = performance.now();
    let hangs = false;

    const timer = setTimeout(() => {
      hangs = true;
      process.kill(-child.pid, "SIGKILL");
    }, patience);

    child.on("close", (code) => {
      clearTimeout(timer);
      running.delete(child.pid);
      resolve({
        code,
        hangs,
        took: performance.now() - started,
        failed: readFailures(report),
      });
    });
  });

const waiting = [...mutants.entries()].filter(([, { file, describes }]) =>
  `${file}: ${describes}`.includes(wanted),
);

const count = waiting.length;

const projects = [...new Set(waiting.map(([, { file }]) => getProject(file)))];

// All at once they starve each other, and a test with a short limit turns red without any mistake.
const runAll = async (items, task) => {
  const queue = [...items.entries()];
  const answers = [];

  const drain = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [index, item] = next;

      answers[index] = await task(item);
    }
  };

  await Promise.all(Array.from({ length: availableParallelism() }, drain));

  return answers;
};

const baselines = await runAll(projects, (project) =>
  run(project, undefined, BASELINE_PATIENCE),
);

const describeProblem = ({ code, hangs, failed }) => {
  if (hangs) {
    return `too slow, not done after ${BASELINE_PATIENCE / 1000} seconds`;
  }

  if (failed === null) {
    return `no report, Vitest ended with ${code}`;
  }

  if (failed.length > 0) {
    return `red: ${failed.map(({ fullName }) => fullName).join(", ")}`;
  }

  return code === 0 ? null : `Vitest ended with ${code}, and no test is red`;
};

const problems = projects.flatMap((project, index) => {
  const problem = describeProblem(baselines[index]);

  return problem === null ? [] : [`${project}: ${problem}`];
});

if (problems.length > 0) {
  console.error(
    `Before any mistake is planted:\n  ${problems.join("\n  ")}\nA mutation run against them proves nothing. Without \`pnpm build\` the bindings are always red.`,
  );
  process.exit(1);
}

const patiences = new Map(
  projects.map((project, index) => [
    project,
    getPatience(baselines[index].took),
  ]),
);

console.log(`Baseline green. Planting ${count} mistakes.\n`);

const survivors = [];
const outOfTime = [];

const plant = async ([number, { file }], more) => {
  const project = getProject(file);

  return await run(project, `${number}`, patiences.get(project), more);
};

await runAll(waiting, async (planted) => {
  const [, { describes }] = planted;
  const { hangs, failed } = await plant(planted);

  if (hangs || failed?.some(({ ranOutOfTime }) => ranOutOfTime)) {
    outOfTime.push(planted);

    return;
  }

  // A run also fails when the mistake does not compile, and then no test has noticed it.
  if (failed !== null && failed.length > 0) {
    console.log(`caught   ${describes}`);

    return;
  }

  survivors.push(describes);
  console.log(`SURVIVED ${describes}`);
});

// A slow machine runs out of time without any mistake. So these run again, after all the others and with six times the limit of a test: what waits for ever still does. Waiting takes no core, so they wait side by side.
await runAll(outOfTime, async (planted) => {
  const [, { describes }] = planted;
  const { hangs, failed } = await plant(planted, ["--testTimeout", "30000"]);

  if (hangs || (failed !== null && failed.length > 0)) {
    console.log(`caught   ${describes} (after it ran out of time once)`);

    return;
  }

  survivors.push(describes);
  console.log(`SURVIVED ${describes} (it was only slow)`);
});

console.log(`\n${count - survivors.length} of ${count} mutants caught.`);

if (survivors.length > 0) {
  console.error(
    `\nSurvivors, each a missing test or dead code:\n  ${survivors.join("\n  ")}`,
  );
  process.exit(1);
}
