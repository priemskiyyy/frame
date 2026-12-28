# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com), and the project follows [Semantic Versioning](https://semver.org).

## [Unreleased]

## [0.1.2] - 2026-12-29

### Changed

- `@priemskiyyy/frame`: The reset of a `frame.context()` that ended `blocked` is sent when its write domain is free again, once at most, unless a publication of the new account arrived, a newer context brought a reset of its own, or the Frame was disposed. The report still says `blocked`; `status.latest` and the diagnostics tell how the later one ended.

### Fixed

- `@priemskiyyy/frame`: `context({ reset: "preserve" })` before the reset of an earlier `context()` was sent dropped that reset, and the previous account's data stayed on the widget. The new context takes the reset over, and the report of the earlier call says what came of it instead of `expired`.
- `@priemskiyyy/frame`: With two widgets, a publication or a context change made while the reset of the first widget was announced came before the reset of the second, which then replaced the publication. All resets are asked before anything is announced.
- `@priemskiyyy/frame`: After `frame.context()`, a publication that took the place of the waiting reset and then wrote nothing left the previous account's data on the widget, and the report said `superseded`. The reset is now sent after all, and the report says `blocked` or `indeterminate` when that is what is known. `context()` therefore resolves once that publication is over.
- `@priemskiyyy/frame`: A reset that ended `blocked` was not sent when a publication of the new account took its place and its provider call threw, so the previous account's data stayed on the widget.
- `@priemskiyyy/frame`: With two widgets in one write domain, `context({ reset: "preserve" })` called while a block was announced left the `work` of a widget at `submitting` until the next context.
- `@priemskiyyy/frame`: With two widgets in one write domain, a publication, a reset or a context change made while a block was announced told the listeners of the other widget before it was finished. A context change made there was half undone by what went on after it: the reset of an account that left was forgotten, or its retired handle showed a value again.
- `@priemskiyyy/frame`: A timeline published before the adapter opened took a snapshot's place even when the adapter has no timeline, so nothing reached the widget. The snapshot is sent then.
- `@priemskiyyy/frame`: An `INVALID_ANSWER` error names what kind of answer an adapter gave, and no longer quotes it, because it could hold what a widget shows.
- `@priemskiyyy/frame/testing`: `testWidgetAdapter` refuses an adapter that swallows a failed timeline or reload, never hands a timeline to its provider, adds one to the schedule before, or reads nothing back after a submitted snapshot.
- Docs: the Jest setup for pnpm, two races inside of Voltra and `expo-widgets`, that a request made inside the notice of `failed` ends with the same failure, and that `limits.nodes` counts each entry of a timeline on its own.

## [0.1.1] - 2026-12-14

### Added

- `@priemskiyyy/frame`: Ships the `define-widgets`, `frame-runtime`, `platform-adapters`, `test-widgets` and `write-adapter` agent skills. `npx @tanstack/intent@latest install` adds guidance to load them to an agent config file.
- `@priemskiyyy/frame-react`: Ships the `react-widgets` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.
- `@priemskiyyy/frame-expo`: Ships the `expo-widget-adapter` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.
- `@priemskiyyy/frame-voltra-ios`: Ships the `voltra-ios-adapter` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.
- `@priemskiyyy/frame-android-widget`: Ships the `android-widget-adapter` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## [0.1.0] - 2026-10-30

Initial preview. The API may change before 1.0. See the documented native verification limits before choosing an adapter.

### Added

- `@priemskiyyy/frame`: `widget()` definitions, `Frame` with an ordered list of adapters, typed handles with `publish`, `reset`, `publishTimeline`, `reload` and `readback`, eleven outcomes with named evidence, frozen validated snapshots, ordering and coalescing, deduplication, write domains with a deadline, contexts, diagnostics and an injectable clock. The `./adapter` subpath carries the adapter contract as types, `./mock` the mock adapter and test clock, and `./testing` the conformance suite.
- `@priemskiyyy/frame-react`: `FrameProvider`, `Register`, `useFrame`, `useFrameDiagnostics`, `useWidget`, `useWidgetData` and `useWidgetStatus`.
- `@priemskiyyy/frame-expo`: iOS home screen widgets over `expo-widgets`, with timeline, reload and readback.
- `@priemskiyyy/frame-voltra-ios`: iOS home screen widgets over Voltra's payload mode, with timeline and reload.
- `@priemskiyyy/frame-android-widget`: Android home screen widgets over `react-native-android-widget`.
- `examples/expo`: Frame Studio, a showcase app over a real widget and over the mock.
- Native smoke checks for all three adapters, including rendered home screen widgets on iOS 26.5 and Android API 36; the verification limits record the operations and native setup corrections.

[Unreleased]: https://github.com/priemskiyyy/frame/compare/v0.1.2...HEAD
[0.1.2]: https://github.com/priemskiyyy/frame/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/priemskiyyy/frame/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/priemskiyyy/frame/releases/tag/v0.1.0
