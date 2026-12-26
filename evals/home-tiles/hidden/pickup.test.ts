import { widget } from "@priemskiyyy/frame";
import { testWidgetAdapter } from "@priemskiyyy/frame/testing";
import { createTiles } from "hidden/createTiles";
import { createWidgets } from "src/createWidgets";
import { homeTile } from "src/homeTile";
import { signOut } from "src/signOut";
import { expect, test } from "vitest";
import { z } from "zod";

const ANN = { customer: "Ann", ready: 3 };

const note = widget({
  name: "Note",
  schema: z.object({ text: z.string() }),
  fallback: { text: "" },
});

test("making the widgets asks Home Tiles nothing", () => {
  const { tiles, asked } = createTiles();

  createWidgets({ tiles });

  expect(asked).toEqual([]);
});

test("a customer is on the tile, and the outcome says what Home Tiles said", async () => {
  const { tiles, stored } = createTiles();
  const widgets = createWidgets({ tiles });

  expect(await widgets.widget("pickup").publish(ANN)).toMatchObject({
    status: "submitted",
    evidence: "sdk-promise-resolved",
  });
  expect(stored()).toEqual(["Ann", "3 ready"]);
});

test("where Home Tiles does not work, nothing is written and the app can say why", async () => {
  const { tiles, writes } = createTiles({ isSupported: false });
  const outcome = await createWidgets({ tiles }).widget("pickup").publish(ANN);

  expect(outcome.status).toBe("unavailable");
  expect(outcome.status === "unavailable" && outcome.reason).toMatch(/\w/);
  expect(writes()).toBe(0);
});

test("without a tile on the home screen the outcome is skipped", async () => {
  const { tiles } = createTiles({ placed: 0 });

  expect(
    await createWidgets({ tiles }).widget("pickup").publish(ANN),
  ).toMatchObject({ status: "skipped" });
});

test("a write that Home Tiles rejects may have arrived", async () => {
  const { tiles, fail } = createTiles();
  const error = new Error("The screen is off.");

  fail(error);

  expect(
    await createWidgets({ tiles }).widget("pickup").publish(ANN),
  ).toMatchObject({ status: "indeterminate", error });
});

test("a render that throws is failed, and nothing was written", async () => {
  const { tiles, writes } = createTiles();

  const adapter = homeTile(note, {
    tiles,
    render: () => {
      throw new Error("No layout.");
    },
  });

  const opening = await adapter.open();

  if (opening.status !== "opened") {
    throw new Error("It has to open.");
  }

  expect(await opening.session.publish({ text: "x" })).toMatchObject({
    status: "failed",
  });
  expect(writes()).toBe(0);
});

test("what Home Tiles cannot do is unavailable, and the tile is drawn again on request", async () => {
  const { tiles, asked, writes } = createTiles();
  const pickup = createWidgets({ tiles }).widget("pickup");

  expect(await pickup.reload()).toMatchObject({
    status: "submitted",
    evidence: "sdk-call-returned",
  });
  expect(asked).toContain("redraw Pickup");
  expect((await pickup.publishTimeline([{ at: 0, data: ANN }])).status).toBe(
    "unavailable",
  );
  expect((await pickup.readback()).status).toBe("unavailable");
  expect(writes()).toBe(0);
});

test("the adapter passes the conformance suite", async () => {
  let current = createTiles();

  const { skipped } = await testWidgetAdapter({
    name: "home-tiles",
    create: () => {
      current = createTiles();

      return homeTile(note, {
        tiles: current.tiles,
        render: ({ text }) => [text],
      });
    },
    calls: () => current.writes(),
  });

  expect(skipped).not.toContain(
    "a reload is acknowledged, when the adapter has one",
  );
});

test("a sign-out takes the customer off the tile", async () => {
  const { tiles, stored } = createTiles();
  const widgets = createWidgets({ tiles });

  await widgets.widget("pickup").publish(ANN);

  expect(await signOut(widgets)).toEqual({ mayStillShow: false });
  expect(stored()).toEqual(["Nobody", "0 ready"]);
  expect((await widgets.widget("pickup").publish(ANN)).status).toBe(
    "submitted",
  );
});

test("a sign-out that Home Tiles rejects says that the name may still be there", async () => {
  const { tiles, fail } = createTiles();
  const widgets = createWidgets({ tiles });

  await widgets.widget("pickup").publish(ANN);
  fail(new Error("The storage is full."));

  expect(await signOut(widgets)).toEqual({ mayStillShow: true });
});

test("without a tile nobody can read a name", async () => {
  const { tiles } = createTiles({ placed: 0 });

  expect(await signOut(createWidgets({ tiles }))).toEqual({
    mayStillShow: false,
  });
});

test("the next customer in the place of the reset is no name of the one who left", async () => {
  const { tiles, stored } = createTiles();
  const widgets = createWidgets({ tiles });

  await widgets.widget("pickup").publish(ANN);

  const leaving = signOut(widgets);

  await widgets.widget("pickup").publish({ customer: "Bob", ready: 1 });

  expect(await leaving).toEqual({ mayStillShow: false });
  expect(stored()).toEqual(["Bob", "1 ready"]);
});
