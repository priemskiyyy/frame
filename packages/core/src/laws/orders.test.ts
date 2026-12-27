import { listActs } from "src/laws/listActs.fixture";
import { listOrders } from "src/laws/listOrders.fixture";
import { playStory } from "src/laws/playStory.fixture";
import type { Story } from "src/laws/types/Story";
import { expect, test } from "vitest";

/*
 * Every short order of what an application, its provider and the clock do, also from inside of a
 * callback. FRAME_DEPTH says how long the orders are. Each step more takes about twenty times longer.
 */
const DEPTH = Number.parseInt(process.env.FRAME_DEPTH ?? "2", 10);

/** The orders of the night take minutes. */
const PATIENCE = { timeout: 1_800_000 };

/** Where the short orders begin: three steps alone hardly get to a sign-out while a call runs. */
const BEGINNINGS: Omit<Story, "inside">[] = [
  { provider: "sync", offers: "timeline", acts: [] },
  { provider: "sync", offers: "snapshot", acts: ["publish", "sign out"] },
  { provider: "held", offers: "snapshot", acts: ["publish"] },
  { provider: "held", offers: "timeline", acts: ["publish", "adapter opens"] },
  {
    provider: "held",
    offers: "timeline",
    acts: ["publish", "adapter opens", "call returns", "sign out"],
  },
  {
    provider: "held",
    offers: "snapshot",
    acts: ["publish", "adapter opens", "sign out", "publish"],
  },
  {
    provider: "held",
    offers: "snapshot",
    acts: [
      "publish",
      "adapter opens",
      "sign out",
      "publish",
      "call returns",
      "publish",
    ],
  },
  {
    provider: "held",
    offers: "timeline",
    acts: ["publish", "adapter opens", "sign out", "sign out and preserve"],
  },
  {
    provider: "held",
    offers: "snapshot",
    acts: [
      "publish",
      "adapter opens",
      "sign out",
      "publish",
      "call returns",
      "sign out and preserve",
    ],
  },
  {
    provider: "held",
    offers: "snapshot",
    acts: ["publish", "adapter opens", "sign out", "time"],
  },
  {
    provider: "held",
    offers: "timeline",
    acts: [
      "publish",
      "adapter opens",
      "sign out",
      "publish",
      "call returns",
      "publish",
      "time",
    ],
  },
];

const expectPromises = async (story: Story) => {
  const { broken, callbacks } = await playStory(story);

  if (broken !== null) {
    expect.fail(`${broken}: ${JSON.stringify(story)}`);
  }

  return callbacks;
};

test.each(BEGINNINGS)(
  "every order after $acts keeps every promise, $provider, $offers",
  PATIENCE,
  async ({ acts, ...world }) => {
    for (const order of listOrders(listActs(world.provider), DEPTH)) {
      await expectPromises({
        ...world,
        acts: [...acts, ...order],
        inside: null,
      });
    }
  },
);

test.each(BEGINNINGS)(
  "whatever is done inside of any callback after $acts keeps every promise, $provider, $offers",
  PATIENCE,
  async ({ acts, ...world }) => {
    for (const order of listOrders(listActs(world.provider), DEPTH - 1)) {
      const story = { ...world, acts: [...acts, ...order] };
      const callbacks = await expectPromises({ ...story, inside: null });

      for (let at = 0; at < callbacks; at += 1) {
        for (const act of listActs(world.provider)) {
          await expectPromises({ ...story, inside: { at, act } });
        }
      }
    }
  },
);
