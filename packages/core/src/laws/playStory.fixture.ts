import { createApp } from "src/laws/createApp.fixture";
import { findBroken, findBrokenAtTheEnd } from "src/laws/findBroken.fixture";
import type { Story } from "src/laws/types/Story";
import { settle } from "src/mock/settle";

/** Plays one story, and answers the first promise that broke and how many callbacks ran. */
export const playStory = async ({ acts, ...world }: Story) => {
  const app = createApp(world);

  for (const act of acts) {
    app.perform(act);
    await settle();

    const broken = findBroken(app);

    if (broken === null) {
      continue;
    }

    return { broken: `after "${act}": ${broken}`, callbacks: 0 };
  }

  const callbacks = app.callbacks();

  await app.finish();

  return { broken: findBrokenAtTheEnd(app), callbacks };
};
