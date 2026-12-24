# How `--request` selects the trace

`--request <url>` takes the time it sends the request in milliseconds, writes it in base 36 as `<id>`, and sends one GET to the URL with the query parameter `workers-traces.<id>=1` added and the header `x-trace-verify: workers-traces.<id>`. It then queries spans from 30 seconds before that time.

A span starts the checked trace when either of these holds:

- Its verification marker equals `workers-traces.<id>`. The marker is read from the span fields `verifyMarker`, from the attributes `x-trace-verify`, `http.request.header.x-trace-verify`, `verifyMarker` or `workers.verifyMarker`, from a nested `http.request.header` attribute, or from the request headers Cloudflare records for the invocation.
- Its request URL, read from the attribute `url.full` (flat or nested), `http.url`, or the request URL Cloudflare records, has the same origin, the same path and the same set of query parameter names as the URL that was sent. Parameter values are ignored.

The command then reads every span of the trace IDs found this way, so spans that only carry the trace ID, such as the Worker's own child spans, are included. To find them it searches the `otel` dataset once without a condition and once for the marker. It also searches the `cloudflare-workers` log dataset for `wide_event` logs that carry the marker and reads their spans.

## When the trace is not found

| What happens                                                                                                             | Why                                                                                                                             | Fix                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| The Worker is reached through another host or path than the `--request` URL, and the marker header is dropped on the way | Neither the URL nor the marker matches                                                                                          | Point `--request` at the URL the Worker itself serves, or keep the `x-trace-verify` header |
| The clock of the CI machine runs more than 30 seconds ahead of Cloudflare                                                | The query window starts after the spans were recorded                                                                           | Synchronize the clock of the runner                                                        |
| The account records more than `--limit` events in the window                                                             | The root span of the request falls outside the events read                                                                      | Add `--service` or raise `--limit`                                                         |
| The Worker samples its traces and drops the request's trace                                                              | Nothing was recorded; a Worker that tail-samples in the isolate keeps a trace whose request carries the `x-trace-verify` header | Keep the header on the request, and confirm the trace in the listing run                   |
