import { FrameError } from "src/utils/FrameError";

const describeAnswer = <TAnswer>(answer: TAnswer) => {
  if (answer === undefined) {
    return "undefined";
  }

  if (answer === null) {
    return "null";
  }

  if (Array.isArray(answer)) {
    return "an array";
  }

  if (typeof answer !== "object") {
    return `a ${typeof answer}`;
  }

  if (!("status" in answer)) {
    return "an object without a status";
  }

  return "an object whose status or fields are not ones it may have";
};

// Named by its kind only: an adapter that answers what it stored would put a person's data into an error text, and those are reported elsewhere.
export const getInvalidAnswer = <TAnswer>(answer: TAnswer) =>
  new FrameError({
    code: "INVALID_ANSWER",
    message: `An adapter answered ${describeAnswer(answer)}, which is not an answer of its contract.`,
  });
