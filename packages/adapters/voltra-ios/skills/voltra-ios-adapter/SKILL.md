---
name: voltra-ios-adapter
description: "Use when hosting a Frame widget on the iOS home screen through Voltra's payload mode with @priemskiyyy/frame-voltra-ios: voltraPayloadWidget(definition, { sdk, render, available }) over import * as VoltraClient from @use-voltra/ios-client, a render function that returns Voltra JSX for each widget family, matching the definition name to the Voltra widget id, the available option beside Android or web adapters, timelines and reload, why readback is unavailable, keeping Voltra out of web bundles, and taps through Voltra.Link. Not for Live Activities or Dynamic Widgets, which the adapter does not cover."
metadata:
  purpose: "Teach how the Voltra adapter renders Frame data into Voltra's payload and calls updateWidget, scheduleWidget and reloadWidgets in order, what its outcomes prove, and the Voltra behaviors Frame does not hide: family fallback, undeclared ids, schedules cleared by snapshots, server updates and a module that cannot load on the web."
  type: core
  library: "@priemskiyyy/frame-voltra-ios"
  library_version: "0.1.0"
sources:
  - src/voltraPayloadWidget.ts
  - src/types/VoltraPayloadOptions.ts
  - src/types/VoltraLayout.ts
  - src/types/VoltraWidgetVariants.ts
  - src/utils/attemptRender.ts
  - src/utils/constants/unavailable.ts
  - README.md
  - priemskiyyy/frame:docs/adapters.md
  - priemskiyyy/frame:docs/recipes.md
requires:
  - "@priemskiyyy/frame#platform-adapters"
---

# Voltra iOS adapter

Read platform-adapters first for how this adapter sits in a Frame's `adapters` list. The adapter publishes to an iOS home screen widget in Voltra's payload mode through the `@use-voltra/ios-client` your app already set up: the config plugin, the App Group and a widget declared with an `id` and its `supportedFamilies`. It covers payload mode on iOS only: not Dynamic Widgets, not Live Activities, not Android. Frame never initializes or configures Voltra.

## Setup

```tsx
// src/frame.ios.tsx
import { Frame, widget } from "@priemskiyyy/frame";
import type { WidgetData } from "@priemskiyyy/frame";
import { voltraPayloadWidget } from "@priemskiyyy/frame-voltra-ios";
import type { VoltraLayout } from "@priemskiyyy/frame-voltra-ios";
import * as VoltraClient from "@use-voltra/ios-client";
import { Platform } from "react-native";
import { z } from "zod";

const { Voltra } = VoltraClient;

export const streak = widget({
  name: "streak",
  schema: z.object({ habit: z.string(), days: z.number().int().nonnegative() }),
  fallback: { habit: "Run", days: 0 },
});

const renderStreak: VoltraLayout<WidgetData<typeof streak>> = (data) => ({
  systemSmall: <Voltra.Text>{`${data.days} days`}</Voltra.Text>,
  systemMedium: (
    <Voltra.VStack>
      <Voltra.Text>{data.habit}</Voltra.Text>
      <Voltra.Text>{`${data.days} day streak`}</Voltra.Text>
    </Voltra.VStack>
  ),
});

export const frame = new Frame({
  widgets: { streak },
  adapters: [
    voltraPayloadWidget(streak, {
      sdk: VoltraClient,
      render: renderStreak,
      available: () => Platform.OS === "ios",
    }),
  ],
});
```

The definition's `name` is the widget id Voltra knows, the `id` in the plugin configuration. Creating the adapter calls nothing. Keep it in an iOS platform file: Voltra has no stub, and importing `@use-voltra/ios-client` on the web is expected to throw.

| Option      | Meaning                                                                                                                                                                              |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sdk`       | `import * as VoltraClient from "@use-voltra/ios-client"`. Only `assertRunningOnApple`, `updateWidget`, `scheduleWidget` and `reloadWidgets` are called.                              |
| `render`    | `VoltraLayout<TData>`: data to Voltra JSX per family. Your code, run before every `updateWidget` and `scheduleWidget` call; a throw is answered `failed` and nothing reaches Voltra. |
| `available` | Optional. Asked on every opening. Defaults to `sdk.assertRunningOnApple()`, which logs a console error each time it answers no.                                                      |

## Core Patterns

### Read what each call answers

| Frame request              | Voltra call                                                | Answer                                                                                                  |
| -------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| open                       | `available()` or `assertRunningOnApple()`                  | `opened`, or `unavailable` with a reason and a remedy.                                                  |
| `publish(data)`            | `updateWidget(name, render(data))`                         | Resolved: `submitted` with `sdk-promise-resolved`. `render` threw: `failed`. Rejected: `indeterminate`. |
| `publishTimeline(entries)` | `scheduleWidget(name, [{ date, variants: render(data) }])` | The same. Every entry renders before the call, so one throw fails the whole timeline.                   |
| `reload()`                 | `reloadWidgets([name])`                                    | Resolved: `submitted`, an acknowledgement, never a render. Rejected: `indeterminate`.                   |
| `readback()`               | none                                                       | `unavailable`: Voltra returns nothing it stores.                                                        |

The write domain is `voltra-ios:<name>`. The adapter never calls `getActiveWidgets`, so it never answers `skipped`: `submitted` does not mean a widget is placed.

### Schedule a day ahead

```ts
import { frame } from "src/frame";

export const scheduleTomorrow = async (days: number) => {
  const now = Date.now();
  const streak = frame.widget("streak");

  const scheduled = await streak.publishTimeline([
    { at: now, data: { habit: "Run", days } },
    { at: now + 24 * 60 * 60 * 1000, data: { habit: "Run", days: days + 1 } },
  ]);

  return scheduled.status;
};
```

In Voltra 2.3.2 `updateWidget` also clears the scheduled timeline, so a snapshot after a timeline replaces the schedule. Voltra builds local timelines with the WidgetKit policy `never`: after the last entry WidgetKit asks for nothing until a reload. WidgetKit's refresh budget applies to every reload.

### Open a screen when the widget is tapped

```tsx
import { widget } from "@priemskiyyy/frame";
import type { WidgetData } from "@priemskiyyy/frame";
import type { VoltraLayout } from "@priemskiyyy/frame-voltra-ios";
import * as VoltraClient from "@use-voltra/ios-client";
import { z } from "zod";

export const streak = widget({
  name: "streak",
  schema: z.object({
    habit: z.string(),
    days: z.number().int().nonnegative(),
    url: z.url(),
  }),
  fallback: { habit: "Run", days: 0, url: "myapp://streak" },
});

export const renderStreak: VoltraLayout<WidgetData<typeof streak>> = (
  data,
) => ({
  systemSmall: (
    <VoltraClient.Voltra.Link destination={data.url}>
      <VoltraClient.Voltra.Text>{`${data.days} days`}</VoltraClient.Voltra.Text>
    </VoltraClient.Voltra.Link>
  ),
});
```

Put the destination in the data so the schema validates it. The adapter passes none of Voltra's options, so per-update and per-entry deep links (`deepLinkUrl`) are not mapped.

## Common Mistakes

### HIGH: A render function that skips declared families

Wrong:

```tsx
import type { WidgetData } from "@priemskiyyy/frame";
import type { VoltraLayout } from "@priemskiyyy/frame-voltra-ios";
import * as VoltraClient from "@use-voltra/ios-client";

import type { streak } from "src/frame";

export const renderStreak: VoltraLayout<WidgetData<typeof streak>> = (
  data,
) => ({
  systemSmall: (
    <VoltraClient.Voltra.Text>{`${data.days} days`}</VoltraClient.Voltra.Text>
  ),
});
```

Correct:

```tsx
import type { WidgetData } from "@priemskiyyy/frame";
import type { VoltraLayout } from "@priemskiyyy/frame-voltra-ios";
import * as VoltraClient from "@use-voltra/ios-client";

import type { streak } from "src/frame";

export const renderStreak: VoltraLayout<WidgetData<typeof streak>> = (
  data,
) => ({
  systemSmall: (
    <VoltraClient.Voltra.Text>{`${data.days} days`}</VoltraClient.Voltra.Text>
  ),
  systemMedium: (
    <VoltraClient.Voltra.Text>{`${data.days} day streak`}</VoltraClient.Voltra.Text>
  ),
});
```

Frame does not check `render`'s families against the widget's `supportedFamilies`. For a placed family without a variant, Voltra 2.3.2 shows the first variant it finds in the order `systemMedium`, `systemSmall`, `systemLarge`, `systemExtraLarge`, `accessoryRectangular`, `accessoryCircular`, `accessoryInline`, and an empty object shows nothing. Return one variant per declared family. Source: README.md#what-frame-does-not-normalize.

### HIGH: A name that is not the Voltra widget id

Nothing checks that a widget with the definition's `name` is declared. Voltra stores the payload under the id and reloads the kind derived from it, so an undeclared name resolves normally, answers `submitted`, and displays nothing. Copy the `id` from the plugin configuration. Source: README.md#what-frame-does-not-normalize.

### HIGH: Importing Voltra where the web bundle loads it

A shared module that imports `@use-voltra/ios-client` throws when the web build loads it. Create the Voltra adapter in `frame.ios.ts(x)` and give the default file a Frame without it. Source: README.md#what-frame-does-not-normalize, docs/adapters.md#when-a-provider-cannot-be-imported.

### MEDIUM: Relying on the default probe beside other platforms

Without `available`, every opening off Apple calls `assertRunningOnApple()`, which logs `Voltra is available only on iOS!` with `console.error`; a development build shows it as an error toast on every Android or web opening. When the Frame lists other platforms' adapters, pass `available: () => Platform.OS === "ios"` and the probe is never called. Source: README.md#capabilities.

### MEDIUM: Reading `failed` and `indeterminate` the wrong way round

`failed` only means your `render` threw before any call. Voltra renders your JSX to its payload inside `updateWidget`, so a tree Voltra cannot render rejects there and is `indeterminate`, as is a build without the native module (`NativeVoltra is not available`). Treat `indeterminate` as unknown and fix the tree or the build. Source: README.md#how-a-call-is-mapped.

### MEDIUM: Expecting readback

`readback()` always answers `unavailable` on this adapter; `getActiveWidgets` lists placements, not content. Keep the value you published in your own state if you need it. Source: README.md#capabilities.

### MEDIUM: A widget with `serverUpdate` in its plugin configuration

Once the server has answered, Voltra builds the timeline from the server and replaces the stored local payload; it falls back to the local payload only while no server content was ever fetched. Frame still answers `submitted`, because the call returned. Do not mix server updates and Frame publications on one widget without deciding which wins. Source: README.md#what-frame-does-not-normalize.

## Completion

- The definition's `name` equals the Voltra widget `id`, and `render` returns a variant for every declared family.
- The Voltra adapter lives in an iOS platform file and passes `available` when other platforms' adapters exist.
- On an iOS development build, publishing answers `submitted` with `sdk-promise-resolved`, `reload()` answers `submitted`, and `readback()` answers `unavailable`.
