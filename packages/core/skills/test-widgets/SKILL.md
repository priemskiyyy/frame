---
name: test-widgets
description: "Use when unit testing code that publishes to Frame widgets with @priemskiyyy/frame: replacing the provider with the mock adapter instead of mocking a widget SDK, asserting exactly what reached the provider, scripting failing, unknown, skipped or stalled provider calls, testing superseded requests, timeouts and blocked writes without real timers, testing a platform with no widget host, and running the packages under Jest or Vitest. Not for proving a new adapter (write-adapter) or React rendering details (react-widgets)."
metadata:
  purpose: "Teach tests to swap the provider for Frame's mock adapter and drive time and provider answers deterministically, so they assert exactly what Frame handed the provider and every outcome path, without sleeping or mocking a native SDK."
  type: core
  library: "@priemskiyyy/frame"
  library_version: "0.1.1"
sources:
  - src/mock/createMockAdapter.ts
  - src/mock/createTestClock.ts
  - src/mock/settle.ts
  - src/mock/types/MockPlan.ts
  - src/mock/types/MockWidgetControl.ts
  - priemskiyyy/frame:docs/testing.md
requires:
  - frame-runtime
---

# Test code that publishes widgets

Read frame-runtime first for the outcomes these tests assert.

## Rules

- Build the mock adapter and the Frame inside each test (see Setup).
- Replace the provider with `createMockAdapter`; never mock a widget SDK (see Mocking the native SDK instead of the adapter).
- Assert the operations and data in `control.calls()` and `control.stored()` (see Asserting that something was called, not what).
- Pass the Frame to the code under test as a parameter (see Test the code that takes a Frame).
- Stop a call with a `hold` plan, and `await settle()` before reading `held()` or publishing again (see Interleave requests with hold and settle).
- Drive time with `createTestClock`: `settle` first, then `advance`, and never a real timer (see Sleeping instead of holding).

`@priemskiyyy/frame/mock` replaces the provider, not Frame: validation, ordering, deduplication and contexts run for real, and the mock records exactly what Frame handed it. Nothing here touches a device.

## Setup

```ts
// src/widgets/streak.ts
import { widget } from "@priemskiyyy/frame";
import { z } from "zod";

export const streak = widget({
  name: "StreakWidget",
  schema: z.object({
    habit: z.string().min(1),
    days: z.number().int().nonnegative(),
  }),
  fallback: { habit: "Run", days: 0 },
});
```

```ts
// src/streak.test.ts
import { Frame } from "@priemskiyyy/frame";
import { createMockAdapter } from "@priemskiyyy/frame/mock";
import { expect, test } from "vitest";

import { streak } from "src/widgets/streak";

test("publishes the streak to the provider", async () => {
  const { adapter, control } = createMockAdapter(streak);
  const frame = new Frame({ widgets: { streak }, adapters: [adapter] });

  const outcome = await frame
    .widget("streak")
    .publish({ habit: "Run", days: 12 });

  expect(outcome).toMatchObject({ status: "submitted", evidence: "simulated" });
  expect(control.calls()).toEqual([
    { operation: "publish", data: { habit: "Run", days: 12 } },
  ]);
  expect(control.stored()).toEqual([
    { at: 0, data: { habit: "Run", days: 12 } },
  ]);
});
```

Create the mock and the Frame inside each test, so no test inherits another's submissions or sessions.

- The mock provides every operation and answers `simulated` evidence.
- A snapshot in `stored()` is stamped `0` unless you pass `createMockAdapter(streak, { clock })`. Timeline entries keep their own `at`.
- The `name` and `writeDomain` options tell two mocks apart.

| Control            | What it does                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------- |
| `script(...plans)` | Plans the next calls in order. An unplanned call succeeds.                                              |
| `held()`           | Calls waiting on a `hold` plan, oldest first, each with `release`, `fail`, `indeterminate` and `throw`. |
| `calls()`          | Every call received, with what Frame handed it.                                                         |
| `stored()`         | What the simulated provider holds after a succeeded publication or schedule.                            |
| `seed(entries)`    | Puts entries in place without a call, as another writer would.                                          |
| `sessions()`       | Sessions opened and not yet disposed.                                                                   |

Read [deadlines and blocked writes](references/deadlines.md) when you test a timeout or a blocked write domain. Read [Jest setup](references/jest.md) when the app's tests run on Jest: the packages are ESM only.

## Core Patterns

### Test the code that takes a Frame

Use this when application code publishes and you want to test its decisions.

```ts
// src/syncStreak.ts
import type { Frame } from "@priemskiyyy/frame";

import type { streak } from "src/widgets/streak";

export const syncStreak = async (
  frame: Frame<{ streak: typeof streak }>,
  days: number,
) => {
  const outcome = await frame.widget("streak").publish({ habit: "Run", days });
  const isSubmitted =
    outcome.status === "submitted" || outcome.status === "unchanged";

  return isSubmitted;
};
```

```ts
import { Frame } from "@priemskiyyy/frame";
import { createMockAdapter } from "@priemskiyyy/frame/mock";
import { expect, test } from "vitest";

import { syncStreak } from "src/syncStreak";
import { streak } from "src/widgets/streak";

test("an equal streak is not sent twice", async () => {
  const { adapter, control } = createMockAdapter(streak);
  const frame = new Frame({ widgets: { streak }, adapters: [adapter] });

  expect(await syncStreak(frame, 3)).toBe(true);
  expect(await syncStreak(frame, 3)).toBe(true);
  expect(control.calls()).toHaveLength(1);
});
```

Adapters are not part of a Frame's type, so the production Frame and a mock-backed Frame are the same type. The function under test needs no test seam beyond its parameter. It answers one yes or no question: `unchanged` counts as submitted, because the same content already reached the provider.

### Script how the provider answers

Use this when you test what your code does with each outcome.

```ts
import { Frame } from "@priemskiyyy/frame";
import { createMockAdapter } from "@priemskiyyy/frame/mock";
import { expect, test } from "vitest";

import { streak } from "src/widgets/streak";

test("each provider answer becomes its outcome", async () => {
  const { adapter, control } = createMockAdapter(streak);
  const widget = new Frame({ widgets: { streak }, adapters: [adapter] }).widget(
    "streak",
  );

  control.script(
    { outcome: "fail", error: new Error("refused") },
    { outcome: "throw", error: new Error("crashed"), stored: true },
    { outcome: "skip" },
  );

  expect((await widget.publish({ habit: "Run", days: 1 })).status).toBe(
    "failed",
  );
  expect(await widget.publish({ habit: "Run", days: 2 })).toMatchObject({
    status: "indeterminate",
    reason: "provider-error",
  });
  expect((await widget.publish({ habit: "Run", days: 3 })).status).toBe(
    "skipped",
  );
  expect(control.stored()).toEqual([
    { at: 0, data: { habit: "Run", days: 2 } },
  ]);
});
```

| Plan                       | Outcome         | Why                                                                          |
| -------------------------- | --------------- | ---------------------------------------------------------------------------- |
| `fail`                     | `failed`        | The call never reached the provider.                                         |
| `indeterminate` or `throw` | `indeterminate` | The call reached the provider. `stored: true` says the effect landed anyway. |
| `skip`                     | `skipped`       | The provider has no placed widget.                                           |

### Interleave requests with `hold` and `settle`

Use this when you test what happens to a request while an earlier call is still in flight.

```ts
import { Frame } from "@priemskiyyy/frame";
import { createMockAdapter, settle } from "@priemskiyyy/frame/mock";
import { expect, test } from "vitest";

import { streak } from "src/widgets/streak";

test("a request still waiting is superseded by a newer one", async () => {
  const { adapter, control } = createMockAdapter(streak);
  const widget = new Frame({ widgets: { streak }, adapters: [adapter] }).widget(
    "streak",
  );

  control.script({ outcome: "hold" });

  const first = widget.publish({ habit: "Run", days: 1 });

  await settle();

  const second = widget.publish({ habit: "Run", days: 2 });
  const third = widget.publish({ habit: "Run", days: 3 });

  control.held()[0]?.release();

  expect((await first).status).toBe("submitted");
  expect((await second).status).toBe("superseded");
  expect((await third).status).toBe("submitted");
  expect(control.calls()).toHaveLength(2);
});
```

- A call reaches the mock a few microtasks after `publish`, so `await settle()` before reading `held()` or publishing the next request.
- `settle` yields twenty microtask turns and waits for no timer.

### Test an unavailable runtime

Use this when you test the path for a platform with no widget host.

```ts
import { Frame } from "@priemskiyyy/frame";
import { createMockAdapter } from "@priemskiyyy/frame/mock";
import { expect, test } from "vitest";

import { streak } from "src/widgets/streak";

test("a runtime without a host says why and calls nothing", async () => {
  const { adapter, control } = createMockAdapter(streak, {
    unavailable: { reason: "No widget host.", remediation: "Run on a device." },
  });
  const frame = new Frame({ widgets: { streak }, adapters: [adapter] });

  expect(
    await frame.widget("streak").publish({ habit: "Run", days: 1 }),
  ).toMatchObject({
    status: "unavailable",
    reason: "No widget host.",
    remediation: "Run on a device.",
  });
  expect(control.calls()).toEqual([]);
});
```

A Frame with no adapters behaves the same and needs no mock.

## Common Mistakes

### HIGH: Mocking the native SDK instead of the adapter

Wrong:

```ts
import { createWidget } from "expo-widgets";
import { expect, test, vi } from "vitest";

import { frame } from "src/frame";

vi.mock("expo-widgets");

test("publishes the streak", async () => {
  await frame.widget("streak").publish({ habit: "Run", days: 12 });

  expect(createWidget).toHaveBeenCalled();
});
```

Correct:

```ts
import { Frame } from "@priemskiyyy/frame";
import { createMockAdapter } from "@priemskiyyy/frame/mock";
import { expect, test } from "vitest";

import { streak } from "src/widgets/streak";

test("publishes the streak", async () => {
  const { adapter, control } = createMockAdapter(streak);
  const frame = new Frame({ widgets: { streak }, adapters: [adapter] });

  await frame.widget("streak").publish({ habit: "Run", days: 12 });

  expect(control.calls()).toEqual([
    { operation: "publish", data: { habit: "Run", days: 12 } },
  ]);
});
```

`vi.mock("expo-widgets")` or a hand-rolled `updateSnapshot` spy tests the adapter's mapping with a fake nobody modelled, and asserts nothing about what Frame decided to send. Give the Frame `createMockAdapter(definition)` and assert `control.calls()`. Source: docs/testing.md#the-mock-adapter.

### HIGH: Sleeping instead of holding

Wrong:

```ts
import { Frame } from "@priemskiyyy/frame";
import { createMockAdapter } from "@priemskiyyy/frame/mock";
import { expect, test } from "vitest";

import { streak } from "src/widgets/streak";

test("times out", async () => {
  const { adapter, control } = createMockAdapter(streak);
  const frame = new Frame({
    widgets: { streak },
    adapters: [adapter],
    timeout: 50,
  });

  control.script({ outcome: "hold" });

  const stuck = frame.widget("streak").publish({ habit: "Run", days: 1 });

  await new Promise((resolve) => setTimeout(resolve, 100));

  expect((await stuck).status).toBe("indeterminate");
});
```

Correct:

```ts
import { Frame } from "@priemskiyyy/frame";
import {
  createMockAdapter,
  createTestClock,
  settle,
} from "@priemskiyyy/frame/mock";
import { expect, test } from "vitest";

import { streak } from "src/widgets/streak";

test("times out", async () => {
  const clock = createTestClock();
  const { adapter, control } = createMockAdapter(streak);
  const frame = new Frame({
    widgets: { streak },
    adapters: [adapter],
    clock,
    timeout: 50,
  });

  control.script({ outcome: "hold" });

  const stuck = frame.widget("streak").publish({ habit: "Run", days: 1 });

  await settle();
  clock.advance(50);

  expect((await stuck).status).toBe("indeterminate");
});
```

Real timers make the test slow and flaky, and a `hold` plan already stops the call exactly where you need it. Source: docs/testing.md#time.

### HIGH: Advancing the clock before the call started

Wrong:

```ts
import { Frame } from "@priemskiyyy/frame";
import { createMockAdapter, createTestClock } from "@priemskiyyy/frame/mock";
import { expect, test } from "vitest";

import { streak } from "src/widgets/streak";

test("times out", async () => {
  const clock = createTestClock();
  const { adapter, control } = createMockAdapter(streak);
  const frame = new Frame({
    widgets: { streak },
    adapters: [adapter],
    clock,
    timeout: 500,
  });

  control.script({ outcome: "hold" });

  const stuck = frame.widget("streak").publish({ habit: "Run", days: 1 });

  clock.advance(500);

  expect((await stuck).status).toBe("indeterminate");
});
```

Correct:

```ts
import { Frame } from "@priemskiyyy/frame";
import {
  createMockAdapter,
  createTestClock,
  settle,
} from "@priemskiyyy/frame/mock";
import { expect, test } from "vitest";

import { streak } from "src/widgets/streak";

test("times out", async () => {
  const clock = createTestClock();
  const { adapter, control } = createMockAdapter(streak);
  const frame = new Frame({
    widgets: { streak },
    adapters: [adapter],
    clock,
    timeout: 500,
  });

  control.script({ outcome: "hold" });

  const stuck = frame.widget("streak").publish({ habit: "Run", days: 1 });

  await settle();
  clock.advance(500);

  expect((await stuck).status).toBe("indeterminate");
});
```

The deadline timer of a provider call starts only when the call does, so advancing right after `publish(...)` does not reach it. On the first request it expires the adapter's opening instead, so the request ends `failed`. Source: docs/testing.md#time.

### HIGH: Asserting that something was called, not what

Wrong:

```ts
import { Frame } from "@priemskiyyy/frame";
import { createMockAdapter } from "@priemskiyyy/frame/mock";
import { expect, test } from "vitest";

import { streak } from "src/widgets/streak";

test("publishes the streak", async () => {
  const { adapter, control } = createMockAdapter(streak);
  const frame = new Frame({ widgets: { streak }, adapters: [adapter] });

  await frame.widget("streak").publish({ habit: "Run", days: 12 });

  expect(control.calls().length).toBeGreaterThan(0);
});
```

Correct:

```ts
import { Frame } from "@priemskiyyy/frame";
import { createMockAdapter } from "@priemskiyyy/frame/mock";
import { expect, test } from "vitest";

import { streak } from "src/widgets/streak";

test("publishes the streak", async () => {
  const { adapter, control } = createMockAdapter(streak);
  const frame = new Frame({ widgets: { streak }, adapters: [adapter] });

  await frame.widget("streak").publish({ habit: "Run", days: 12 });

  expect(control.calls()).toEqual([
    { operation: "publish", data: { habit: "Run", days: 12 } },
  ]);
  expect(control.stored()).toEqual([
    { at: 0, data: { habit: "Run", days: 12 } },
  ]);
});
```

A count, like `expect(spy).toHaveBeenCalled()`, passes for the wrong data, the wrong operation and a second duplicate call. Assert `control.calls()` with operations and data, and `control.stored()` for what the provider holds. Source: CONTRIBUTING.md#testing.

### MEDIUM: One Frame shared by several tests

A Frame remembers what it submitted, so a second test publishing equal content gets `unchanged` and no call. Create the mock and the Frame per test; both are cheap and open nothing until a request. Source: docs/mental-model.md#order-coalescing-and-duplicates.

### MEDIUM: Treating `simulated` evidence as device evidence

The mock answers `evidence: "simulated"` so a test can never be mistaken for a device run. A passing suite says nothing about refresh budgets, placement or what the host draws; record device runs separately. Source: docs/testing.md#device-tests.

## Completion

- A search of the tests for `vi.mock(`, `jest.mock(` and SDK imports such as `expo-widgets` finds nothing. Replace each with a Frame over `createMockAdapter`, or a Frame with no adapter.
- A search of the tests for `setTimeout` and `sleep` finds nothing. Replace each wait with a `hold` plan, `settle` and `createTestClock`.
- Every assertion names the operations and data in `control.calls()`, or the exact outcome status and reason. Replace a count or `toHaveBeenCalled` with that.
- A search for `new Frame(` outside a `test` body in a test file finds nothing. Move it into each test.
- The test run passes twice in a row and in any order. If a test passes alone and fails in the suite, it shares a Frame or a mock with another test.
