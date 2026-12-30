---
name: frame-runtime
description: "Use when creating or driving a Frame with @priemskiyyy/frame in a React Native or Expo app: opening the adapters at launch, publishing, resetting, scheduling, redrawing or reading back a widget, telling the user what a publish proved, watching a widget outside components, clearing widgets when the user signs out or switches account, disposing, and logging what Frame does. Not for schemas (define-widgets), React hooks (react-widgets) or tests (test-widgets)."
metadata:
  purpose: "Teach how one module-level Frame owns every widget's writes: open it at launch, publish whenever state changes and let Frame order, coalesce and deduplicate, read each outcome for exactly what it proves, observe through subscriptions instead of copies, and end a context when the account changes."
  type: core
  library: "@priemskiyyy/frame"
  library_version: "0.2.1"
sources:
  - src/utils/Frame.ts
  - src/types/WidgetHandle.ts
  - src/types/ObservableValue.ts
  - src/types/WidgetStatus.ts
  - src/types/PublicationOutcome.ts
  - src/types/FrameDiagnostics.ts
  - src/utils/internal/widgets/WidgetHost.ts
  - src/utils/internal/widgets/WidgetRuntime.ts
  - priemskiyyy/frame:docs/mental-model.md
  - priemskiyyy/frame:docs/outcomes.md
  - priemskiyyy/frame:docs/recipes.md
  - priemskiyyy/frame:docs/timelines.md
requires:
  - define-widgets
---

# Run a Frame

Read define-widgets first for the definitions this Frame lists.

## Rules

- Create one Frame at module scope and call `frame.prepare()` once at launch (see Setup).
- Publish from the code that changes your state, every time it changes, and let Frame order and deduplicate (see Publish on every change and let Frame coalesce).
- Branch on `outcome.status` and give every status its own answer, ending with `assertNever` or a `satisfies Record` lookup: a request never rejects (see Publish and read what the outcome proves).
- Call `frame.context()` before anything else when the user signs out or switches account (see Change the context when the account changes).
- Take the handle from `frame.widget(key)` where you use it, never from a cached constant (see Keeping a handle across a context change).
- Outside components, read once and then subscribe, keeping the unsubscriber (see Observe a widget without copying it).

A Frame owns each widget's adapters, the order in which writes reach the provider, what each widget is known to show, and the boundary between one account's data and the next. Nothing about it is React specific; react-widgets observes the same Frame from components.

## Setup

```tsx
// src/frame.tsx
import { Frame, widget } from "@priemskiyyy/frame";
import type { WidgetData } from "@priemskiyyy/frame";
import { expoWidget } from "@priemskiyyy/frame-expo";
import type { ExpoLayout } from "@priemskiyyy/frame-expo";
import { Text } from "@expo/ui/swift-ui";
import * as ExpoWidgets from "expo-widgets";
import { Platform } from "react-native";
import { z } from "zod";

export const streak = widget({
  name: "StreakWidget",
  schema: z.object({
    habit: z.string().min(1).max(24),
    days: z.number().int().nonnegative(),
  }),
  fallback: { habit: "Run", days: 0 },
});

const StreakView: ExpoLayout<WidgetData<typeof streak>> = (props) => {
  "widget";

  return <Text>{`${props.days} days of ${props.habit}`}</Text>;
};

export const frame = new Frame({
  widgets: { streak },
  adapters: [
    expoWidget(streak, {
      sdk: ExpoWidgets,
      render: StreakView,
      available: () => Platform.OS === "ios",
    }),
  ],
});
```

```ts
// src/startup.ts
import { frame } from "src/frame";

export const startWidgets = async () => {
  const { widgets } = await frame.prepare();

  if (widgets.streak.status === "unavailable") {
    console.info(widgets.streak.reason, widgets.streak.remediation);
  }
};
```

Create the Frame once, at module scope, and export it. Constructing it and its adapters calls no provider. Adapters open at the first request or at `frame.prepare()`. Call `prepare()` once at launch, because some providers keep the layout they last registered until the adapter opens.

`prepare()` never rejects. It reports one status per widget:

| Status        | Meaning                        |
| ------------- | ------------------------------ |
| `ready`       | The adapter opened.            |
| `unavailable` | The adapter's own answer.      |
| `failed`      | Opening threw.                 |
| `disposed`    | The Frame was disposed before. |

- `timeout` (default 5000 ms) bounds each provider call, each adapter opening and each asynchronous schema answer.
- The only synchronous throw anywhere is `FrameError` with `INVALID_CONFIGURATION`, for misconfiguration.

Read [schedules, redraws and readback](references/timelines.md) when the widget should change at set times, the host should redraw, or you need what the provider stores. Read [diagnostics](references/diagnostics.md) when you log what Frame does or build a debug screen.

## Core Patterns

### Publish and read what the outcome proves

Use this when code tells the user or the logs what a publish did.

<!-- snippet: check -->

```ts no-check
// src/describeOutcome.ts
import type { PublicationOutcome } from "@priemskiyyy/frame";

const assertNever = (value: never): never => {
  throw new Error(`Unhandled: ${JSON.stringify(value)}`);
};

export const describeOutcome = (outcome: PublicationOutcome) => {
  if (outcome.status === "submitted") {
    return `Sent (revision ${outcome.revision}, ${outcome.evidence})`;
  }

  if (outcome.status === "unchanged") {
    return "The widget already has this value";
  }

  if (outcome.status === "superseded") {
    return "A newer update carries the value";
  }

  if (outcome.status === "skipped") {
    return "No widget is placed yet";
  }

  if (outcome.status === "invalid") {
    return outcome.issues
      .map((issue) => `${issue.path}: ${issue.message}`)
      .join("\n");
  }

  if (outcome.status === "unavailable") {
    return outcome.remediation ?? outcome.reason;
  }

  if (outcome.status === "failed") {
    return "Nothing was written, so publishing again is safe";
  }

  if (outcome.status === "indeterminate") {
    return "The widget may or may not have updated";
  }

  if (outcome.status === "blocked") {
    return "An earlier update has not answered yet";
  }

  if (outcome.status === "expired") {
    return "The account changed before this was sent";
  }

  if (outcome.status === "disposed") {
    return "Widgets are shut down";
  }

  return assertNever(outcome);
};
```

- Pass it what `publish`, `reset` or `publishTimeline` resolves. Every request on a handle resolves with an outcome and never rejects, from `publish` to `readback`.
- Give every status its own branch and end with `assertNever`, so a status added later fails the build until it is worded.
- `submitted` means the adapter reached the boundary its `evidence` names, never that the host redrew. The evidence is `sdk-call-returned`, `sdk-promise-resolved`, or `simulated` for the mock.
- Read [the outcome reference](references/outcomes.md) when you need the meaning of every status, the `invalid` reasons or the `indeterminate` reasons.

### Publish on every change and let Frame coalesce

Use this when your state changes often. Call the function from the handler or store subscription that changes the state; react-widgets shows both.

```ts
import { frame } from "src/frame";

type HabitState = { title: string; days: number };

export const mirrorHabit = (state: HabitState) => {
  frame.widget("streak").publish({ habit: state.title, days: state.days });
};
```

- Requests are ordered by when you made them. One write domain, one native widget kind, takes one call at a time.
- A request still waiting when a newer one arrives ends `superseded` without being sent.
- Content equal to what was last submitted for sure ends `unchanged` without a provider call. No throttle, debounce or "last value" cache is needed.
- After `indeterminate` or `skipped` nothing is known to be submitted, so the next publish goes out even with equal content. Frame never retries on its own; only the reset of a `frame.context()` that ended `blocked`, and so was never tried, is sent later.

### Observe a widget without copying it

Use this when code outside components logs or reacts to a widget.

```ts
import { frame } from "src/frame";

export const logStreak = () => {
  const streak = frame.widget("streak");

  const report = () => {
    const { lifecycle, work, latest } = streak.status.get();

    console.info(streak.get(), lifecycle.state, work, latest?.status ?? "none");
  };

  report();

  const stopData = streak.subscribe(report);
  const stopStatus = streak.status.subscribe(report);

  return () => {
    stopData();
    stopStatus();
  };
};
```

- A handle is passive: reading it and subscribing to it start nothing and call no provider.
- `subscribe` never calls back at once, so read the current value first, then react to notices. It answers its unsubscriber.
- `get()` is the value Frame wants shown, `null` before one is accepted. It is not what the provider received and not what the host displays.
- `status` is `{ lifecycle, desired, work, latest }`. It is a new frozen object only when a field changes, so it is safe to compare by reference. A listener that throws stops no other, and its error is rethrown in a microtask.

### Change the context when the account changes

Use this when the user signs out or switches account.

```ts
import type { PublicationOutcome } from "@priemskiyyy/frame";

import { frame } from "src/frame";

const mayShowPreviousAccount = {
  submitted: false,
  unchanged: false,
  superseded: false,
  skipped: false,
  expired: false,
  invalid: true,
  unavailable: true,
  failed: true,
  indeterminate: true,
  blocked: true,
  disposed: true,
} satisfies Record<PublicationOutcome["status"], boolean>;

export const signOut = async () => {
  const { widgets } = await frame.context({ reset: "fallback" });
  const reset = widgets.streak;

  if (reset === undefined || mayShowPreviousAccount[reset.status]) {
    console.warn("The previous account's widget may still be showing.");
  }

  return frame.widget("streak");
};
```

- Every handle of the old context ends at once, before anything is awaited. Its `get()` reads `null` and its lifecycle is `retired`. Its requests that had not reached the provider end `expired`, and it never publishes into the new context.
- `reset` defaults to `"fallback"`, which replaces every widget with its fallback behind any call still in flight. The report carries each reset's outcome: `expired` there means a newer context overtook it, whose own reset replaces the widget. A newer context started with `reset: "preserve"` takes over a reset that still waits, and this report says how it ended. `superseded` means a publication of the new context arrived in its place. When that publication wrote nothing, the reset is sent after all. A widget is missing from the report only when the Frame was disposed.
- After `blocked`, Frame sends the reset itself once the write domain is free, unless something newer has replaced the widget by then. The report is over, so read how it ended from `status.latest` of the new handle. Write no retry for it.
- After `indeterminate` or `failed`, Frame does not repeat the reset. As long as the new account has published nothing, call `frame.widget("streak").reset()` again a moment later, longer each time, until it ends `submitted`, `unchanged` or `skipped`.
- When the app was closed before the reset resolved, the next start knows nothing of it. Call `frame.context()` at launch too when nobody is signed in.
- Use `{ reset: "preserve" }` only for content that is the same for every account.
- Take the handle again from `frame.widget()` after a context change.

### Dispose only when the Frame's owner is done

Use this only when the code that created a Frame is done with it.

```ts
import { frame } from "src/frame";

export const shutDownWidgets = () => {
  frame.dispose();
};
```

- `dispose()` is synchronous and final. Waiting requests end `disposed`, a call in flight ends `indeterminate` with reason `disposed`, and every opened adapter session is released.
- It never removes an installed widget or closes the SDK.
- A disposed Frame answers `disposed` to every later request. Create a new Frame instead of reusing it.
- An app that keeps one Frame for its lifetime never needs to call it.

## Common Mistakes

### CRITICAL: Signing out without a context change

Wrong:

```ts
type Session = { clear: () => Promise<void> };

export const signOut = async (session: Session) => {
  await session.clear();
};
```

Correct:

```ts
import { frame } from "src/frame";

type Session = { clear: () => Promise<void> };

export const signOut = async (session: Session) => {
  await frame.context({ reset: "fallback" });
  await session.clear();
};
```

Frame persists nothing, but the provider does: the home screen keeps showing the last account's data until something replaces it, and a request the old account queued may still land. `frame.context()` expires those requests and publishes every fallback. Source: docs/mental-model.md#contexts, docs/recipes.md#switch-accounts.

### HIGH: Reading `submitted` as "the widget shows it"

Wrong:

```ts
import { frame } from "src/frame";

export const save = async (days: number) => {
  const outcome = await frame.widget("streak").publish({ habit: "Run", days });

  return outcome.status === "submitted"
    ? "Your widget is up to date"
    : "Failed";
};
```

Correct:

```ts
import { describeOutcome } from "src/describeOutcome";
import { frame } from "src/frame";

export const save = async (days: number) => {
  const outcome = await frame.widget("streak").publish({ habit: "Run", days });

  return describeOutcome(outcome);
};
```

No provider reports what the host displays, and refresh budgets decide when it redraws. `unchanged` and `superseded` are successes too: the value is already there, or a newer one carries it. Word every status for what it proves, as `describeOutcome` in Publish and read what the outcome proves does. Source: docs/outcomes.md.

### HIGH: Wrapping publish in try and catch, or in a retry

Wrong:

```ts
import { frame } from "src/frame";

export const publishDays = async (days: number) => {
  try {
    await frame.widget("streak").publish({ habit: "Run", days });
  } catch {
    await frame.widget("streak").publish({ habit: "Run", days });
  }
};
```

Correct:

```ts
import { frame } from "src/frame";

export const publishDays = async (days: number) => {
  const outcome = await frame.widget("streak").publish({ habit: "Run", days });

  return outcome.status;
};
```

The catch never runs, because the promise never rejects. A loop that republishes after `indeterminate` duplicates a write that may already have landed, and the next ordinary publish after `indeterminate` is sent anyway. Source: src/types/WidgetHandle.ts, docs/outcomes.md#why-a-throw-is-not-a-failure.

### HIGH: Keeping a handle across a context change

Wrong:

```ts
import { frame } from "src/frame";

const streak = frame.widget("streak");

export const publishDays = (days: number) =>
  streak.publish({ habit: "Run", days });
```

Correct:

```ts
import { frame } from "src/frame";

export const publishDays = (days: number) =>
  frame.widget("streak").publish({ habit: "Run", days });
```

After `frame.context()` the cached handle reads `null` and every request through it ends `expired`, so the widget silently stops updating. Ask the Frame for the handle where you use it, which is cheap, or let `useWidget` follow the context. Source: src/types/WidgetLifecycle.ts, packages/core/README.md#read-and-observe.

### HIGH: Polling `get()` or `status.get()` instead of subscribing

Wrong:

```ts
import type { WidgetStatus } from "@priemskiyyy/frame";

import { frame } from "src/frame";

export const watchWork = (show: (work: WidgetStatus["work"]) => void) => {
  const timer = setInterval(
    () => show(frame.widget("streak").status.get().work),
    500,
  );

  return () => clearInterval(timer);
};
```

Correct:

```ts
import type { WidgetStatus } from "@priemskiyyy/frame";

import { frame } from "src/frame";

export const watchWork = (show: (work: WidgetStatus["work"]) => void) => {
  const { status } = frame.widget("streak");

  show(status.get().work);

  return status.subscribe(() => show(status.get().work));
};
```

An interval misses changes between ticks and runs forever. `subscribe` does not replay, so read once first and keep the unsubscriber; in React, use the hooks of react-widgets instead. Source: src/types/ObservableValue.ts.

### HIGH: A Frame per screen, or two Frames for one widget

Wrong:

```ts
import { Frame } from "@priemskiyyy/frame";

import { streak } from "src/frame";

export const publishFromScreen = (days: number) =>
  new Frame({ widgets: { streak } })
    .widget("streak")
    .publish({ habit: "Run", days });
```

Correct:

```ts
import { frame } from "src/frame";

export const publishFromScreen = (days: number) =>
  frame.widget("streak").publish({ habit: "Run", days });
```

Ordering, coalescing, deduplication and write domains live inside one Frame. A Frame created in a component or per call reopens adapters and forgets what was submitted, and two Frames over the same native widget race each other's writes. Source: src/utils/Frame.ts.

### MEDIUM: `force: true` on every publish, or writing to the SDK beside Frame

`force` sends equal content again and buys no extra display opportunity from the host, so habitual use spends refresh budget. It exists for one case: something outside Frame changed the native widget, such as a direct SDK call, after which Frame's record of what was submitted is wrong. Route every write through Frame and keep `force` for that case. Source: src/types/PublishOptions.ts, docs/limitations.md#what-a-provider-decides.

### MEDIUM: Expecting a publish to reopen an unavailable adapter

A publish keeps the `unavailable` answer it got and never asks the adapters again; only `frame.prepare()` does. After `failed`, when opening threw, the next publish tries again, but only once the request that failed has ended: one made inside the status notice of `failed` ends with the same failure. If availability can change while the app runs, call `prepare()` after the change. Source: src/utils/internal/widgets/WidgetHost.ts.

### MEDIUM: Expecting `get()` to follow a timeline

`get()` stays on the entry that was current at `publishTimeline` time; the host moves through the schedule and nobody reports when. Do not drive UI from `get()` as if it were the home screen. Source: docs/timelines.md#publish-a-timeline.

## Completion

- A search for `new Frame(` finds one call, at module scope, and `prepare()` runs once at launch with its report read. Move a Frame a component or a function creates to module scope.
- A search for `catch` and `setInterval` around Frame calls finds nothing, and every outcome is branched on `status`. Replace a catch, a retry loop or a timer with a branch on `outcome.status` or a subscription.
- A search for `force: true` finds only calls that follow a write outside Frame. Remove the others.
- Signing out calls `frame.context()` before anything else, and afterwards the home screen widget shows the fallback. If it shows the previous account's data, add the call.
- No module-level constant holds a handle from `frame.widget()`. Move the call to where the handle is used.
- Code outside components reads with `get()` or `status.get()` once, then subscribes and keeps the unsubscriber. Replace any copy or polling with that.
