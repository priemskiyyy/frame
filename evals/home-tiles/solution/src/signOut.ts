import type { PublicationOutcome } from "@priemskiyyy/frame";
import type { createWidgets } from "src/createWidgets";

const MAY_STILL_SHOW = {
  submitted: false,
  unchanged: false,
  superseded: false,
  skipped: false,
  expired: false,
  invalid: true,
  unavailable: true,
  failed: true,
  indeterminate: true,
  blocked: true,
  disposed: true,
} satisfies Record<PublicationOutcome["status"], boolean>;

export const signOut = async (widgets: ReturnType<typeof createWidgets>) => {
  const { widgets: report } = await widgets.context({ reset: "fallback" });

  return {
    mayStillShow:
      report.pickup === undefined || MAY_STILL_SHOW[report.pickup.status],
  };
};
