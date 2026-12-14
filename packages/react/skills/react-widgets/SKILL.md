---
name: react-widgets
description: "Use when reading or publishing Frame widgets from React or React Native components with @priemskiyyy/frame-react: the Register augmentation, FrameProvider, useWidget for a handle to publish to, useWidgetData and useWidgetStatus to render what Frame wants shown and what it is waiting on, useFrame for context changes on sign-out or account switch, useFrameDiagnostics for a debug screen, publishing app state from the handler or store that changes it, Strict Mode, server rendering and testing hooks over the mock adapter. Not for creating or disposing the Frame (frame-runtime)."
metadata:
  purpose: "Teach components to observe a Frame through hooks that subscribe tear-free and only to what they read, and to publish through the handle of the current context, instead of copying widget data into state, caching handles or owning the Frame's lifecycle in a component."
  type: framework
  framework: react
  library: "@priemskiyyy/frame-react"
  library_version: "0.1.0"
sources:
  - src/index.ts
  - src/context/FrameProvider.tsx
  - src/types/Register.ts
  - src/hooks/useWidget.ts
  - src/hooks/useWidgetData.ts
  - src/hooks/useWidgetStatus.ts
  - src/hooks/useFrame.ts
  - src/hooks/useFrameDiagnostics.ts
  - priemskiyyy/frame:docs/react.md
  - priemskiyyy/frame:docs/recipes.md
  - priemskiyyy/frame:docs/testing.md
requires:
  - "@priemskiyyy/frame#frame-runtime"
---

# Frame in React and React Native

Read frame-runtime first: the Frame is created at module scope, prepared at launch and, if ever, disposed by its owner outside React. This package is a provider and five hooks that only observe: mounting a component opens no adapter, publishes nothing and calls no provider. It needs React 19.2.

## Setup

```tsx
// src/Root.tsx
import { FrameProvider } from "@priemskiyyy/frame-react";
import type { ReactNode } from "react";

import { frame } from "src/frame";

declare module "@priemskiyyy/frame-react" {
  interface Register {
    frame: typeof frame;
  }
}

type RootProps = { children: ReactNode };

export const Root = ({ children }: RootProps) => (
  <FrameProvider frame={frame}>{children}</FrameProvider>
);
```

Write the `Register` block once, next to the Frame or the root, in a file the TypeScript program includes. Until it names a Frame, the provider refuses every Frame, so registration cannot be forgotten. Adapters are not part of a Frame's type, so a platform file's Frame with other adapters or none fits the same registration; a Frame whose registered widgets have other keys, names or data is refused. The provider puts the Frame in context and does nothing else; giving it another Frame switches every hook below.

## Core Patterns

### Pick the hook for what the component shows

```tsx
import {
  useWidget,
  useWidgetData,
  useWidgetStatus,
} from "@priemskiyyy/frame-react";
import { Pressable, Text } from "react-native";

export const StreakCard = () => {
  const data = useWidgetData("streak");
  const { work, latest } = useWidgetStatus("streak");

  return (
    <Text>
      {data === null ? "Nothing on the widget yet" : `${data.days} days`} (
      {work}, {latest?.status ?? "no outcome"})
    </Text>
  );
};

type AddDayButtonProps = { days: number };

export const AddDayButton = ({ days }: AddDayButtonProps) => {
  const streak = useWidget("streak");

  return (
    <Pressable onPress={() => streak.publish({ habit: "Run", days: days + 1 })}>
      <Text>Add a day</Text>
    </Pressable>
  );
};
```

| Hook                    | Returns                                                                         | Renders again when                   |
| ----------------------- | ------------------------------------------------------------------------------- | ------------------------------------ |
| `useWidget(key)`        | The handle in the current context, to publish to                                | A context change replaces the handle |
| `useWidgetData(key)`    | What Frame wants shown, or `null` before anything is accepted and on the server | That value changes                   |
| `useWidgetStatus(key)`  | `{ lifecycle, desired, work, latest }`, idle on the server                      | Any of those change                  |
| `useFrame()`            | The Frame, to change its context or read diagnostics                            | The provider is given another Frame  |
| `useFrameDiagnostics()` | The diagnostics snapshot: each widget's adapter, lifecycle and work             | The snapshot changes                 |

Keys are the registered widget keys, so `useWidgetData("streak")` is typed by the definition and an unknown key is a compile error. A component that only publishes reads `useWidget` and does not render for data or status. `useWidgetData` ignores a publication of equal content; `useWidgetStatus` renders again for work and the latest outcome.

### Publish application state where it changes

```tsx
import { useWidget } from "@priemskiyyy/frame-react";
import { Pressable, Text } from "react-native";

type LogRunButtonProps = {
  days: number;
  onDaysChange: (days: number) => void;
};

export const LogRunButton = ({ days, onDaysChange }: LogRunButtonProps) => {
  const streak = useWidget("streak");

  const handlePress = () => {
    onDaysChange(days + 1);
    streak.publish({ habit: "Run", days: days + 1 });
  };

  return (
    <Pressable onPress={handlePress}>
      <Text>Log a run</Text>
    </Pressable>
  );
};
```

Publish in the handler that writes the state and let Frame deduplicate: equal content ends `unchanged` without a provider call and a request still waiting when a newer one arrives ends `superseded`. After an account change `useWidget` returns the new context's handle, so the handler never publishes through the old one.

When a store that many places write holds the state, subscribe to it once at the app entry, outside React:

```ts
// src/widgetSync.ts
import { frame } from "src/frame";
import { habitStore } from "src/habitStore";

const publishStreak = () => {
  const { habit, days } = habitStore.getState();

  frame.widget("streak").publish({ habit, days });
};

publishStreak();
habitStore.subscribe(publishStreak);
```

`habitStore` is your own store; Zustand and Redux stores both have `getState` and `subscribe`. Their `subscribe` does not call back at once, so publish the current state first. The listener takes the handle from `frame.widget()` each time, so it follows account changes. Import the module once from the entry file.

### Change the account from a component

```tsx
import { useFrame } from "@priemskiyyy/frame-react";
import { Pressable, Text } from "react-native";

type SignOutButtonProps = { onSignedOut: () => void };

export const SignOutButton = ({ onSignedOut }: SignOutButtonProps) => {
  const frame = useFrame();

  const handlePress = async () => {
    await frame.context({ reset: "fallback" });
    onSignedOut();
  };

  return (
    <Pressable onPress={handlePress}>
      <Text>Sign out</Text>
    </Pressable>
  );
};
```

The old handle stops at once and never publishes into the new context; `useWidget` renders again with the new handle, and `useWidgetData` and `useWidgetStatus` follow it, so no component shows the previous account's data. A request the old account had not sent ends `expired`.

### Say when this platform cannot show the widget

```tsx
import { useWidgetStatus } from "@priemskiyyy/frame-react";
import { Text } from "react-native";

export const WidgetSupport = () => {
  const { lifecycle } = useWidgetStatus("streak");

  if (lifecycle.state !== "unavailable") {
    return null;
  }

  return <Text>{lifecycle.remediation ?? lifecycle.reason}</Text>;
};
```

The lifecycle is `idle` until `frame.prepare()` or a first request opens the adapters, except in a Frame with no adapters, which is `unavailable` from the first render.

### Show which adapter hosts a widget on a debug screen

```tsx
import { useFrameDiagnostics } from "@priemskiyyy/frame-react";
import { Text } from "react-native";

export const HostingAdapter = () => {
  const { widgets } = useFrameDiagnostics();

  return <Text>{widgets.streak.adapter?.name ?? "No adapter yet"}</Text>;
};
```

Diagnostics never carry a value a widget shows. The hook reads the live snapshot during server rendering too, so keep it out of markup a server renders.

### Test components over the mock adapter

```tsx
import { Frame, widget } from "@priemskiyyy/frame";
import { createMockAdapter } from "@priemskiyyy/frame/mock";
import { FrameProvider, useWidgetData } from "@priemskiyyy/frame-react";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, test } from "vitest";
import { z } from "zod";

const streak = widget({
  name: "StreakWidget",
  schema: z.object({
    habit: z.string().min(1).max(24),
    days: z.number().int().nonnegative(),
  }),
  fallback: { habit: "Run", days: 0 },
});

type WrapperProps = { children: ReactNode };

test("useWidgetData follows publications and opens nothing on mount", async () => {
  const { adapter, control } = createMockAdapter(streak);
  const frame = new Frame({ widgets: { streak }, adapters: [adapter] });
  const Wrapper = ({ children }: WrapperProps) => (
    <FrameProvider frame={frame}>{children}</FrameProvider>
  );

  const { result } = renderHook(() => useWidgetData("streak"), {
    wrapper: Wrapper,
  });

  expect(result.current).toBeNull();
  expect(control.sessions()).toBe(0);

  await act(() => frame.widget("streak").publish({ habit: "Run", days: 4 }));

  expect(result.current).toEqual({ habit: "Run", days: 4 });
});
```

The test's Frame has the same widgets as the registered one, so the provider accepts it. See test-widgets for scripting provider answers.

## Common Mistakes

### HIGH: Copying widget data into state

Wrong:

```tsx
import { useEffect, useState } from "react";
import { Text } from "react-native";

import { frame } from "src/frame";

export const StreakCard = () => {
  const [data, setData] = useState(frame.widget("streak").get());

  useEffect(
    () =>
      frame
        .widget("streak")
        .subscribe(() => setData(frame.widget("streak").get())),
    [],
  );

  return <Text>{data === null ? "Nothing yet" : `${data.days} days`}</Text>;
};
```

Correct:

```tsx
import { useWidgetData } from "@priemskiyyy/frame-react";
import { Text } from "react-native";

export const StreakCard = () => {
  const data = useWidgetData("streak");

  return <Text>{data === null ? "Nothing yet" : `${data.days} days`}</Text>;
};
```

The copy misses a change between render and effect, tears under concurrent rendering, keeps listening to the old context's handle after an account change, and breaks hydration. The hooks use `useSyncExternalStore` and follow the current handle. Source: docs/react.md#read-a-widget.

### HIGH: Publishing application state from an effect

Wrong:

```tsx
import { useWidget } from "@priemskiyyy/frame-react";
import { useEffect } from "react";

type StreakSyncProps = { days: number };

export const StreakSync = ({ days }: StreakSyncProps) => {
  const streak = useWidget("streak");

  useEffect(() => {
    streak.publish({ habit: "Run", days });
  }, [streak, days]);

  return null;
};
```

Correct:

```tsx
import { useWidget } from "@priemskiyyy/frame-react";
import { Pressable, Text } from "react-native";

type LogRunButtonProps = {
  days: number;
  onDaysChange: (days: number) => void;
};

export const LogRunButton = ({ days, onDaysChange }: LogRunButtonProps) => {
  const streak = useWidget("streak");

  const handlePress = () => {
    onDaysChange(days + 1);
    streak.publish({ habit: "Run", days: days + 1 });
  };

  return (
    <Pressable onPress={handlePress}>
      <Text>Log a run</Text>
    </Pressable>
  );
};
```

The effect acts a render and a commit after the change, publishes again on every mount and in every mounted copy, and stops when its component unmounts, so a change made on another screen never reaches the widget. Publish in the handler that writes the state, or subscribe to the store once at the app entry. Source: docs/recipes.md#mirror-application-state-to-the-widget.

### HIGH: Acting on a status change in an effect

Wrong:

```tsx
import { useWidgetStatus } from "@priemskiyyy/frame-react";
import { useEffect } from "react";

export const WidgetFailureLog = () => {
  const { latest } = useWidgetStatus("streak");

  useEffect(() => {
    if (latest?.status === "indeterminate") {
      console.warn("The widget may not have updated", latest.reason);
    }
  }, [latest]);

  return null;
};
```

Correct:

```ts
// src/widgetLogging.ts
import { frame } from "src/frame";

frame.diagnostics.events.subscribe((event) => {
  if (event.type !== "request-settled") {
    return;
  }

  if (event.outcome.status === "indeterminate") {
    console.warn("The widget may not have updated", event.widget.key);
  }
});
```

The effect logs only while that component is mounted, runs again for an outcome it already logged when it remounts, and misses an outcome replaced before it rendered. For app-wide logging, subscribe to `frame.diagnostics.events` once at the app entry. For a message about one publish, read the outcome that `publish` resolves in the handler. Source: src/types/FrameDiagnostics.ts, docs/outcomes.md.

### HIGH: Creating or disposing the Frame in a component

`const frame = useMemo(() => new Frame(...), [])` or `useEffect(() => () => frame.dispose(), [])` ties the Frame to a mount: a remount reopens adapters and forgets what was submitted, and Strict Mode's effect replay disposes it for good, after which every request answers `disposed`. Create it at module scope; whoever constructed it prepares and disposes it. Source: docs/react.md#provide-it, src/context/FrameProvider.tsx.

### HIGH: No `Register` augmentation

Without the `declare module "@priemskiyyy/frame-react"` block, `<FrameProvider frame={frame}>` is a type error and casts creep in to silence it. Add the block once, with `typeof frame`, in a file the program includes. Source: src/types/Register.ts.

### HIGH: Holding a handle across an account change

`const streak = useRef(frame.widget("streak")).current`, a `useMemo` over it, or a module-level handle keeps the old context's handle: after `frame.context()` it reads `null` and every publish ends `expired`. Call `useWidget(key)` in the component that publishes, or `frame.widget(key)` at the moment of publishing outside React. Source: docs/react.md#accounts.

### MEDIUM: Reading data in a component that only publishes

A button that calls `useWidgetData` or `useWidgetStatus` just to reach `publish` renders on every publication and status change. `useWidget` gives the handle and renders only when the context changes. Source: docs/react.md#read-a-widget.

### MEDIUM: Publishing during render

`streak.publish(...)` in a component body runs on every render, twice in Strict Mode, and during server rendering. Publish from the event handler that changes the data. Source: docs/recipes.md#mirror-application-state-to-the-widget.

### MEDIUM: Hooks outside a provider

Every hook throws `FrameError` with `INVALID_CONFIGURATION` and the message `Frame hooks must be used within a FrameProvider.` Render screens and tests under `FrameProvider`. Source: src/hooks/useFrame.ts.

## Completion

- `Register` names `typeof frame` once and `FrameProvider` wraps the root; the Frame is created at module scope.
- Components read with `useWidgetData`, `useWidgetStatus` or `useFrameDiagnostics`, publish through `useWidget`, and never copy widget values into state or cache a handle.
- Sign-out and account switches go through `useFrame().context()`, and the next render shows the fallback, not the previous account's data.
- Hook tests render under a provider of a mock-backed Frame and assert `control.sessions()` is `0` after mount.
