---
description: What Frame does not do, and exactly what has and has not run on a device.
---

# Limitations

## What Frame does not do

- **It does not render widgets.** Your provider draws them, from a layout you write. Frame hands the layout a value.
- **It does not know what the host displays.** No provider reports it, so there is no `visible` and no `renderedAt`. A `submitted` outcome names the boundary a call reached and no further.
- **It does not schedule.** `publishTimeline` hands the provider a schedule it keeps. Frame runs no timer of its own for a widget.
- **It does not configure your SDK.** The application initializes, configures and closes it. Frame takes the SDK as an option and calls only what the adapter names.
- **It is not a store.** A publication is a complete replacement, never a merge. Frame persists nothing: after your app restarts, `get()` is `null` until you publish.
- **It does not handle taps.** A press or a deep link is part of the layout, written with the provider's own primitive, and a [recipe](recipes.md#open-a-screen-when-the-widget-is-tapped) shows how to carry the destination in the widget's data.
- **It does not target placements.** Every placed widget of a kind receives the same data.
- **It does not retry.** An `indeterminate` outcome is yours to read. The next publish goes out, but nothing publishes on its own. The one thing Frame sends later was never tried: the reset of a `frame.context()` that ended `blocked` goes out [once its write domain is free](mental-model.md#contexts).
- **It does not fake an operation.** A provider without a timeline, reload or readback answers `unavailable`, and Frame never replaces it with a timer or a second call.

## What a provider decides

Each adapter's README lists what Frame does not normalize. The ones that matter most:

- **Refresh budgets.** WidgetKit and Android launchers limit how often a widget redraws. A reload buys no extra display opportunity, and `force: true` does not either.
- **Placement.** Expo does not say whether a widget is placed, and the Voltra adapter does not ask, so neither answers `skipped`. The Android adapter answers it when the SDK lists none.
- **Layout errors.** Expo evaluates a layout inside the widget's own runtime, and Voltra turns JSX into its payload inside its own call. A layout the provider rejects there is the provider's to report, and Frame sees an `indeterminate` call at most.
- **An old schedule.** The widget extensions of `expo-widgets` and Voltra read the stored schedule and write it back, `expo-widgets` when a button in the widget is pressed and Voltra before it draws, so a reset that lands in between can be overwritten by the old account's schedule. This was read in the source, never seen, and Frame cannot know of it, because the call returned.

## What has run

| Evidence                                                  | Expo adapter            | Voltra iOS adapter      | Android adapter          |
| --------------------------------------------------------- | ----------------------- | ----------------------- | ------------------------ |
| Unit tests against a fake modelled on a named SDK version | Yes                     | Yes                     | Yes                      |
| Conformance suite                                         | Yes                     | Yes                     | Yes                      |
| Type contracts against the real SDK's types               | Yes                     | Yes                     | Yes                      |
| A native development build                                | iOS simulator           | iOS simulator           | Android emulator, API 36 |
| A rendered home screen widget                             | Yes                     | Yes                     | Yes                      |
| A physical device                                         | iPhone 12 Pro, iOS 18.3 | iPhone 12 Pro, iOS 18.3 | Galaxy A14, Android 15   |

On 2026-10-30, the packed 0.1.0 candidates ran in an isolated native application with Expo 57.0.26 and React Native 0.86.3. The iOS runs used an iPhone 17 Pro simulator on iOS 26.5; Android used a Pixel 10 emulator on API 36.

- **Expo, expo-widgets 57.0.22:** snapshots and replacements returned `submitted`, an equal value returned `unchanged`, invalid data was refused, reload returned `submitted`, and readback returned the replacement value. A three-entry timeline was submitted, and its final value appeared on the home screen while the application was in the background. An earlier run through `examples/expo` also exercised a context reset.
- **Voltra, @use-voltra/ios-client 2.3.2:** snapshots, replacements, reload and a three-entry timeline returned `submitted`; duplicates answered `unchanged`, and invalid data answered `invalid`. The installed home screen widget displayed the first and final scheduled values while the application stayed in the background. Readback correctly answered `unavailable`.
- **Android, react-native-android-widget 0.22.1:** an unplaced widget answered `skipped`. After placement, snapshots and replacements returned `submitted`, and the launcher visibly displayed the replacement value. A duplicate answered `unchanged`, invalid data was refused, and unsupported reload and readback answered `unavailable`.

On 2026-12-30, the packed 0.2.0 candidate ran with Expo 58.1.5, React Native 0.88.2 and expo-widgets 58.0.35 in release builds, on an iPhone 17 Pro simulator with iOS 26.5 and an Android emulator with API 36:

- **iOS:** a widget placed before the first publication drew the fallback. A snapshot, a duplicate, a readback, a three-entry timeline that finished in the background and a context reset answered and showed what they should.
- **Android:** the Expo adapter answered `unavailable` through `available`, and the next adapter hosted the widget.
- **Android widget adapter, react-native-android-widget 0.22.1 and 0.26.1:** beside the Expo adapter in one application and one Frame. Before placement a publication answered `skipped`. After placement the launcher showed the published value, a duplicate answered `unchanged`, a schedule and a readback answered `unavailable`, and a context reset brought the fallback back.
- **Voltra adapter, @use-voltra/ios-client 2.9.1:** a snapshot, a duplicate, a reload, a three-entry timeline that finished in the background and a context reset answered and showed what they should.

The same evening, the packed 0.2.1 ran in a release build of that application on a phone, a Samsung Galaxy A14 with Android 15, with react-native-android-widget 0.26.1:

- Before placement a publication answered `skipped`. After placement the home screen showed the published value, and a duplicate answered `unchanged`.
- Of five quick publications, four answered `superseded` and the home screen showed the last one.
- A publication with a context reset right after it answered `expired`, and the home screen showed the fallback.
- The value stayed on the home screen after the system had ended the application's process. After a force stop, the next start of the application drew the fallback.
- A second widget of the same kind showed the fallback until the next publication.

On 2026-12-31, the packed 0.2.1 ran in release builds with Expo 58.1.5 on a phone, an iPhone 12 Pro with iOS 18.3, first with expo-widgets 58.0.35 and then with @use-voltra/ios-client 2.9.1. Both gave the same picture, each on a small widget on the home screen:

- A published value was drawn, and the next one replaced it. A duplicate answered `unchanged`.
- Of five quick publications, four answered `superseded` and the home screen showed the last one.
- A schedule of three values, one a minute, moved on with the application killed.
- After a context reset in the middle of that schedule the home screen showed the fallback, and the third value did not come when it was due. A publication with a context reset right after it answered `expired`, and the fallback was drawn.
- A value published one second before the application was killed was drawn, and the next start with a context reset brought the fallback back.
- Placed before the first publication, the Voltra widget drew Voltra's placeholder. With Voltra's [`initialStatePath`](https://github.com/priemskiyyy/frame/blob/main/packages/adapters/voltra-ios/README.md#before-the-first-publication) it drew the fallback.

These are manual native smoke checks, separate from the automated test suite. They do not establish long-term refresh budgets, every widget family or every launcher. A provider call returning still does not prove that a later host redraw happened.

## What a phone could still tell

- **iPhone:** publish, lock the phone and unlock it. Does the home screen show the value, and after how long? Place a second widget of the same kind, or the same one in another size. Leave it alone for a day with a publication every hour, and see whether WidgetKit's refresh budget holds one back.
- **Android:** remove the widget, publish, and place it again.

The example app in `examples/expo` has a card for each step, over `expo-widgets`.

## Native project setup

The smoke application combined the three SDKs. Two upstream project-generation details needed app-level corrections:

- The Expo Widgets and Voltra config plugins reused an `Info.plist` file reference across their two Xcode target groups. The generated project needed a separate reference for each target.
- Android resolved WorkManager runtime 2.8.1 alongside its Kotlin extension 2.7.1, causing duplicate classes. Adding `androidx.work:work-runtime-ktx:2.8.1` to the application aligned the versions and allowed the build to complete.

The iOS application and widget extensions also need their configured App Group entitlements. The initially unsigned simulator build could not access that shared storage; ad-hoc signing activated its configured entitlements. Frame configures none of these native settings.

## Not built

Frame's first release is deliberately small. These are documented, not built: Voltra Dynamic Widgets and Live Activities, Android widgets over Voltra, widget configuration, click handling and interactions, placement targeting, a devtools inspector, and code generation.
