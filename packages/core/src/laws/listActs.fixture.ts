import type { Act } from "src/laws/types/Act";
import type { Story } from "src/laws/types/Story";

const EVERYWHERE: Act[] = [
  "publish",
  "publish the same",
  "publish it by force",
  "publish slowly",
  "publish nonsense",
  "publish a schedule",
  "publish through the old handle",
  "reset",
  "reload",
  "read back",
  "prepare",
  "sign out",
  "sign out and preserve",
  "schema answers",
  "time",
  "dispose",
];

const ANSWERS: Act[] = [
  "adapter opens",
  "adapter breaks",
  "call returns",
  "call fails",
  "call finds no widget",
  "call throws",
  "call throws after it wrote",
];

/** Everything that can happen, with the answers of a provider only where it waits for one. */
export const listActs = (provider: Story["provider"]): Act[] => {
  if (provider === "held") {
    return [...EVERYWHERE, ...ANSWERS];
  }

  return EVERYWHERE;
};
