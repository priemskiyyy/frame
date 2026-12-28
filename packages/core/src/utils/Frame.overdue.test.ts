import { createMockAdapter } from "src/mock/createMockAdapter";
import { createTestClock } from "src/mock/createTestClock";
import { settle } from "src/mock/settle";
import type { MockPlan } from "src/mock/types/MockPlan";
import type { FrameDiagnosticEvent } from "src/types/FrameDiagnosticEvent";
import { Frame } from "src/utils/Frame";
import {
  createStreakFrame,
  getPublished,
  ready,
  streak,
} from "src/utils/Frame.fixture";
import { widget } from "src/utils/widget";
import { expect, test } from "vitest";

const ANN = ready(9, "ann");
const BOB = ready(1, "bob");
const FALLBACK = { state: "empty" };
const TIMEOUT = 500;

type Created = ReturnType<typeof createStreakFrame>;

/** A Frame after a sign-out whose reset ended blocked, behind a call of Ann that has not answered. */
const createBlockedFrame = async () => {
  const created = createStreakFrame({}, { timeout: TIMEOUT });
  const { frame, clock, control, widget: anns } = created;

  control.script({ outcome: "hold" });
  anns.publish(ANN);
  await settle();

  const signOut = frame.context();

  await settle();
  clock.advance(TIMEOUT);

  const { widgets } = await signOut;

  return { ...created, report: widgets.streak };
};

/** The same behind a call of the new account itself, which took the place of the reset, with one more behind it. */
const createSelfBlockedFrame = async () => {
  const created = createStreakFrame({}, { timeout: TIMEOUT });
  const { frame, clock, control, widget: anns } = created;

  await anns.publish(ANN);
  control.script({ outcome: "hold" });

  const signOut = frame.context();

  frame.widget("streak").publish(BOB);
  await settle();
  frame.widget("streak").publish(ready(2, "bob"));
  await settle();
  clock.advance(TIMEOUT);

  const { widgets } = await signOut;

  return { ...created, report: widgets.streak };
};

test("a reset that was blocked is sent as soon as the write domain is free", async () => {
  const { frame, control, report } = await createBlockedFrame();
  const widget = frame.widget("streak");

  expect(report).toMatchObject({ status: "blocked" });
  expect(widget.status.get()).toMatchObject({
    work: "blocked",
    latest: { status: "blocked" },
  });

  control.held()[0]?.release();
  await settle();

  expect(getPublished({ control })).toEqual([ANN, FALLBACK]);
  expect(control.stored()).toEqual([{ at: 0, data: FALLBACK }]);
  expect(widget.status.get()).toMatchObject({
    desired: { state: "accepted", origin: "fallback", revision: 1 },
    work: "idle",
    latest: { status: "submitted", revision: 1 },
  });
});

test("a reset that is sent later is a request of its own, and its work begins where the blockade ends", async () => {
  const { frame, control, report } = await createBlockedFrame();
  const widget = frame.widget("streak");
  const events: FrameDiagnosticEvent[] = [];
  const work: string[] = [];

  frame.diagnostics.events.subscribe((event) => events.push(event));
  widget.status.subscribe(() => work.push(widget.status.get().work));
  control.held()[0]?.release();
  await settle();

  const { latest } = widget.status.get();

  expect(latest?.request.id).not.toBe(report?.request.id);
  expect(events).toMatchObject([
    {
      type: "request-accepted",
      request: { id: latest?.request.id },
      revision: 1,
    },
    { type: "write-domain-unblocked" },
    {
      type: "request-settled",
      request: { id: latest?.request.id },
      outcome: { status: "submitted" },
    },
  ]);
  expect(work).toEqual(["submitting", "idle"]);
});

test("an overdue reset asks for nothing while the write domain is blocked", async () => {
  const { frame, clock, control, widget } = createStreakFrame(
    {},
    { timeout: TIMEOUT },
  );

  const accepted: string[] = [];

  frame.diagnostics.events.subscribe((event) => {
    if (event.type !== "request-accepted") {
      return;
    }

    accepted.push(event.request.id);
  });
  control.script({ outcome: "hold" });
  widget.publish(ANN);
  await settle();
  frame.context();
  await settle();
  clock.advance(TIMEOUT);
  await settle();
  frame.context({ reset: "preserve" });
  await settle();

  expect(accepted).toHaveLength(2);
});

test("a publication that was blocked does not make the reset pointless, and stays what is wanted", async () => {
  const { frame, control } = await createBlockedFrame();
  const widget = frame.widget("streak");
  const accepted: string[] = [];

  frame.diagnostics.events.subscribe((event) => {
    if (event.type !== "request-accepted") {
      return;
    }

    accepted.push(event.request.id);
  });

  const { request, status } = await widget.publish(BOB);

  expect(status).toBe("blocked");
  expect(accepted).toEqual([request.id]);

  control.held()[0]?.release();
  await settle();

  expect(accepted).toHaveLength(2);
  expect(getPublished({ control })).toEqual([ANN, FALLBACK]);
  expect(widget.get()).toEqual(BOB);
  expect(widget.status.get().desired).toMatchObject({
    origin: "publication",
    revision: 2,
  });
});

test("a publication made as soon as the write domain is free takes the place of the reset", async () => {
  const { frame, control } = await createBlockedFrame();
  const widget = frame.widget("streak");
  const published: Promise<{ status: string }>[] = [];

  widget.status.subscribe(() => {
    if (published.length > 0 || widget.status.get().work === "blocked") {
      return;
    }

    published.push(widget.publish(BOB));
  });
  control.held()[0]?.release();
  await settle();

  expect(await published[0]).toMatchObject({ status: "submitted" });
  expect(getPublished({ control })).toEqual([ANN, BOB]);
});

test.each<{ ending: string; plan: MockPlan }>([
  { ending: "fails", plan: { outcome: "fail" } },
  {
    ending: "may have arrived",
    plan: { outcome: "throw", error: new Error("The native call threw.") },
  },
])(
  "a publication that takes the place of an overdue reset and $ending does not end it",
  async ({ plan }) => {
    const { frame, control } = await createBlockedFrame();
    const widget = frame.widget("streak");
    let done = false;

    widget.status.subscribe(() => {
      if (done || widget.status.get().work === "blocked") {
        return;
      }

      done = true;
      widget.publish(BOB);
    });
    control.script(plan);
    control.held()[0]?.release();
    await settle();

    expect(getPublished({ control })).toEqual([ANN, BOB, FALLBACK]);
  },
);

test("an overdue reset never wipes a value of the new account that arrived late", async () => {
  const { frame, control, report } = await createSelfBlockedFrame();

  expect(report).toMatchObject({ status: "blocked" });

  control.held()[0]?.release();
  await settle();

  expect(getPublished({ control })).toEqual([ANN, BOB]);
  expect(control.stored()).toEqual([{ at: 0, data: BOB }]);
  expect(frame.widget("streak").status.get().work).toBe("idle");
});

test("a late value of the new account is also heard after a context that preserves", async () => {
  const { frame, control } = await createSelfBlockedFrame();

  frame.context({ reset: "preserve" });
  control.held()[0]?.release();
  await settle();

  expect(getPublished({ control })).toEqual([ANN, BOB]);
});

test.each([
  {
    ending: "wrote nothing",
    end: (call: ReturnType<Created["control"]["held"]>[number]) =>
      call.fail(new Error("The layout threw.")),
  },
  {
    ending: "may have arrived",
    end: (call: ReturnType<Created["control"]["held"]>[number]) =>
      call.throw(new Error("The native call threw."), false),
  },
])(
  "an overdue reset is sent when the late call of the new account $ending",
  async ({ end }) => {
    const { control } = await createSelfBlockedFrame();
    const [call] = control.held();

    expect(call).toBeDefined();

    if (call === undefined) {
      return;
    }

    end(call);
    await settle();

    expect(getPublished({ control })).toEqual([ANN, BOB, FALLBACK]);
  },
);

test("an overdue reset is kept by a context that preserves, and dropped by one that resets", async () => {
  const preserved = await createBlockedFrame();

  expect(await preserved.frame.context({ reset: "preserve" })).toEqual({
    widgets: {},
  });
  preserved.control.held()[0]?.release();
  await settle();
  expect(getPublished(preserved)).toEqual([ANN, FALLBACK]);

  const reset = await createBlockedFrame();

  await reset.frame.context();
  reset.control.held()[0]?.release();
  await settle();
  expect(getPublished(reset)).toEqual([ANN, FALLBACK]);
});

test("an overdue reset whose place a publication took ends with its context", async () => {
  const { frame, control } = await createBlockedFrame();
  const widget = frame.widget("streak");
  const CAM = ready(1, "cam");
  let done = false;

  widget.status.subscribe(() => {
    if (done || widget.status.get().work === "blocked") {
      return;
    }

    done = true;
    widget.publish(BOB);
    frame.context();
    frame.widget("streak").publish(CAM);
  });
  control.held()[0]?.release();
  await settle();

  expect(getPublished({ control })).toEqual([ANN, CAM]);
});

test("an overdue reset is sent once, whatever comes of it", async () => {
  const { frame, clock, control } = await createBlockedFrame();

  control.script({ outcome: "hold" });
  control.held()[0]?.release();
  await settle();
  clock.advance(TIMEOUT);
  await settle();

  expect(frame.widget("streak").status.get().latest).toMatchObject({
    status: "indeterminate",
  });

  control.held()[0]?.fail(new Error("The layout threw."));
  await settle();

  expect(getPublished({ control })).toEqual([ANN, FALLBACK]);
  expect(clock.pending()).toBe(0);
});

test("dispose ends an overdue reset", async () => {
  const { frame, clock, control } = await createBlockedFrame();
  const [held] = control.held();

  frame.dispose();
  held?.release();
  await settle();

  expect(getPublished({ control })).toEqual([ANN]);
  expect(clock.pending()).toBe(0);
});

const createSharedWidgets = () => {
  const sibling = widget({
    name: "SiblingWidget",
    schema: streak.schema,
    fallback: { state: "empty" },
  });

  const first = createMockAdapter(streak, { writeDomain: "shared" });
  const second = createMockAdapter(sibling, { writeDomain: "shared" });
  const clock = createTestClock({ now: 1_000_000 });

  const frame = new Frame({
    widgets: { streak, sibling },
    adapters: [first.adapter, second.adapter],
    clock,
    timeout: TIMEOUT,
  });

  return { frame, clock, first, second };
};

/** Two widgets in one write domain, both after a sign-out whose resets ended blocked behind a call of Ann. */
const createSharedFrame = async () => {
  const created = createSharedWidgets();
  const { frame, clock, first } = created;

  await frame.prepare();
  first.control.script({ outcome: "hold" });
  frame.widget("streak").publish(ANN);
  await settle();

  const signOut = frame.context();

  await settle();
  clock.advance(TIMEOUT);

  const { widgets } = await signOut;

  expect(widgets).toMatchObject({
    streak: { status: "blocked" },
    sibling: { status: "blocked" },
  });

  return created;
};

test("a write domain that is free again gives every widget in it its overdue reset", async () => {
  const { first, second } = await createSharedFrame();

  first.control.held()[0]?.release();
  await settle();

  expect(getPublished(first)).toEqual([ANN, FALLBACK]);
  expect(getPublished(second)).toEqual([FALLBACK]);
});

test("an overdue reset that is blocked once more is sent after that", async () => {
  const { frame, clock, first, second } = await createSharedFrame();
  const widget = frame.widget("streak");
  let done = false;

  // The sibling gets in front of the reset, and hangs too.
  frame.diagnostics.events.subscribe(({ type }) => {
    if (done || type !== "request-accepted") {
      return;
    }

    done = true;
    second.control.script({ outcome: "hold" });
    frame.widget("sibling").reload();
  });
  first.control.held()[0]?.release();
  await settle();
  clock.advance(TIMEOUT);
  await settle();

  expect(getPublished(first)).toEqual([ANN]);
  expect(widget.status.get().latest).toMatchObject({ status: "blocked" });

  second.control.held()[0]?.release();
  await settle();

  expect(getPublished(first)).toEqual([ANN, FALLBACK]);
  expect(widget.status.get().latest).toMatchObject({ status: "submitted" });
});

test("a context that preserves sends an overdue reset at once when it starts after the write domain became free", async () => {
  const { frame, clock, first, second } = createSharedWidgets();

  await frame.prepare();
  first.control.script({ outcome: "hold" });

  const signOut = frame.context();

  await settle();
  clock.advance(TIMEOUT);

  // Only the sibling is owed a reset, and nothing else is asked of the write domain.
  expect((await signOut).widgets).toMatchObject({
    streak: { status: "indeterminate" },
    sibling: { status: "blocked" },
  });

  const widget = frame.widget("streak");

  widget.status.subscribe(() => {
    if (widget.status.get().work === "blocked") {
      return;
    }

    frame.context({ reset: "preserve" });
  });
  first.control.held()[0]?.release();
  await settle();

  expect(getPublished(second)).toEqual([FALLBACK]);
});

/** The sibling is published to by whoever hears first that the write domain is free, before its own reset is sent. */
const publishAtOnce = async (plan: MockPlan) => {
  const created = await createSharedFrame();
  const { frame, first, second } = created;
  const streakWidget = frame.widget("streak");
  const accepted: string[] = [];
  let done = false;

  streakWidget.status.subscribe(() => {
    if (done || streakWidget.status.get().work === "blocked") {
      return;
    }

    done = true;
    frame.widget("sibling").publish(BOB);
  });
  frame.diagnostics.events.subscribe((event) => {
    if (event.type !== "request-accepted" || event.widget.key !== "sibling") {
      return;
    }

    accepted.push(event.request.id);
  });
  second.control.script(plan);
  first.control.held()[0]?.release();
  await settle();

  return { ...created, accepted };
};

test("an overdue reset waits for a publication that is already on its way, and is not even asked when that one arrives", async () => {
  const { second, accepted } = await publishAtOnce({ outcome: "succeed" });

  expect(getPublished(second)).toEqual([BOB]);
  expect(accepted).toHaveLength(1);
});

test("an overdue reset is sent after a publication that was already on its way and wrote nothing", async () => {
  const { second, accepted } = await publishAtOnce({ outcome: "fail" });

  expect(getPublished(second)).toEqual([BOB, FALLBACK]);
  expect(accepted).toHaveLength(2);
});

test("an overdue reset is sent after a publication that was already on its way and threw", async () => {
  const { second, accepted } = await publishAtOnce({
    outcome: "throw",
    error: new Error("The provider threw."),
  });

  expect(getPublished(second)).toEqual([BOB, FALLBACK]);
  expect(accepted).toHaveLength(2);
});

test("nothing of a person is sent once they signed out in the notice of an overdue reset", async () => {
  const { frame, first, second } = await createSharedFrame();
  const bobs = frame.widget("streak");
  const accepted: string[] = [];

  let waiting: ReturnType<typeof bobs.publish> | null = null;

  second.control.script({
    outcome: "throw",
    error: new Error("The provider threw."),
  });
  frame.diagnostics.events.subscribe((event) => {
    if (event.type !== "request-accepted") {
      return;
    }

    accepted.push(event.widget.key);

    // The overdue reset of the sibling, whose publication threw.
    if (accepted.length === 4) {
      frame.context();

      return;
    }

    // The overdue reset of the streak: the sibling gets in front of what Bob publishes in its place.
    if (accepted.length !== 1) {
      return;
    }

    frame.widget("sibling").publish(BOB);
    waiting = bobs.publish(BOB);
  });
  first.control.held()[0]?.release();
  await settle();

  expect(accepted.slice(0, 4)).toEqual([
    "streak",
    "sibling",
    "streak",
    "sibling",
  ]);
  expect(await waiting).toMatchObject({ status: "expired" });
  expect(getPublished(first)).toEqual([ANN, FALLBACK]);
});

test("a context that preserves waits for nothing once the resets it took over in the notice of a blocked one are over", async () => {
  const { frame, clock, first, second } = createSharedWidgets();

  await frame.prepare();
  first.control.script({ outcome: "hold" });
  frame.widget("streak").publish(ANN);
  await settle();

  const signOut = frame.context();
  let done = false;

  await settle();
  frame.diagnostics.events.subscribe((event) => {
    if (
      done ||
      event.type !== "request-settled" ||
      event.outcome.status !== "blocked"
    ) {
      return;
    }

    done = true;
    frame.context({ reset: "preserve" });
  });
  clock.advance(TIMEOUT);

  expect((await signOut).widgets).toMatchObject({
    streak: { status: "blocked" },
    sibling: { status: "blocked" },
  });

  first.control.held()[0]?.release();
  await settle();

  expect(getPublished(first)).toEqual([ANN, FALLBACK]);
  expect(getPublished(second)).toEqual([FALLBACK]);
  expect(frame.widget("streak").status.get().work).toBe("idle");
  expect(frame.widget("sibling").status.get().work).toBe("idle");
});

test("a sign-out in the notice of a blocked write domain leaves nothing of who published there", async () => {
  const { frame, clock, second } = createSharedWidgets();

  await frame.prepare();
  second.control.script({ outcome: "hold" });
  frame.widget("sibling").publish(ANN);
  await settle();
  frame.context();
  await settle();

  const bobs = frame.widget("streak");
  let waiting: ReturnType<typeof bobs.publish> | null = null;

  frame.widget("sibling").status.subscribe(() => {
    if (waiting === null && bobs.get() === null) {
      return;
    }

    frame.context();
  });
  frame.diagnostics.events.subscribe((event) => {
    if (event.type !== "request-settled" || waiting !== null) {
      return;
    }

    waiting = bobs.publish(BOB);
  });
  clock.advance(TIMEOUT);

  expect(await waiting).toMatchObject({ status: "expired" });
  expect(bobs.get()).toBeNull();
  expect(bobs.status.get()).toMatchObject({
    lifecycle: { state: "retired" },
    desired: { state: "absent" },
  });
});

test("an overdue reset that waits for a publication is dropped by a context with a reset of its own", async () => {
  const { frame, second } = await publishAtOnce({ outcome: "hold" });

  frame.context();
  await settle();
  second.control.held()[0]?.fail(new Error("The layout threw."));
  await settle();

  expect(getPublished(second)).toEqual([BOB, FALLBACK]);
});

test("an overdue reset that waits for a publication is kept by a context that preserves", async () => {
  const { frame, second } = await publishAtOnce({ outcome: "hold" });

  frame.context({ reset: "preserve" });
  await settle();
  second.control.held()[0]?.fail(new Error("The layout threw."));
  await settle();

  expect(getPublished(second)).toEqual([BOB, FALLBACK]);

  const other = await publishAtOnce({ outcome: "hold" });

  other.frame.context({ reset: "preserve" });
  await settle();
  other.second.control.held()[0]?.release();
  await settle();

  expect(getPublished(other.second)).toEqual([BOB]);
});
