---
name: platform-adapters
description: "Use when deciding which Frame adapters host a widget on iOS, Android and the web: ordering the adapters list so one Frame serves every platform, answering available for providers without a platform probe, platform file extensions (frame.ios.ts) for SDKs that cannot be imported everywhere, a Frame with no adapters for web or server builds, reading unavailable reasons and remediation, finding which adapter hosts a widget, and which operations (timeline, reload, readback) each provider offers. Not for one provider's details (expo-widget-adapter, voltra-ios-adapter, android-widget-adapter)."
metadata:
  purpose: "Teach how a Frame picks the first adapter that can work in the current runtime, so application code publishes through one handle on every platform and reads unavailable outcomes instead of branching on the platform or calling a provider that is not there."
  type: core
  library: "@priemskiyyy/frame"
  library_version: "0.1.0"
sources:
  - src/utils/internal/widgets/WidgetHost.ts
  - src/utils/internal/widgets/getUnavailableAnswer.ts
  - src/utils/internal/options/resolveAdapters.ts
  - src/types/FrameOptions.ts
  - priemskiyyy/frame:docs/adapters.md
  - priemskiyyy/frame:docs/timelines.md
  - priemskiyyy/frame:docs/limitations.md
requires:
  - frame-runtime
---

# Host widgets on each platform

Read frame-runtime first. A Frame takes an ordered list of adapters, and each widget is hosted by the first of its adapters whose `open` answers a session. The handle and its types are the same whichever adapter hosts it, so publishing code never branches on the platform.

## Setup

```tsx
// src/frame.tsx
import { Frame, widget } from "@priemskiyyy/frame";
import type { WidgetData } from "@priemskiyyy/frame";
import { androidWidget } from "@priemskiyyy/frame-android-widget";
import type { AndroidLayout } from "@priemskiyyy/frame-android-widget";
import { expoWidget } from "@priemskiyyy/frame-expo";
import type { ExpoLayout } from "@priemskiyyy/frame-expo";
import { Text } from "@expo/ui/swift-ui";
import * as ExpoWidgets from "expo-widgets";
import { Platform } from "react-native";
import * as AndroidWidgets from "react-native-android-widget";
import { TextWidget } from "react-native-android-widget";
import { z } from "zod";

export const streak = widget({
  name: "StreakWidget",
  schema: z.object({ habit: z.string(), days: z.number().int().nonnegative() }),
  fallback: { habit: "Run", days: 0 },
});

type StreakData = WidgetData<typeof streak>;

const StreakView: ExpoLayout<StreakData> = (props) => {
  "widget";

  return <Text>{`${props.days} days`}</Text>;
};

const StreakCard: AndroidLayout<StreakData> = (data) => (
  <TextWidget text={`${data.days} days`} />
);

export const frame = new Frame({
  widgets: { streak },
  adapters: [
    expoWidget(streak, { sdk: ExpoWidgets, render: StreakView }),
    androidWidget(streak, {
      sdk: AndroidWidgets,
      render: StreakCard,
      available: () => Platform.OS === "android",
    }),
  ],
});
```

On iOS the Expo adapter opens and the Android adapter is never opened. On Android `expo-widgets` reports no shared directory, so the Expo adapter answers `unavailable` and the Android adapter is tried. On the web both answer `unavailable`, and every request answers `unavailable` with both reasons. `adapters` is typed by `widgets`: an adapter for a widget the Frame does not list is a type error, and throws `INVALID_CONFIGURATION` where the types were widened.

## Core Patterns

### Keep a provider that cannot be imported out of a bundle

```tsx
// src/frame.ios.tsx
import { Frame, widget } from "@priemskiyyy/frame";
import { voltraPayloadWidget } from "@priemskiyyy/frame-voltra-ios";
import * as VoltraClient from "@use-voltra/ios-client";
import { z } from "zod";

export const streak = widget({
  name: "streak",
  schema: z.object({ habit: z.string(), days: z.number().int().nonnegative() }),
  fallback: { habit: "Run", days: 0 },
});

export const frame = new Frame({
  widgets: { streak },
  adapters: [
    voltraPayloadWidget(streak, {
      sdk: VoltraClient,
      render: (data) => ({
        systemSmall: (
          <VoltraClient.Voltra.Text>{`${data.days} days`}</VoltraClient.Voltra.Text>
        ),
      }),
    }),
  ],
});
```

```ts
// src/frame.ts
import { Frame, widget } from "@priemskiyyy/frame";
import { z } from "zod";

export const streak = widget({
  name: "streak",
  schema: z.object({ habit: z.string(), days: z.number().int().nonnegative() }),
  fallback: { habit: "Run", days: 0 },
});

export const frame = new Frame({ widgets: { streak } });
```

Metro resolves `frame.ios.tsx` on iOS and `frame.ts` everywhere else. Whether an SDK can be imported where it does not run varies:

| SDK                           | Off its platform                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `expo-widgets`                | Ships a stub for Android and the web. On an iOS binary without its native module (Expo Go) the import throws. |
| `@use-voltra/ios-client`      | No stub: importing it on the web is expected to throw.                                                        |
| `react-native-android-widget` | Imports everywhere and lists no widgets off Android.                                                          |

A Frame with no adapters is valid: its widgets are `unavailable` from the start and every request answers `unavailable`. Adapters are not part of the Frame's type, so both files export the same type and one React `Register` covers both. Put the widget definitions in a shared module in a real app; they are inlined here so each file stands alone.

### Say why a widget cannot be shown here

```ts
import { frame } from "src/frame";

export const widgetSupportMessage = () => {
  const { lifecycle } = frame.widget("streak").status.get();

  if (lifecycle.state !== "unavailable") {
    return null;
  }

  return lifecycle.remediation ?? lifecycle.reason;
};

export const hostingAdapter = () =>
  frame.diagnostics.get().widgets.streak.adapter?.name ?? "none yet";
```

The lifecycle is `idle` until `prepare()` or a first request opens the adapters (except a Frame with no adapters, which is `unavailable` at once), so run `frame.prepare()` at launch before deciding to hide a feature. With several refusals, `reason` and `remediation` join each adapter's answer prefixed with its name, such as `expo: ... android-widget: ...`. `remediation` may be `null`.

### Call every operation through the same handle

| Operation                  | Expo | Voltra iOS    | Android widget |
| -------------------------- | ---- | ------------- | -------------- |
| `publish`, `reset`         | yes  | yes           | yes            |
| `publishTimeline(entries)` | yes  | yes           | `unavailable`  |
| `reload()`                 | yes  | yes           | `unavailable`  |
| `readback()`               | yes  | `unavailable` | `unavailable`  |

```ts
import { frame } from "src/frame";

export const redraw = async () => {
  const outcome = await frame.widget("streak").reload();

  return outcome.status === "unavailable"
    ? "This platform redraws on its own schedule"
    : outcome.status;
};
```

An operation the hosting adapter does not provide answers `unavailable` with a reason naming the adapter and the method, and Frame never emulates it with a timer or a second provider call.

| Adapter        | How it knows it cannot work                                                          |
| -------------- | ------------------------------------------------------------------------------------ |
| Expo           | `expo-widgets` reports no shared widgets directory: no native side, or no App Group. |
| Voltra iOS     | Voltra's `assertRunningOnApple`, or the application's `available` when given.        |
| Android widget | The application's required `available`. The SDK has no platform probe.               |

## Common Mistakes

### HIGH: Branching on the platform around publishes

Wrong:

```ts
import { Platform } from "react-native";
import { frame } from "src/frame";

export const publishDays = async (days: number) => {
  if (Platform.OS === "web") {
    return;
  }

  await frame.widget("streak").publish({ habit: "Run", days });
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

Platform choice belongs in the `adapters` list (or a platform file). A runtime that cannot host the widget answers `unavailable` with a reason without calling anything, so the same publishing code is safe everywhere and the reason reaches your UI or logs. Source: docs/adapters.md#one-frame-for-every-platform.

### HIGH: An Android adapter that is always available

`androidWidget(streak, { sdk, render, available: () => true })` opens on iOS and the web too. The SDK lists no widgets there, so every publication ends `skipped` instead of `unavailable`, and the Android adapter can shadow a later iOS adapter in the list. Answer `() => Platform.OS === "android"`. Source: packages/adapters/android-widget/src/types/AndroidWidgetOptions.ts.

### HIGH: Importing Voltra in a module the web bundle includes

A shared `frame.ts` that imports `@use-voltra/ios-client` throws when the web bundle loads it, before any adapter exists, because Voltra registers its native component at import. Put Voltra adapters in `frame.ios.ts(x)` and give other platforms a Frame without them. Source: docs/adapters.md#when-a-provider-cannot-be-imported.

### MEDIUM: Expecting a throwing adapter to be skipped

Only an `unavailable` answer moves Frame to the next adapter. An adapter that throws while opening stops the search: the request ends `failed`, the lifecycle is `failed`, and the next publish opens the adapters again from the start. Fix the throw instead of reordering. Source: docs/adapters.md#one-frame-for-every-platform, src/utils/internal/widgets/WidgetHost.ts.

### MEDIUM: Voltra's default probe beside other platforms' adapters

Without `available`, the Voltra adapter asks `assertRunningOnApple()`, which logs `Voltra is available only on iOS!` with `console.error` on every Android or web opening. In a Frame that lists other platforms' adapters, pass `available: () => Platform.OS === "ios"`. Source: packages/adapters/voltra-ios/README.md#capabilities.

### MEDIUM: Emulating reload or readback where the provider has none

A `setTimeout` that republishes, or a local copy kept to "read back", reports something the provider never said. Read the `unavailable` outcome and let the platform redraw on its own schedule. Source: docs/limitations.md#what-frame-does-not-do.

## Completion

- One `adapters` list (or platform files) decides the provider; no `Platform.OS` checks surround publish calls.
- Every adapter for a provider without a probe answers `available`, and no SDK that throws at import is reachable from another platform's bundle.
- On the web, or any runtime without a host, `frame.prepare()` reports `unavailable` with a reason and no provider call.
