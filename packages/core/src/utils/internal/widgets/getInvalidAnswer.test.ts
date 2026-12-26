import { getInvalidAnswer } from "src/utils/internal/widgets/getInvalidAnswer";
import { expect, test } from "vitest";

test.each([
  [undefined, "undefined"],
  [null, "null"],
  ["ann@example.com", "a string"],
  [[{ email: "ann@example.com" }], "an array"],
  [{ email: "ann@example.com" }, "an object without a status"],
  [
    { status: "ann@example.com" },
    "an object whose status or fields are not ones it may have",
  ],
  [
    { status: "read", entries: { email: "ann@example.com" } },
    "an object whose status or fields are not ones it may have",
  ],
])(
  "the answer %j is named by its kind, without a value a widget may show",
  (answer, kind) => {
    const { code, message } = getInvalidAnswer(answer);

    expect(code).toBe("INVALID_ANSWER");
    expect(message).toBe(
      `An adapter answered ${kind}, which is not an answer of its contract.`,
    );
  },
);
