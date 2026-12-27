import type { App } from "src/laws/types/App";
import type { Asked } from "src/laws/types/Asked";
import type { Value } from "src/laws/types/Value";

type Law = { says: string; holds: (app: App) => boolean };

/** Whose value it is: 0 for the fallback, which is nobody's. */
const getOwner = ({ owner }: Value) =>
  Number.parseInt(owner.replace("person-", "").replace("nobody", "0"), 10);

const isSame = (one: Value | null, other: Value | null) =>
  one?.owner === other?.owner && one?.number === other?.number;

/** When it was asked: a request made inside of a callback is written down before the one around it, and its number is right. */
const getTurn = ({ outcome }: Asked) => {
  if (outcome === null || !("request" in outcome)) {
    return 0;
  }

  return Number.parseInt(outcome.request.id.slice(1), 10);
};

const findCalls = ({ calls }: App, value: Value | null) =>
  calls.filter((call) => isSame(call.value, value));

const isPublication = ({ kind, value }: Asked) =>
  kind !== "operation" && value !== null;

/** Whether nothing is on its way any more, so what is there stays there. */
const isQuiet = ({ asked, calls }: App) =>
  asked.every(({ outcome }) => outcome !== null) &&
  calls.every(({ end }) => end === null);

/** The last sign-out that promised a reset, up to a person. One that preserves makes no promise, and keeps this one. */
const findPromise = ({ asked }: App, upTo: number) => {
  const [last] = asked
    .filter(
      ({ kind, isPreserving, person }) =>
        kind === "context" && !isPreserving && person <= upTo,
    )
    .sort((one, other) => other.person - one.person);

  return last ?? null;
};

const isFallback = (value: Value | null) => value?.number === 0;

// What the recipe "Switch accounts" calls safe. `expired` has a law of its own: a newer reset answers for it.
const SAFE = ["submitted", "unchanged", "superseded", "skipped"];

const NEVER_SENT = [
  "invalid",
  "unavailable",
  "blocked",
  "superseded",
  "expired",
  "disposed",
];

/** What the docs promise at every moment. */
const LAWS: Law[] = [
  {
    // docs/mental-model.md, Contexts: a request that has not reached the provider ends expired.
    says: "after somebody has signed out, no data of theirs is sent any more",
    holds: ({ calls }) =>
      calls.every(
        ({ value, person }) =>
          value === null || value.number === 0 || getOwner(value) === person,
      ),
  },
  {
    // docs/mental-model.md, Write domains: the calls of one write domain run one at a time.
    says: "one call runs at a time, also after one that never answered",
    holds: ({ calls }) => calls.every(({ beside }) => beside === 0),
  },
  {
    // docs/mental-model.md, Order: requests are ordered by when you made them.
    says: "an older value is never sent after a newer one",
    holds: ({ calls }) => {
      const sent = calls.flatMap(({ value }) => {
        if (value === null || value.number === 0) {
          return [];
        }

        return [value.number];
      });

      return sent.every((number, at) => number >= (sent[at - 1] ?? 0));
    },
  },
  {
    // docs/mental-model.md, Preparing and disposing: every opened adapter is released, and a late one is never used.
    says: "nothing is called on a session that was given back, and each is given back once",
    holds: ({ calls, sessions, isDisposed }) => {
      const open = sessions.filter(({ released }) => released === 0);

      return (
        calls.every(({ isAfterRelease }) => !isAfterRelease) &&
        sessions.every(({ released }) => released <= 1) &&
        open.length <= (isDisposed() ? 0 : 1)
      );
    },
  },
  {
    // docs/outcomes.md, The eleven: submitted reached the boundary, failed wrote nothing.
    says: "an outcome names what happened at the provider",
    holds: (app) =>
      app.asked.filter(isPublication).every(({ kind, value, outcome }) => {
        const calls = findCalls(app, value);
        const wanted = app.asked.filter((other) => isSame(other.value, value));

        if (outcome?.status === "submitted") {
          return calls.some(({ hasWritten }) => hasWritten);
        }

        if (wanted.length > 1 || outcome === null) {
          return true;
        }

        if (outcome.status === "failed") {
          return calls.every(({ hasWritten }) => !hasWritten);
        }

        // The reset of a sign-out that was blocked is sent later, as a request of its own.
        if (kind === "context" && outcome.status === "blocked") {
          return true;
        }

        return !NEVER_SENT.includes(outcome.status) || calls.length === 0;
      }),
  },
  {
    // docs/mental-model.md, Three facts: known the moment a publication is accepted.
    says: "who listens has heard what a read answers",
    holds: (app) => {
      const { data, status, read } = app.heard();

      return data === read.data && status === read.status;
    },
  },
  {
    // docs/mental-model.md, Contexts: every handle of the old context ends at once.
    says: "a handle whose context is over shows nothing and waits for nothing",
    holds: ({ retired }) =>
      retired.every((handle) => {
        const { lifecycle, work, latest } = handle.status.get();

        return (
          handle.get() === null &&
          work === "idle" &&
          latest === null &&
          ["retired", "disposed"].includes(lifecycle.state)
        );
      }),
  },
  {
    // docs/recipes.md, Show which adapter hosts a widget: it never carries a value a widget shows.
    says: "no value of anybody is in an event, in an error of Frame or in the diagnostics",
    holds: ({ logged, snapshot }) =>
      [...logged, JSON.stringify(snapshot())].every(
        (text) => !text.includes("person-"),
      ),
  },
  {
    // docs/mental-model.md, Contexts: every widget is replaced with its fallback, so one account's data never lingers for the next.
    says: "once a sign-out is reported safe, nothing of the person before is on the widget",
    holds: (app) => {
      const stored = app.stored();

      if (!isQuiet(app) || stored === null || stored.number === 0) {
        return true;
      }

      return app.asked.every(
        ({ kind, isPreserving, person, outcome }) =>
          kind !== "context" ||
          isPreserving ||
          !SAFE.includes(outcome?.status ?? "") ||
          getOwner(stored) >= person,
      );
    },
  },
  {
    // docs/outcomes.md, superseded: the newer request carries the value, so the reset it replaced is over.
    says: "a reset nobody asked for never wipes what somebody is known to have put on the widget since the sign-out",
    holds: (app) =>
      app.calls.every(({ value, person }, at) => {
        const since = findPromise(app, person)?.person ?? person;

        const hasAsked = app.asked.some(
          (request) =>
            request.kind === "reset" &&
            request.person >= since &&
            request.person <= person,
        );

        if (!isFallback(value) || hasAsked) {
          return true;
        }

        return !app.calls
          .slice(0, at)
          .some(
            (before) =>
              before.person >= since &&
              before.hasConfirmed &&
              before.value !== null &&
              !isFallback(before.value),
          );
      }),
  },
  {
    // docs/recipes.md, Switch accounts: a reset that ended expired was overtaken by one of a newer context.
    says: "a sign-out ends expired only when a newer one brings a reset of its own",
    holds: ({ asked }) =>
      asked.every(
        ({ kind, isPreserving, person, outcome }) =>
          kind !== "context" ||
          isPreserving ||
          outcome?.status !== "expired" ||
          asked.some(
            (other) =>
              other.kind === "context" &&
              !other.isPreserving &&
              other.person > person,
          ),
      ),
  },
  {
    // docs/mental-model.md, Contexts: a reset that ended blocked is sent once the write domain is free.
    says: "a reset that was blocked is sent once the write domain is free, unless something newer arrived",
    holds: (app) => {
      const promise = findPromise(app, app.person());
      const stored = app.stored();

      if (
        !isQuiet(app) ||
        app.isDisposed() ||
        promise?.outcome?.status !== "blocked" ||
        stored === null ||
        isFallback(stored) ||
        getOwner(stored) >= promise.person
      ) {
        return true;
      }

      return app.calls.some(
        ({ value, person }) => isFallback(value) && person >= promise.person,
      );
    },
  },
  {
    // docs/mental-model.md, Contexts: the reset of a sign-out reaches the provider once at most.
    says: "a reset is not sent more often than it was asked for",
    holds: ({ calls, asked }) =>
      calls.filter(({ value }) => isFallback(value)).length <=
      asked.filter(
        ({ kind, isPreserving }) =>
          kind === "reset" || (kind === "context" && !isPreserving),
      ).length,
  },
  {
    // docs/mental-model.md, A publication is a complete replacement.
    says: "the last publication that arrived is what is there",
    holds: (app) => {
      const [newest] = app.asked
        .flatMap((entry) => {
          const isWanted =
            (entry.kind === "publication" || entry.kind === "reset") &&
            entry.person === app.person() &&
            entry.outcome?.status !== "invalid";

          if (!isWanted) {
            return [];
          }

          return [entry];
        })
        .sort((one, other) => getTurn(other) - getTurn(one));

      const status = newest?.outcome?.status;

      if (
        !isQuiet(app) ||
        newest === undefined ||
        (status !== "submitted" && status !== "unchanged")
      ) {
        return true;
      }

      return (
        isSame(app.stored(), newest.value) &&
        (app.isDisposed() || isSame(app.widget().get(), newest.value))
      );
    },
  },
];

const FINAL: Law[] = [
  {
    // docs/outcomes.md: every request ends in an outcome.
    says: "every request ends",
    holds: ({ asked }) => asked.every(({ outcome }) => outcome !== null),
  },
  {
    // docs/react.md: work is what Frame waits on.
    says: "nothing is waited for once every request has ended",
    holds: (app) => !isQuiet(app) || app.widget().status.get().work === "idle",
  },
];

const find = (laws: Law[], app: App) =>
  laws.find(({ holds }) => !holds(app))?.says ?? null;

/** The first promise that does not hold now, in words. */
export const findBroken = (app: App) => find(LAWS, app);

/** The same after the story, when everything had its time to end. */
export const findBrokenAtTheEnd = (app: App) => find([...LAWS, ...FINAL], app);
