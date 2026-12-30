/**
 * What every supported version of the SDK reports about one placed widget: its
 * id, its size and the device's screen. A newer version may report more, and a
 * layout sees it, because `androidWidget` takes the type from the `sdk`.
 *
 * @example
 * ```ts
 * const isWide = (placement: WidgetInfoLike) => placement.width > placement.height;
 * ```
 */
export type WidgetInfoLike = {
  widgetName: string;
  widgetId: number;
  height: number;
  width: number;
  screenInfo: {
    screenHeightDp: number;
    screenWidthDp: number;
    density: number;
    densityDpi: number;
  };
};
