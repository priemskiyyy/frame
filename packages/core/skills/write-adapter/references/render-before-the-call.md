# Fail before the call, never after it

```ts
// src/acme/publishRendered.ts
import type { JsonRecord, SubmissionResult } from "@priemskiyyy/frame/adapter";

import type { AcmeWidgetsLike } from "src/acme/AcmeWidgetsLike";

type RenderAttempt =
  | { status: "rendered"; content: JsonRecord }
  | { status: "failed"; error: Error };

const attemptRender = <TData extends JsonRecord>(
  render: (data: TData) => JsonRecord,
  data: TData,
): RenderAttempt => {
  try {
    return { status: "rendered", content: render(data) };
  } catch (error) {
    return {
      status: "failed",
      error: error instanceof Error ? error : new Error(`${error}`),
    };
  }
};

export const publishRendered = async <TData extends JsonRecord>(
  sdk: AcmeWidgetsLike,
  kind: string,
  render: (data: TData) => JsonRecord,
  data: TData,
): Promise<SubmissionResult> => {
  const attempt = attemptRender(render, data);

  if (attempt.status === "failed") {
    return attempt;
  }

  await sdk.setContent(kind, attempt.content);

  return { status: "submitted", evidence: "sdk-promise-resolved" };
};
```

Only code that runs before the provider call can answer `failed`, so only the render sits inside `try`. The provider call itself is left to throw, and Frame answers `indeterminate` for it. The shipped Android and Voltra adapters follow the same shape with their own `attemptRender`.
