import { createTestClock } from "src/mock/createTestClock";
import { settle } from "src/mock/settle";
import type { JsonRecord } from "src/types/JsonRecord";
import type { WidgetAdapter } from "src/types/WidgetAdapter";
import { Frame } from "src/utils/Frame";
import { createStreakFrame, ready, streak } from "src/utils/Frame.fixture";
import { expect, test } from "vitest";

const ANN = ready(9, "ann");
const BOB = ready(1, "bob");
const FALLBACK = { state: "empty" };

/** A Frame whose widget shows what Ann published. */
const createAnnsFrame = async () => {
  const created = createStreakFrame();

  await created.widget.publish(ANN);

  return created;
};

/** Records every value it writes, has no timeline, as the Android adapter, and may refuse a value as a layout that throws does. */
const createSnapshotOnlyFrame = (
  refuses: (data: JsonRecord) => boolean = () => false,
) => {
  const written: JsonRecord[] = [];
  const calls: JsonRecord[] = [];

  const adapter: WidgetAdapter<typeof ANN, "StreakWidget"> = {
    name: "snapshot-only",
    definition: streak,
    open: () => ({
      status: "opened",
      session: {
        writeDomain: "snapshot-only:StreakWidget",
        publish: (data) => {
          calls.push(data);

          if (refuses(data)) {
            return { status: "failed", error: new Error("The layout threw.") };
          }

          written.push(data);

          return { status: "submitted", evidence: "sdk-call-returned" };
        },
      },
    }),
  };

  const frame = new Frame({
    widgets: { streak },
    adapters: [adapter],
    clock: createTestClock({ now: 1_000_000 }),
  });

  return { frame, written, calls };
};

test("a publication that takes the place of the reset and then writes nothing leaves the fallback, not the old account", async () => {
  const { frame, control } = await createAnnsFrame();

  control.script({ outcome: "fail", error: new Error("The layout threw.") });

  const context = frame.context();
  const bob = await frame.widget("streak").publish(BOB);
  const { widgets } = await context;

  expect(bob).toMatchObject({ status: "failed" });
  expect(widgets.streak).toMatchObject({ status: "submitted" });
  expect(control.stored()).toEqual([{ at: 0, data: FALLBACK }]);
});

test("a publication that takes the place of the reset and arrives is the only call", async () => {
  const { frame, control } = await createAnnsFrame();
  const context = frame.context();
  const bob = await frame.widget("streak").publish(BOB);
  const { widgets } = await context;

  expect(widgets.streak).toMatchObject({
    status: "superseded",
    by: { id: bob.request.id },
  });
  expect(control.calls().map((call) => call.operation)).toEqual([
    "publish",
    "publish",
  ]);
  expect(control.stored()).toEqual([{ at: 0, data: BOB }]);
});

test("a reset waits through several publications, and names the one that arrived", async () => {
  const { frame, control } = await createAnnsFrame();

  control.script({ outcome: "hold" });

  const context = frame.context();
  const widget = frame.widget("streak");
  const first = widget.publish(BOB);

  await settle();

  const second = widget.publish(ready(2, "bob"));

  control.held()[0]?.fail(new Error("The layout threw."));

  expect(await first).toMatchObject({ status: "failed" });

  const { status, request } = await second;
  const { widgets } = await context;

  expect(status).toBe("submitted");
  expect(widgets.streak).toMatchObject({
    status: "superseded",
    by: { id: request.id },
  });
  expect(control.stored()).toEqual([{ at: 0, data: ready(2, "bob") }]);
});

test("a publication that a newer one replaced says nothing about the reset, and the newer one does", async () => {
  const { frame, control } = await createAnnsFrame();

  control.script({ outcome: "fail" });

  const context = frame.context();
  const widget = frame.widget("streak");

  widget.publish(BOB);
  widget.publish(ready(2, "bob"));

  expect((await context).widgets.streak).toMatchObject({ status: "submitted" });
  expect(control.stored()).toEqual([{ at: 0, data: FALLBACK }]);
});

test("an application that publishes again at every failure cannot push the reset away", async () => {
  const { frame, written, calls } = createSnapshotOnlyFrame(
    (data) => data.label === "bob",
  );

  await frame.widget("streak").publish(ANN);

  const context = frame.context();
  const widget = frame.widget("streak");
  let left = 20;

  widget.status.subscribe(() => {
    if (widget.status.get().latest?.status !== "failed" || left === 0) {
      return;
    }

    left -= 1;
    widget.publish(BOB);
  });

  await widget.publish(BOB);

  const { widgets } = await context;

  expect(widgets.streak).toMatchObject({ status: "submitted" });
  expect(calls.slice(0, 3)).toEqual([ANN, BOB, FALLBACK]);
  expect(written).toEqual([ANN, FALLBACK]);
});

test("the report says when the old account may still be shown, whoever took the place of the reset", async () => {
  const { frame, clock, control, widget } = createStreakFrame();

  control.script({ outcome: "hold" });
  widget.publish(ANN);
  await settle();

  const context = frame.context();
  const bob = frame.widget("streak").publish(BOB);

  await settle();
  clock.advance(5_000);

  expect(await bob).toMatchObject({ status: "blocked" });
  expect((await context).widgets.streak).toMatchObject({ status: "blocked" });
});

test("a publication that took the place of the reset and may have arrived leaves the report as uncertain as it is", async () => {
  const { frame, control } = await createAnnsFrame();
  const error = new Error("The native call threw.");

  control.script({ outcome: "throw", error });

  const context = frame.context();
  const bob = await frame.widget("streak").publish(BOB);
  const { widgets } = await context;

  expect(bob).toMatchObject({ status: "indeterminate" });
  expect(widgets.streak).toMatchObject({
    status: "indeterminate",
    reason: "provider-error",
    error,
  });
  expect(control.calls()).toHaveLength(2);
});

test("a reset that waits for a publication ends with its context, or with the Frame", async () => {
  const { frame, control } = await createAnnsFrame();

  control.script({ outcome: "hold" });

  const first = frame.context();

  frame.widget("streak").publish(BOB);
  await settle();

  const second = frame.context();

  expect((await first).widgets.streak).toMatchObject({ status: "expired" });

  frame.dispose();

  expect((await second).widgets.streak).toMatchObject({ status: "disposed" });
});

test("a timeline that the adapter cannot do does not take the reset with it, also before the adapter opened", async () => {
  const { frame, written } = createSnapshotOnlyFrame();
  const context = frame.context();

  const timeline = await frame
    .widget("streak")
    .publishTimeline([{ at: 1_000_000, data: BOB }]);

  expect(timeline).toMatchObject({ status: "unavailable" });
  expect((await context).widgets.streak).toMatchObject({ status: "submitted" });
  expect(written).toEqual([FALLBACK]);
});

test("the reset that is sent after all never wipes what the new account publishes next", async () => {
  const { frame, control } = await createAnnsFrame();

  control.script(
    { outcome: "fail", error: new Error("The layout threw.") },
    { outcome: "hold" },
  );

  const context = frame.context();
  const widget = frame.widget("streak");

  expect(await widget.publish(BOB)).toMatchObject({ status: "failed" });

  await settle();

  const second = widget.publish(ready(2, "bob"));

  await settle();
  control.held()[0]?.release();

  expect((await context).widgets.streak).toMatchObject({ status: "submitted" });
  expect(await second).toMatchObject({ status: "submitted" });
  expect(widget.get()).toEqual(ready(2, "bob"));
  expect(control.stored()).toEqual([{ at: 0, data: ready(2, "bob") }]);
});

test("a reset whose replacement was disposed says disposed, not that something newer arrived", async () => {
  const { frame, control, widget } = createStreakFrame();

  control.script({ outcome: "hold" });
  widget.publish(ANN);
  await settle();

  const first = frame.context();

  frame.widget("streak").publish(BOB);
  await settle();

  // The Frame ends inside of the notice of the next reset, before the handles of this context do.
  frame.diagnostics.events.subscribe(({ type }) => {
    if (type !== "request-accepted") {
      return;
    }

    frame.dispose();
  });
  frame.context();

  expect((await first).widgets.streak).toMatchObject({ status: "disposed" });
});

test("where no widget is placed, the publication that says so answers for the reset too", async () => {
  const { frame, control } = await createAnnsFrame();

  control.script({ outcome: "skip" });

  const context = frame.context();

  expect(await frame.widget("streak").publish(BOB)).toMatchObject({
    status: "skipped",
  });
  expect((await context).widgets.streak).toMatchObject({
    status: "superseded",
  });
  expect(control.calls()).toHaveLength(2);
});

test("the reset never wipes a value of the new account that has arrived, also when their next one fails", async () => {
  const { frame, control } = await createAnnsFrame();

  control.script(
    { outcome: "hold" },
    { outcome: "fail", error: new Error("The layout threw.") },
  );

  const context = frame.context();
  const widget = frame.widget("streak");
  const first = widget.publish(BOB);

  await settle();

  const second = widget.publish(ready(2, "bob"));

  control.held()[0]?.release();

  const { status, request } = await first;

  expect(status).toBe("submitted");
  expect(await second).toMatchObject({ status: "failed" });
  expect((await context).widgets.streak).toMatchObject({
    status: "superseded",
    by: { id: request.id },
  });
  await settle();
  expect(control.stored()).toEqual([{ at: 0, data: BOB }]);
  expect(control.calls()).toHaveLength(3);
});
