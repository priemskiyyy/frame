import { assert, choice, host, test } from "@anomaly/tear/mbt";
import { createApp } from "src/laws/createApp.fixture";
import { findBroken, findBrokenAtTheEnd } from "src/laws/findBroken.fixture";
import { listActs } from "src/laws/listActs.fixture";
import type { Act } from "src/laws/types/Act";
import type { App } from "src/laws/types/App";
import { settle } from "src/mock/settle";

/*
 * Long random stories over a provider that answers late, wrongly or never, while people sign in and out.
 * `orders.test.ts` plays every short story with the same promises. Tear shortens what fails here.
 */

type Move = Act | "everything ends";

/** The last sign-out that promised a reset, and whether somebody came after it who preserves. */
const observePromise = ({ asked, calls, person }: App) => {
  const [promise] = asked
    .filter(({ kind, isPreserving }) => kind === "context" && !isPreserving)
    .sort((one, other) => other.person - one.person);

  if (promise === undefined) {
    return { isKept: false, isSentLater: false };
  }

  return {
    isKept: promise.person < person() && promise.outcome === null,
    isSentLater:
      promise.outcome?.status === "blocked" &&
      asked.every(
        ({ kind, person: asker }) => kind !== "reset" || asker < promise.person,
      ) &&
      calls.some(
        ({ value, person: caller }) =>
          value?.number === 0 && caller >= promise.person,
      ),
  };
};

const observe = (app: App) => {
  const outcomes = app.asked.map(({ outcome }) => outcome?.status);

  return {
    ...observePromise(app),
    broken: findBroken(app),
    brokenAtTheEnd: findBrokenAtTheEnd(app),
    isAnswered: outcomes.every((status) => status !== undefined),
    hasArrived: outcomes.includes("submitted"),
    hasTimedOut: outcomes.includes("blocked"),
    hasSignedOutWhileCalling: app.calls.some(
      ({ person, end }) => end !== null && person < app.person(),
    ),
    // Where the heaviest mistakes were: the new account has one publication at the provider and another one behind it.
    hasOneBehindAnother:
      app.person() > 1 &&
      app.calls.some(
        ({ value, person, end }) =>
          end !== null && value !== null && person === app.person(),
      ) &&
      app.asked.some(
        ({ kind, person, value, outcome }) =>
          kind === "publication" &&
          person === app.person() &&
          outcome === null &&
          app.calls.every(
            (call) => call.end === null || call.value?.number !== value?.number,
          ),
      ),
  };
};

const createHost = (offers: "timeline" | "snapshot") =>
  host<App, Move, null, ReturnType<typeof observe>>({
    open: () => createApp({ provider: "held", offers, inside: null }),
    act: async (app, move) => {
      if (move === "everything ends") {
        await app.finish();

        return null;
      }

      app.perform(move);
      await settle();

      return null;
    },
    observe,
    close: (app) => app.finish(),
  });

const timeline = createHost("timeline");
const snapshot = createHost("snapshot");

// Without these a story hardly gets anywhere, and the end ends all of it.
const WEIGHTS: Partial<Record<Act, number>> = {
  publish: 14,
  "adapter opens": 14,
  "call returns": 18,
  "call fails": 8,
  "sign out": 8,
  "sign out and preserve": 6,
  "adapter breaks": 2,
  time: 8,
  dispose: 1,
};

const CHOICES = [
  ...listActs("held").map((act) => choice<Move>(act, WEIGHTS[act] ?? 4)),
  choice<Move>("everything ends", 3),
];

const races = test<
  Move,
  undefined,
  { timeline: typeof timeline; snapshot: typeof snapshot }
>({
  id: "who-is-on-the-widget",
  description:
    "Late, wrong and missing answers while people sign in and out: every promise of the docs holds after each of them, with a provider that has a timeline and one that has none.",
  maxSteps: 40,
  hosts: { timeline, snapshot },
  cover: {
    "a value arrived": 30,
    "somebody signed out while a call ran": 20,
    "a call never answered in time": 5,
    "the new account had one call running and one waiting": 20,
    "a context that preserves kept a reset": 15,
    "a blocked reset was sent later": 5,
    "everything ended": 20,
  },
  choices: () => CHOICES,
  act: ({ hosts }, move) => {
    hosts.timeline.send(move);
    hosts.snapshot.send(move);
  },
  check: (world) => {
    for (const seen of [world.snapshots.timeline, world.snapshots.snapshot]) {
      if (seen.hasArrived) {
        world.collect("a value arrived");
      }

      if (seen.hasSignedOutWhileCalling) {
        world.collect("somebody signed out while a call ran");
      }

      if (seen.hasOneBehindAnother) {
        world.collect("the new account had one call running and one waiting");
      }

      if (seen.isKept) {
        world.collect("a context that preserves kept a reset");
      }

      if (seen.isSentLater) {
        world.collect("a blocked reset was sent later");
      }

      if (seen.hasTimedOut) {
        world.collect("a call never answered in time");
      }

      const { broken, brokenAtTheEnd } = seen;

      assert(broken === null, `every promise holds, and not: ${broken ?? ""}`);

      if (!seen.isAnswered) {
        continue;
      }

      world.collect("everything ended");
      assert(
        brokenAtTheEnd === null,
        `every promise holds at the end, and not: ${brokenAtTheEnd ?? ""}`,
      );
    }
  },
});

// Tear looks for the default export of a file.
export { races as default };
