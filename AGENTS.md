# Agent guide

Frame is a typed, provider-independent runtime that publishes data to home
screen widgets, with provider adapters and React bindings. Its siblings are
Trace, Flare, Silo and Prism, and it follows their conventions. Before changing
code, read `CONTRIBUTING.md` for layout, style and the adapter rules,
`docs/mental-model.md` and `docs/outcomes.md` for the invariants, and the tests
beside the file you touch. Where this file and `CONTRIBUTING.md` differ,
`CONTRIBUTING.md` wins.

- The model: one `Frame` per application over its `widgets` and an ordered list
  of `adapters`. The core owns validation, freezing, ordering, coalescing,
  deduplication, write domains, deadlines, contexts, outcomes and diagnostics.
  An adapter maps one definition onto one provider and nothing more. The core
  never branches on an adapter name.
- A widget is on the home screen for everybody to see, so the promise about
  people comes first. After `frame.context()` nothing of the person who left is
  sent any more, and with `reset: "fallback"` what is there is replaced. Ask of
  each change what is on the widget when somebody signs out in the middle of it.
- The newest accepted publication wins, whatever answers first. An older value
  never replaces a newer one.
- An outcome names what was reached and never more. No outcome, type or sentence
  says that a widget is visible. A provider call that threw is `indeterminate`,
  because effects may have happened. `failed` means that nothing was written.
- A value is published as it was given, or refused as a whole. No value that a
  widget shows is ever in a diagnostic event or in an error text of Frame.
- Frame never throws into its host at runtime. Only a wrong configuration
  throws, and `CONTRIBUTING.md` says which. A request always settles, and its
  promise never rejects.
- Provider SDKs are injected by the application and typed structurally, so an
  adapter package imports none. A fake is modelled on a named version of its
  SDK: read that source in `node_modules`, the native code too, before you
  change either.
- A public name, type or answer changes only when the owner says so, also to
  fix a bug. Write the question down, with what you recommend.
- Style: `CONTRIBUTING.md` has the rules, and ESLint enforces what it can. No
  inline comment can switch a rule off. The ones that are easy to miss: no `as`,
  no `unknown`, no `readonly`, no `switch`, no ternary as a return value, no
  logical assignment, one arrow function per file, handlers named `handle*`,
  `src/...` imports, and comments only for what the code cannot say.
- A new test is watched failing before it is trusted. When the implementation
  came first, break it on purpose and confirm the test goes red. A mistake worth
  remembering goes into `scripts/mutants.mjs`.
- `packages/core/src/laws` says what is true whatever happens. After a change of
  the runtime, the lanes or the contexts, run `pnpm attack orders races`.
- `docs/limitations.md` says what never ran. Move a line from there only when it
  really ran, and never call a fake or a simulator a device.
- Use plain punctuation and no em dashes in code, comments, prose and commit
  messages.
- Verify with `pnpm check`. Do not commit, push or publish unless asked, and
  never add an agent attribution trailer or footer anywhere.
