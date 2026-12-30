import type { JsonRecord } from "@priemskiyyy/frame/adapter";
import { findFirstNullPath } from "src/utils/findFirstNullPath";

/** What a widget draws before the first publication. A fallback holding null is left out, because the module's storage is a property list, which cannot hold it. */
export const getInitialProps = <TData extends JsonRecord>(
  fallback: TData,
): TData | undefined => {
  if (findFirstNullPath(fallback) !== null) {
    return undefined;
  }

  return fallback;
};
