---
name: android-widget-adapter
description: "Use when hosting a Frame widget on the Android home screen through react-native-android-widget with @priemskiyyy/frame-android-widget: androidWidget(definition, { sdk, render, available }) over import * as AndroidWidgets, the required available answer, an AndroidLayout render function per placed widget with light and dark trees, matching the definition name to the config plugin's widget name, skipped publications before a widget is placed, drawing widgets placed later from registerWidgetTaskHandler with frame.widget(key).get(), and why timeline, reload and readback are unavailable. Not for choosing between platforms (platform-adapters)."
metadata:
  purpose: "Teach how the Android adapter lists placed widgets, renders each one and asks the SDK to update it, what skipped, failed and indeterminate mean there, and what the application still owns: the platform answer, the widget task handler for widgets placed later, and a misspelled name that is skipped forever."
  type: core
  library: "@priemskiyyy/frame-android-widget"
  library_version: "0.1.0"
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

Read platform-adapters first for how this adapter sits in a Frame's `adapters` list. A publication is a snapshot: the adapter lists the placed widgets of one kind, renders each with your function, and asks `react-native-android-widget` to update each one. Set the SDK up as its documentation says (config plugin, widget provider, development build); Frame never initializes or configures it.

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

The definition's `name` must be the `name` of the widget in the SDK's config plugin, because the SDK looks placed widgets up by it. Creating or opening the adapter calls the SDK nothing.

| Option      | Meaning                                                                                                                                        |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk`       | `import * as AndroidWidgets from "react-native-android-widget"`. Only `getWidgetInfo` and `requestWidgetUpdateById` are called.                |
| `render`    | `AndroidLayout<TData>`: `(data, placement) => tree`, run synchronously once per placed widget before any update, given the SDK's `WidgetInfo`. |
| `available` | Required. Asked on every opening. The SDK has no platform probe and lists no widgets off Android, which would read as `skipped` forever.       |

## Core Patterns

### Read what a publish answers

| Step | The adapter calls                                                    | If it goes wrong                                                                                                   |
| ---- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 1    | `getWidgetInfo(name)`, to list the placed widgets                    | It rejects: `indeterminate`. Nothing was rendered or updated.                                                      |
| 2    | Nothing, when none is placed                                         | `skipped` with `no-placements`.                                                                                    |
| 3    | `render(data, placement)` for every placed widget, before any update | A throw: `failed`. Nothing reached an update.                                                                      |
| 4    | `requestWidgetUpdateById(...)` for each, waiting for all to settle   | One rejects: `indeterminate`. Some placements may be drawn.                                                        |
| 5    | Nothing more                                                         | `submitted` with `sdk-call-returned`. The SDK does not await the native draw, so nothing says the launcher redrew. |

Every placed widget of the kind gets the same data; `placement` is for laying out by size, not for targeting. `publishTimeline`, `reload` and `readback` answer `unavailable`: the SDK has none. The write domain is `android-widget:<name>`.

### Draw a widget placed after the last publish

```ts
// src/widgetTask.ts
import { registerWidgetTaskHandler } from "react-native-android-widget";

import { frame, renderStreak, streak } from "src/frame";

registerWidgetTaskHandler(async (props) => {
  const data = frame.widget("streak").get() ?? streak.fallback;

  props.renderWidget(renderStreak(data, props.widgetInfo));
});
```

Import this module from the Android entry file, after the module that creates the Frame. A widget placed later draws only when the app publishes again or this handler renders it, and Frame does not register the handler. Frame persists nothing: when Android starts the app's JavaScript in the background for a task, `get()` is `null` unless that process published, so the fallback is drawn. Restore and publish the last value at start if the widget should show it.

### Draw light and dark trees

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

The `dark` tree is required in the object form: the SDK's type allows `null`, but its implementation throws on it, so this adapter's type refuses it. For light only, answer the tree itself.

## Common Mistakes

### HIGH: No widget task handler

Wrong:

```ts
import { frame } from "src/frame";

export const startWidgets = async () => {
  await frame.widget("streak").publish({ habit: "Run", days: 3 });
};
```

Correct: also register the handler from "Draw a widget placed after the last publish", which renders `frame.widget("streak").get() ?? streak.fallback`.

A publish before the user placed the widget answers `skipped` and draws nothing, and a widget placed after a publish stays blank, because Android asks the task handler, not Frame, to draw a new placement. Republishing equal content does not help once a publish was `submitted`: it answers `unchanged` without a call. Source: README.md#draw-a-widget-the-app-did-not-publish-to.

### HIGH: A name that differs from the config plugin's widget

`getWidgetInfo` lists nothing for an unknown name, so every publication answers `skipped`, which looks the same as no widget placed. Copy the `name` from the config plugin. Source: README.md#what-frame-does-not-normalize.

### HIGH: `available: () => true`

Off Android the SDK's native module is a no-op that lists no widgets, so an always-available adapter answers `skipped` instead of `unavailable`, never says why, and hides any later adapter in the list. Answer `() => Platform.OS === "android"`, or keep the adapter in a `frame.android.ts(x)` platform file. Source: src/types/AndroidWidgetOptions.ts.

### HIGH: Reading `indeterminate` as `failed`

Only a throw from your `render` is `failed`. A tree the SDK cannot build, such as a `ListWidget` inside a `ListWidget`, is rejected inside `requestWidgetUpdateById` after other placements may be drawn, so it is `indeterminate`: fix the tree, and do not assume nothing changed. Source: README.md#what-frame-does-not-normalize.

### MEDIUM: Calling `requestWidgetUpdate` beside Frame

The SDK's `requestWidgetUpdate` does not await its renders and loses render errors, and a write outside the handle leaves Frame's record of what was submitted stale, so equal content is answered `unchanged`. Publish through the handle; use `{ force: true }` once after something outside Frame drew the widget. Source: README.md#what-frame-does-not-normalize.

### MEDIUM: Emulating a schedule with timers

`setInterval(() => streak.publish(...))` runs only while the app's JavaScript runs, so the widget shows whatever was drawn last the rest of the time. Publish when the data changes, read the `unavailable` outcome of `publishTimeline` and `reload`, and let the task handler draw when the system asks. Source: docs/limitations.md#what-frame-does-not-do.

## Completion

- The definition's `name` equals the config plugin's widget name, and `available` answers `Platform.OS === "android"`.
- `registerWidgetTaskHandler` renders `get() ?? fallback` with the same render function, and is imported from the Android entry file.
- On an Android development build, publishing before placement answers `skipped`, after placement `submitted` with `sdk-call-returned`, and `reload()` answers `unavailable`.
