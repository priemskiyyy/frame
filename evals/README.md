# Do the skills help?

`run.mjs` gives an agent that has never seen this repository a small app and one ticket, with the skills of the package or without them. Tests that the agent does not see grade the work. `pnpm test:evals` proves that the ticket can be solved and that the app does not solve it by itself. The runs with agents are made by hand.

`home-tiles` asks for an adapter over an SDK that stores first and draws then, so what it rejects may be there, and for a sign-out on a tablet that customers share. The ticket says that everybody can see the tile, and not which outcomes leave a name on it.

## What came out

One round with a small model, two runs with the skills and two without. Four runs show a tendency at most, never a rate.

| Ticket       | With the skills | Without them       |
| ------------ | --------------- | ------------------ |
| `home-tiles` | 12 of 12, twice | 10 of 12, 11 of 12 |

- Both runs without the skills say after a sign-out that the old name may still be there, when the next customer has taken its place already. That is a false alarm and on the safe side, but an app that shows it to a customer is wrong.
- One of them answers a layout that threw as `indeterminate`, although nothing was written. The other one got it right.
- It also calls a device without Home Tiles safe after a sign-out, which no test asks.
- All four handle a rejected write, a missing tile and an operation that the SDK lacks correctly. The types and the README say enough about those.
- The agents were started from a session inside this repository, and its `AGENTS.md` may have been in front of them. These runs are not as clean as an agent on another machine.
