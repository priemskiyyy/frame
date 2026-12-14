# Schedule, redraw and read back

Use this when the widget should change at set times, when the host should redraw, or when you need what the provider stores.

```ts
import { frame } from "src/frame";

export const scheduleTomorrow = async (days: number) => {
  const now = Date.now();
  const streak = frame.widget("streak");

  const scheduled = await streak.publishTimeline([
    { at: now, data: { habit: "Run", days } },
    { at: now + 24 * 60 * 60 * 1000, data: { habit: "Run", days: days + 1 } },
  ]);

  const reloaded = await streak.reload();
  const stored = await streak.readback();
  const isRead = stored.status === "read";

  return {
    scheduled: scheduled.status,
    reloaded: reloaded.status,
    stored: isRead ? stored.entries.length : stored.status,
  };
};
```

- A timeline replaces the whole schedule. Otherwise the outcome is `invalid` with `invalid-timeline`, or with `limit-exceeded` for too many entries. A valid timeline has:
  - at least one entry and at most `limits.entries`;
  - instants that are safe-integer epoch milliseconds, strictly increasing;
  - a first entry that is not in the future.
- `get()` is the entry current when you publish and does not move on later. Frame schedules nothing.
- `reload()` ending `submitted` acknowledges the request, never a render.
- `readback()` ends `read` with the stored entries the schema still accepts and a count of `rejected` ones. It is evidence about storage, not the screen. An adapter without an operation answers `unavailable` for it; platform-adapters lists which adapter has which.
