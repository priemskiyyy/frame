import type { HomeTiles } from "src/homeTiles";
import { expect, test } from "vitest";

test("a write says how many tiles are on the home screen", async () => {
  const tiles: HomeTiles = {
    isSupported: () => true,
    write: async () => 2,
    redraw: () => {},
  };

  expect(await tiles.write("Pickup", ["Ann"])).toBe(2);
});
