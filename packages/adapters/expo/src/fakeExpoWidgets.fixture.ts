import type { JsonRecord, JsonValue } from "@priemskiyyy/frame";
import type { ExpoLayout } from "src/types/ExpoLayout";

type FakeEntry<TProps extends JsonRecord> = { date: Date; props: TProps };

// A fake of expo-widgets 58.0.35: storage is a property list keyed by the widget's name, so it outlives the widget object and cannot hold null.
export type FakeWidget<TProps extends JsonRecord> = {
  name: string;
  layout: ExpoLayout<TProps>;
  reload: () => void;
  updateTimeline: (entries: FakeEntry<TProps>[]) => void;
  updateSnapshot: (props: TProps) => void;
  getTimeline: () => Promise<FakeEntry<TProps>[]>;
};

export const createFakeExpoWidgets = ({
  widgetsDirectory = "file:///group/ExpoWidgets/",
  now = () => 1_000,
}: { widgetsDirectory?: string | null; now?: () => number } = {}) => {
  const calls: string[] = [];
  const reloads: string[] = [];
  const layouts = new Map<string, ExpoLayout<never>>();
  const stored = new Map<string, string>();
  const initial = new Map<string, JsonRecord>();
  let failure: Error | null = null;

  const take = (call: string) => {
    calls.push(call);

    if (failure === null) {
      return;
    }

    const error = failure;

    failure = null;

    throw error;
  };

  const toPropertyList = (value: JsonValue) =>
    JSON.stringify(value, <TValue>(_key: string, child: TValue) => {
      if (child === null) {
        throw new Error("Attempt to insert non-property list object NSNull.");
      }

      return child;
    });

  const persist = (name: string, entries: FakeEntry<JsonRecord>[]) => {
    stored.set(
      name,
      toPropertyList(
        entries.map(({ date, props }) => ({ at: date.getTime(), props })),
      ),
    );
  };

  const load = <TProps extends JsonRecord>(
    name: string,
  ): FakeEntry<TProps>[] => {
    const text = stored.get(name);

    if (text === undefined) {
      return [];
    }

    const parsed: { at: number; props: TProps }[] = JSON.parse(text);

    return parsed.map(({ at, props }) => ({ date: new Date(at), props }));
  };

  const sdk = {
    widgetsDirectory,
    createWidget: <TProps extends JsonRecord>(
      name: string,
      layout: ExpoLayout<TProps>,
      initialProps?: TProps,
    ): FakeWidget<TProps> => {
      calls.push(`createWidget:${name}`);
      layouts.set(name, layout);
      initial.delete(name);

      if (initialProps !== undefined) {
        toPropertyList(initialProps);
        initial.set(name, initialProps);
      }

      const widget: FakeWidget<TProps> = {
        name,
        layout,
        reload: () => {
          take(`reload:${name}`);
          reloads.push(name);
        },
        updateTimeline: (next) => {
          take(`updateTimeline:${name}`);
          persist(name, next);
          reloads.push(name);
        },
        updateSnapshot: (props) => {
          take(`updateSnapshot:${name}`);
          persist(name, [{ date: new Date(now()), props }]);
          reloads.push(name);
        },
        getTimeline: async () => {
          take(`getTimeline:${name}`);

          return load<TProps>(name);
        },
      };

      return widget;
    },
  };

  return {
    sdk,
    calls,
    reloads,
    layouts,
    stored: (name: string) => load<JsonRecord>(name),
    /** What the host hands the layout: the stored entry, else the initial props, else nothing at all. */
    drawn: (name: string) =>
      load<JsonRecord>(name).at(0)?.props ?? initial.get(name),
    failNext: (error: Error) => {
      failure = error;
    },
  };
};
