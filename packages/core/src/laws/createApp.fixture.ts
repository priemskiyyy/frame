import type { Act } from "src/laws/types/Act";
import type { App } from "src/laws/types/App";
import type { Asked } from "src/laws/types/Asked";
import type { ProviderCall } from "src/laws/types/ProviderCall";
import type { Story } from "src/laws/types/Story";
import type { Value } from "src/laws/types/Value";
import { createTestClock } from "src/mock/createTestClock";
import { settle } from "src/mock/settle";
import type { StandardSchema } from "src/types/StandardSchema";
import type { StandardSchemaResult } from "src/types/StandardSchemaResult";
import type { SubmissionResult } from "src/types/SubmissionResult";
import type { WidgetAdapter } from "src/types/WidgetAdapter";
import type { WidgetDefinition } from "src/types/WidgetDefinition";
import type { WidgetOpening } from "src/types/WidgetOpening";
import type { WidgetSession } from "src/types/WidgetSession";
import { Frame } from "src/utils/Frame";
import { widget } from "src/utils/widget";

const TIMEOUT = 1_000;
const NOW = 1_000_000;
const FALLBACK: Value = { owner: "nobody", number: 0 };
const WRITE_DOMAIN = "laws:Subject";

type Opening = WidgetOpening<Value>;

type World = {
  widgets: Record<string, WidgetDefinition<string, Value>>;
  adapters: WidgetAdapter<Value>[];
};

/**
 * One application over one widget. The provider is as real ones are: it keeps the last value that was written, also over a sign-out.
 * With a sibling there is a second widget in the same write domain, so whoever hears of the one can act while Frame is about to reach the other.
 */
export const createApp = ({
  provider,
  offers,
  hasSibling = false,
  inside,
}: Omit<Story, "acts">): App => {
  const clock = createTestClock({ now: NOW });
  const asked: Asked[] = [];
  const calls: ProviderCall[] = [];
  const logged: string[] = [];
  const sessions: App["sessions"] = [];
  const openings: ((opening: Opening | null) => void)[] = [];
  const schemas: (() => void)[] = [];
  let stored: Value | null = null;
  let person = 1;
  let numbers = 0;
  let callbacks = 0;
  let isDisposed = false;
  let last: Value | null = null;

  const schema: StandardSchema<Value, Value> = {
    "~standard": {
      version: 1,
      vendor: "laws",
      validate: ({ owner, number }) => {
        if (typeof owner !== "string" || typeof number !== "number") {
          return { issues: [{ message: "No value." }] };
        }

        if (number < 0) {
          return { issues: [{ message: "Nonsense." }] };
        }

        const value = { owner, number };

        // Half numbers are the slow ones.
        if (Number.isInteger(number)) {
          return { value };
        }

        return new Promise<StandardSchemaResult<Value>>((resolve) => {
          schemas.push(() => resolve({ value }));
        });
      },
    },
  };

  const subject = widget({ name: "Subject", schema, fallback: FALLBACK });
  const sibling = widget({ name: "Sibling", schema, fallback: FALLBACK });

  const call = (
    session: App["sessions"][number],
    value: Value | null,
  ): Promise<SubmissionResult> =>
    new Promise((resolve, reject) => {
      const started: ProviderCall = {
        value,
        person,
        beside: calls.filter(({ end }) => end !== null).length,
        isAfterRelease: session.released > 0,
        hasWritten: false,
        hasConfirmed: false,
        end: null,
      };

      const write = () => {
        if (value === null) {
          return;
        }

        started.hasWritten = true;
        stored = value;
      };

      const endings = {
        return: () => {
          write();
          started.hasConfirmed = true;
          resolve({ status: "submitted", evidence: "simulated" });
        },
        fail: () =>
          resolve({ status: "failed", error: new Error("The layout threw.") }),
        skip: () => {
          resolve({ status: "skipped", reason: "no-placements" });

          if (value === null) {
            return;
          }

          // Nothing is on the home screen, so nothing of anybody is.
          stored = null;
        },
        throw: () => reject(new Error("The provider threw.")),
        "write and throw": () => {
          write();
          reject(new Error("The provider threw."));
        },
      };

      started.end = (ending) => {
        started.end = null;
        endings[ending]();
      };

      calls.push(started);
      callback();

      if (provider === "held") {
        return;
      }

      started.end?.("return");
    });

  const createOpening = (): Opening => {
    const own = { released: 0 };

    sessions.push(own);

    const session: WidgetSession<Value> = {
      writeDomain: WRITE_DOMAIN,
      publish: (value) => call(own, value),
      reload: () => call(own, null),
      readback: async () => {
        await call(own, null);

        if (stored === null) {
          return { status: "read", entries: [] };
        }

        return {
          status: "read",
          entries: [{ at: NOW, data: stored }],
        };
      },
      dispose: () => {
        own.released += 1;
        callback();
      },
    };

    if (offers === "snapshot") {
      return { status: "opened", session };
    }

    return {
      status: "opened",
      session: {
        ...session,
        publishTimeline: ([first]) => call(own, first?.data ?? null),
      },
    };
  };

  const adapter: WidgetAdapter<Value, "Subject"> = {
    name: "laws",
    definition: subject,
    open: () => {
      callback();

      if (provider === "sync") {
        return createOpening();
      }

      return new Promise<Opening>((resolve, reject) => {
        openings.push((opening) => {
          if (opening === null) {
            reject(new Error("The adapter broke."));

            return;
          }

          resolve(opening);
        });
      });
    },
  };

  // Its calls write nothing of the subject.
  const siblingAdapter: WidgetAdapter<Value, "Sibling"> = {
    name: "laws",
    definition: sibling,
    open: () => {
      const own = { released: 0 };

      return {
        status: "opened",
        session: {
          writeDomain: WRITE_DOMAIN,
          publish: () => call(own, null),
          dispose: () => {
            own.released += 1;
          },
        },
      };
    },
  };

  const alone: World = { widgets: { subject }, adapters: [adapter] };

  // The sibling comes first, so it hears of the write domain before the subject does.
  const together: World = {
    widgets: { sibling, subject },
    adapters: [siblingAdapter, adapter],
  };

  const frame = new Frame({
    ...(hasSibling ? together : alone),
    clock,
    timeout: TIMEOUT,
  });

  let handle = frame.widget("subject");
  const retired: (typeof handle)[] = [];
  let toldData = handle.get();
  let toldStatus = handle.status.get();

  let stopListening = () => {};

  const listen = () => {
    const current = frame.widget("subject");

    stopListening();
    handle = current;
    toldData = current.get();
    toldStatus = current.status.get();

    const stops = [
      current.subscribe(() => {
        toldData = current.get();
        callback();
      }),
      current.status.subscribe(() => {
        toldStatus = current.status.get();
        callback();
      }),
      ...(hasSibling
        ? [frame.widget("sibling").status.subscribe(callback)]
        : []),
    ];

    stopListening = () => {
      stops.forEach((stop) => stop());
    };
  };

  const ask = (
    request: Pick<Asked, "kind" | "value"> & Partial<Asked>,
    outcome: Promise<Exclude<Asked["outcome"], null>>,
  ) => {
    const entry: Asked = {
      person,
      isPreserving: false,
      ...request,
      outcome: null,
    };

    asked.push(entry);
    outcome.then((answer) => {
      entry.outcome = answer;

      if (!("error" in answer) || answer.error === null) {
        return;
      }

      logged.push(answer.error.message);
    });
  };

  const createValue = (number: number): Value => ({
    owner: `person-${person}`,
    number,
  });

  const nextNumber = () => {
    numbers += 1;

    return numbers;
  };

  const publish = (value: Value, isForced = false) => {
    last = value;

    const outcome = handle.publish(value, { force: isForced });

    ask({ kind: "publication", value }, outcome);
  };

  const repeat = (isForced: boolean) =>
    publish(last ?? createValue(nextNumber()), isForced);

  const changeContext = (reset: "fallback" | "preserve") => {
    retired.push(handle);
    person += 1;
    last = null;

    const next = person;

    const report = frame.context({ reset });

    listen();
    ask(
      {
        kind: "context",
        value: FALLBACK,
        person: next,
        isPreserving: reset === "preserve",
      },
      report.then(({ widgets }) => widgets.subject ?? { status: "nothing" }),
    );
  };

  const answer = (ending: Parameters<NonNullable<ProviderCall["end"]>>[0]) => {
    calls.find(({ end }) => end !== null)?.end?.(ending);
  };

  const acts: Record<Act, () => void> = {
    publish: () => publish(createValue(nextNumber())),
    "publish the same": () => repeat(false),
    "publish it by force": () => repeat(true),
    "publish slowly": () => publish(createValue(nextNumber() + 0.5)),
    "publish nonsense": () => {
      const value = createValue(-1);

      ask({ kind: "publication", value }, handle.publish(value));
    },
    "publish a schedule": () => {
      const value = createValue(nextNumber());

      last = null;
      ask(
        { kind: "publication", value },
        handle.publishTimeline([{ at: NOW - 1, data: value }]),
      );
    },
    "publish through the old handle": () => {
      const old = retired.at(-1);

      if (old === undefined) {
        return;
      }

      const value = { owner: "person-0", number: nextNumber() };

      ask({ kind: "publication", value, person: 0 }, old.publish(value));
    },
    reset: () => {
      last = null;
      ask({ kind: "reset", value: FALLBACK }, handle.reset());
    },
    reload: () => ask({ kind: "operation", value: null }, handle.reload()),
    "read back": () =>
      ask({ kind: "operation", value: null }, handle.readback()),
    prepare: () => {
      frame.prepare();
    },
    "sign out": () => changeContext("fallback"),
    "sign out and preserve": () => changeContext("preserve"),
    "adapter opens": () => openings.shift()?.(createOpening()),
    "adapter breaks": () => openings.shift()?.(null),
    "schema answers": () => schemas.shift()?.(),
    "call returns": () => answer("return"),
    "call fails": () => answer("fail"),
    "call finds no widget": () => answer("skip"),
    "call throws": () => answer("throw"),
    "call throws after it wrote": () => answer("write and throw"),
    time: () => clock.advance(TIMEOUT),
    dispose: () => {
      isDisposed = true;
      frame.dispose();
    },
  };

  const callback = () => {
    const at = callbacks;

    callbacks += 1;

    const planned = inside.find((entry) => entry.at === at);

    if (planned === undefined) {
      return;
    }

    acts[planned.act]();
  };

  frame.diagnostics.events.subscribe((event) => {
    logged.push(JSON.stringify(event));
    callback();
  });
  listen();

  const finish = async () => {
    for (
      let left = 20;
      left > 0 &&
      (asked.some(({ outcome }) => outcome === null) ||
        calls.some(({ end }) => end !== null));
      left -= 1
    ) {
      acts["schema answers"]();
      acts["adapter opens"]();
      acts["call returns"]();
      await settle();
      clock.advance(1);
      await settle();
    }

    await settle();
  };

  return {
    perform: (act) => acts[act](),
    finish,
    widget: () => handle,
    retired,
    asked,
    calls,
    stored: () => stored,
    heard: () => ({
      data: toldData,
      status: toldStatus,
      read: { data: handle.get(), status: handle.status.get() },
    }),
    logged,
    snapshot: () => frame.diagnostics.get(),
    person: () => person,
    isDisposed: () => isDisposed,
    sessions,
    callbacks: () => callbacks,
  };
};
