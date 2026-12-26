import type {
  JsonRecord,
  WidgetAdapter,
  WidgetDefinition,
} from "@priemskiyyy/frame/adapter";
import type { HomeTiles } from "src/homeTiles";

const attempt = (render: () => string[]) => {
  try {
    return { lines: render() };
  } catch (error) {
    return {
      error: error instanceof Error ? error : new Error("The layout threw."),
    };
  }
};

export const homeTile = <TName extends string, TData extends JsonRecord>(
  definition: WidgetDefinition<TName, TData>,
  {
    tiles,
    render,
  }: { tiles: HomeTiles; render: (data: NoInfer<TData>) => string[] },
): WidgetAdapter<TData, TName> => ({
  name: "home-tiles",
  definition,
  open: () => {
    if (!tiles.isSupported()) {
      return {
        status: "unavailable",
        reason: "Home Tiles does not work on this device.",
        remediation: "Use a tablet of the counter.",
      };
    }

    return {
      status: "opened",
      session: {
        writeDomain: `home-tiles:${definition.name}`,
        publish: async (data) => {
          const { lines, error } = attempt(() => render(data));

          if (lines === undefined) {
            return { status: "failed", error };
          }

          const placed = await tiles.write(definition.name, lines);

          if (placed === 0) {
            return { status: "skipped", reason: "no-placements" };
          }

          return { status: "submitted", evidence: "sdk-promise-resolved" };
        },
        reload: () => {
          tiles.redraw(definition.name);

          return { status: "submitted", evidence: "sdk-call-returned" };
        },
      },
    };
  },
});
