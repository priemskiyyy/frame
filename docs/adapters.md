---
description: Which providers Frame supports, what each one provides, and how a widget picks the adapter that hosts it.
---

# Adapters

An adapter draws one widget through one provider. Frame never imports a provider: you pass the SDK your application already configured, and the adapter names, structurally, only what it calls.

## The providers

| Package                             | Provider                                                    | Platforms | Provides                             | Evidence               |
| ----------------------------------- | ----------------------------------------------------------- | --------- | ------------------------------------ | ---------------------- |
| `@priemskiyyy/frame-expo`           | `expo-widgets` 58                                           | iOS       | snapshot, timeline, reload, readback | `sdk-call-returned`    |
| `@priemskiyyy/frame-voltra-ios`     | `@use-voltra/ios-client` 2.3.2 and later 2.x (payload mode) | iOS       | snapshot, timeline, reload           | `sdk-promise-resolved` |
| `@priemskiyyy/frame-android-widget` | `react-native-android-widget` 0.22                          | Android   | snapshot                             | `sdk-call-returned`    |

Each package's README lists how a call is mapped and what Frame does not normalize. An operation a provider does not offer answers `unavailable` on every handle, so the code that calls it does not change per platform.

## Expo SDK 57 and 58

Frame 0.2 draws through `expo-widgets` 58. An app on Expo SDK 57 stays on Frame 0.1, whose adapter works with `expo-widgets` 57: install `@priemskiyyy/frame@0.1` and `@priemskiyyy/frame-expo@0.1`.

Since SDK 58, `expo-widgets` draws on Android as well. It takes a snapshot there, but drops a schedule without a word and reads nothing back, so Frame would answer `submitted` for a schedule that never happens. The Expo adapter therefore stays with iOS, and Android widgets go through `@priemskiyyy/frame-android-widget`.

## One Frame for every platform

List the adapters in the order you prefer. Each widget is hosted by the first of its adapters whose `open` answers a session:

```ts
import { Frame } from "@priemskiyyy/frame";
import { androidWidget } from "@priemskiyyy/frame-android-widget";
import { expoWidget } from "@priemskiyyy/frame-expo";
import * as ExpoWidgets from "expo-widgets";
import { Platform } from "react-native";
import * as AndroidWidgets from "react-native-android-widget";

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

On iOS the Expo adapter opens and the Android one is never opened. On Android its `available` says no, so it answers `unavailable` and the Android adapter is tried. Where none can work, the widget answers `unavailable` with every reason, so the user interface can say why:

```ts
const outcome = await frame
  .widget("streak")
  .publish({ habit: "Run", days: 12 });

if (outcome.status === "unavailable") {
  console.log(outcome.reason, outcome.remediation);
}
```

An adapter that throws while opening is not skipped. The search stops, the request ends `failed`, and the next publish opens the adapters again from the start. A request made before that one has ended, such as from a status listener that hears `failed`, joins the opening that just failed and ends `failed` too, so retry after the outcome and not inside the notice.

## How an adapter knows it cannot work

| Adapter        | How it knows                                                                                                                                                                                                                      |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Expo           | You say so with `available`, which is required, because `expo-widgets` draws on Android too and does not say where it runs. Where `available` says yes, a missing shared widgets directory means no native side, or no App Group. |
| Voltra iOS     | Voltra's own `assertRunningOnApple`, the check its widget functions use before they do anything, or the application's `available` when it gives one.                                                                              |
| Android widget | You say so with `available`, which is required. The SDK has no platform probe, and off Android it lists no widgets, which would read as `skipped` forever.                                                                        |

Which adapter hosts a widget is in `frame.diagnostics.get().widgets.streak.adapter`.

## When a provider cannot be imported

Whether a provider can be imported where it does not run varies, so check before you rely on it:

- `expo-widgets` runs on Android and ships a stub for the web, so importing it there is safe. On a binary without its native module, such as Expo Go, importing it throws before any adapter exists.
- `@use-voltra/ios-client` has no stub. Its native component is registered when the module loads, and `react-native-web` provides no such registry, so importing it on the web is expected to throw.
- `react-native-android-widget` imports everywhere and lists no widgets off Android.

When a provider cannot be imported on a platform, give the Frame only the adapters that are safe there, with a platform file extension:

```ts
// frame.ios.ts
import { Frame } from "@priemskiyyy/frame";
import { expoWidget } from "@priemskiyyy/frame-expo";
import * as ExpoWidgets from "expo-widgets";
import { Platform } from "react-native";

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
// frame.ts, resolved on every other platform
import { Frame } from "@priemskiyyy/frame";

export const frame = new Frame({ widgets: { streak } });
```

A Frame with no adapters is valid and answers `unavailable`. Both files have the same type, because adapters are not part of it, so one `Register` declaration covers both.

## Choosing none

A web build, a server render or a test that must not touch a provider takes a Frame with no adapters, or the mock adapter. Nothing else changes.

## Writing your own

See [writing an adapter](writing-an-adapter.md).
