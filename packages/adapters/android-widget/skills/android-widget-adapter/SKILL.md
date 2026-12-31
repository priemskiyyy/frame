---
name: android-widget-adapter
description: "Use when hosting a Frame widget on the Android home screen through react-native-android-widget with @priemskiyyy/frame-android-widget: creating the adapter over the SDK and telling it when it runs on Android, rendering each placed widget with light and dark trees, matching the definition name to the config plugin's widget, publishes skipped before a widget is placed, drawing widgets placed later from the widget task handler, and why schedules, redraws and readback are missing. Not for choosing between platforms (platform-adapters)."
metadata:
  purpose: "Teach how the Android adapter lists placed widgets, renders each one and asks the SDK to update it, what skipped, failed and indeterminate mean there, and what the application still owns: the platform answer, the widget task handler for widgets placed later, and a misspelled name that is skipped forever."
  type: core
  library: "@priemskiyyy/frame-android-widget"
  library_version: "0.2.2"
sources:
  - src/androidWidget.ts
  - src/types/AndroidWidgetOptions.ts
  - src/types/AndroidLayout.ts
  - src/types/WidgetRepresentationLike.ts
  - src/utils/publishToPlacements.ts
  - src/utils/attemptRender.ts
  - src/utils/constants/unavailable.ts
  - README.md
  - priemskiyyy/frame:docs/limitations.md
requires:
  - "@priemskiyyy/frame#platform-adapters"
---

# Android widget adapter

Read platform-adapters first for how this adapter sits in a Frame's `adapters` list.

## Rules

- Give the definition the `name` of the config plugin's widget (see A name that differs from the config plugin's widget).
- Answer `available: () => Platform.OS === "android"` (see An adapter that is always available).
- Register a widget task handler that renders `frame.widget(key).get()`, or the fallback, with the same render function (see Draw a widget placed after the last publish).
- Read `failed` as your render throwing, and `indeterminate` as the SDK rejecting (see Reading indeterminate as failed).
- Publish when the data changes, and never emulate a schedule with timers (see Emulating a schedule with timers).

A publication is a snapshot: the adapter lists the placed widgets of one kind, renders each with your function, and asks `react-native-android-widget` to update each one. Set the SDK up as its documentation says, with the config plugin, the widget provider and a development build. Frame never initializes or configures it.

## Setup

```tsx
// src/frame.tsx
import { Frame, widget } from "@priemskiyyy/frame";
import type { WidgetData } from "@priemskiyyy/frame";
import { androidWidget } from "@priemskiyyy/frame-android-widget";
import type { AndroidLayout } from "@priemskiyyy/frame-android-widget";
import { Platform } from "react-native";
import * as AndroidWidgets from "react-native-android-widget";
import { FlexWidget, TextWidget } from "react-native-android-widget";
import { z } from "zod";

export const streak = widget({
  name: "StreakWidget",
  schema: z.object({ habit: z.string(), days: z.number().int().nonnegative() }),
  fallback: { habit: "Run", days: 0 },
});

export const renderStreak: AndroidLayout<WidgetData<typeof streak>> = (
  data,
  placement,
) => (
  <FlexWidget
    style={{
      flexDirection: placement.width > placement.height ? "row" : "column",
    }}
  >
    <TextWidget text={data.habit} />
    <TextWidget text={`${data.days} days`} />
  </FlexWidget>
);

export const frame = new Frame({
  widgets: { streak },
  adapters: [
    androidWidget(streak, {
      sdk: AndroidWidgets,
      render: renderStreak,
      available: () => Platform.OS === "android",
    }),
  ],
});
```

- The definition's `name` must be the `name` of the widget in the SDK's config plugin, because the SDK looks placed widgets up by it.
- Creating or opening the adapter calls the SDK nothing.

| Option      | Meaning                                                                                                                                                              |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk`       | `import * as AndroidWidgets from "react-native-android-widget"`. Only `getWidgetInfo` and `requestWidgetUpdateById` are called.                                      |
| `render`    | `AndroidLayout<TData>`: `(data, placement) => tree`, run synchronously once per placed widget before any update, given the `WidgetInfo` of the SDK version you pass. |
| `available` | Required. Asked on every opening. The SDK has no platform probe and lists no widgets off Android, which would read as `skipped` forever.                             |

What a publish does, step by step:

| Step | The adapter calls                                                    | If it goes wrong                                                                                                   |
| ---- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 1    | `getWidgetInfo(name)`, to list the placed widgets                    | It rejects: `indeterminate`. Nothing was rendered or updated.                                                      |
| 2    | Nothing, when none is placed                                         | `skipped` with `no-placements`.                                                                                    |
| 3    | `render(data, placement)` for every placed widget, before any update | A throw: `failed`. Nothing reached an update.                                                                      |
| 4    | `requestWidgetUpdateById(...)` for each, waiting for all to settle   | One rejects: `indeterminate`. Some placements may be drawn.                                                        |
| 5    | Nothing more                                                         | `submitted` with `sdk-call-returned`. The SDK does not await the native draw, so nothing says the launcher redrew. |

- Every placed widget of the kind gets the same data. `placement` is for laying out by size, not for targeting.
- `publishTimeline`, `reload` and `readback` all answer unavailable: the SDK has none.
- The write domain is `android-widget:<name>`.

## Core Patterns

### Draw a widget placed after the last publish

Use this in every app with this adapter, so a widget the user places later is not blank.

```ts
// src/widgetTask.ts
import { registerWidgetTaskHandler } from "react-native-android-widget";

import { frame, renderStreak, streak } from "src/frame";

registerWidgetTaskHandler(async (props) => {
  const data = frame.widget("streak").get() ?? streak.fallback;

  props.renderWidget(renderStreak(data, props.widgetInfo));
});
```

- Import this module from the Android entry file, after the module that creates the Frame.
- A widget placed later draws only when the app publishes again or this handler renders it, and Frame does not register the handler.
- Frame persists nothing. When Android starts the app's JavaScript in the background for a task, `get()` is `null` unless that process published, so the fallback is drawn.
- Restore and publish the last value at start if the widget should show it.

### Draw light and dark trees

Use this when the widget should follow the launcher's light or dark theme.

```tsx
import type { WidgetData } from "@priemskiyyy/frame";
import type { AndroidLayout } from "@priemskiyyy/frame-android-widget";
import { TextWidget } from "react-native-android-widget";

import type { streak } from "src/frame";

export const renderStreak: AndroidLayout<WidgetData<typeof streak>> = (
  data,
) => ({
  light: <TextWidget text={`${data.days} days`} style={{ color: "#1A1A1A" }} />,
  dark: <TextWidget text={`${data.days} days`} style={{ color: "#F2F2F2" }} />,
});
```

- The `dark` tree is required in the object form. The SDK's type allows `null`, but its implementation throws on it, so this adapter's type refuses it.
- For light only, answer the tree itself.

## Common Mistakes

### HIGH: No widget task handler

Wrong:

```ts
import { frame } from "src/frame";

export const startWidgets = async () => {
  await frame.widget("streak").publish({ habit: "Run", days: 3 });
};
```

Correct:

```ts
import { registerWidgetTaskHandler } from "react-native-android-widget";

import { frame, renderStreak, streak } from "src/frame";

registerWidgetTaskHandler(async (props) => {
  const data = frame.widget("streak").get() ?? streak.fallback;

  props.renderWidget(renderStreak(data, props.widgetInfo));
});
```

A publish before the user placed the widget answers `skipped` and draws nothing, and a widget placed after a publish stays blank, because Android asks the task handler, not Frame, to draw a new placement. Republishing equal content does not help once a publish was `submitted`: it answers `unchanged` without a call. Source: README.md#draw-a-widget-the-app-did-not-publish-to.

### HIGH: A name that differs from the config plugin's widget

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

Beside a config plugin that declares `StreakWidget`, `getWidgetInfo` lists nothing for the wrong name, so every publication answers `skipped`, which looks the same as no widget placed. Copy the `name` from the config plugin. Source: README.md#what-frame-does-not-normalize.

### HIGH: An adapter that is always available

Wrong:

```tsx
import { androidWidget } from "@priemskiyyy/frame-android-widget";
import * as AndroidWidgets from "react-native-android-widget";

import { renderStreak, streak } from "src/frame";

export const androidAdapter = androidWidget(streak, {
  sdk: AndroidWidgets,
  render: renderStreak,
  available: () => true,
});
```

Correct:

```tsx
import { androidWidget } from "@priemskiyyy/frame-android-widget";
import { Platform } from "react-native";
import * as AndroidWidgets from "react-native-android-widget";

import { renderStreak, streak } from "src/frame";

export const androidAdapter = androidWidget(streak, {
  sdk: AndroidWidgets,
  render: renderStreak,
  available: () => Platform.OS === "android",
});
```

Off Android the SDK's native module is a no-op that lists no widgets, so an always-available adapter answers `skipped` instead of `unavailable`, never says why, and hides any later adapter in the list. Answer `() => Platform.OS === "android"`, or keep the adapter in a `frame.android.tsx` platform file. Source: src/types/AndroidWidgetOptions.ts.

### HIGH: Reading `indeterminate` as `failed`

Wrong:

```ts
import type { PublicationOutcome } from "@priemskiyyy/frame";

import { frame } from "src/frame";

const messages = {
  submitted: "Sent to the widgets",
  unchanged: "The widgets already have this value",
  superseded: "A newer update carries the value",
  skipped: "No widget is placed yet",
  invalid: "Frame refused the value",
  unavailable: "Widgets cannot be shown here",
  failed: "Nothing changed on the widgets",
  indeterminate: "Nothing changed on the widgets",
  blocked: "An earlier update has not answered yet",
  expired: "The account changed before this was sent",
  disposed: "Widgets are shut down",
} satisfies Record<PublicationOutcome["status"], string>;

export const describePublish = async (days: number) => {
  const { status } = await frame
    .widget("streak")
    .publish({ habit: "Run", days });

  return messages[status];
};
```

Correct:

```ts
import type { PublicationOutcome } from "@priemskiyyy/frame";

import { frame } from "src/frame";

const messages = {
  submitted: "Sent to the widgets",
  unchanged: "The widgets already have this value",
  superseded: "A newer update carries the value",
  skipped: "No widget is placed yet",
  invalid: "Frame refused the value",
  unavailable: "Widgets cannot be shown here",
  failed: "Nothing changed on the widgets",
  indeterminate: "Some widgets may show the new value",
  blocked: "An earlier update has not answered yet",
  expired: "The account changed before this was sent",
  disposed: "Widgets are shut down",
} satisfies Record<PublicationOutcome["status"], string>;

export const describePublish = async (days: number) => {
  const { status } = await frame
    .widget("streak")
    .publish({ habit: "Run", days });

  return messages[status];
};
```

Only a throw from your `render` is `failed`. A tree the SDK cannot build, such as a `ListWidget` inside a `ListWidget`, is rejected inside the update call after other placements may be drawn, so it is `indeterminate`: fix the tree, and do not assume nothing changed. Source: README.md#what-frame-does-not-normalize.

### MEDIUM: Calling `requestWidgetUpdate` beside Frame

The SDK's `requestWidgetUpdate` does not await its renders and loses render errors. A write outside the handle also leaves Frame's record of what was submitted stale, so equal content is answered `unchanged`. Publish through the handle; use `{ force: true }` once after something outside Frame drew the widget. Source: README.md#what-frame-does-not-normalize.

### MEDIUM: Emulating a schedule with timers

`setInterval(() => streak.publish(...))` runs only while the app's JavaScript runs, so the rest of the time the widget shows whatever was drawn last. Publish when the data changes, read the `unavailable` outcome of `publishTimeline` and `reload`, and let the task handler draw when the system asks. Source: docs/limitations.md#what-frame-does-not-do.

## Completion

- The definition's `name` equals the config plugin's widget name. If every publish answers `skipped` with a widget placed, copy the name from the plugin.
- `available` answers `Platform.OS === "android"`. Replace any `() => true`.
- A search for `registerWidgetTaskHandler` finds one call that renders `get() ?? fallback` with the same render function, in a module the Android entry file imports. Add it if missing.
- On an Android development build, publishing before placement answers `skipped`, and after placement `submitted` with `sdk-call-returned`. `reload()` answers `unavailable`. If a newly placed widget stays blank, check the task handler.
