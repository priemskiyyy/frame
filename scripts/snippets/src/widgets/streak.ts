import { widget } from "@priemskiyyy/frame";
import type { WidgetData } from "@priemskiyyy/frame";
import { z } from "zod";

export const streak = widget({
  name: "StreakWidget",
  schema: z.object({
    habit: z.string().min(1).max(24),
    days: z.number().int().nonnegative(),
  }),
  fallback: { habit: "Run", days: 0 },
});

export type StreakData = WidgetData<typeof streak>;
