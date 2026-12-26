import type { Value } from "src/laws/types/Value";
import type { PublicationOutcome } from "src/types/PublicationOutcome";
import type { ReadbackOutcome } from "src/types/ReadbackOutcome";
import type { ReloadOutcome } from "src/types/ReloadOutcome";

/** One request of the application, and what it was told. */
export type Asked = {
  kind: "publication" | "reset" | "context" | "operation";
  /** Who was signed in when it was asked. */
  person: number;
  /** What it wants shown: null for a request that wants nothing. */
  value: Value | null;
  isPreserving: boolean;
  outcome:
    | PublicationOutcome
    | ReloadOutcome
    | ReadbackOutcome<Value>
    | { status: "nothing" }
    | null;
};
