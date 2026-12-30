---
name: platform-adapters
description: "Use when deciding which adapters host a Frame widget on iOS, Android and the web with @priemskiyyy/frame: ordering one adapter list so one Frame serves every platform, keeping an SDK that cannot load on the web out of that bundle, building for the web or a server without adapters, saying why a widget cannot be shown here, finding which adapter hosts it, and knowing which operations each provider offers. Not for one provider's details (expo-widget-adapter, voltra-ios-adapter, android-widget-adapter)."
metadata:
  purpose: "Teach how a Frame picks the first adapter that can work in the current runtime, so application code publishes through one handle on every platform and reads unavailable outcomes instead of branching on the platform or calling a provider that is not there."
  type: core
  library: "@priemskiyyy/frame"
  library_version: "0.2.1"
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

Read frame-runtime first.

## Rules

- List every platform's adapters in one ordered `adapters` list; each widget is hosted by the first that opens (see Setup).
- Give an adapter whose provider has no platform probe an `available` answer: `() => Platform.OS === "ios"` for Expo, `() => Platform.OS === "android"` for the Android adapter (see An Android adapter that is always available).
- Keep an SDK that throws at import, such as Voltra, in a platform file like `frame.ios.tsx` (see Keep a provider that cannot be imported out of a bundle).
- Never branch on the platform around a publish; read the `unavailable` outcome instead (see Branching on the platform around publishes).
- Run `frame.prepare()` at launch before hiding a feature for a widget that cannot be shown (see Say why a widget cannot be shown here).

A Frame takes an ordered list of adapters, and each widget is hosted by the first of its adapters whose `open` answers a session. The handle and its types are the same whichever adapter hosts it, so publishing code never branches on the platform.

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
    expoWidget(streak, {
      sdk: ExpoWidgets,
      render: StreakView,
      available: () => Platform.OS === "ios",
    }),
    androidWidget(streak, {
      sdk: AndroidWidgets,
      render: StreakCard,
      available: () => Platform.OS === "android",
    }),
  ],
});
```

What this list does on each platform:

- On iOS the Expo adapter opens, and the Android adapter is never opened.
- On Android the Expo adapter's `available` says no, so it answers `unavailable` and the Android adapter is tried.
- On the web both answer `unavailable`, and every request answers `unavailable` with both reasons.

`adapters` is typed by `widgets`: an adapter for a widget the Frame does not list is a type error, and throws `INVALID_CONFIGURATION` where the types were widened.

## Core Patterns

### Keep a provider that cannot be imported out of a bundle

Use this when an SDK throws at import on some platform, as Voltra does on the web.

```tsx
// src/frame.ios.tsx
import { Frame } from "@priemskiyyy/frame";
import { voltraPayloadWidget } from "@priemskiyyy/frame-voltra-ios";
import * as VoltraClient from "@use-voltra/ios-client";

import { streak } from "src/widgets/streak";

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
import { Frame } from "@priemskiyyy/frame";

import { streak } from "src/widgets/streak";

export const frame = new Frame({ widgets: { streak } });
```

- Metro resolves `frame.ios.tsx` on iOS and `frame.ts` everywhere else. Both import the definition from one shared module, `src/widgets/streak.ts` (define-widgets).
- A Frame with no adapters is valid: its widgets are `unavailable` from the start and every request answers `unavailable`.
- Adapters are not part of the Frame's type, so both files export the same type and one React `Register` covers both.

Whether an SDK can be imported where it does not run varies:

| SDK                           | Off its platform                                                                                                              |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `expo-widgets`                | Runs on Android since SDK 58 and ships a stub for the web. On a binary without its native module (Expo Go) the import throws. |
| `@use-voltra/ios-client`      | No stub: importing it on the web is expected to throw.                                                                        |
| `react-native-android-widget` | Imports everywhere and lists no widgets off Android.                                                                          |

### Say why a widget cannot be shown here

Use this when the UI should explain or hide a widget feature on a platform that cannot host it.

```ts
import { frame } from "src/frame";

export const widgetSupportMessage = () => {
  const { lifecycle } = frame.widget("streak").status.get();
  const isUnavailable = lifecycle.state === "unavailable";

  if (!isUnavailable) {
    return null;
  }

  return lifecycle.remediation ?? lifecycle.reason;
};

export const hostingAdapter = () =>
  frame.diagnostics.get().widgets.streak.adapter?.name ?? "none yet";
```

- The lifecycle is `idle` until `prepare()` or a first request opens the adapters, so run `frame.prepare()` at launch before deciding to hide a feature.
- A Frame with no adapters is the exception: it is `unavailable` at once.
- With several refusals, `reason` and `remediation` join each adapter's answer prefixed with its name, such as `expo: ... android-widget: ...`.
- `remediation` may be `null`.

### Call every operation through the same handle

Use this when you schedule, redraw or read back, and need to know which providers support it.

```ts
import type { ReloadOutcome } from "@priemskiyyy/frame";

import { frame } from "src/frame";

const redrawMessages = {
  submitted: "Asked the home screen to redraw",
  skipped: "No widget is placed yet",
  unavailable: "This platform redraws on its own schedule",
  failed: "Nothing was sent, so asking again is safe",
  indeterminate: "The request may or may not have reached the home screen",
  blocked: "An earlier call has not answered yet",
  expired: "The account changed before the request was sent",
  disposed: "Widgets are shut down",
} satisfies Record<ReloadOutcome["status"], string>;

export const redraw = async () => {
  const { status } = await frame.widget("streak").reload();

  return redrawMessages[status];
};
```

Word every status in a lookup that `satisfies Record<ReloadOutcome["status"], string>`, so a status added later fails the build until it has a message.

| Operation                  | Expo | Voltra iOS              | Android widget          |
| -------------------------- | ---- | ----------------------- | ----------------------- |
| `publish`, `reset`         | Yes  | Yes                     | Yes                     |
| `publishTimeline(entries)` | Yes  | Yes                     | No, answers unavailable |
| `reload()`                 | Yes  | Yes                     | No, answers unavailable |
| `readback()`               | Yes  | No, answers unavailable | No, answers unavailable |

An operation the hosting adapter does not provide answers `unavailable` with a reason naming the adapter and the method. Frame never emulates it with a timer or a second provider call.

| Adapter        | How it knows it cannot work                                                                                       |
| -------------- | ----------------------------------------------------------------------------------------------------------------- |
| Expo           | The application's required `available`, then a missing shared widgets directory: no native side, or no App Group. |
| Voltra iOS     | Voltra's `assertRunningOnApple`, or the application's `available` when given.                                     |
| Android widget | The application's required `available`. The SDK has no platform probe.                                            |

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

Platform choice belongs in the `adapters` list or a platform file. A runtime that cannot host the widget answers `unavailable` with a reason without calling anything, so the same publishing code is safe everywhere and the reason reaches your UI or logs. Source: docs/adapters.md#one-frame-for-every-platform.

### HIGH: An Android adapter that is always available

Wrong:

```tsx
import { androidWidget } from "@priemskiyyy/frame-android-widget";
import * as AndroidWidgets from "react-native-android-widget";
import { TextWidget } from "react-native-android-widget";

import { streak } from "src/widgets/streak";

export const androidAdapter = androidWidget(streak, {
  sdk: AndroidWidgets,
  render: (data) => <TextWidget text={`${data.days} days`} />,
  available: () => true,
});
```

Correct:

```tsx
import { androidWidget } from "@priemskiyyy/frame-android-widget";
import { Platform } from "react-native";
import * as AndroidWidgets from "react-native-android-widget";
import { TextWidget } from "react-native-android-widget";

import { streak } from "src/widgets/streak";

export const androidAdapter = androidWidget(streak, {
  sdk: AndroidWidgets,
  render: (data) => <TextWidget text={`${data.days} days`} />,
  available: () => Platform.OS === "android",
});
```

The always-available adapter opens on iOS and the web too, where the SDK lists no widgets, so every publication ends `skipped` instead of `unavailable`. It can also shadow a later iOS adapter in the list. Source: packages/adapters/android-widget/src/types/AndroidWidgetOptions.ts.

### HIGH: Importing Voltra in a module the web bundle includes

Wrong:

```tsx
import { Frame } from "@priemskiyyy/frame";
import { voltraPayloadWidget } from "@priemskiyyy/frame-voltra-ios";
import * as VoltraClient from "@use-voltra/ios-client";
import { Platform } from "react-native";

import { streak } from "src/widgets/streak";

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
      available: () => Platform.OS === "ios",
    }),
  ],
});
```

Correct:

```ts
// src/frame.ts
import { Frame } from "@priemskiyyy/frame";

import { streak } from "src/widgets/streak";

export const frame = new Frame({ widgets: { streak } });
```

A shared `frame.ts` that imports `@use-voltra/ios-client` throws when the web bundle loads it, before any adapter exists, because Voltra registers its native component at import; `available` never gets a say. Give the default file a Frame without Voltra and put the Voltra adapter in `frame.ios.tsx`, as in Keep a provider that cannot be imported out of a bundle. Source: docs/adapters.md#when-a-provider-cannot-be-imported.

### MEDIUM: Expecting a throwing adapter to be skipped

Only an `unavailable` answer moves Frame to the next adapter. An adapter that throws while opening stops the search: the request ends `failed`, the lifecycle is `failed`, and the next publish opens the adapters again from the start. Retry after the outcome, not from a status listener that hears `failed`: that request joins the opening that just failed. Fix the throw instead of reordering. Source: docs/adapters.md#one-frame-for-every-platform, src/utils/internal/widgets/WidgetHost.ts.

### MEDIUM: Voltra's default probe beside other platforms' adapters

Without `available`, the Voltra adapter asks `assertRunningOnApple()`. That logs `Voltra is available only on iOS!` with `console.error` on every Android or web opening. In a Frame that lists other platforms' adapters, pass `available: () => Platform.OS === "ios"`. Source: packages/adapters/voltra-ios/README.md#capabilities.

### MEDIUM: Emulating reload or readback where the provider has none

A `setTimeout` that republishes, or a local copy kept to "read back", reports something the provider never said. Read the `unavailable` outcome and let the platform redraw on its own schedule. Source: docs/limitations.md#what-frame-does-not-do.

## Completion

- A search for `Platform.OS` finds it only in `available` answers, never around a publish. Delete a platform branch around a publish and read the outcome instead.
- Every adapter for a provider without a probe passes `available`. Add `() => Platform.OS === "android"` where it is missing or answers `true`.
- A search for `@use-voltra/ios-client` finds it only in `.ios.ts` or `.ios.tsx` files. Move any other import into a platform file.
- On the web, or any runtime without a host, `frame.prepare()` reports `unavailable` with a reason and no provider call. If it reports `failed`, an adapter threw while opening: fix that adapter.
