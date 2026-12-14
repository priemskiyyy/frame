# Test components over the mock adapter

```tsx
import { Frame, widget } from "@priemskiyyy/frame";
import { createMockAdapter } from "@priemskiyyy/frame/mock";
import { FrameProvider, useWidgetData } from "@priemskiyyy/frame-react";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, test } from "vitest";
import { z } from "zod";

const streak = widget({
  name: "StreakWidget",
  schema: z.object({
    habit: z.string().min(1).max(24),
    days: z.number().int().nonnegative(),
  }),
  fallback: { habit: "Run", days: 0 },
});

type WrapperProps = { children: ReactNode };

test("useWidgetData follows publications and opens nothing on mount", async () => {
  const { adapter, control } = createMockAdapter(streak);
  const frame = new Frame({ widgets: { streak }, adapters: [adapter] });
  const Wrapper = ({ children }: WrapperProps) => (
    <FrameProvider frame={frame}>{children}</FrameProvider>
  );

  const { result } = renderHook(() => useWidgetData("streak"), {
    wrapper: Wrapper,
  });

  expect(result.current).toBeNull();
  expect(control.sessions()).toBe(0);

  await act(() => frame.widget("streak").publish({ habit: "Run", days: 4 }));

  expect(result.current).toEqual({ habit: "Run", days: 4 });
});
```

The test's Frame has the same widgets as the registered one, so the provider accepts it. See test-widgets for scripting provider answers.
