import type { Act } from "src/laws/types/Act";

/** What happens, in which order, over which provider. */
export type Story = {
  /** Whether the provider answers inside of the call, or when an act says so. */
  provider: "sync" | "held";
  /** Whether the provider has a timeline, as the iOS ones, or only a snapshot, as the Android one. */
  offers: "timeline" | "snapshot";
  /** Whether a second widget writes to the same place. */
  hasSibling?: boolean | undefined;
  acts: Act[];
  /** More acts, each done inside of the callback with this number. */
  inside: { at: number; act: Act }[];
};
