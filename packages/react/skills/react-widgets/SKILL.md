---
name: react-widgets
description: "Use when showing or publishing Frame widgets from React or React Native components with @priemskiyyy/frame-react: registering and providing the Frame, rendering what a widget shows and what Frame is waiting on, publishing from a button or a store, clearing widgets on sign-out or account switch, saying when a platform cannot show a widget, a debug screen of hosting adapters, Strict Mode and server rendering, and testing hooks over the mock adapter. Not for creating or disposing the Frame (frame-runtime)."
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

Read frame-runtime first: the Frame is created at module scope, prepared at launch and, if ever, disposed by its owner outside React.

## Rules

- Register `typeof frame` once and wrap the root in `FrameProvider` (see Setup).
- Render widget values with `useWidgetData` and `useWidgetStatus`, never a copy in state (see Pick the hook for what the component shows).
- Publish from the handler that changes the state, or from one store subscription at the app entry, never from an effect that watches the state (see Publish application state where it changes).
- Log or act on outcomes from `frame.diagnostics.events` at the app entry, or from the outcome `publish` resolves, never from an effect on `useWidgetStatus` (see Acting on a status change in an effect).
- Take a handle from `useWidget(key)` in the component that publishes, never from a ref or a module constant (see Holding a handle across an account change).
- Change the account with `useFrame().context()` (see Change the account from a component).

This package is a provider and five hooks that only observe: mounting a component opens no adapter, publishes nothing and calls no provider. It needs React 19.2.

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

- Write the `Register` block once, next to the Frame or the root, in a file the TypeScript program includes. Until it names a Frame, the provider refuses every Frame, so registration cannot be forgotten.
- Adapters are not part of a Frame's type, so a platform file's Frame with other adapters, or none, fits the same registration.
- A Frame whose registered widgets have other keys, names or data is refused.
- The provider puts the Frame in context and does nothing else. Giving it another Frame switches every hook below.

## Core Patterns

### Pick the hook for what the component shows

Use this whenever a component renders widget state or publishes to a widget.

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

| Hook                    | Returns                                                                          | Renders again when                   |
| ----------------------- | -------------------------------------------------------------------------------- | ------------------------------------ |
| `useWidget(key)`        | The handle in the current context, to publish to.                                | A context change replaces the handle |
| `useWidgetData(key)`    | What Frame wants shown, or `null` before anything is accepted and on the server. | That value changes                   |
| `useWidgetStatus(key)`  | `{ lifecycle, desired, work, latest }`, idle on the server.                      | Any of those change                  |
| `useFrame()`            | The Frame, to change its context or read diagnostics.                            | The provider is given another Frame  |
| `useFrameDiagnostics()` | The diagnostics snapshot: each widget's adapter, lifecycle and work.             | The snapshot changes                 |

- Keys are the registered widget keys, so `useWidgetData("streak")` is typed by the definition and an unknown key is a compile error.
- A component that only publishes reads `useWidget`, and does not render for data or status.
- `useWidgetData` ignores a publication of equal content. `useWidgetStatus` renders again for the work and the latest outcome.
- The hooks are for rendering. They have no change callback, so act on a change where it happens (see the next pattern and Acting on a status change in an effect).

Read [hook tests](references/testing.md) when you test a hook or a component that reads a widget. Read [the debug screen](references/debug-screen.md) when you build a debug or support screen with `useFrameDiagnostics`.

### Publish application state where it changes

Use this when application state that a widget shows changes, from a button or from anywhere in the app.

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

- Publish on every change and let Frame deduplicate: equal content ends `unchanged` without a provider call, and a request still waiting when a newer one arrives ends `superseded`.
- After an account change `useWidget` returns the new context's handle, so the handler never publishes through the old one.
- `habitStore` is your own store; Zustand and Redux stores both have `getState` and `subscribe`. Their `subscribe` does not call back at once, so publish the current state first.
- The listener takes the handle from `frame.widget()` each time, so it follows account changes. Import the module once from the entry file.

### Change the account from a component

Use this when a sign-out or account switch button lives in a component.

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

- The old handle stops at once and never publishes into the new context.
- `useWidget` renders again with the new handle, and `useWidgetData` and `useWidgetStatus` follow it, so no component shows the previous account's data.
- A request the old account had not sent ends `expired`.

### Say when this platform cannot show the widget

Use this when a screen should explain why the home screen widget is missing.

```tsx
import { useWidgetStatus } from "@priemskiyyy/frame-react";
import { Text } from "react-native";

export const WidgetSupport = () => {
  const { lifecycle } = useWidgetStatus("streak");
  const isUnavailable = lifecycle.state === "unavailable";

  if (!isUnavailable) {
    return null;
  }

  return <Text>{lifecycle.remediation ?? lifecycle.reason}</Text>;
};
```

The lifecycle is `idle` until `frame.prepare()` or a first request opens the adapters. A Frame with no adapters is the exception: it is `unavailable` from the first render.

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

The effect logs only while that component is mounted, runs again for an outcome it already logged when it remounts, and misses an outcome replaced before it rendered. For a message about one publish, read the outcome that `publish` resolves in the handler instead. Source: src/types/FrameDiagnostics.ts, docs/outcomes.md.

### HIGH: Creating or disposing the Frame in a component

Wrong:

```tsx
import { Frame } from "@priemskiyyy/frame";
import { FrameProvider } from "@priemskiyyy/frame-react";
import { useEffect, useMemo } from "react";
import type { ReactNode } from "react";

import { streak } from "src/frame";

type RootProps = { children: ReactNode };

export const Root = ({ children }: RootProps) => {
  const frame = useMemo(() => new Frame({ widgets: { streak } }), []);

  useEffect(() => () => frame.dispose(), [frame]);

  return <FrameProvider frame={frame}>{children}</FrameProvider>;
};
```

Correct:

```tsx
import { FrameProvider } from "@priemskiyyy/frame-react";
import type { ReactNode } from "react";

import { frame } from "src/frame";

type RootProps = { children: ReactNode };

export const Root = ({ children }: RootProps) => (
  <FrameProvider frame={frame}>{children}</FrameProvider>
);
```

Tying the Frame to a mount means a remount reopens adapters and forgets what was submitted, and Strict Mode's effect replay disposes it for good, after which every request answers `disposed`. Create it at module scope; whoever constructed it prepares and disposes it. Source: docs/react.md#provide-it, src/context/FrameProvider.tsx.

### HIGH: No `Register` augmentation

Wrong:

```tsx
import { FrameProvider } from "@priemskiyyy/frame-react";
import type { ReactNode } from "react";

import { frame } from "src/frame";

type RootProps = { children: ReactNode };

export const Root = ({ children }: RootProps) => (
  <FrameProvider frame={frame}>{children}</FrameProvider>
);
```

Correct:

```ts
import type {} from "@priemskiyyy/frame-react";

import type { frame } from "src/frame";

declare module "@priemskiyyy/frame-react" {
  interface Register {
    frame: typeof frame;
  }
}
```

Without the block, `<FrameProvider frame={frame}>` is a type error, and casts creep in to silence it. Add the block once, with `typeof frame`, in a file the program includes. Source: src/types/Register.ts.

### HIGH: Holding a handle across an account change

Wrong:

```tsx
import { useRef } from "react";
import { Pressable, Text } from "react-native";

import { frame } from "src/frame";

export const AddDayButton = () => {
  const streak = useRef(frame.widget("streak")).current;

  return (
    <Pressable onPress={() => streak.publish({ habit: "Run", days: 1 })}>
      <Text>Add a day</Text>
    </Pressable>
  );
};
```

Correct:

```tsx
import { useWidget } from "@priemskiyyy/frame-react";
import { Pressable, Text } from "react-native";

export const AddDayButton = () => {
  const streak = useWidget("streak");

  return (
    <Pressable onPress={() => streak.publish({ habit: "Run", days: 1 })}>
      <Text>Add a day</Text>
    </Pressable>
  );
};
```

A ref, a `useMemo` over the handle or a module-level handle keeps the old context's handle: after `frame.context()` it reads `null` and every publish ends `expired`. Call `useWidget(key)` in the component that publishes, or `frame.widget(key)` at the moment of publishing outside React. Source: docs/react.md#accounts.

### MEDIUM: Reading data in a component that only publishes

A button that calls `useWidgetData` or `useWidgetStatus` just to reach `publish` renders on every publication and status change. `useWidget` gives the handle and renders only when the context changes. Source: docs/react.md#read-a-widget.

### MEDIUM: Publishing during render

`streak.publish(...)` in a component body runs on every render, twice in Strict Mode, and during server rendering. Publish from the event handler that changes the data. Source: docs/recipes.md#mirror-application-state-to-the-widget.

### MEDIUM: Hooks outside a provider

Every hook throws `FrameError` with `INVALID_CONFIGURATION`. Its message is `Frame hooks must be used within a FrameProvider.` Render screens and tests under `FrameProvider`. Source: src/hooks/useFrame.ts.

## Completion

- `tsc` passes, and a search for `interface Register` finds one block naming `typeof frame`. If the provider refuses the Frame, add the block next to the Frame or the root.
- A search of the components for `new Frame(` and `.dispose(` finds nothing. Move a Frame a component creates to module scope, and its disposal to the Frame's owner.
- No `useEffect` publishes or logs a widget value. Move a publish into the handler that changes the state, or into one store subscription at the entry. Move logging to `frame.diagnostics.events`.
- No `useState` holds widget data, and no `useRef` or `useMemo` holds a handle. Read data with the hooks, and take handles from `useWidget`.
- After signing out through `useFrame().context()`, the next render shows the fallback, not the previous account's data. If it does not, a component reads a copy or a cached handle.
- Hook tests, as in [hook tests](references/testing.md), render under a provider of a mock-backed Frame and assert `control.sessions()` is `0` after mount. If it is not, something in the tree publishes or prepares during render.
