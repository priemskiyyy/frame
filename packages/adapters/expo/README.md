# @priemskiyyy/frame-expo

iOS home screen widgets for Frame, over the `expo-widgets` you inject. You write the widget's layout once as a `render` function and Frame publishes typed, validated data to it: a snapshot, a whole schedule, a reload request and a readback of what the widget stores. Frame never initializes, configures or closes `expo-widgets`.

Version 0.2.1 is a preview. APIs may change before 1.0. See the [verification limits](https://github.com/priemskiyyy/frame/blob/main/docs/limitations.md) before adopting an adapter.

## Installation

```sh
pnpm add @priemskiyyy/frame @priemskiyyy/frame-expo expo-widgets
```

`@priemskiyyy/frame` is a peer at `>=0.2.0 <0.3`, and `expo-widgets` an optional peer at `>=58.0.35 <59`: the adapter never imports it, you pass it in. Its types mention React elements, so `@types/react` `>=19.2 <20` is an optional peer, as it is in every React Native app. Set `expo-widgets` up as its own documentation says: the config plugin, an App Group and a development build. Expo Go cannot host these widgets. The definition's `name` is the widget kind the native extension installs.

For an app on Expo SDK 57, install version 0.1 of Frame's packages, `@priemskiyyy/frame-expo@0.1` and `@priemskiyyy/frame@0.1`. Its adapter works with `expo-widgets` 57 and has no `available` option.

## Create an adapter

```tsx
import { Frame, widget } from "@priemskiyyy/frame";
import { expoWidget } from "@priemskiyyy/frame-expo";
import type { ExpoLayout } from "@priemskiyyy/frame-expo";
import { Text, VStack } from "@expo/ui/swift-ui";
import * as ExpoWidgets from "expo-widgets";
import { Platform } from "react-native";
import { z } from "zod";

const streak = widget({
  name: "StreakWidget",
  schema: z.object({ days: z.number().int().nonnegative() }),
  fallback: { days: 0 },
});

const StreakView: ExpoLayout<{ days: number }> = (props) => {
  "widget";

  return (
    <VStack>
      <Text>{`${props.days} days`}</Text>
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

await frame.widget("streak").publish({ days: 12 });
```

The factory is cold: creating the adapter calls `expo-widgets` nothing, so it may run at module scope. Opening it registers `render` with the native extension, once per opening, so call `frame.prepare()` when the app starts: the extension keeps the layout it last registered until then, even after an app update. It registers the definition's `fallback` too, which a widget shows when it is placed before the first publication. Where `available` says no, `open` answers `unavailable` and reads nothing from the module, so Frame moves on to the next adapter in the list. The same happens where the module has no shared widgets directory, such as on the web. `expo-widgets` ships a stub for the web, so importing it there is safe. On a binary without its native module, such as Expo Go, importing it throws before the adapter exists.

## Options

| Option      | Type                | Meaning                                                                                                                                                                                                                                                              |
| ----------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk`       | `ExpoWidgetsLike`   | The `expo-widgets` module, passed as `import * as ExpoWidgets`. It names only `widgetsDirectory` and `createWidget`.                                                                                                                                                 |
| `render`    | `ExpoLayout<TData>` | The widget's layout, marked with the `'widget'` directive. It is handed to the SDK as it is, and Expo's Babel preset (`babel-preset-expo`) turns it into source the widget runtime evaluates alone, in its own context.                                              |
| `available` | `() => boolean`     | Whether this adapter may draw here, asked each time Frame opens it: `() => Platform.OS === "ios"`. Since SDK 58 `expo-widgets` draws on Android too, where it drops a schedule without a word and reads nothing back, and it does not say which platform it runs on. |

## Capabilities

| Capability   | Provided                                                                                                                                                                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Platforms    | iOS with an App Group. Where `available` says no, or the module reports no shared directory, which is also what a missing App Group entitlement looks like, `open` answers `unavailable` with a reason and a remedy, and no widget function is called. |
| Operations   | `publish` (a snapshot), `publishTimeline`, `reload` and `readback`.                                                                                                                                                                                    |
| Evidence     | `sdk-call-returned` for every submission: each call is synchronous and returns nothing. Never `sdk-promise-resolved`, never `simulated`, and never that WidgetKit redrew.                                                                              |
| Write domain | `expo:<definition name>`: one native widget kind is one write domain, so writes to it run one at a time.                                                                                                                                               |

## How a call is mapped

| Frame request              | `expo-widgets` call                                                                     | Answer                                                                                                          |
| -------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| open                       | asks `available`, reads `widgetsDirectory`, then `createWidget(name, render, fallback)` | `opened`, or `unavailable` when `available` says no, or the directory is `null` or empty.                       |
| `publish(data)`            | `widget.updateSnapshot(data)`                                                           | `submitted` with `sdk-call-returned`. A throw is left to throw: Frame answers `indeterminate`.                  |
| `publishTimeline(entries)` | `widget.updateTimeline([{ date, props }])`                                              | The same. Each instant becomes a `Date`, each value its `props`.                                                |
| `reload()`                 | `widget.reload()`                                                                       | The same. It acknowledges the request, never a render.                                                          |
| `readback()`               | `widget.getTimeline()`                                                                  | `read` with the stored entries, instants mapped back to epoch milliseconds. Frame parses them with your schema. |

A throw from a write or a reload is never `failed` and never swallowed: effects may have happened, so Frame answers `indeterminate`. A readback whose `getTimeline()` throws answers `failed`, because it wrote nothing.

## What Frame does not normalize

- **Drawing.** `submitted` means the call returned. `expo-widgets` writes the widget's shared storage and asks WidgetKit to reload; none of its methods says when, or whether, the host redraws, and WidgetKit's own refresh budget applies to every reload.
- **A snapshot is a one-entry schedule.** The module stamps it with the time of the call, so a snapshot after a timeline replaces the schedule. The module asks WidgetKit for a new timeline after the last entry, so a snapshot, which is already in the past when WidgetKit reads it, can spend refresh budget.
- **Null.** The module stores widget data as a property list, which cannot hold `null`. The adapter refuses data that contains it as `failed`, naming the path, before any call. Use an optional field or another sentinel in the widget's schema.
- **Dates.** A timeline instant must fit a `Date`, which holds fewer values than a safe integer. Frame refuses an instant past it as `invalid`.
- **Time.** The module stamps a snapshot with the device's own clock, not Frame's `clock` option, so a readback after a snapshot shows device time.
- **Placement.** The module does not say whether a widget is placed, so this adapter never answers `skipped`.
- **A tap while the app writes.** When a button in the widget is pressed, the module's extension reads the stored schedule, runs your layout, and writes the schedule back. A publication or a reset in between is overwritten by the older one. This is read from the source of 58.0.35 and was never seen on a device. Frame cannot see it: the call returned.
- **The layout.** `render` runs inside the widget's own runtime, not in your app: it sees its `props` and the module's `environment`, and nothing else from your module. Frame does not check it. A layout that throws there is the module's to report, and Frame sees nothing of it.
- **Before the first publication.** The module draws the definition's `fallback`, handed over when the adapter opens. A fallback that holds `null` cannot be stored, so it is left out, and the layout then receives `undefined` as its props until something is published.
- **Platforms.** Frame believes `available`. Where it says yes on Android, the adapter opens, a snapshot is drawn, and a schedule is answered `submitted` although the module drops it.

## Tests

What ran: unit tests with an in-process fake modelled on `expo-widgets` 58.0.35 (a widget registers its layout when created, a snapshot is a one-entry timeline stamped with the time of the call, and every write asks for a reload), the shared conformance suite from `@priemskiyyy/frame/testing`, and type contracts compiled against the real installed `expo-widgets` and `@expo/ui` types.

What ran on a device: the example app in `examples/expo` on an iOS simulator (iPhone 17, a development build), run by hand against the final runtime. A published streak appeared on the home screen widget and a second publish replaced it, publishing the same content again was answered `unchanged`, a timeline of three entries was submitted and the widget moved through it on its own while the app was in the background, a readback returned the three stored entries with nothing rejected, and a context change reset the widget. On 2026-10-30, the packed 0.1.0 candidate repeated snapshot, replacement, duplicate refusal, schema validation, reload, readback and timeline publication in a fresh development build on an iPhone 17 Pro simulator running iOS 26.5. Reload returned `submitted`, readback returned the replacement value, and the final scheduled value was visibly rendered. These are manual runs, not a test suite.

On 2026-12-30, the packed 0.2.0 candidate ran against `expo-widgets` 58.0.35 in release builds of an Expo 58.1.5 app:

- **iPhone 17 Pro simulator, iOS 26.5.** A widget placed before the first publication drew the fallback, and with the layout registered as 0.1 did it stayed blank. A published value replaced the fallback, the same value again answered `unchanged`, and a readback returned what was stored. A schedule of three values, one a minute, moved to its last value while the app was in the background, and a context change brought the fallback back.
- **The example app in `examples/expo`,** on the same simulator, published its streak and the home screen drew it.
- **Android emulator, API 36.** `expo-widgets` reported a widgets directory. With `available: () => Platform.OS === "ios"` the next adapter in the list hosted the widget and nothing of `expo-widgets` was called. With an `available` that always says yes, a schedule answered `submitted` although the module drops it, and a readback answered `failed`.

On 2026-12-31 the packed 0.2.1 ran in a release build of that app on a phone, an iPhone 12 Pro with iOS 18.3, with a small widget on the home screen:

- A published value was drawn, and the next one replaced it. Of five quick publications, four answered `superseded` and the last one was drawn. The same value again answered `unchanged`, and a readback returned it.
- A schedule of three values, one a minute, moved on time with the app in the background. Scheduled again and with the app killed, it still moved.
- After a context change in the middle of that schedule the fallback was drawn, and the third value did not come when it was due. A publication with a context change right after it answered `expired`, and the fallback was drawn.
- A value published one second before the app was killed was drawn.

What did not run: WidgetKit's refresh budget over time, the web with the stub, and a widget placed in more than one family at once.

## License

MIT
