---
name: expo-widget-adapter
description: "Use when hosting a Frame widget on the iOS home screen through expo-widgets with @priemskiyyy/frame-expo: expoWidget(definition, { sdk, render }) over import * as ExpoWidgets, writing an ExpoLayout render function with the 'widget' directive and Expo UI, its environment argument, calling frame.prepare() at launch so the extension registers the current layout, App Group and development build requirements, null values the property list refuses, timelines, reload and readback, and taps through widgetURL. Not for choosing between platforms (platform-adapters)."
metadata:
  purpose: "Teach how the Expo adapter maps Frame onto expo-widgets, what its outcomes do and do not prove, and the provider constraints Frame does not hide: a self-contained layout, a layout registered only when the adapter opens, property-list storage that cannot hold null, and a widget host that never reports placement or drawing."
  type: core
  library: "@priemskiyyy/frame-expo"
  library_version: "0.1.0"
sources:
  - src/expoWidget.ts
  - src/types/ExpoLayout.ts
  - src/types/ExpoWidgetsLike.ts
  - src/types/ExpoWidgetEnvironmentLike.ts
  - src/utils/getNullRefusal.ts
  - src/utils/constants/unavailable.ts
  - README.md
  - priemskiyyy/frame:docs/getting-started.md
  - priemskiyyy/frame:docs/recipes.md
requires:
  - "@priemskiyyy/frame#platform-adapters"
---

# Expo widgets adapter

Read platform-adapters first for how this adapter sits in a Frame's `adapters` list. The adapter draws one widget definition as an iOS home screen widget through the `expo-widgets` module your app imports. It never initializes, configures or closes `expo-widgets`.

## Setup

Set `expo-widgets` up as its documentation says: the config plugin with a widget whose name equals the definition's `name`, an App Group (`groupIdentifier`), and a development build. Expo Go cannot host these widgets.

```tsx
// src/frame.tsx
import { Frame, widget } from "@priemskiyyy/frame";
import type { WidgetData } from "@priemskiyyy/frame";
import { expoWidget } from "@priemskiyyy/frame-expo";
import type { ExpoLayout } from "@priemskiyyy/frame-expo";
import { Text, VStack } from "@expo/ui/swift-ui";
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

  return (
    <VStack>
      <Text>{props.habit}</Text>
      <Text>{`${props.days} day streak`}</Text>
    </VStack>
  );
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
  await frame.prepare();
};
```

Creating the adapter calls nothing, so it may run at module scope. Opening it calls `createWidget(name, render)`, which registers the layout with the native extension, once per opening. The extension keeps the layout it last registered until then, even after an app update, so call `frame.prepare()` at launch.

| Option   | Meaning                                                                                             |
| -------- | --------------------------------------------------------------------------------------------------- |
| `sdk`    | `import * as ExpoWidgets from "expo-widgets"`. Only `widgetsDirectory` and `createWidget` are read. |
| `render` | `ExpoLayout<TData>`: `(props, environment) => JSX.Element`, marked with the `"widget"` directive.   |

## Core Patterns

### Write a layout that stands alone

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

  if (environment.widgetFamily === "accessoryInline") {
    return <Text>{`${props.days}d`}</Text>;
  }

  return (
    <VStack>
      <Text>{props.habit}</Text>
      <Text>
        {environment.colorScheme === "dark"
          ? `${props.days} days`
          : `${props.days} days today`}
      </Text>
    </VStack>
  );
};
```

Expo's Babel preset turns the `"widget"` function into source the widget runtime evaluates alone. It renders Expo UI from its `props` and the `environment` (`widgetFamily`, `colorScheme`, `widgetRenderingMode`, `widgetContentMargins` and the rest), and sees nothing else from your module. Frame does not check the layout: one that throws there is the module's to report, and Frame sees nothing of it.

### Read what each call answers

| Frame request              | `expo-widgets` call                           | Answer                                                                                                                       |
| -------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| open                       | reads `widgetsDirectory`, then `createWidget` | `opened`, or `unavailable` when the directory is `null` (no App Group) or empty (no native side, as on Android and the web). |
| `publish(data)`            | `widget.updateSnapshot(data)`                 | `submitted` with `sdk-call-returned`; a throw is `indeterminate`.                                                            |
| `publishTimeline(entries)` | `widget.updateTimeline([{ date, props }])`    | The same. Each instant becomes a `Date`.                                                                                     |
| `reload()`                 | `widget.reload()`                             | The same. It acknowledges the request, never a render.                                                                       |
| `readback()`               | `widget.getTimeline()`                        | `read` with entries as epoch milliseconds, parsed by your schema; a throw is `failed`.                                       |

Every write and reload call is synchronous and returns nothing, so the strongest evidence is `sdk-call-returned`; only `getTimeline()` is asynchronous. The write domain is `expo:<definition name>`. The module does not say whether a widget is placed, so this adapter never answers `skipped`.

### Open a screen when the widget is tapped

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

A tap belongs to the layout, so the handle has no press handler. Carry the destination in the data, where the schema validates it and `reset()` restores the fallback's, and handle the URL in the app like any other link.

### Schedule entries and read them back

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

  return stored.status === "read" ? stored.entries : [];
};
```

The module asks WidgetKit for a new timeline after the last entry. A snapshot is a one-entry schedule stamped with the device's own clock at the time of the call, so a snapshot after a timeline replaces the schedule, and a readback after a snapshot shows device time, not Frame's `clock`. A timeline instant must fit a `Date`, or Frame refuses it as `invalid`. Readback is evidence about storage, not the screen.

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

The widget runtime evaluates the function alone, so `formatDays` does not exist there. The publish still answers `submitted` (the call returned) and the failure stays inside the widget runtime. Compute values before publishing and put them in the data, or keep the logic inside the function body. Source: README.md#what-frame-does-not-normalize, src/types/ExpoLayout.ts.

### HIGH: Skipping `prepare()` at launch

Without it the adapter opens at the first publish, and until then the extension keeps the layout an older build registered, even after an app update. Call `frame.prepare()` once when the app starts. Source: README.md#create-an-adapter.

### HIGH: Calling `expo-widgets` beside Frame

`ExpoWidgets.createWidget("StreakWidget", View).updateSnapshot(...)` elsewhere in the app registers a second layout and writes outside Frame's write domain, so Frame's record of what was submitted is wrong and equal content is answered `unchanged`. Route every write through the handle; use `{ force: true }` once if something outside Frame did change the widget. Source: packages/core/src/types/PublishOptions.ts.

### MEDIUM: Treating `unavailable` on iOS as a Frame bug

`expo-widgets reports no shared widgets directory: the App Group is not configured.` means `widgetsDirectory` is `null`: set `groupIdentifier` in the config plugin and rebuild. A build without the App Group entitlement looks the same: an unsigned simulator build cannot reach the shared storage until it is signed, ad hoc for a simulator. An empty directory means no native side, as on Android and the web. Source: src/utils/constants/unavailable.ts, docs/limitations.md#native-project-setup.

### MEDIUM: Running in Expo Go

On an iOS binary without the native module, importing `expo-widgets` throws before any adapter exists, so the whole module that creates the Frame fails to load. Use a development build. Source: README.md#create-an-adapter.

### MEDIUM: Expecting `skipped` for an unplaced widget

The module does not report placement, so publishes before the user places a widget answer `submitted`. Do not use the outcome to detect placement. Source: README.md#what-frame-does-not-normalize.

## Completion

- The definition's `name` matches the config plugin's widget, the schema has no nullable field, and `frame.prepare()` runs at launch.
- The layout carries the `"widget"` directive and uses only its props, its environment and Expo UI.
- On a development build, publishing answers `submitted` with `sdk-call-returned`, an equal publish answers `unchanged`, and `readback()` answers `read`; on Android and the web the adapter answers `unavailable`.
