---
name: expo-widget-adapter
description: "Use when hosting a Frame widget on the iOS home screen through expo-widgets with @priemskiyyy/frame-expo: creating the adapter over the expo-widgets module, writing a self-contained widget layout with Expo UI, making the widget extension pick up a new layout after an app update, App Group and development build setup, keeping null out of the data, schedules, redraws and readback, and opening a screen from a tap. Not for choosing between platforms (platform-adapters)."
metadata:
  purpose: "Teach how the Expo adapter maps Frame onto expo-widgets, what its outcomes do and do not prove, and the provider constraints Frame does not hide: a self-contained layout, a layout registered only when the adapter opens, property-list storage that cannot hold null, and a widget host that never reports placement or drawing."
  type: core
  library: "@priemskiyyy/frame-expo"
  library_version: "0.2.1"
sources:
  - src/expoWidget.ts
  - src/types/ExpoLayout.ts
  - src/types/ExpoWidgetsLike.ts
  - src/types/ExpoWidgetEnvironmentLike.ts
  - src/types/ExpoWidgetOptions.ts
  - src/utils/getInitialProps.ts
  - src/utils/getNullRefusal.ts
  - src/utils/constants/unavailable.ts
  - README.md
  - priemskiyyy/frame:docs/getting-started.md
  - priemskiyyy/frame:docs/recipes.md
requires:
  - "@priemskiyyy/frame#platform-adapters"
---

# Expo widgets adapter

Read platform-adapters first for how this adapter sits in a Frame's `adapters` list.

## Rules

- Answer `available` with `() => Platform.OS === "ios"`. `expo-widgets` draws on Android too, where it drops schedules and reads nothing back, so this adapter would take the widget from the Android adapter.
- Use this version with Expo SDK 58. On SDK 57 install `@priemskiyyy/frame@0.1` and `@priemskiyyy/frame-expo@0.1`, which have no `available` option.
- Give the definition the `name` of the config plugin's widget, and build with an App Group in a development build (see Setup).
- Call `frame.prepare()` at launch (see Skipping prepare() at launch).
- Write the layout as a self-contained `"widget"` function that uses only its props, its environment and Expo UI (see Write a layout that stands alone).
- Keep `null` out of the data; use optional fields instead (see null in the widget's data).
- Route every write through the handle, never through `expo-widgets` directly (see Calling expo-widgets beside Frame).
- Carry a tap destination in the data and attach it with `widgetURL` (see Open a screen when the widget is tapped).

The adapter draws one widget definition as an iOS home screen widget through the `expo-widgets` module your app imports. It never initializes, configures or closes `expo-widgets`.

## Setup

Set `expo-widgets` up as its documentation says:

- the config plugin, with a widget whose name equals the definition's `name`;
- an App Group (`groupIdentifier`);
- a development build. Expo Go cannot host these widgets.

```tsx
// src/frame.tsx
import { Frame, widget } from "@priemskiyyy/frame";
import type { WidgetData } from "@priemskiyyy/frame";
import { expoWidget } from "@priemskiyyy/frame-expo";
import type { ExpoLayout } from "@priemskiyyy/frame-expo";
import { Text, VStack } from "@expo/ui/swift-ui";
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

export const StreakView: ExpoLayout<WidgetData<typeof streak>> = (props) => {
  "widget";

  return (
    <VStack>
      <Text>{props.habit}</Text>
      <Text>{`${props.days} day streak`}</Text>
    </VStack>
  );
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
  await frame.prepare();
};
```

Creating the adapter calls nothing, so it may run at module scope. Opening it calls `createWidget(name, render, fallback)`, which registers the layout with the native extension, and the fallback as what a widget draws before the first publication, once per opening. A fallback that holds `null` is left out. The extension keeps the layout it last registered until then, even after an app update, so call `frame.prepare()` at launch.

| Option      | Meaning                                                                                                           |
| ----------- | ----------------------------------------------------------------------------------------------------------------- |
| `sdk`       | `import * as ExpoWidgets from "expo-widgets"`. Only `widgetsDirectory` and `createWidget` are read.               |
| `render`    | `ExpoLayout<TData>`: `(props, environment) => JSX.Element`, marked with the `"widget"` directive.                 |
| `available` | `() => Platform.OS === "ios"`. Asked each time Frame opens the adapter; on `false` nothing of the module is read. |

What each Frame request calls and answers:

| Frame request              | `expo-widgets` call                                             | Answer                                                                                                                                   |
| -------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| open                       | asks `available`, reads `widgetsDirectory`, then `createWidget` | `opened`, or `unavailable` when `available` says no, or the directory is `null` (no App Group) or empty (no native side, as on the web). |
| `publish(data)`            | `widget.updateSnapshot(data)`                                   | `submitted` with `sdk-call-returned`. A throw is `indeterminate`.                                                                        |
| `publishTimeline(entries)` | `widget.updateTimeline([{ date, props }])`                      | The same. Each instant becomes a `Date`.                                                                                                 |
| `reload()`                 | `widget.reload()`                                               | The same. It acknowledges the request, never a render.                                                                                   |
| `readback()`               | `widget.getTimeline()`                                          | `read` with entries as epoch milliseconds, parsed by your schema. A throw is `failed`.                                                   |

- Every write and reload call is synchronous and returns nothing, so the strongest evidence is `sdk-call-returned`. Only `getTimeline()` is asynchronous.
- The write domain is `expo:<definition name>`.
- The module does not say whether a widget is placed, so this adapter never answers `skipped`.

## Core Patterns

### Write a layout that stands alone

Use this when you write the layout for each widget family and color scheme.

```tsx
import type { WidgetData } from "@priemskiyyy/frame";
import type { ExpoLayout } from "@priemskiyyy/frame-expo";
import { Text, VStack } from "@expo/ui/swift-ui";

import type { streak } from "src/frame";

export const StreakView: ExpoLayout<WidgetData<typeof streak>> = (
  props,
  environment,
) => {
  "widget";

  const isInline = environment.widgetFamily === "accessoryInline";
  const isDark = environment.colorScheme === "dark";

  if (isInline) {
    return <Text>{`${props.days}d`}</Text>;
  }

  return (
    <VStack>
      <Text>{props.habit}</Text>
      <Text>{isDark ? `${props.days} days` : `${props.days} days today`}</Text>
    </VStack>
  );
};
```

- Expo's Babel preset turns the `"widget"` function into source the widget runtime evaluates alone. It sees nothing else from your module.
- It renders Expo UI from its `props` and its `environment`.
- The environment has fields such as these:
  - `widgetFamily`;
  - `colorScheme`;
  - `widgetRenderingMode`;
  - `widgetContentMargins`.
- Frame does not check the layout. One that throws there is the module's to report, and Frame sees nothing of it.

### Open a screen when the widget is tapped

Use this when tapping the widget should open a screen in the app.

```tsx
import { widget } from "@priemskiyyy/frame";
import type { WidgetData } from "@priemskiyyy/frame";
import type { ExpoLayout } from "@priemskiyyy/frame-expo";
import { Text, VStack } from "@expo/ui/swift-ui";
import { widgetURL } from "@expo/ui/swift-ui/modifiers";
import { z } from "zod";

export const streak = widget({
  name: "StreakWidget",
  schema: z.object({
    habit: z.string(),
    days: z.number().int().nonnegative(),
    url: z.url(),
  }),
  fallback: { habit: "Run", days: 0, url: "myapp://streak" },
});

export const StreakView: ExpoLayout<WidgetData<typeof streak>> = (props) => {
  "widget";

  return (
    <VStack modifiers={[widgetURL(props.url)]}>
      <Text>{`${props.days} day streak`}</Text>
    </VStack>
  );
};
```

- A tap belongs to the layout, so the handle has no press handler.
- Carry the destination in the data, where the schema validates it and `reset()` restores the fallback's.
- Handle the URL in the app like any other link.

### Schedule entries and read them back

Use this when the widget should change at set times, or you need to see what is stored.

```ts
import { frame } from "src/frame";

export const scheduleAndCheck = async (days: number) => {
  const now = Date.now();
  const streak = frame.widget("streak");

  await streak.publishTimeline([
    { at: now, data: { habit: "Run", days } },
    { at: now + 60 * 60 * 1000, data: { habit: "Run", days: days + 1 } },
  ]);

  const stored = await streak.readback();
  const isRead = stored.status === "read";

  if (!isRead) {
    return stored.status;
  }

  return stored.entries;
};
```

- The module asks WidgetKit for a new timeline after the last entry.
- A snapshot is a one-entry schedule stamped with the device's own clock at the time of the call. A snapshot after a timeline replaces the schedule, and a readback after a snapshot shows device time, not Frame's `clock`.
- A timeline instant must fit a `Date`, or Frame refuses it as `invalid`.
- Readback is evidence about storage, not the screen. A readback that is not `read` answers its status instead of an empty list, because a failed read says nothing about what is stored.

## Common Mistakes

### HIGH: `null` in the widget's data

Wrong:

```ts
import { widget } from "@priemskiyyy/frame";
import { z } from "zod";

export const streak = widget({
  name: "StreakWidget",
  schema: z.object({ habit: z.string(), lastRun: z.string().nullable() }),
  fallback: { habit: "Run", lastRun: null },
});
```

Correct:

```ts
import { widget } from "@priemskiyyy/frame";
import { z } from "zod";

export const streak = widget({
  name: "StreakWidget",
  schema: z.object({ habit: z.string(), lastRun: z.string().optional() }),
  fallback: { habit: "Run" },
});
```

`expo-widgets` stores widget data as a property list, which cannot hold `null`. The adapter refuses any value containing it as `failed`, naming the path, before any call, so even `reset()` of a fallback with `null` fails. An `undefined` field is dropped by Frame, so optional fields travel. Source: README.md#what-frame-does-not-normalize, src/utils/getNullRefusal.ts.

### HIGH: A layout that reaches outside its own body

Wrong:

```tsx
import type { WidgetData } from "@priemskiyyy/frame";
import type { ExpoLayout } from "@priemskiyyy/frame-expo";
import { Text } from "@expo/ui/swift-ui";

import type { streak } from "src/frame";

const formatDays = (days: number) => `${days} day streak`;

export const StreakView: ExpoLayout<WidgetData<typeof streak>> = (props) => {
  "widget";

  return <Text>{formatDays(props.days)}</Text>;
};
```

Correct:

```tsx
import type { WidgetData } from "@priemskiyyy/frame";
import type { ExpoLayout } from "@priemskiyyy/frame-expo";
import { Text } from "@expo/ui/swift-ui";

import type { streak } from "src/frame";

export const StreakView: ExpoLayout<WidgetData<typeof streak>> = (props) => {
  "widget";

  return <Text>{`${props.days} day streak`}</Text>;
};
```

The widget runtime evaluates the function alone, so `formatDays` does not exist there. The publish still answers `submitted`, because the call returned, and the failure stays inside the widget runtime. Compute values before publishing and put them in the data, or keep the logic inside the function body. Source: README.md#what-frame-does-not-normalize, src/types/ExpoLayout.ts.

### HIGH: Skipping `prepare()` at launch

Wrong:

```ts
export const startApp = async (loadHabits: () => Promise<void>) => {
  await loadHabits();
};
```

Correct:

```ts
import { frame } from "src/frame";

export const startApp = (loadHabits: () => Promise<void>) =>
  Promise.all([frame.prepare(), loadHabits()]);
```

Without it the adapter opens at the first publish, and until then the extension keeps the layout an older build registered, even after an app update. Call `frame.prepare()` once when the app starts; it never rejects. Source: README.md#create-an-adapter.

### HIGH: Calling `expo-widgets` beside Frame

Wrong:

```ts
import * as ExpoWidgets from "expo-widgets";

import { StreakView } from "src/frame";

export const publishDays = (days: number) => {
  ExpoWidgets.createWidget("StreakWidget", StreakView).updateSnapshot({
    habit: "Run",
    days,
  });
};
```

Correct:

```ts
import { frame } from "src/frame";

export const publishDays = (days: number) =>
  frame.widget("streak").publish({ habit: "Run", days });
```

The direct call registers a second layout and writes outside Frame's write domain, so Frame's record of what was submitted is wrong and equal content is answered `unchanged`. Route every write through the handle; use `{ force: true }` once if something outside Frame did change the widget. Source: packages/core/src/types/PublishOptions.ts.

### MEDIUM: Treating `unavailable` on iOS as a Frame bug

`expo-widgets reports no shared widgets directory: the App Group is not configured.` means `widgetsDirectory` is `null`: set `groupIdentifier` in the config plugin and rebuild. A build without the App Group entitlement looks the same: an unsigned simulator build cannot reach the shared storage until it is signed, ad hoc for a simulator. An empty directory means no native side, as on the web. `The application said the widgets of expo-widgets are not available here.` means `available` answered `false`. Source: src/utils/constants/unavailable.ts, docs/limitations.md#native-project-setup.

### MEDIUM: Running in Expo Go

On a binary without the native module, importing `expo-widgets` throws before any adapter exists, so the whole module that creates the Frame fails to load. Use a development build. Source: README.md#create-an-adapter.

### MEDIUM: Expecting `skipped` for an unplaced widget

The module does not report placement, so publishes before the user places a widget answer `submitted`. Do not use the outcome to detect placement. Source: README.md#what-frame-does-not-normalize.

## Completion

- The definition's `name` matches the config plugin's widget, and a search of the schemas finds no `.nullable()` or `null` fallback. Copy the name from the plugin, and turn each nullable field into an optional one.
- A search for `prepare()` finds one call in the startup code. Add it if missing.
- The layout carries the `"widget"` directive and uses only its props, its environment and Expo UI. Inline any helper it calls into its body.
- A search for `createWidget(` and `updateSnapshot(` outside the adapter finds nothing. Replace each direct call with a publish through the handle.
- On a development build, publishing answers `submitted` with `sdk-call-returned`. An equal publish then answers `unchanged`, and `readback()` answers `read`. On Android and the web the adapter answers `unavailable`. If iOS answers `unavailable`, check the App Group and the signing.
