import { createWidgets } from "src/createWidgets";
import { signOut } from "src/signOut";
import { expect, test } from "vitest";

test("a customer who left is off the tile", async () => {
  const written: string[][] = [];

  const widgets = createWidgets({
    tiles: {
      isSupported: () => true,
      write: async (_kind, lines) => written.push(lines),
      redraw: () => {},
    },
  });

  await widgets.widget("pickup").publish({ customer: "Ann", ready: 3 });

  expect(await signOut(widgets)).toEqual({ mayStillShow: false });
  expect(written.at(-1)).toEqual(["Nobody", "0 ready"]);
});
