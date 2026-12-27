# Outcomes

Every request ends in exactly one outcome and never rejects. Each outcome carries `request: { id }`, such as `r7`, which diagnostics events name too. Read an outcome for what it proves, and no more.

## Publications

A publication resolves a `PublicationOutcome`. That covers `publish`, `reset` and `publishTimeline`:

| Status          | What it proves                                                                                                                | What to do                                                                                                                                |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `submitted`     | The adapter reached the boundary its `evidence` names, and no further. `kind` is `snapshot` or `timeline`; `revision` counts. | Nothing. Show the value you wanted shown, not a claim about the widget.                                                                   |
| `unchanged`     | The same content was already submitted for sure, so nothing was sent.                                                         | Nothing, or `force: true` after something outside Frame changed the widget.                                                               |
| `superseded`    | A newer request replaced this one before it reached the provider. `by` names it. It was never sent.                           | Nothing: the newer request carries the value.                                                                                             |
| `invalid`       | Frame refused the value before any provider call. `reason` and `issues` say why.                                              | Fix the value or the schema.                                                                                                              |
| `skipped`       | The provider reported no placed widget (`reason: "no-placements"`), so nothing was drawn.                                     | Publish again once a widget is placed. It is not remembered as submitted.                                                                 |
| `unavailable`   | No adapter can host the widget here, or the hosting adapter lacks the operation. Nothing was tried.                           | Show `remediation` (may be `null`) or `reason`, or hide the feature.                                                                      |
| `failed`        | Nothing was written: a layout threw, an adapter threw while opening, or a readback's call or schema failed.                   | Fix the cause. Retrying is safe.                                                                                                          |
| `indeterminate` | A provider call threw, rejected, outlived its deadline or was in flight at disposal. The widget may or may not have changed.  | Treat the widget as unknown. The next publish is sent, even with equal content.                                                           |
| `blocked`       | An earlier provider call has not answered, so its write domain takes no new work. Nothing was tried.                          | Wait for the domain to free itself (`status.work` leaves `blocked`), then retry. The reset of a `frame.context()` is sent by itself then. |
| `expired`       | The context ended while the request waited to reach the provider, or while a readback was parsed.                             | Nothing: the new context has its own state.                                                                                               |
| `disposed`      | The Frame was disposed before the request was handled.                                                                        | Nothing.                                                                                                                                  |

The last six are `RequestFailure`, the statuses that can stop any request.

Equal content is compared by its canonical form, so key order does not matter. A `failed` outcome reached no provider, so equal content after it is still compared with the last known submission. After `indeterminate` or `skipped`, nothing is known to be submitted and the next publish goes out.

## Invalid reasons

| `reason`            | Meaning                                                                                                                                                                             |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `not-transportable` | Not plain JSON: a function, symbol or bigint, a `Date`, `Map`, `Set` or class instance, a getter, a cycle, a sparse array, `undefined` in an array, or a non-finite number.         |
| `limit-exceeded`    | Deeper, wider or larger than the Frame's `limits`, or a timeline with more than `limits.entries` entries.                                                                           |
| `schema-rejected`   | Your schema reported issues. Each issue has a `path` such as `items[2].label` and your schema's own `message`.                                                                      |
| `schema-threw`      | Your schema threw, rejected, or did not answer within the Frame's `timeout`.                                                                                                        |
| `changed-value`     | The schema accepted the value but returned a different one (a stripped key, a trimmed string). Each issue names a changed path. Frame publishes your value, never a transformation. |
| `invalid-timeline`  | The timeline has no entries, an instant that is not a safe integer a `Date` can hold, an instant that repeats or goes backwards, or a first entry in the future.                    |

## Indeterminate reasons

| `reason`         | Meaning                                                                                                                                                                                                                                                         |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `provider-error` | The call threw or rejected, or the adapter answered `indeterminate`. `error` is the thrown `Error`, or a `FrameError` with code `PROVIDER_FAILED` for a non-Error. An answer outside the adapter contract arrives as a `FrameError` with code `INVALID_ANSWER`. |
| `timeout`        | The call outlived `timeout`. `error` is `null`. Its write domain stays held, and later requests end `blocked`, until the call finally answers.                                                                                                                  |
| `disposed`       | The Frame was disposed while the call was in flight. `error` is `null`.                                                                                                                                                                                         |

## Evidence

| `evidence`             | Meaning                                                            |
| ---------------------- | ------------------------------------------------------------------ |
| `sdk-call-returned`    | A synchronous SDK call returned, and the SDK gave no later signal. |
| `sdk-promise-resolved` | The promise the SDK returned resolved.                             |
| `simulated`            | The mock adapter answered. It is never evidence about a device.    |

No evidence says the host redrew.

## Reload and readback

`reload()` resolves one of these:

- `submitted` with `evidence`, when the host acknowledged the request. It is never a render.
- `skipped` with `no-placements`.
- a `RequestFailure`.

`readback()` resolves one of these:

- `read` with `entries` and `rejected`. The entries are only those the schema still accepts, with instants as epoch milliseconds.
- a `RequestFailure`.

`rejected` counts what the schema refused, such as data an older build wrote, or an instant that is not a safe integer. A readback whose schema does not answer within `timeout` ends `failed`. Both answer `unavailable` on an adapter that lacks the operation.

## Status instead of outcomes

`widget.status.get().latest` is the last settled publication outcome that was not `superseded`, or `null`; reload and readback do not replace it. `work` is one of these, most urgent first:

- `blocked`
- `submitting`
- `validating`
- `idle`

`desired` is `{ state: "absent" }` or `{ state: "accepted", origin: "fallback" | "publication", revision }`.
