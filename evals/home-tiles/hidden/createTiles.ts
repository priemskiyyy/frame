import type { HomeTiles } from "src/homeTiles";

/** Home Tiles as it is: it stores first and draws then, so what it rejects may be there. */
export const createTiles = ({ placed = 1, isSupported = true } = {}) => {
  const asked: string[] = [];
  let stored: string[] = [];
  let failure: Error | null = null;

  const tiles: HomeTiles = {
    isSupported: () => {
      asked.push("isSupported");

      return isSupported;
    },
    write: async (kind, lines) => {
      asked.push(`write ${kind}`);

      stored = lines;

      if (failure !== null) {
        throw failure;
      }

      return placed;
    },
    redraw: (kind) => {
      asked.push(`redraw ${kind}`);
    },
  };

  return {
    tiles,
    asked,
    stored: () => stored,
    writes: () => asked.filter((call) => call.startsWith("write")).length,
    fail: (error: Error | null) => {
      failure = error;
    },
  };
};
