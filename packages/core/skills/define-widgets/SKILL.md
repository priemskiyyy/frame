---
name: define-widgets
description: "Use when describing a home screen widget for Frame with @priemskiyyy/frame: naming it so it matches the provider's own declaration, writing a schema that checks the data without changing it, keeping the data plain JSON, choosing the fallback a reset or sign-out shows, raising or lowering size limits, and typing layouts from the definition. Not for publishing or observing (frame-runtime) or choosing adapters (platform-adapters)."
metadata:
  purpose: "Teach how to describe each widget once as a native name, a schema of its final display data and a fallback, so Frame can refuse bad data before any provider sees it instead of the application checking and reshaping values by hand."
  type: core
  library: "@priemskiyyy/frame"
  library_version: "0.1.2"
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

This is the first skill: frame-runtime creates the Frame from these definitions, and each adapter skill renders their data.

## Rules

- Describe each widget with one `widget({ name, schema, fallback })` call (see Setup).
- Copy `name` from the provider's own widget declaration (see A name that differs from the native declaration).
- Let the schema check the value and never change it (see A schema that rewrites the value).
- Build every published value explicitly from your state, never by spreading an application object (see Shape the value before you publish it).
- Keep the data plain JSON, with time as epoch milliseconds (see Keep data plain JSON).
- Type layouts and helpers with `WidgetData<typeof definition>` (see Type layouts and helpers from the definition).

A widget definition says what can be shown and nothing about who draws it, so one definition serves iOS, Android and the web.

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

| Option     | What it is                                                                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`     | The widget kind the provider installs: letters and digits, starting with a letter. Renaming it renames an installed widget.                                        |
| `schema`   | Any Standard Schema, such as zod, valibot or arktype. It describes the final value that goes on the wire.                                                          |
| `fallback` | What `reset()` publishes and what a context change resets to. It is checked against the schema's output type at compile time, and `widget()` validates it at once. |

`name` must equal the name in the provider's own declaration:

- the `expo-widgets` config plugin;
- Voltra's widget `id`;
- the `react-native-android-widget` config plugin.

`widget()` returns a frozen definition. It throws `FrameError` with code `INVALID_CONFIGURATION` in three cases:

- a name outside the pattern;
- a fallback the schema refuses;
- a schema that answers the fallback with a promise.

## Core Patterns

### List definitions under the keys your app uses

Use this when you create the Frame from your definitions.

```ts
// src/frame.ts
import { Frame } from "@priemskiyyy/frame";

import { streak } from "src/widgets/streak";

export const frame = new Frame({ widgets: { streak } });

export const readStreak = () => frame.widget("streak").get();
```

- The key (`streak`) is what `frame.widget()` and the React hooks take. The `name` (`StreakWidget`) is the native kind.
- Two definitions with the same `name` in one Frame throw `INVALID_CONFIGURATION`: one native widget cannot have two owners.
- A Frame without `adapters` is valid and answers `unavailable`. platform-adapters adds them.

### Shape the value before you publish it

Use this when your application state has other field names or extra fields.

```ts
import { frame } from "src/frame";

type Habit = { title: string; streakDays: number; ownerId: string };

export const publishHabit = (habit: Habit) =>
  frame
    .widget("streak")
    .publish({ habit: habit.title, days: habit.streakDays });
```

- A publication is a complete replacement, never a merge.
- The schema must accept exactly what it is given, so build the widget value from your state explicitly.
- Frame captures the value as plain JSON with sorted keys and hands the schema and the adapter a frozen copy. Mutating your object afterwards changes nothing.

### Keep data plain JSON

Use this when a widget shows times, optional details or anything that is not a string or a number.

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

- Data holds strings, finite numbers, booleans, `null`, arrays and records only.
- Store time as epoch milliseconds, Frame's own convention, or as an ISO string. Never store a `Date`.
- A record property that is `undefined` is dropped, so optional fields are fine.
- If `expo-widgets` may host the widget, prefer optional fields to `null`. That adapter refuses data containing `null` (see expo-widget-adapter).

### Raise or lower the limits on the Frame

Use this when your values are larger than the defaults allow, or when you want tighter guardrails.

```ts
import { Frame } from "@priemskiyyy/frame";

import { streak } from "src/widgets/streak";

export const frame = new Frame({
  widgets: { streak },
  limits: { bytes: 16_384, entries: 12 },
});
```

| Limit     | Default | What it bounds                                                                                                          |
| --------- | ------- | ----------------------------------------------------------------------------------------------------------------------- |
| `depth`   | 64      | The deepest nesting of records and arrays.                                                                              |
| `nodes`   | 50000   | Every record, array and scalar below the top-level record of one value. Each entry of a timeline is counted on its own. |
| `bytes`   | 262144  | The canonical UTF-8 size of one publication, all entries of a timeline together.                                        |
| `entries` | 64      | The entries of one timeline.                                                                                            |

- The limits are Frame's guardrails, not Apple's or Android's.
- A value over a limit ends `invalid` with reason `limit-exceeded`.
- The fallback must fit the Frame's limits too, or the constructor throws.

### Type layouts and helpers from the definition

Use this when a layout, a helper or a publisher needs the widget's data type.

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

Frame publishes your value, never a transformation of it. Publishing `{ habit: " Run ", days: 1 }` through the wrong schema ends `invalid` with reason `changed-value` and an issue for `habit`. Source: src/types/UnchangedSchema.ts, src/utils/internal/validation/validateSnapshot.ts.

- A schema that keeps the type but changes the value is refused at runtime. Examples are `.trim()`, a same-type `.transform()`, and a `z.object` that strips an unknown key.
- A schema whose input and output types differ does not compile, because `UnchangedSchema` refuses it. Examples are `.default()`, `z.coerce` and a transform to another type.
- Let the schema check, with `.min(1)` or `.int()`, and shape the value in your code before publishing.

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

TypeScript accepts the wider object, but `z.object` strips `ownerId`. The outcome is `invalid` with `changed-value`, and nothing is published. Source: docs/mental-model.md#a-publication-is-a-complete-replacement.

### HIGH: Dates, class instances or functions in the data

Wrong:

```ts
import { frame } from "src/frame";

class Habit {
  habit = "Run";
  days = 0;
}

export const publishHabit = (habit: Habit) =>
  frame.widget("streak").publish(habit);
```

Correct:

```ts
import { frame } from "src/frame";

class Habit {
  habit = "Run";
  days = 0;
}

export const publishHabit = (habit: Habit) =>
  frame.widget("streak").publish({ habit: habit.habit, days: habit.days });
```

`z.date()` or a `Date` field does not type-check against `JsonRecord`. A value that slips past the types ends `invalid` with reason `not-transportable`. That includes a class instance like this one, a `Map`, a getter, a cycle and `NaN`. Publish a plain object, with epoch milliseconds or an ISO string for time. Source: docs/outcomes.md#invalid.

### HIGH: A name that differs from the native declaration

Wrong:

```ts
import { widget } from "@priemskiyyy/frame";
import { z } from "zod";

export const streak = widget({
  name: "Streak",
  schema: z.object({ days: z.number().int().nonnegative() }),
  fallback: { days: 0 },
});
```

Correct:

```ts
import { widget } from "@priemskiyyy/frame";
import { z } from "zod";

export const streak = widget({
  name: "StreakWidget",
  schema: z.object({ days: z.number().int().nonnegative() }),
  fallback: { days: 0 },
});
```

Beside a config plugin that declares `StreakWidget`, the wrong name publishes into nothing that is drawn. Voltra stores the payload under an undeclared id and resolves normally, so the outcome is `submitted`. Android lists no placements, so every publication ends `skipped`. Copy the name from the provider's configuration, letters and digits only. Source: packages/adapters/voltra-ios/README.md, packages/adapters/android-widget/README.md.

### MEDIUM: Asynchronous refinements

A schema whose `validate` answers the fallback with a promise makes `widget()` throw `INVALID_CONFIGURATION`. An async `refine` does that. The fallback must validate synchronously so it is safe on the first render. Keep widget schemas synchronous and check remote facts before you publish. Source: src/utils/widget.ts.

### MEDIUM: Calling `frame.widget()` with the native name

`frame.widget("StreakWidget")` is a type error, and throws `INVALID_CONFIGURATION` where the types were widened. Handles and hooks take the key from `widgets`, here `"streak"`. Source: src/utils/Frame.ts.

## Completion

- A search for `widget({` finds one call per widget, and each `name` matches the provider's declaration. If one differs, copy it from the config plugin or the Voltra `id`.
- No schema changes the value. Search the schemas for each of these, and move any hit into the code that builds the value:
  - `.default(` and `z.coerce`;
  - `.transform(` and `.trim()`;
  - an async `refine`.
- A search for `.publish(` finds no spread of an application object, no class instance and no `Date`. Build the value field by field, with epoch milliseconds or an ISO string for time.
- Layout props and helpers use `WidgetData<typeof definition>`. Replace any hand-written data type with it.
- `tsc` passes, and loading the module that creates the Frame does not throw. A wrong fallback fails there, at compile time or when the module loads. A value the schema refuses or rewrites still ends `invalid` when it is published, so read the outcome.
