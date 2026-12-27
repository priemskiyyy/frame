---
description: Short answers to what an application does with Frame: prepare at launch, mirror state to a widget, say when a widget is unsupported, open a screen from a tap, switch accounts.
---

# Recipes

Each recipe assumes a Frame with one widget, `streak`, and a registered `frame` for the React hooks, as in [getting started](getting-started.md).

## Prepare at launch

An adapter opens at the first publish. Some providers keep the layout they last registered until they are opened, even after an app update, so open at launch:

```ts
const { widgets } = await frame.prepare();

if (widgets.streak.status === "unavailable") {
  console.log(widgets.streak.reason, widgets.streak.remediation);
}
```

`prepare()` never rejects. `unavailable` is the adapter's own answer, `failed` means opening threw, and preparing again after either asks the adapters again.

## Mirror application state to the widget

Publish where your state changes, in the handler that writes it, and let Frame deduplicate. Equal content ends `unchanged` without a provider call, and a request still waiting when a newer one arrives ends `superseded`, so there is no throttling to write:

```tsx
import { useWidget } from "@priemskiyyy/frame-react";

type LogRunButtonProps = {
  days: number;
  onDaysChange: (days: number) => void;
};

const LogRunButton = ({ days, onDaysChange }: LogRunButtonProps) => {
  const streak = useWidget("streak");

  const handlePress = () => {
    onDaysChange(days + 1);
    streak.publish({ habit: "Run", days: days + 1 });
  };

  return <Button label="Log a run" onPress={handlePress} />;
};
```

`useWidget` returns the handle of the current context, so after an account change the handler publishes through the new handle, never an old one.

When the state lives in a store that many places write, subscribe to the store once at the app entry, outside React:

```ts
const publishStreak = () => {
  const { habit, days } = habitStore.getState();

  frame.widget("streak").publish({ habit, days });
};

publishStreak();
habitStore.subscribe(publishStreak);
```

`habitStore` is your own store; Zustand and Redux stores both have `getState` and `subscribe`. Their `subscribe` does not call back at once, so publish the current state first. Taking the handle from `frame.widget()` inside the listener follows account changes.

Avoid an effect that watches the state and publishes: it publishes again on every mount, it waits for a render to act, and it stops when its component unmounts.

## Say when a widget is unsupported here

Once the Frame has prepared, the lifecycle says whether this runtime can host the widget: until `prepare()` or a first publish it is `idle`. A Frame with no adapter answers `unavailable` from the start, so a first render can say so:

```tsx
import { useWidgetStatus } from "@priemskiyyy/frame-react";
import { Text } from "react-native";

const WidgetSupport = () => {
  const { lifecycle } = useWidgetStatus("streak");
  const isUnavailable = lifecycle.state === "unavailable";

  if (!isUnavailable) {
    return null;
  }

  return <Text>{`${lifecycle.reason} ${lifecycle.remediation ?? ""}`}</Text>;
};
```

## Open a screen when the widget is tapped

A tap belongs to the layout, so a handle has no press handler. Put the destination in the widget's data, where the schema validates it, and let each layout attach it with its provider's own primitive:

```ts
// widgets/streak.ts
import { widget } from "@priemskiyyy/frame";
import type { WidgetData } from "@priemskiyyy/frame";
import { z } from "zod";

export const streak = widget({
  name: "StreakWidget",
  schema: z.object({
    habit: z.string().min(1).max(24),
    days: z.number().int().nonnegative(),
    url: z.url(),
  }),
  fallback: { habit: "Run", days: 0, url: "myapp://streak" },
});

export type StreakData = WidgetData<typeof streak>;
```

```tsx
import { Text, VStack } from "@expo/ui/swift-ui";
import { widgetURL } from "@expo/ui/swift-ui/modifiers";
import type { AndroidLayout } from "@priemskiyyy/frame-android-widget";
import type { ExpoLayout } from "@priemskiyyy/frame-expo";
import type { VoltraLayout } from "@priemskiyyy/frame-voltra-ios";
import * as VoltraClient from "@use-voltra/ios-client";
import { FlexWidget, TextWidget } from "react-native-android-widget";

import type { StreakData } from "./widgets/streak";

// Expo: one widgetURL modifier for the whole widget, inside the "widget" function.
const StreakView: ExpoLayout<StreakData> = (props) => {
  "widget";

  return (
    <VStack modifiers={[widgetURL(props.url)]}>
      <Text>{`${props.days} day streak`}</Text>
    </VStack>
  );
};

// Voltra: a Link around the content of each family.
const render: VoltraLayout<StreakData> = (data) => ({
  systemSmall: (
    <VoltraClient.Voltra.Link destination={data.url}>
      <VoltraClient.Voltra.Text>{`${data.days} days`}</VoltraClient.Voltra.Text>
    </VoltraClient.Voltra.Link>
  ),
});

// Android: a click action on any element.
const StreakCard: AndroidLayout<StreakData> = (data) => (
  <FlexWidget clickAction="OPEN_URI" clickActionData={{ uri: data.url }}>
    <TextWidget text={`${data.days} days`} />
  </FlexWidget>
);
```

The app receives the URL like any other link, through `Linking` or your router, so give the app a `scheme` and handle the route as you would for a push notification. Because `url` is data, it is validated, deduplicated and swapped with the rest of the publication, and `reset()` restores the fallback's. Frame does not wrap taps: that would put a second, provider-shaped API beside the one each SDK already documents. Voltra also takes a `deepLinkUrl` per widget entry, which the adapter does not pass today.

## Switch accounts

A context is the boundary between one account's data and the next. End it when the account changes:

```ts
await frame.context({ reset: "fallback" });
```

Every handle of the old context ends at once, a request it had not sent expires, and each widget is replaced with its fallback so the next account never sees the last one's data. The hooks render again with the new handles. Use `reset: "preserve"` only for content that is the same for every account.

The report says which resets landed:

```ts
import type { PublicationOutcome } from "@priemskiyyy/frame";

const mayShowOldAccount = {
  submitted: false,
  unchanged: false,
  superseded: false,
  skipped: false,
  expired: false,
  invalid: true,
  unavailable: true,
  failed: true,
  indeterminate: true,
  blocked: true,
  disposed: true,
} satisfies Record<PublicationOutcome["status"], boolean>;

const { widgets } = await frame.context({ reset: "fallback" });
const reset = widgets.streak;

if (reset === undefined || mayShowOldAccount[reset.status]) {
  console.warn("The old account's widget may still be showing.");
}
```

A reset that ended `expired` was overtaken by a newer context, whose own reset replaces the widget. A newer context started with `reset: "preserve"` has none, so it takes over the one that waits: the widget is still reset, and the report of the sign-out says how that ended. A publication of the new account may take the place of a reset that waits. The report then names what came of it: `superseded` when that publication arrived, and the reset is sent after all when it wrote nothing. A widget is missing from the report only when the Frame was disposed.

A reset that ended `blocked` was never tried, because an earlier call has not answered. Frame sends it once that call answers, unless a publication of the new account has arrived by then, and `status.latest` of the new handle tells how it ended. Until then the old account may still be shown, and a call that never answers keeps it there.

After `indeterminate` or `failed`, take the old account off yourself, because Frame does not retry. As long as the new account has published nothing, call `frame.widget("streak").reset()` again a moment later, until it ends `submitted`, `unchanged` or `skipped`. Wait longer each time, because a provider that is broken answers at once. A publication of the new account that arrives replaces the old one's data as well.

Frame persists nothing. When the app is closed after the sign-out and before the reset resolved, the next start knows nothing of it, and the old account's data is still on the home screen. So call `frame.context()` at launch too when nobody is signed in.

## Tell the user what is known

An outcome names what Frame knows, so a message can too:

```ts
import type { PublicationOutcome } from "@priemskiyyy/frame";

const messages = {
  submitted: "Sent to the widget",
  unchanged: "The widget already has this value",
  superseded: "A newer update carries the value",
  skipped: "No widget is placed yet",
  invalid: "Frame refused the value",
  failed: "Nothing was written, so publishing again is safe",
  indeterminate: "The widget may or may not have updated",
  blocked: "An earlier update has not answered yet",
  expired: "The account changed before this was sent",
  disposed: "Widgets are shut down",
} satisfies Record<
  Exclude<PublicationOutcome["status"], "unavailable">,
  string
>;

export const describePublish = async (days: number) => {
  const outcome = await frame.widget("streak").publish({ habit: "Run", days });

  if (outcome.status === "unavailable") {
    return outcome.remediation ?? outcome.reason;
  }

  return messages[outcome.status];
};
```

Do not turn `submitted` into "the widget is up to date": no provider says what the host displays. The lookup words every other status, so a status added later fails the build until it has a message.

## Show which adapter hosts a widget

For a debug screen, `useFrameDiagnostics` reads the frame's snapshot. It names the hosting adapter, the lifecycle and the work of each widget, and never carries a value a widget shows:

```tsx
import { useFrameDiagnostics } from "@priemskiyyy/frame-react";
import { Text } from "react-native";

const HostingAdapter = () => {
  const { widgets } = useFrameDiagnostics();

  return <Text>{widgets.streak.adapter?.name ?? "No adapter yet"}</Text>;
};
```
