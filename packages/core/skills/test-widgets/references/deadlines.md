# Control deadlines with the test clock

```ts
import { Frame } from "@priemskiyyy/frame";
import {
  createMockAdapter,
  createTestClock,
  settle,
} from "@priemskiyyy/frame/mock";
import { expect, test } from "vitest";

import { streak } from "src/widgets/streak";

test("a call past the timeout is indeterminate and blocks its write domain", async () => {
  const clock = createTestClock({ now: 1_760_000_000_000 });
  const { adapter, control } = createMockAdapter(streak);
  const frame = new Frame({
    widgets: { streak },
    adapters: [adapter],
    clock,
    timeout: 500,
  });
  const widget = frame.widget("streak");

  control.script({ outcome: "hold" });

  const stuck = widget.publish({ habit: "Run", days: 1 });

  await settle();
  clock.advance(500);

  expect(await stuck).toMatchObject({
    status: "indeterminate",
    reason: "timeout",
  });
  expect(widget.status.get().work).toBe("blocked");
  expect((await widget.publish({ habit: "Run", days: 2 })).status).toBe(
    "blocked",
  );

  control.held()[0]?.release();
  await settle();

  expect(widget.status.get().work).toBe("idle");
});
```

- Frame reads every instant and timer through `clock`.
- A call's timer starts when the call does, so `settle` first, then `advance`, which runs every due timer in order.
- `pending()` counts timers not yet fired.
