/**
 * Resource guardrails Frame applies before anything reaches a provider. They
 * are Frame's own policy, not Apple's or Android's limits.
 *
 * @example
 * ```ts
 * const frame = new Frame({ widgets, limits: { bytes: 16_384 } });
 * ```
 */
export type FrameLimits = {
  /** Deepest nesting of records and arrays in one value. Defaults to 64. */
  depth: number;
  /** Most values below the top-level record of one value, counting every record, array and scalar. Each entry of a timeline is counted on its own. Defaults to 50000. */
  nodes: number;
  /** Largest canonical UTF-8 size of one publication, all entries of a timeline together. Defaults to 262144. */
  bytes: number;
  /** Most entries in one timeline. Defaults to 64. */
  entries: number;
};
