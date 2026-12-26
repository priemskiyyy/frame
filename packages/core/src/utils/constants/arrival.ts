import type { PublicationOutcome } from "src/types/PublicationOutcome";

/** What each ending of a publication says about the value it carried: it arrived, nothing was written, or something stopped it and nobody can say more. */
export const ARRIVALS = Object.freeze({
  submitted: "arrived",
  unchanged: "arrived",
  skipped: "arrived",
  failed: "nothing-written",
  unavailable: "nothing-written",
  superseded: "stopped",
  invalid: "stopped",
  indeterminate: "stopped",
  blocked: "stopped",
  expired: "stopped",
  disposed: "stopped",
} satisfies Record<
  PublicationOutcome["status"],
  "arrived" | "nothing-written" | "stopped"
>);
