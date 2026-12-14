// Names a documentation excerpt takes from the code around it: the
// application's Frame, widget and layouts from getting started, the SDK modules
// the application passes in, and what a test on the page set up before.
import type {
  JsonRecord,
  WidgetAdapterOf,
  WidgetHandle,
} from "@priemskiyyy/frame";
import type { MockWidgetControl } from "@priemskiyyy/frame/mock";
import type { AndroidLayout } from "@priemskiyyy/frame-android-widget";
import type { ExpoLayout, ExpoWidgetsLike } from "@priemskiyyy/frame-expo";
import type { ReactNode } from "react";
import type { expect as vitestExpect } from "vitest";
import type { z } from "zod";

import type { frame as applicationFrame } from "src/frame";
import type { habitStore as applicationHabitStore } from "src/habitStore";
import type { StreakData } from "src/widgets/streak";
import type { streak as streakDefinition } from "src/widgets/streak";

declare global {
  const frame: typeof applicationFrame;
  const streak: typeof streakDefinition;
  const streakWidget: WidgetHandle<StreakData>;
  /** A layout that reads only `days`, so it fits every streak on the pages. */
  const StreakView: ExpoLayout<{ days: number }>;
  const StreakCard: AndroidLayout<{ days: number }>;
  const adapters: WidgetAdapterOf<{ streak: typeof streakDefinition }>[];
  const habitStore: typeof applicationHabitStore;
  const StreakSchema: z.ZodObject<{ days: z.ZodNumber }>;
  const show: (data: StreakData | null) => void;

  const Application: () => ReactNode;
  const HomeScreen: () => ReactNode;
  const Button: (props: {
    label: string;
    onPress: () => void;
    disabled?: boolean;
  }) => ReactNode;
  type Account = { name: string };

  /** The mock adapter, its control and its handle, from the test above. */
  const adapter: WidgetAdapterOf<{ streak: typeof streakDefinition }>;
  const control: MockWidgetControl;
  const widget: WidgetHandle<StreakData>;
  /** Vitest with `globals: true`. */
  const expect: typeof vitestExpect;

  /** The layout an adapter test passes, and a fake of the Expo SDK. */
  const render: ExpoLayout<StreakData>;
  const createFakeExpoWidgets: (options?: {
    widgetsDirectory?: string | null;
  }) => {
    sdk: ExpoWidgetsLike;
    calls: string[];
    failNext: (error: Error) => void;
  };

  /** What writing-an-adapter's example provider takes. */
  type MyWidgetOptions<TData extends JsonRecord> = {
    sdk: {
      isAvailable: () => boolean;
      createWidget: (
        name: string,
        render: (data: TData) => ReactNode,
      ) => { update: (data: TData) => void };
    };
    render: (data: TData) => ReactNode;
  };
}
