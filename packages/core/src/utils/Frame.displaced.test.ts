import { createTestClock } from "src/mock/createTestClock";
import type { JsonRecord } from "src/types/JsonRecord";
import type { StandardSchema } from "src/types/StandardSchema";
import type { WidgetAdapter } from "src/types/WidgetAdapter";
import { Frame } from "src/utils/Frame";
import { createStreakFrame, ready, streak } from "src/utils/Frame.fixture";
import { widget } from "src/utils/widget";
import { expect, test } from "vitest";

const NOW = 1_000_000;

/** A Frame over an adapter without a timeline, as the Android adapter, that is not open yet. */
const createSnapshotOnlyFrame = () => {
  const written: ReturnType<typeof ready>[] = [];

  const adapter: WidgetAdapter<ReturnType<typeof ready>, "StreakWidget"> = {
    name: "snapshot-only",
    definition: streak,
    open: () => ({
      status: "opened",
      session: {
        writeDomain: "snapshot-only:StreakWidget",
        publish: (data) => {
          written.push(data);

          return { status: "submitted", evidence: "sdk-call-returned" };
        },
      },
    }),
  };

  const frame = new Frame({
    widgets: { streak },
    adapters: [adapter],
    clock: createTestClock({ now: NOW }),
  });

  return { frame, widget: frame.widget("streak"), written };
};

test("a timeline the adapter turns out to lack gives the snapshot its place back", async () => {
  const { widget, written } = createSnapshotOnlyFrame();
  const snapshot = widget.publish(ready(1));
  const timeline = widget.publishTimeline([{ at: NOW, data: ready(2) }]);

  expect(await timeline).toMatchObject({ status: "unavailable" });
  expect(await snapshot).toMatchObject({ status: "submitted", revision: 1 });
  expect(written).toEqual([ready(1)]);
  expect(widget.get()).toEqual(ready(1));
  expect(widget.status.get()).toMatchObject({
    desired: { state: "accepted", origin: "publication", revision: 1 },
    work: "idle",
    latest: { status: "submitted" },
  });
});

test("the snapshot comes back after several timelines, and a newer snapshot still wins over all of them", async () => {
  const { widget, written } = createSnapshotOnlyFrame();
  const first = widget.publish(ready(1));
  const second = widget.publishTimeline([{ at: NOW, data: ready(2) }]);
  const third = widget.publishTimeline([{ at: NOW, data: ready(3) }]);

  expect(await second).toMatchObject({ status: "superseded" });
  expect(await third).toMatchObject({ status: "unavailable" });
  expect(await first).toMatchObject({ status: "submitted" });
  expect(written).toEqual([ready(1)]);

  const other = createSnapshotOnlyFrame();
  const older = other.widget.publish(ready(1));
  const timeline = other.widget.publishTimeline([{ at: NOW, data: ready(2) }]);
  const newest = other.widget.publish(ready(3));

  expect(await older).toMatchObject({ status: "superseded" });
  expect(await timeline).toMatchObject({ status: "superseded" });
  expect(await newest).toMatchObject({ status: "submitted" });
  expect(other.written).toEqual([ready(3)]);
});

test("where the adapter has a timeline, the snapshot it replaced is never sent", async () => {
  const { widget, control } = createStreakFrame();
  const snapshot = widget.publish(ready(1));
  const timeline = widget.publishTimeline([{ at: NOW, data: ready(2) }]);
  const { request } = await timeline;

  expect(await snapshot).toMatchObject({
    status: "superseded",
    by: { id: request.id },
  });
  expect(control.calls().map((call) => call.operation)).toEqual([
    "publishTimeline",
  ]);
});

test("a snapshot that a timeline replaced ends with the timeline when no adapter opens, or the context does", async () => {
  const { widget } = createStreakFrame({ unavailable: { reason: "No host." } });
  const snapshot = widget.publish(ready(1));
  const timeline = widget.publishTimeline([{ at: NOW, data: ready(2) }]);

  expect(await timeline).toMatchObject({ status: "unavailable" });
  expect(await snapshot).toMatchObject({ status: "superseded" });

  const { frame, widget: old, control } = createStreakFrame();
  const left = old.publish(ready(1));

  old.publishTimeline([{ at: NOW, data: ready(2) }]);
  await frame.context({ reset: "preserve" });

  expect(await left).toMatchObject({ status: "expired" });
  expect(control.calls()).toEqual([]);
});

test("a snapshot that got its place back answers for the reset it had replaced", async () => {
  const { frame, written } = createSnapshotOnlyFrame();
  const context = frame.context();
  const widget = frame.widget("streak");
  const snapshot = widget.publish(ready(1));

  widget.publishTimeline([{ at: NOW, data: ready(2) }]);

  const { request, status } = await snapshot;

  expect(status).toBe("submitted");
  expect((await context).widgets.streak).toMatchObject({
    status: "superseded",
    by: { id: request.id },
  });
  expect(written).toEqual([ready(1)]);
});

test("every snapshot settles, also when timelines take the place of one after the other", async () => {
  const { widget, written } = createSnapshotOnlyFrame();

  const outcomes = await Promise.all([
    widget.publish(ready(1)),
    widget.publishTimeline([{ at: NOW, data: ready(2) }]),
    widget.publish(ready(3)),
    widget.publishTimeline([{ at: NOW, data: ready(4) }]),
  ]);

  expect(outcomes.map(({ status }) => status)).toEqual([
    "superseded",
    "superseded",
    "submitted",
    "unavailable",
  ]);
  expect(written).toEqual([ready(3)]);
});

test("a snapshot asked between the two is sent, although the timeline after it was newer", async () => {
  const gates: (() => void)[] = [];
  const written: JsonRecord[] = [];

  const schema: StandardSchema<JsonRecord, JsonRecord> = {
    "~standard": {
      version: 1,
      vendor: "slow",
      validate: (value) => {
        if (value.slow !== true) {
          return { value };
        }

        return new Promise((resolve) => {
          gates.push(() => resolve({ value }));
        });
      },
    },
  };

  const slow = widget({ name: "SlowWidget", schema, fallback: {} });

  const frame = new Frame({
    widgets: { slow },
    adapters: [
      {
        name: "snapshot-only",
        definition: slow,
        open: () => ({
          status: "opened",
          session: {
            writeDomain: "snapshot-only:SlowWidget",
            publish: (data) => {
              written.push(data);

              return { status: "submitted", evidence: "sdk-call-returned" };
            },
          },
        }),
      },
    ],
    clock: createTestClock({ now: NOW }),
  });

  const handle = frame.widget("slow");
  const first = handle.publish({ n: 1 });
  const between = handle.publish({ n: 2, slow: true });
  const timeline = handle.publishTimeline([{ at: NOW, data: { n: 3 } }]);

  expect(await timeline).toMatchObject({ status: "unavailable" });
  expect(await first).toMatchObject({ status: "submitted" });

  gates[0]?.();

  expect(await between).toMatchObject({ status: "submitted" });
  expect(written).toEqual([{ n: 1 }, { n: 2, slow: true }]);
});
