---
name: write-adapter
description: "Use when writing a Frame adapter for a widget provider Frame does not ship, or reviewing one: the WidgetAdapter, WidgetSession and SubmissionResult types from @priemskiyyy/frame/adapter, a cold factory over an injected SDK typed structurally, answering unavailable from open, naming a stable writeDomain, mapping each provider call to submitted, skipped, failed or indeterminate with honest evidence, leaving out operations the provider lacks, dispose, and proving it with testWidgetAdapter from @priemskiyyy/frame/testing and a fake modelled on a named SDK version. Not for using the shipped adapters (expo-widget-adapter, voltra-ios-adapter, android-widget-adapter)."
metadata:
  purpose: "Teach how to translate a widget provider onto Frame's small adapter contract and nothing more, so the adapter stays cold, never owns the SDK, never claims more than the provider proved, and passes the conformance suite."
  type: core
  library: "@priemskiyyy/frame"
  library_version: "0.1.0"
sources:
  - src/adapter.ts
  - src/types/WidgetAdapter.ts
  - src/types/WidgetSession.ts
  - src/types/WidgetOpening.ts
  - src/types/SubmissionResult.ts
  - src/types/SubmissionEvidence.ts
  - src/utils/internal/widgets/mapSubmissionResult.ts
  - src/testing/testWidgetAdapter.ts
  - src/testing/types/WidgetAdapterHarness.ts
  - priemskiyyy/frame:docs/writing-an-adapter.md
  - priemskiyyy/frame:docs/testing.md
requires:
  - frame-runtime
---

# Write an adapter

Read frame-runtime first for the outcomes Frame derives from what an adapter answers. An adapter draws one widget definition through one provider. It translates the provider onto Frame's contract and does nothing else: Frame owns validation, ordering, deduplication, timeouts, outcomes and contexts.

## Setup

```ts
// src/acme/AcmeWidgetsLike.ts
import type { JsonRecord } from "@priemskiyyy/frame/adapter";

export type AcmeWidgetsLike = {
  isSupported: () => boolean;
  setContent: (kind: string, content: JsonRecord) => Promise<void>;
  refresh: (kind: string) => Promise<void>;
};
```

```ts
// src/acme/acmeWidget.ts
import type {
  JsonRecord,
  WidgetAdapter,
  WidgetDefinition,
} from "@priemskiyyy/frame/adapter";

import type { AcmeWidgetsLike } from "src/acme/AcmeWidgetsLike";

export const acmeWidget = <TName extends string, TData extends JsonRecord>(
  definition: WidgetDefinition<TName, TData>,
  { sdk }: { sdk: AcmeWidgetsLike },
): WidgetAdapter<TData, TName> => ({
  name: "acme",
  definition,
  open: () => {
    if (!sdk.isSupported()) {
      return {
        status: "unavailable",
        reason: "Acme widgets are not supported on this platform.",
        remediation: "Run a development build on a device with Acme widgets.",
      };
    }

    return {
      status: "opened",
      session: {
        writeDomain: `acme:${definition.name}`,
        publish: async (data) => {
          await sdk.setContent(definition.name, data);

          return { status: "submitted", evidence: "sdk-promise-resolved" };
        },
        reload: async () => {
          await sdk.refresh(definition.name);

          return { status: "submitted", evidence: "sdk-promise-resolved" };
        },
      },
    };
  },
});
```

Import types only, from `@priemskiyyy/frame/adapter`, which has no runtime names; an adapter never imports the core's main entry or the provider at runtime. The application passes the SDK it already configured as `sdk`, typed structurally (`<Name>Like`) with only what the adapter calls.

| Session member                          | Contract                                                                                                                          |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `writeDomain`                           | One stable string per native widget kind. Frame runs the calls of one write domain one at a time, across every session naming it. |
| `publish(data)`                         | Required. Gets one frozen, validated value that replaces the widget's content. Answers a `SubmissionResult`, sync or async.       |
| `publishTimeline`, `reload`, `readback` | Optional. Leave one out and every handle answers `unavailable` for it.                                                            |
| `dispose`                               | Optional. Takes back what `open` set up; Frame calls it once and nothing after it.                                                |

## Core Patterns

### Answer only what the provider proved

| Answer                                           | When                                                                                                                                                   |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `{ status: "submitted", evidence }`              | The call returned: `sdk-call-returned` for a synchronous call or an SDK that does not await its effect, `sdk-promise-resolved` for a resolved promise. |
| `{ status: "skipped", reason: "no-placements" }` | The provider reported no placed widget.                                                                                                                |
| `{ status: "failed", error }`                    | Nothing reached the provider, such as your render function throwing before the call.                                                                   |
| `{ status: "indeterminate", error }`             | The provider answered that effects are unknown.                                                                                                        |
| a throw or rejection                             | Leave it. Frame answers `indeterminate`, because effects may have happened.                                                                            |

An answer that is not an object, or has another `status`, is outside the contract: Frame answers `indeterminate` with a `FrameError` coded `INVALID_ANSWER`. The fields of a known status are not checked at runtime, so `evidence` must be one of `sdk-call-returned`, `sdk-promise-resolved` or `simulated` (the mock's).

### Fail before the call, never after it

```ts
// src/acme/publishRendered.ts
import type { JsonRecord, SubmissionResult } from "@priemskiyyy/frame/adapter";

import type { AcmeWidgetsLike } from "src/acme/AcmeWidgetsLike";

type RenderAttempt =
  | { status: "rendered"; content: JsonRecord }
  | { status: "failed"; error: Error };

const attemptRender = <TData extends JsonRecord>(
  render: (data: TData) => JsonRecord,
  data: TData,
): RenderAttempt => {
  try {
    return { status: "rendered", content: render(data) };
  } catch (error) {
    return {
      status: "failed",
      error: error instanceof Error ? error : new Error(`${error}`),
    };
  }
};

export const publishRendered = async <TData extends JsonRecord>(
  sdk: AcmeWidgetsLike,
  kind: string,
  render: (data: TData) => JsonRecord,
  data: TData,
): Promise<SubmissionResult> => {
  const attempt = attemptRender(render, data);

  if (attempt.status === "failed") {
    return attempt;
  }

  await sdk.setContent(kind, attempt.content);

  return { status: "submitted", evidence: "sdk-promise-resolved" };
};
```

Only code that runs before the provider call can answer `failed`, so only the render sits inside `try`. The provider call itself is left to throw.

### Prove it with the conformance suite

```ts
// src/acme/acmeWidget.test.ts
import { widget } from "@priemskiyyy/frame";
import { testWidgetAdapter } from "@priemskiyyy/frame/testing";
import { expect, test } from "vitest";
import { z } from "zod";

import type { AcmeWidgetsLike } from "src/acme/AcmeWidgetsLike";
import { acmeWidget } from "src/acme/acmeWidget";

const streak = widget({
  name: "StreakWidget",
  schema: z.object({ days: z.number().int().nonnegative() }),
  fallback: { days: 0 },
});

// A fake modelled on Acme Widgets 1.4: content is stored per kind as JSON, and a failing call throws.
const createFakeAcme = ({ supported = true }: { supported?: boolean } = {}) => {
  const calls: string[] = [];
  const stored = new Map<string, string>();
  let failure: Error | null = null;

  const take = (call: string) => {
    calls.push(call);

    if (failure !== null) {
      const error = failure;

      failure = null;
      throw error;
    }
  };

  const sdk: AcmeWidgetsLike = {
    isSupported: () => supported,
    setContent: async (kind, content) => {
      take(`setContent ${kind}`);
      stored.set(kind, JSON.stringify(content));
    },
    refresh: async (kind) => {
      take(`refresh ${kind}`);
    },
  };

  const failNext = (error: Error) => {
    failure = error;
  };

  return { sdk, calls, failNext };
};

test("the acme adapter conforms", async () => {
  let fake = createFakeAcme();

  const { skipped } = await testWidgetAdapter({
    name: "acme",
    create: () => {
      fake = createFakeAcme();

      return acmeWidget(streak, { sdk: fake.sdk });
    },
    calls: () => fake.calls.length,
    failNextCall: () => fake.failNext(new Error("native failure")),
    createUnavailable: () => {
      fake = createFakeAcme({ supported: false });

      return acmeWidget(streak, { sdk: fake.sdk });
    },
  });

  expect(skipped).toEqual([
    "a timeline is replaced whole, when the adapter has one",
    "a readback answers entries with an instant each, when the adapter has one",
  ]);
});
```

The suite checks that creating the adapter calls nothing, every opening is a fresh session in one write domain, a snapshot is submitted with valid evidence, a Frame publishes through the adapter, a failing call is never `submitted` or `skipped`, each provided operation works, `dispose` does not throw, and an unavailable adapter answers a reason without a provider call. A failing check rejects with its assertion message. `skipped` lists checks that do not apply: the failing-call check without `failNextCall`, the unavailability check without `createUnavailable`, and operations the adapter lacks. `calls` counts the provider calls of the adapter `create` or `createUnavailable` returned last; a platform probe that acts on no widget may be left out. Model the fake on a named SDK version, because a fake that lacks the behavior under test makes the test vacuous, and say in the README what ran on a device and what did not.

## Common Mistakes

### HIGH: Catching the provider's error

Wrong:

```ts
import type { SubmissionResult } from "@priemskiyyy/frame/adapter";

import type { AcmeWidgetsLike } from "src/acme/AcmeWidgetsLike";

export const publishSafely = async (
  sdk: AcmeWidgetsLike,
  kind: string,
  days: number,
): Promise<SubmissionResult> => {
  try {
    await sdk.setContent(kind, { days });

    return { status: "submitted", evidence: "sdk-promise-resolved" };
  } catch (error) {
    return {
      status: "failed",
      error: error instanceof Error ? error : new Error("Acme failed"),
    };
  }
};
```

Correct:

```ts
import type { SubmissionResult } from "@priemskiyyy/frame/adapter";

import type { AcmeWidgetsLike } from "src/acme/AcmeWidgetsLike";

export const publishDays = async (
  sdk: AcmeWidgetsLike,
  kind: string,
  days: number,
): Promise<SubmissionResult> => {
  await sdk.setContent(kind, { days });

  return { status: "submitted", evidence: "sdk-promise-resolved" };
};
```

A provider can store a payload and then throw while asking the host to reload. `failed` tells Frame nothing changed, so republishing the previous value afterwards is answered `unchanged` while the widget may show the new one. Let it throw, and Frame answers `indeterminate` and sends the next publish. Swallowing it as `submitted` is worse. Source: docs/writing-an-adapter.md#what-a-call-answers, docs/outcomes.md#why-a-throw-is-not-a-failure.

### HIGH: A factory that touches the SDK

`acmeWidget(...)` that calls `sdk.isSupported()`, registers a layout or subscribes while being created runs at module scope, on every platform, before the application decided anything. Creating the adapter reads nothing and calls nothing; `open` is where provider objects are made, and Frame calls `open` again after a failure, expecting a fresh session each time. The conformance suite's first check fails on this. Source: docs/writing-an-adapter.md#the-rules.

### HIGH: Throwing from `open` on the wrong platform

A throw from `open` stops Frame's search for an adapter and ends the request `failed`; an `unavailable` answer moves on to the next adapter and reaches the user as a reason and remediation. Where the SDK has no probe of its own, take an `available` option the application answers. Never call a native module that is not there and report success. Source: docs/adapters.md#one-frame-for-every-platform.

### HIGH: Emulating an operation the provider lacks

A `reload` that republishes the last value, a `readback` that returns a local copy, or a timeline driven by `setTimeout` reports what the provider never said. Leave the member out; handles answer `unavailable`. Source: docs/writing-an-adapter.md#the-rules.

### MEDIUM: Stronger evidence than the call proved

`sdk-promise-resolved` for a synchronous call, or for an SDK whose promise does not wait for the effect it starts, overstates the boundary. The Android adapter answers `sdk-call-returned` for exactly that reason. Never answer `simulated` outside a mock. Source: src/types/SubmissionEvidence.ts, packages/adapters/android-widget/README.md.

### MEDIUM: A write domain per session, or shared across widget kinds

`` writeDomain: `acme:${Math.random()}` `` lets two sessions overwrite each other's writes concurrently, and one domain for every kind serializes unrelated widgets. Name one stable string per native widget kind, such as `acme:<definition name>`. Source: docs/mental-model.md#write-domains.

### MEDIUM: Importing the SDK or configuring it

`import * as Acme from "acme-widgets"` inside the adapter, or calling its `init`, makes the adapter own something the application configures and breaks platforms where the import throws. Take `sdk` as an option, typed by what you call, and add a typecheck-only file that proves the real SDK fits the structural type. Source: docs/writing-an-adapter.md#the-rules.

## Completion

- The adapter imports types only, from `@priemskiyyy/frame/adapter`; creating it calls nothing.
- `open` answers `unavailable` with a reason where the provider cannot work, and a fresh session otherwise.
- Every provider call's throw reaches Frame, `failed` appears only before the call, and evidence names exactly the boundary reached.
- `testWidgetAdapter` passes with `failNextCall` and `createUnavailable`, and `skipped` lists only the operations the provider truly lacks.
