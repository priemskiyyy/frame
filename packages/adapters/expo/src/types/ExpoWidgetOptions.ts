import type { JsonRecord } from "@priemskiyyy/frame/adapter";
import type { ExpoLayout } from "src/types/ExpoLayout";
import type { ExpoWidgetsLike } from "src/types/ExpoWidgetsLike";

/**
 * Options of `expoWidget`.
 *
 * @example
 * ```ts
 * const options: ExpoWidgetOptions<StreakProps> = {
 *   sdk: ExpoWidgets,
 *   render: StreakView,
 *   available: () => Platform.OS === "ios",
 * };
 * ```
 */
export type ExpoWidgetOptions<TData extends JsonRecord> = {
  /** The `expo-widgets` module the application imported. Frame never configures it. */
  sdk: ExpoWidgetsLike<TData>;
  /** The widget's layout, marked with the `'widget'` directive. It is handed to the SDK as it is. */
  render: ExpoLayout<TData>;
  /**
   * Whether this adapter may draw here, asked each time Frame opens it. Since
   * Expo SDK 58 the module has a native side on Android too, where it drops a
   * schedule without a word and reads nothing back, and it does not say which
   * platform it runs on. So the application answers, with
   * `() => Platform.OS === "ios"`.
   */
  available: () => boolean;
};
