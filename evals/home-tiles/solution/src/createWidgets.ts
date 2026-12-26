import { Frame, widget } from "@priemskiyyy/frame";
import { homeTile } from "src/homeTile";
import type { HomeTiles } from "src/homeTiles";
import { z } from "zod";

const pickup = widget({
  name: "Pickup",
  schema: z.object({
    customer: z.string().min(1),
    ready: z.number().int().nonnegative(),
  }),
  fallback: { customer: "Nobody", ready: 0 },
});

export const createWidgets = ({ tiles }: { tiles: HomeTiles }) =>
  new Frame({
    widgets: { pickup },
    adapters: [
      homeTile(pickup, {
        tiles,
        render: ({ customer, ready }) => [customer, `${ready} ready`],
      }),
    ],
  });
