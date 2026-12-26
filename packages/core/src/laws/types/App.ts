import type { Act } from "src/laws/types/Act";
import type { Asked } from "src/laws/types/Asked";
import type { ProviderCall } from "src/laws/types/ProviderCall";
import type { Value } from "src/laws/types/Value";
import type { FrameSnapshot } from "src/types/FrameSnapshot";
import type { WidgetHandle } from "src/types/WidgetHandle";
import type { WidgetStatus } from "src/types/WidgetStatus";

/** An application over one widget, with all that a promise can be checked against. */
export type App = {
  perform: (act: Act) => void;
  /** Lets everything that is still open come to its end. */
  finish: () => Promise<void>;
  widget: () => WidgetHandle<Value>;
  /** Handles whose context is over. */
  retired: WidgetHandle<Value>[];
  asked: Asked[];
  calls: ProviderCall[];
  /** What the provider holds now: null while no widget is placed, or before anything was written. */
  stored: () => Value | null;
  /** What each listener was told last, beside what a read answers. */
  heard: () => {
    data: Value | null;
    status: WidgetStatus;
    read: { data: Value | null; status: WidgetStatus };
  };
  /** Everything that a log could hold: each event, and each error of Frame's own. */
  logged: string[];
  snapshot: () => FrameSnapshot<"subject">;
  person: () => number;
  isDisposed: () => boolean;
  /** Each session that was opened, and how often it was given back. */
  sessions: { released: number }[];
  callbacks: () => number;
};
