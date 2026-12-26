import type { Value } from "src/laws/types/Value";

/** One call that reached the provider. */
export type ProviderCall = {
  /** What it writes: null for a call that writes nothing. */
  value: Value | null;
  /** Who was signed in when it began. */
  person: number;
  /** How many calls of the provider were still open when it began. */
  beside: number;
  /** Whether its session had been given back when it began. */
  isAfterRelease: boolean;
  hasWritten: boolean;
  /** Whether it also said so: one that threw may have written, and nobody can know. */
  hasConfirmed: boolean;
  /** Ends it: null once it has answered. */
  end:
    | ((
        ending: "return" | "fail" | "skip" | "throw" | "write and throw",
      ) => void)
    | null;
};
