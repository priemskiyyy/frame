import { createMockAdapter } from "src/mock/createMockAdapter";
import { createTestClock } from "src/mock/createTestClock";
import { settle } from "src/mock/settle";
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
const CAM = ready(2, "cam");
const FALLBACK = { state: "empty" };

/** A Frame whose widget shows what Ann published. */
const createAnnsFrame = async () => {
  const created = createStreakFrame();

  await created.widget.publish(ANN);

  return created;
};

test("a context that preserves keeps the reset that the one before had promised, and that one says what came of it", async () => {
  const { frame, control } = await createAnnsFrame();
  const signOut = frame.context();
  const preserving = await frame.context({ reset: "preserve" });
  const { widgets } = await signOut;

  expect(widgets.streak).toMatchObject({ status: "submitted" });
  expect(preserving).toEqual({ widgets: {} });
  expect(getPublished({ control })).toEqual([ANN, FALLBACK]);
  expect(control.stored()).toEqual([{ at: 0, data: FALLBACK }]);
});

test("a context that keeps a reset still starts with nothing of its own, and says that it waits", async () => {
  const { frame } = await createAnnsFrame();
  const signOut = frame.context();

  frame.context({ reset: "preserve" });

  const widget = frame.widget("streak");

  expect(widget.get()).toBeNull();
  expect(widget.status.get()).toMatchObject({
    desired: { state: "absent" },
    work: "submitting",
    latest: null,
  });

  await signOut;

  expect(widget.get()).toBeNull();
  expect(widget.status.get()).toMatchObject({
    desired: { state: "absent" },
    work: "idle",
    latest: { status: "submitted" },
  });
  expect(await widget.reset()).toMatchObject({ status: "unchanged" });
});

test("a reset goes through every context that preserves, and is sent once", async () => {
  const { frame, control } = await createAnnsFrame();
  const signOut = frame.context();

  frame.context({ reset: "preserve" });
  frame.context({ reset: "preserve" });

  expect((await signOut).widgets.streak).toMatchObject({ status: "submitted" });
  await settle();
  expect(getPublished({ control })).toEqual([ANN, FALLBACK]);
});

test("a reset that was kept ends with a newer one, which is the only one sent", async () => {
  const { frame, control } = await createAnnsFrame();
  const first = frame.context();

  frame.context({ reset: "preserve" });

  const second = frame.context();

  expect((await first).widgets.streak).toMatchObject({ status: "expired" });
  expect((await second).widgets.streak).toMatchObject({ status: "submitted" });
  expect(getPublished({ control })).toEqual([ANN, FALLBACK]);
});

test("a reset that is already at the provider is not sent again by a context that preserves", async () => {
  const { frame, control } = await createAnnsFrame();

  control.script({ outcome: "hold" });

  const signOut = frame.context();

  await settle();
  frame.context({ reset: "preserve" });
  await settle();
  control.held()[0]?.fail(new Error("The layout threw."));

  expect((await signOut).widgets.streak).toMatchObject({ status: "failed" });
  await settle();
  expect(getPublished({ control })).toEqual([ANN, FALLBACK]);
});

test("a reset that waits behind a call leaves its place there to the context that preserves", async () => {
  const { frame, widget, control } = createStreakFrame();

  control.script({ outcome: "hold" });
  widget.publish(ANN);
  await settle();

  const signOut = frame.context();

  await settle();
  frame.context({ reset: "preserve" });
  await settle();
  frame.widget("streak").publish(CAM);
  control.held()[0]?.release();

  expect((await signOut).widgets.streak).toMatchObject({
    status: "superseded",
  });
  await settle();
  expect(getPublished({ control })).toEqual([ANN, CAM]);
});

test("a publication that waited in place of the reset ends with its account, and the reset is sent", async () => {
  const { frame, widget, control } = createStreakFrame();

  control.script({ outcome: "hold" });
  widget.publish(ANN);
  await settle();

  const signOut = frame.context();
  const bob = frame.widget("streak").publish(BOB);

  await settle();
  frame.context({ reset: "preserve" });
  control.held()[0]?.release();

  expect(await bob).toMatchObject({ status: "expired" });
  expect((await signOut).widgets.streak).toMatchObject({ status: "submitted" });
  expect(getPublished({ control })).toEqual([ANN, FALLBACK]);
});

test("a publication that was at the provider in place of the reset keeps what it wrote", async () => {
  const { frame, control } = await createAnnsFrame();

  control.script({ outcome: "hold" });

  const signOut = frame.context();
  const bob = frame.widget("streak").publish(BOB);

  await settle();
  frame.context({ reset: "preserve" });
  await settle();
  control.held()[0]?.release();

  const { request } = await bob;

  expect((await signOut).widgets.streak).toMatchObject({
    status: "superseded",
    by: { id: request.id },
  });
  await settle();
  expect(getPublished({ control })).toEqual([ANN, BOB]);
  expect(frame.widget("streak").status.get().work).toBe("idle");
});

test("what was at the provider in place of the reset is heard through every context that preserves", async () => {
  const { frame, control } = await createAnnsFrame();

  control.script({ outcome: "hold" });
  frame.context();
  frame.widget("streak").publish(BOB);
  await settle();
  frame.context({ reset: "preserve" });
  frame.context({ reset: "preserve" });
  await settle();
  control.held()[0]?.release();
  await settle();

  expect(getPublished({ control })).toEqual([ANN, BOB]);
});

test("a publication that was at the provider in place of the reset and wrote nothing leaves the fallback", async () => {
  const { frame, control } = await createAnnsFrame();

  control.script({ outcome: "hold" });

  const signOut = frame.context();

  frame.widget("streak").publish(BOB);
  await settle();
  frame.context({ reset: "preserve" });
  await settle();
  control.held()[0]?.fail(new Error("The layout threw."));

  expect((await signOut).widgets.streak).toMatchObject({ status: "submitted" });
  expect(getPublished({ control })).toEqual([ANN, BOB, FALLBACK]);
});

test("a publication of the context that keeps a reset takes its place, and gives it back when it writes nothing", async () => {
  const { frame, control } = await createAnnsFrame();
  const signOut = frame.context();

  frame.context({ reset: "preserve" });

  const { request, ...outcome } = await frame.widget("streak").publish(CAM);

  expect(outcome).toMatchObject({ status: "submitted", revision: 2 });
  expect((await signOut).widgets.streak).toMatchObject({
    status: "superseded",
    by: { id: request.id },
  });
  expect(getPublished({ control })).toEqual([ANN, CAM]);

  const next = frame.context();

  frame.context({ reset: "preserve" });
  control.script({ outcome: "fail" });
  frame.widget("streak").publish(BOB);

  expect((await next).widgets.streak).toMatchObject({ status: "submitted" });
  expect(getPublished({ control })).toEqual([ANN, CAM, BOB, FALLBACK]);
});

test("a reset that a context kept ends with the Frame, and is not sent", async () => {
  const { frame, control } = await createAnnsFrame();
  const signOut = frame.context();

  frame.context({ reset: "preserve" });
  frame.dispose();

  expect((await signOut).widgets.streak).toMatchObject({ status: "disposed" });
  await settle();
  expect(getPublished({ control })).toEqual([ANN]);
});

/** A Frame over two widgets that both show what Ann published. */
const createTwoWidgetFrame = async () => {
  const other = widget({
    name: "OtherWidget",
    schema: streak.schema,
    fallback: { state: "empty" },
  });

  const first = createMockAdapter(streak);
  const second = createMockAdapter(other);

  const frame = new Frame({
    widgets: { streak, other },
    adapters: [first.adapter, second.adapter],
    clock: createTestClock({ now: 1_000_000 }),
  });

  await frame.widget("streak").publish(ANN);
  await frame.widget("other").publish(ANN);

  /** Does something once, in the notice of the first reset, before the second widget was told anything. */
  const onFirstReset = (act: () => void) => {
    let done = false;

    frame.diagnostics.events.subscribe(({ type }) => {
      if (done || type !== "request-accepted") {
        return;
      }

      done = true;
      act();
    });
  };

  return { frame, first, second, onFirstReset };
};

test("a context that preserves, started while the resets are announced, keeps the reset of every widget", async () => {
  const { frame, first, second, onFirstReset } = await createTwoWidgetFrame();

  onFirstReset(() => {
    frame.context({ reset: "preserve" });
  });

  const { widgets } = await frame.context();

  expect(widgets).toMatchObject({
    streak: { status: "submitted" },
    other: { status: "submitted" },
  });
  expect(getPublished(first)).toEqual([ANN, FALLBACK]);
  expect(getPublished(second)).toEqual([ANN, FALLBACK]);
});

test("a context started while another one takes the resets over finds all of them", async () => {
  const { frame, second } = await createTwoWidgetFrame();
  const signOut = frame.context();
  let done = false;

  frame.diagnostics.subscribe(() => {
    if (done) {
      return;
    }

    done = true;
    frame.context({ reset: "preserve" });
    frame.widget("other").publish(CAM);
  });
  frame.context({ reset: "preserve" });

  expect((await signOut).widgets).toMatchObject({
    streak: { status: "submitted" },
    other: { status: "superseded" },
  });
  await settle();
  expect(getPublished(second)).toEqual([ANN, CAM]);
});

test("a publication made while the resets are announced takes the place of the one of its widget", async () => {
  const { frame, second, onFirstReset } = await createTwoWidgetFrame();
  const published: Promise<{ status: string }>[] = [];

  onFirstReset(() => {
    published.push(frame.widget("other").publish(BOB));
  });

  const { widgets } = await frame.context();

  expect(await published[0]).toMatchObject({ status: "submitted" });
  expect(widgets.other).toMatchObject({ status: "superseded" });
  expect(getPublished(second)).toEqual([ANN, BOB]);
});
