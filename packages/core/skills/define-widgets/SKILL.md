---
name: define-widgets
description: "Use when describing a home screen widget for Frame (@priemskiyyy/frame): widget({ name, schema, fallback }), choosing the native name that matches the provider's widget declaration, writing a Standard Schema such as zod that accepts exactly what it returns, keeping data plain JSON (no Date, no class instances), picking the fallback, Frame limits, or typing layouts with WidgetData. Not for publishing or observing (frame-runtime) or choosing adapters (platform-adapters)."
metadata:
  purpose: "Teach how to describe each widget once as a native name, a schema of its final display data and a fallback, so Frame can refuse bad data before any provider sees it instead of the application checking and reshaping values by hand."
  type: core
  library: "@priemskiyyy/frame"
  library_version: "0.1.0"
sources:
  - src/utils/widget.ts
  - src/types/WidgetOptions.ts
  - src/types/UnchangedSchema.ts
  - src/types/JsonRecord.ts
  - src/types/FrameLimits.ts
  - src/utils/internal/options/resolveFallbacks.ts
  - src/utils/internal/validation/validateSnapshot.ts
  - priemskiyyy/frame:docs/getting-started.md
  - priemskiyyy/frame:docs/mental-model.md
  - priemskiyyy/frame:docs/outcomes.md
requires: []
---

# Define widgets

A widget definition says what can be shown and nothing about who draws it, so one definition serves iOS, Android and the web. It is the first step: frame-runtime creates the Frame from these definitions, and each adapter skill renders their data.

## Setup

```ts
// src/widgets/streak.ts
import { widget } from "@priemskiyyy/frame";
import type { WidgetData } from "@priemskiyyy/frame";
import { z } from "zod";

export const streak = widget({
  name: "StreakWidget",
  schema: z.object({
    habit: z.string().min(1).max(24),
    days: z.number().int().nonnegative(),
  }),
  fallback: { habit: "Run", days: 0 },
});

export type StreakData = WidgetData<typeof streak>;
```

- `name` is the widget kind the provider installs: letters and digits, starting with a letter. It must equal the name in the provider's own declaration (the `expo-widgets` config plugin, Voltra's widget `id`, the `react-native-android-widget` config plugin). Renaming it renames an installed widget.
- `schema` is any Standard Schema (zod, valibot, arktype). It describes the final value that goes on the wire.
- `fallback` is what `reset()` publishes and what a context change resets to. It is checked against the schema's output type at compile time and validated by `widget()` at once.

`widget()` returns a frozen definition. It throws `FrameError` with code `INVALID_CONFIGURATION` for a name outside the pattern, a fallback the schema refuses, or a schema that answers the fallback with a promise.

## Core Patterns

### List definitions under the keys your app uses

```ts
// src/frame.ts
import { Frame } from "@priemskiyyy/frame";

import { streak } from "src/widgets/streak";

export const frame = new Frame({ widgets: { streak } });

export const readStreak = () => frame.widget("streak").get();
```

The key (`streak`) is what `frame.widget()` and the React hooks take; the `name` (`StreakWidget`) is the native kind. Two definitions with the same `name` in one Frame throw `INVALID_CONFIGURATION`: one native widget cannot have two owners. A Frame without `adapters` is valid and answers `unavailable`; platform-adapters adds them.

### Shape the value before you publish it

```ts
import { frame } from "src/frame";

type Habit = { title: string; streakDays: number; ownerId: string };

export const publishHabit = (habit: Habit) =>
  frame
    .widget("streak")
    .publish({ habit: habit.title, days: habit.streakDays });
```

A publication is a complete replacement, never a merge, and the schema must accept exactly what it is given. Build the widget value from your state explicitly. The value is captured as plain JSON with sorted keys and handed to the schema and the adapter as a frozen copy, so mutating your object afterwards changes nothing.

### Keep data plain JSON

```ts
import { widget } from "@priemskiyyy/frame";
import { z } from "zod";

export const nextRun = widget({
  name: "NextRunWidget",
  schema: z.object({
    title: z.string(),
    startsAt: z.number().int(),
    note: z.string().optional(),
  }),
  fallback: { title: "No run planned", startsAt: 0 },
});
```

Strings, finite numbers, booleans, `null`, arrays and records only. Store time as epoch milliseconds (Frame's own convention) or an ISO string, never a `Date`. A record property that is `undefined` is dropped, so optional fields are fine. If the widget may be hosted by `expo-widgets`, prefer optional fields to `null`: that adapter refuses data containing `null` (see expo-widget-adapter).

### Raise or lower the limits on the Frame

```ts
import { Frame } from "@priemskiyyy/frame";

import { streak } from "src/widgets/streak";

export const frame = new Frame({
  widgets: { streak },
  limits: { bytes: 16_384, entries: 12 },
});
```

Defaults: `depth` 64, `nodes` 50000, `bytes` 262144 (canonical UTF-8 size), `entries` 64 per timeline. They are Frame's guardrails, not Apple's or Android's; a value over them ends `invalid` with reason `limit-exceeded`. The fallback must fit the Frame's limits too, or the constructor throws.

### Type layouts and helpers from the definition

```ts
import type { WidgetData } from "@priemskiyyy/frame";

import { streak } from "src/widgets/streak";

type StreakData = WidgetData<typeof streak>;

export const describeStreak = (data: StreakData) =>
  `${data.days} days of ${data.habit}`;
```

Derive the type instead of writing it again, so the layout, the publisher and the schema cannot drift.

## Common Mistakes

### HIGH: A schema that rewrites the value

Wrong:

```ts
import { widget } from "@priemskiyyy/frame";
import { z } from "zod";

export const streak = widget({
  name: "StreakWidget",
  schema: z.object({
    habit: z.string().trim(),
    days: z.number().int().nonnegative(),
  }),
  fallback: { habit: "Run", days: 0 },
});
```

Correct:

```ts
import { frame } from "src/frame";

export const publishHabit = (habit: string, days: number) =>
  frame.widget("streak").publish({ habit: habit.trim(), days });
```

Frame publishes your value, never a transformation of it. A schema that keeps the type but changes the value, such as `.trim()`, a same-type `.transform()` or a `z.object` that strips an unknown key, is refused at runtime: publishing `{ habit: " Run ", days: 1 }` through the wrong schema ends `invalid` with reason `changed-value` and an issue for `habit`. A `.default()`, a `z.coerce` or a transform to another type does not compile at all, because `UnchangedSchema` refuses a schema whose input and output types differ. Let the schema check (`.min(1)`, `.int()`) and shape the value in your code before publishing. Source: src/types/UnchangedSchema.ts, src/utils/internal/validation/validateSnapshot.ts.

### HIGH: Spreading application objects into a publication

Wrong:

```ts
import { frame } from "src/frame";

type Habit = { habit: string; days: number; ownerId: string };

export const publishHabit = (habit: Habit) =>
  frame.widget("streak").publish(habit);
```

Correct:

```ts
import { frame } from "src/frame";

type Habit = { habit: string; days: number; ownerId: string };

export const publishHabit = (habit: Habit) =>
  frame.widget("streak").publish({ habit: habit.habit, days: habit.days });
```

TypeScript accepts the wider object, but `z.object` strips `ownerId`, so the outcome is `invalid` with `changed-value` and nothing is published. Source: docs/mental-model.md#a-publication-is-a-complete-replacement.

### HIGH: Dates, class instances or functions in the data

`z.date()` or a `Date` field does not type-check against `JsonRecord`, and a value that slips past the types (a `Map`, a class instance, a getter, a cycle, `NaN`) ends `invalid` with reason `not-transportable`. Use epoch milliseconds or an ISO string. Source: docs/outcomes.md#invalid.

### HIGH: A name that differs from the native declaration

`widget({ name: "Streak" })` beside a config plugin that declares `StreakWidget` publishes into nothing that is drawn: Voltra stores the payload under an undeclared id and resolves normally, so the outcome is `submitted`, and Android lists no placements, so every publication ends `skipped`. Copy the name from the provider's configuration, letters and digits only. Source: packages/adapters/voltra-ios/README.md, packages/adapters/android-widget/README.md.

### MEDIUM: Asynchronous refinements

A schema whose `validate` answers the fallback with a promise, such as one with an async `refine`, makes `widget()` throw `INVALID_CONFIGURATION`: the fallback must validate synchronously so it is safe on the first render. Keep widget schemas synchronous and check remote facts before you publish. Source: src/utils/widget.ts.

### MEDIUM: Calling `frame.widget()` with the native name

`frame.widget("StreakWidget")` is a type error, and throws `INVALID_CONFIGURATION` where the types were widened. Handles and hooks take the key from `widgets`, here `"streak"`. Source: src/utils/Frame.ts.

## Completion

- Every widget is one `widget()` call whose `name` matches the provider's declaration and whose schema has no default, transform, coercion or async refinement.
- Every publish call builds the value explicitly, with no spread of application objects and no `Date`.
- Layout props and helpers use `WidgetData<typeof definition>`.
- A wrong fallback fails at compile time or when the module loads, never at the first publish; a value the schema refuses or rewrites ends `invalid` when it is published.
