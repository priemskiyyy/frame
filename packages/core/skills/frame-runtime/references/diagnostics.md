# Log what Frame is doing

Use this for logs or a debug screen.

```ts
import { frame } from "src/frame";

export const stopLogging = frame.diagnostics.events.subscribe((event) => {
  if (event.type === "request-settled") {
    console.debug(event.widget.key, event.request.id, event.outcome.status);
  }
});

export const hostingAdapter = () =>
  frame.diagnostics.get().widgets.streak.adapter?.name ?? null;
```

- `frame.diagnostics` is an observable snapshot plus an event stream that never replays.
- The snapshot has the Frame's `state` and `epoch`. For each widget it has the hosting `adapter`, the lifecycle, the desired value, the work and the latest outcome.
- Neither carries a published value, a schema message or a provider error, so both are safe to send to logs.
- Events are built only while someone listens.
