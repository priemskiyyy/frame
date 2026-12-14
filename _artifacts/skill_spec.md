# Frame skill spec

Frame publishes typed values to home screen widgets in React Native through one runtime and a provider adapter per platform: expo-widgets and Voltra on iOS, react-native-android-widget on Android. It validates every value against the widget's schema, orders and deduplicates requests, and reports what each provider call proved, without claiming what the home screen displays.

## Domains

| Domain             | Description                                                                        | Skills                                                                                            |
| ------------------ | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| widget-definitions | Widget names, schemas, fallbacks and derived data types                            | define-widgets                                                                                    |
| runtime            | The Frame lifecycle, publications and outcomes, observation, contexts, diagnostics | frame-runtime                                                                                     |
| providers          | Choosing, configuring and writing adapters                                         | platform-adapters, write-adapter, expo-widget-adapter, voltra-ios-adapter, android-widget-adapter |
| testing            | Tests for code that publishes widgets                                              | test-widgets                                                                                      |
| framework-bindings | The React binding                                                                  | react-widgets                                                                                     |

## Skill Inventory

| Skill                  | Type      | Domain             | What it covers                                                              | Failure modes |
| ---------------------- | --------- | ------------------ | --------------------------------------------------------------------------- | ------------- |
| define-widgets         | core      | widget-definitions | widget, UnchangedSchema, WidgetData, JSON-only data, limits                 | 6             |
| frame-runtime          | core      | runtime            | Frame, handles, outcomes, observation, contexts, timelines, diagnostics     | 9             |
| platform-adapters      | core      | providers          | adapter order, platform files, unavailable reasons, operation matrix        | 6             |
| test-widgets           | core      | testing            | createMockAdapter, plans, settle, createTestClock, Jest setup               | 6             |
| write-adapter          | core      | providers          | WidgetAdapter, WidgetSession, SubmissionResult, evidence, testWidgetAdapter | 7             |
| react-widgets          | framework | framework-bindings | Register, FrameProvider, the five hooks, handlers, accounts, hook tests     | 9             |
| expo-widget-adapter    | core      | providers          | expoWidget, ExpoLayout, prepare at launch, null refusal, readback, taps     | 7             |
| voltra-ios-adapter     | core      | providers          | voltraPayloadWidget, families, available, schedules, server updates, taps   | 7             |
| android-widget-adapter | core      | providers          | androidWidget, available, placements, task handler, light and dark trees    | 6             |

## Failure Mode Inventory

### define-widgets (6 failure modes)

| #   | Mistake                                      | Priority | Source                                            | Cross-skill?                               |
| --- | -------------------------------------------- | -------- | ------------------------------------------------- | ------------------------------------------ |
| 1   | A schema that rewrites the value             | HIGH     | src/types/UnchangedSchema.ts, validateSnapshot.ts | -                                          |
| 2   | Spreading application objects into a publish | HIGH     | docs/mental-model.md                              | -                                          |
| 3   | Dates, class instances or functions in data  | HIGH     | docs/outcomes.md                                  | -                                          |
| 4   | A name that differs from the native one      | HIGH     | voltra-ios and android-widget READMEs             | voltra-ios-adapter, android-widget-adapter |
| 5   | Asynchronous refinements                     | MEDIUM   | src/utils/widget.ts                               | -                                          |
| 6   | Calling frame.widget() with the native name  | MEDIUM   | src/utils/Frame.ts                                | -                                          |

### frame-runtime (9 failure modes)

| #   | Mistake                                              | Priority | Source                                   | Cross-skill?  |
| --- | ---------------------------------------------------- | -------- | ---------------------------------------- | ------------- |
| 1   | Signing out without a context change                 | CRITICAL | docs/mental-model.md, docs/recipes.md    | react-widgets |
| 2   | Reading submitted as "the widget shows it"           | HIGH     | docs/outcomes.md                         | -             |
| 3   | Wrapping publish in try/catch or retry loops         | HIGH     | src/types/WidgetHandle.ts                | -             |
| 4   | Keeping a handle across a context change             | HIGH     | src/types/WidgetLifecycle.ts             | react-widgets |
| 5   | Polling get() or status.get()                        | HIGH     | src/types/ObservableValue.ts             | -             |
| 6   | A Frame per screen, or two Frames for one widget     | HIGH     | src/utils/Frame.ts                       | -             |
| 7   | force on every publish, or the SDK beside Frame      | MEDIUM   | src/types/PublishOptions.ts              | -             |
| 8   | Expecting a publish to reopen an unavailable adapter | MEDIUM   | src/utils/internal/widgets/WidgetHost.ts | -             |
| 9   | Expecting get() to follow a timeline                 | MEDIUM   | docs/timelines.md                        | -             |

### platform-adapters (6 failure modes)

| #   | Mistake                                         | Priority | Source                                   | Cross-skill?           |
| --- | ----------------------------------------------- | -------- | ---------------------------------------- | ---------------------- |
| 1   | Branching on the platform around publishes      | HIGH     | docs/adapters.md                         | -                      |
| 2   | An Android adapter that is always available     | HIGH     | AndroidWidgetOptions.ts                  | android-widget-adapter |
| 3   | Importing Voltra in a module the web bundle has | HIGH     | docs/adapters.md                         | voltra-ios-adapter     |
| 4   | Expecting a throwing adapter to be skipped      | MEDIUM   | src/utils/internal/widgets/WidgetHost.ts | write-adapter          |
| 5   | Voltra's default probe beside other platforms   | MEDIUM   | voltra-ios README                        | voltra-ios-adapter     |
| 6   | Emulating reload or readback                    | MEDIUM   | docs/limitations.md                      | write-adapter          |

### test-widgets (6 failure modes)

| #   | Mistake                                        | Priority | Source               | Cross-skill? |
| --- | ---------------------------------------------- | -------- | -------------------- | ------------ |
| 1   | Mocking the native SDK instead of the adapter  | HIGH     | docs/testing.md      | -            |
| 2   | Sleeping instead of holding                    | HIGH     | docs/testing.md      | -            |
| 3   | Advancing the clock before the call started    | HIGH     | docs/testing.md      | -            |
| 4   | Asserting that something was called, not what  | HIGH     | CONTRIBUTING.md      | -            |
| 5   | One Frame shared by several tests              | MEDIUM   | docs/mental-model.md | -            |
| 6   | Treating simulated evidence as device evidence | MEDIUM   | docs/testing.md      | -            |

### write-adapter (7 failure modes)

| #   | Mistake                                     | Priority | Source                          | Cross-skill?      |
| --- | ------------------------------------------- | -------- | ------------------------------- | ----------------- |
| 1   | Catching the provider's error               | HIGH     | docs/writing-an-adapter.md      | -                 |
| 2   | A factory that touches the SDK              | HIGH     | docs/writing-an-adapter.md      | -                 |
| 3   | Throwing from open on the wrong platform    | HIGH     | docs/adapters.md                | platform-adapters |
| 4   | Emulating an operation the provider lacks   | HIGH     | docs/writing-an-adapter.md      | platform-adapters |
| 5   | Stronger evidence than the call proved      | MEDIUM   | src/types/SubmissionEvidence.ts | -                 |
| 6   | A write domain per session, or across kinds | MEDIUM   | docs/mental-model.md            | -                 |
| 7   | Importing the SDK or configuring it         | MEDIUM   | docs/writing-an-adapter.md      | -                 |

### react-widgets (9 failure modes)

| #   | Mistake                                         | Priority | Source                        | Cross-skill?  |
| --- | ----------------------------------------------- | -------- | ----------------------------- | ------------- |
| 1   | Copying widget data into state                  | HIGH     | docs/react.md                 | -             |
| 2   | Creating or disposing the Frame in a component  | HIGH     | src/context/FrameProvider.tsx | frame-runtime |
| 3   | No Register augmentation                        | HIGH     | src/types/Register.ts         | -             |
| 4   | Holding a handle across an account change       | HIGH     | docs/react.md                 | frame-runtime |
| 5   | Reading data in a component that only publishes | MEDIUM   | docs/react.md                 | -             |
| 6   | Publishing during render                        | MEDIUM   | docs/recipes.md               | -             |
| 7   | Hooks outside a provider                        | MEDIUM   | src/hooks/useFrame.ts         | -             |
| 8   | Publishing application state from an effect     | HIGH     | docs/recipes.md               | -             |
| 9   | Acting on a status change in an effect          | HIGH     | src/types/FrameDiagnostics.ts | frame-runtime |

### expo-widget-adapter (7 failure modes)

| #   | Mistake                                    | Priority | Source                                    | Cross-skill?   |
| --- | ------------------------------------------ | -------- | ----------------------------------------- | -------------- |
| 1   | null in the widget's data                  | HIGH     | README.md, src/utils/getNullRefusal.ts    | define-widgets |
| 2   | A layout that reaches outside its body     | HIGH     | README.md, src/types/ExpoLayout.ts        | -              |
| 3   | Skipping prepare() at launch               | HIGH     | README.md                                 | frame-runtime  |
| 4   | Calling expo-widgets beside Frame          | HIGH     | packages/core/src/types/PublishOptions.ts | frame-runtime  |
| 5   | Treating unavailable on iOS as a Frame bug | MEDIUM   | src/utils/constants/unavailable.ts        | -              |
| 6   | Running in Expo Go                         | MEDIUM   | README.md                                 | -              |
| 7   | Expecting skipped for an unplaced widget   | MEDIUM   | README.md                                 | -              |

### voltra-ios-adapter (7 failure modes)

| #   | Mistake                                        | Priority | Source    | Cross-skill?      |
| --- | ---------------------------------------------- | -------- | --------- | ----------------- |
| 1   | A render function that skips declared families | HIGH     | README.md | -                 |
| 2   | A name that is not the Voltra widget id        | HIGH     | README.md | define-widgets    |
| 3   | Importing Voltra where the web bundle loads it | HIGH     | README.md | platform-adapters |
| 4   | Relying on the default probe beside others     | MEDIUM   | README.md | platform-adapters |
| 5   | Reading failed and indeterminate the wrong way | MEDIUM   | README.md | -                 |
| 6   | Expecting readback                             | MEDIUM   | README.md | -                 |
| 7   | A widget with serverUpdate                     | MEDIUM   | README.md | -                 |

### android-widget-adapter (6 failure modes)

| #   | Mistake                                      | Priority | Source                            | Cross-skill?      |
| --- | -------------------------------------------- | -------- | --------------------------------- | ----------------- |
| 1   | No widget task handler                       | HIGH     | README.md                         | frame-runtime     |
| 2   | A name that differs from the config plugin's | HIGH     | README.md                         | define-widgets    |
| 3   | available: () => true                        | HIGH     | src/types/AndroidWidgetOptions.ts | platform-adapters |
| 4   | Reading indeterminate as failed              | HIGH     | README.md                         | -                 |
| 5   | Calling requestWidgetUpdate beside Frame     | MEDIUM   | README.md                         | -                 |
| 6   | Emulating a schedule with timers             | MEDIUM   | docs/limitations.md               | -                 |

## Tensions

| Tension                                           | Skills                                                          | Implication                                                                        |
| ------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| What a submitted publication says about placement | expo-widget-adapter, voltra-ios-adapter, android-widget-adapter | Reading skipped as "not placed" works on Android only.                             |
| A snapshot after a timeline                       | frame-runtime, expo-widget-adapter, voltra-ios-adapter          | A snapshot meant as a refresh drops the schedule on iOS.                           |
| A cold Frame and a layout registered on open      | frame-runtime, expo-widget-adapter                              | Without prepare() at launch an older layout stays on the home screen.              |
| Deduplication and widgets placed later            | frame-runtime, android-widget-adapter                           | Republishing equal content does not draw a later placement; the task handler does. |

## Cross-References

| From              | To                     | Reason                                                             |
| ----------------- | ---------------------- | ------------------------------------------------------------------ |
| platform-adapters | expo-widget-adapter    | The adapters list decides when Expo hosts a widget.                |
| platform-adapters | voltra-ios-adapter     | Voltra needs a platform file and an available answer.              |
| platform-adapters | android-widget-adapter | Android needs an available answer to report unavailable elsewhere. |
| write-adapter     | test-widgets           | The mock shows the contract; the conformance suite proves it.      |
| react-widgets     | test-widgets           | Hook tests render under a provider of a mock-backed Frame.         |
| define-widgets    | expo-widget-adapter    | A nullable schema field fails every Expo publication.              |
| frame-runtime     | react-widgets          | Context changes in components go through useFrame and useWidget.   |

## Subsystems & Reference Candidates

| Skill             | Subsystems                                | Reference candidates                                                    |
| ----------------- | ----------------------------------------- | ----------------------------------------------------------------------- |
| frame-runtime     | -                                         | Outcome statuses, invalid and indeterminate reasons, evidence (written) |
| platform-adapters | Expo, Voltra iOS, Android widget adapters | -                                                                       |

## Remaining Gaps

| Skill             | Question                                             | Status |
| ----------------- | ---------------------------------------------------- | ------ |
| migrate-to-frame  | Write a skill for replacing direct widget SDK calls. | open   |
| platform-adapters | Confirm the platform guidance on physical devices.   | open   |

## Recommended Skill File Structure

- **Core skills:** define-widgets, frame-runtime, platform-adapters, test-widgets, write-adapter, and one skill per shipped adapter.
- **Framework skills:** react-widgets for `@priemskiyyy/frame-react`, the only binding.
- **Lifecycle skills:** migrate-to-frame, planned.
- **Composition skills:** none; the adapters wrap one SDK each and are covered by their own skills.
- **Reference files:** frame-runtime/references/outcomes.md for the outcome table, timelines.md for schedules, redraws and readback, and diagnostics.md for logging; test-widgets/references/deadlines.md and jest.md for timeouts and Jest; write-adapter/references/render-before-the-call.md for adapters that render; react-widgets/references/testing.md and debug-screen.md for hook tests and debug screens.

## Composition Opportunities

| Library                     | Integration points                               | Composition skill needed?             |
| --------------------------- | ------------------------------------------------ | ------------------------------------- |
| expo-widgets, @expo/ui      | Layout directive, App Group, layout registration | no, covered by expo-widget-adapter    |
| @use-voltra/ios-client      | Widget ids, families, server updates             | no, covered by voltra-ios-adapter     |
| react-native-android-widget | Config plugin name, task handler                 | no, covered by android-widget-adapter |

## Coverage and batch history

### Batch 1, 2026-12-14, all packages 0.1.0, source revision 36219b7

- **Scope:** 9 skills covering every package: five in core (definitions, runtime, platform choice, testing, writing an adapter), the React binding, and one per shipped adapter (Expo, Voltra iOS, Android widget). Frame has no devtools package; diagnostics are taught in frame-runtime and react-widgets. Moving an existing app off direct SDK calls is a planned entry.
- **Sources:** every claim was read against the package sources, the package READMEs and docs/. Runtime behavior that the docs state only in passing (a publish keeps an unavailable answer while prepare() asks again, a failed opening is retried by the next publish, old handles after a context change, timeouts that block a write domain, status object identity) was confirmed with throwaway vitest probes against the built packages.
- **Decisions:**
  - Prerequisites in another package use the consumer form `@priemskiyyy/frame#<skill>`.
  - Adapter skills are typed `core` with their own `library`; only the React binding is a `framework` skill.
  - The schema mistake in define-widgets shows a same-type rewrite (`.trim()`), which compiles and fails at runtime, instead of a default or coercion, which `UnchangedSchema` already refuses at compile time.
  - Examples that name a module (`// src/frame.tsx`) are shared by later examples in the same skill, so the outcome and observation examples run against the setup's real adapters.
- **Checks:**
  - `intent maintainer validate`: 9 skill files pass. Its example check resolves workspace packages to their `src/` entry, where the core's internal `src/...` imports do not resolve, so it sees little of Frame's types; the strict check below is the type check of record.
  - Every ts and tsx fence (74) compiled under `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and `verbatimModuleSyntax` against the built packages, with the React `Register` augmented; 0 diagnostics and no `no-check` fence. Eight mutations (a misspelled option, import, widget key, outcome status, evidence value and adapter option, a removed required `available`, a removed `@ts-expect-error`) were each reported.
  - The test-widgets, write-adapter and react-widgets examples ran under vitest from scratch projects (9 tests). The first run failed the conformance example on a rule the example's fake had invented (refresh refused before any write); the fake was corrected. A wrong expected outcome and a missing skipped check each failed the run.
  - An independent review of every claim against the sources corrected 7 statements: schema refusals happen at publish, not only at load; `latest` is not replaced by reload or readback; mock timeline entries keep their instants; advancing the clock on a first request expires the adapter's opening; conformance failures carry the assertion message, not the check name; Expo's `getTimeline()` is asynchronous; Voltra's `render` runs only before `updateWidget` and `scheduleWidget`. The Voltra README and the `VoltraPayloadOptions` comment made the last claim too and were corrected. No finding was rejected.
- **Remaining work:** the migrate-to-frame skill; device-level confirmation of the provider guidance, which the adapters' own READMEs list as not run.
