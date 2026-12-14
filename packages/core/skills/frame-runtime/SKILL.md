---
name: frame-runtime
description: "Use when creating or driving a Frame (@priemskiyyy/frame) in a React Native or Expo app: new Frame({ widgets, adapters, timeout }), prepare() at launch, publish, reset, publishTimeline, reload and readback on a widget handle, reading the eleven outcomes and their evidence, observing a widget with get, subscribe and status outside components, starting a new context with frame.context() when the account changes or the user signs out, dispose, or frame.diagnostics for logs. Not for schemas (define-widgets), React hooks (react-widgets) or tests (test-widgets)."
metadata:
  purpose: "Teach how one module-level Frame owns every widget's writes: open it at launch, publish whenever state changes and let Frame order, coalesce and deduplicate, read each outcome for exactly what it proves, observe through subscriptions instead of copies, and end a context when the account changes."
  type: core
  library: "@priemskiyyy/frame"
  library_version: "0.1.0"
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

Read define-widgets first for the definitions this Frame lists. A Frame owns each widget's adapters, the order in which writes reach the provider, what each widget is known to show, and the boundary between one account's data and the next. Nothing about it is React specific; react-widgets observes the same Frame from components.

## Setup

```tsx
// src/frame.tsx
import { Frame, widget } from "@priemskiyyy/frame";
import type { WidgetData } from "@priemskiyyy/frame";
import { expoWidget } from "@priemskiyyy/frame-expo";
import type { ExpoLayout } from "@priemskiyyy/frame-expo";
import { Text } from "@expo/ui/swift-ui";
import * as ExpoWidgets from "expo-widgets";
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
  adapters: [expoWidget(streak, { sdk: ExpoWidgets, render: StreakView })],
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

Create the Frame once, at module scope, and export it. Constructing it and its adapters calls no provider. Adapters open at the first request or at `frame.prepare()`; call `prepare()` once at launch, because some providers keep the layout they last registered until the adapter opens. `prepare()` never rejects: each widget is `ready`, `unavailable` (the adapter's own answer), `failed` (opening threw) or `disposed`.

`timeout` (default 5000 ms) bounds each provider call, each adapter opening and each asynchronous schema answer. The only synchronous throw anywhere is `FrameError` with `INVALID_CONFIGURATION`, for misconfiguration.

## Core Patterns

### Publish and read what the outcome proves

```ts
import { frame } from "src/frame";

export const describePublish = async (days: number) => {
  const outcome = await frame.widget("streak").publish({ habit: "Run", days });

  if (outcome.status === "submitted") {
    return `Sent (revision ${outcome.revision}, ${outcome.evidence})`;
  }

  if (outcome.status === "unavailable") {
    return outcome.remediation ?? outcome.reason;
  }

  if (outcome.status === "invalid") {
    return outcome.issues
      .map((issue) => `${issue.path}: ${issue.message}`)
      .join("\n");
  }

  if (outcome.status === "indeterminate") {
    return "The widget may or may not have updated";
  }

  return outcome.status;
};
```

`publish`, `reset`, `publishTimeline`, `reload` and `readback` resolve with an outcome and never reject. `submitted` means the adapter reached the boundary its `evidence` names (`sdk-call-returned`, `sdk-promise-resolved`, or `simulated` for the mock), never that the host redrew. When you need the meaning of every status, the `invalid` reasons or the `indeterminate` reasons, read [the outcome reference](references/outcomes.md).

### Publish on every change and let Frame coalesce

```ts
import { frame } from "src/frame";

type HabitState = { title: string; days: number };

export const mirrorHabit = (state: HabitState) => {
  frame.widget("streak").publish({ habit: state.title, days: state.days });
};
```

Requests are ordered by when you made them. One write domain (one native widget kind) takes one call at a time, a request still waiting when a newer one arrives ends `superseded` without being sent, and content equal to what was last submitted for sure ends `unchanged` without a provider call. No throttle, debounce or "last value" cache is needed. After `indeterminate` or `skipped` nothing is known to be submitted, so the next publish goes out even with equal content; Frame never retries on its own.

### Observe a widget without copying it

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

A handle is passive: `get()`, `subscribe`, `status.get()` and `status.subscribe` start nothing and call no provider. `subscribe` never calls back at once, so read the current value first, then react to notices; it answers its unsubscriber. `get()` is the value Frame wants shown (`null` before one is accepted), not what the provider received and not what the host displays. `status` is `{ lifecycle, desired, work, latest }` and is a new frozen object only when a field changes, so it is safe to compare by reference. A listener that throws stops no other; its error is rethrown in a microtask.

### Change the context when the account changes

```ts
import { frame } from "src/frame";

export const signOut = async () => {
  const { widgets } = await frame.context({ reset: "fallback" });

  if (widgets.streak?.status !== "submitted") {
    console.warn("The previous account's widget may still be showing.");
  }

  return frame.widget("streak");
};
```

Every handle of the old context ends at once, before anything is awaited: its `get()` reads `null`, its lifecycle is `retired`, its requests that had not reached the provider end `expired`, and it never publishes into the new context. `reset` defaults to `"fallback"`, which replaces every widget with its fallback behind any call still in flight; the report carries each reset's outcome. Use `{ reset: "preserve" }` only for content that is the same for every account. Take the handle again from `frame.widget()` after a context change.

### Schedule, redraw and read back

```ts
import { frame } from "src/frame";

export const scheduleTomorrow = async (days: number) => {
  const now = Date.now();
  const streak = frame.widget("streak");

  const scheduled = await streak.publishTimeline([
    { at: now, data: { habit: "Run", days } },
    { at: now + 24 * 60 * 60 * 1000, data: { habit: "Run", days: days + 1 } },
  ]);

  const reloaded = await streak.reload();
  const stored = await streak.readback();

  return {
    scheduled: scheduled.status,
    reloaded: reloaded.status,
    stored: stored.status === "read" ? stored.entries.length : stored.status,
  };
};
```

A timeline replaces the whole schedule: at least one entry, at most `limits.entries`, instants strictly increasing safe-integer epoch milliseconds, and a first entry that is not in the future, or the outcome is `invalid` with `invalid-timeline` (or `limit-exceeded`). `get()` is the entry current when you publish and does not move on later; Frame schedules nothing. `reload()` `submitted` acknowledges the request, never a render. `readback()` ends `read` with the stored `entries` the schema still accepts and a `rejected` count; it is evidence about storage, not the screen. An adapter without an operation answers `unavailable` for it (platform-adapters lists which have which).

### Log what Frame is doing

```ts
import { frame } from "src/frame";

export const stopLogging = frame.diagnostics.events.subscribe((event) => {
  if (event.type === "request-settled") {
    console.debug(event.widget.key, event.request.id, event.outcome.status);
  }
});

export const hostingAdapter = () =>
  frame.diagnostics.get().widgets.streak.adapter?.name ?? null;
```

`frame.diagnostics` is an observable snapshot (`state`, `epoch`, per-widget `adapter`, `lifecycle`, `desired`, `work`, `latest`) plus an event stream that never replays. Neither carries a published value, a schema message or a provider error, so both are safe to send to logs. Events are built only while someone listens.

### Dispose only when the Frame's owner is done

```ts
import { frame } from "src/frame";

export const shutDownWidgets = () => {
  frame.dispose();
};
```

`dispose()` is synchronous and final: waiting requests end `disposed`, a call in flight ends `indeterminate` with reason `disposed`, and every opened adapter session is released. It never removes an installed widget or closes the SDK. A disposed Frame answers `disposed` to every later request; create a new Frame instead of reusing it. An app that keeps one Frame for its lifetime never needs to call it.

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
import { frame } from "src/frame";

export const save = async (days: number) => {
  const outcome = await frame.widget("streak").publish({ habit: "Run", days });

  if (outcome.status === "indeterminate") {
    return "The widget may or may not have updated";
  }

  return outcome.status === "submitted" ? "Sent to the widget" : outcome.status;
};
```

No provider reports what the host displays, and refresh budgets decide when it redraws. `unchanged` and `superseded` are successes too: the value is already there or a newer one carries it. Source: docs/outcomes.md.

### HIGH: Wrapping publish in try/catch or retry loops

`try { await widget.publish(data) } catch {}` never catches anything, because the promise never rejects, and a loop that republishes after `indeterminate` duplicates a write that may already have landed. Branch on `outcome.status`; the next ordinary publish after `indeterminate` is sent anyway. Source: src/types/WidgetHandle.ts, docs/outcomes.md#why-a-throw-is-not-a-failure.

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

After `frame.context()` the cached handle reads `null` and every request through it ends `expired`, so the widget silently stops updating. Ask the Frame for the handle where you use it (it is cheap), or let `useWidget` follow the context. Source: src/types/WidgetLifecycle.ts, packages/core/README.md#read-and-observe.

### HIGH: Polling `get()` or `status.get()` instead of subscribing

`setInterval(() => render(widget.status.get()), 500)` misses changes between ticks and runs forever. Read once, then `subscribe` (it does not replay), and keep the unsubscriber. In React use the hooks of react-widgets instead. Source: src/types/ObservableValue.ts.

### HIGH: A Frame per screen, or two Frames for one widget

Ordering, coalescing, deduplication and write domains live inside one Frame. A Frame created in a component or per call reopens adapters and forgets what was submitted, and two Frames over the same native widget race each other's writes. Create one Frame at module scope and import it everywhere. Source: src/utils/Frame.ts.

### MEDIUM: `force: true` on every publish, or writing to the SDK beside Frame

`force` sends equal content again and buys no extra display opportunity from the host, so habitual use spends refresh budget. It exists for one case: something outside Frame changed the native widget, such as a direct SDK call, after which Frame's record of what was submitted is wrong. Route every write through Frame and keep `force` for that case. Source: src/types/PublishOptions.ts, docs/limitations.md#what-a-provider-decides.

### MEDIUM: Expecting a publish to reopen an unavailable adapter

A publish keeps the `unavailable` answer it got and never asks the adapters again; only `frame.prepare()` does. After `failed` (opening threw), the next publish tries again. If availability can change while the app runs, call `prepare()` after the change. Source: src/utils/internal/widgets/WidgetHost.ts.

### MEDIUM: Expecting `get()` to follow a timeline

`get()` stays on the entry that was current at `publishTimeline` time; the host moves through the schedule and nobody reports when. Do not drive UI from `get()` as if it were the home screen. Source: docs/timelines.md#publish-a-timeline.

## Completion

- One Frame is created at module scope; `prepare()` runs once at launch and its report is read.
- Every request's outcome is branched on `status`; no code awaits a rejection, retries in a loop, throttles publishes or calls `force` by habit.
- Sign-out and account switches call `frame.context()` before anything else, and no handle is cached across it.
- Code outside components reads with `get()` and `status.get()` once and then subscribes, keeping the unsubscriber.
