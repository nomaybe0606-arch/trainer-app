# Luna: streaming, reasoning and prompt caching

## Execution

Only the existing read-only professional dialogue/analysis path streams. The same authenticated quote endpoint, dialogue, ownership checks, validation, execution IDs and test-credit wallet are used. Administrative actions and workout JSON remain non-streaming and cannot announce an unconfirmed save.

Timeweb receives `stream:true` and `stream_options:{include_usage:true}`. The official gateway OpenAPI explicitly documents the latter as necessary for a final usage chunk. No automatic retry, model fallback or unverified reasoning/cache parameter was added.

The provider body is read incrementally; the former `response.clone().text()` interception is bypassed for streams. UTF-8/CRLF SSE framing is independent of TCP chunks. Only the root JSON `answer`/`question` string is previewed, with incomplete escapes, secrets and per-call pseudonyms withheld. Reasoning and technical JSON are never displayed. The original complete output and stream events are retained separately; no JSON repair occurs.

The browser renders provisional text once per animation frame, labelled as forming. Final usage and diagnostics are checkpointed before final JSON/domain validation. Only accepted results enter dialogue history and debit user credits. Disconnecting a subscriber does not abort accounting/checkpointing. Recovery repeats authenticated GET status queries, never the paid POST. A missing final usage/finish leaves the reserve uncertain and blocks subsequent calls. The update guard is released when the stream is consumed or cancelled.

The response disables caching/transformation and buffering, flushes headers, and sends heartbeat events. The compact/full chat share this implementation. Browser disconnection and server termination are distinct: a terminated server cannot promise completion, and its durable pending/uncertain state remains guarded.

## Reasoning and cache

The official schema accepts `reasoning_effort` for compatible models, but neither the public model documentation nor `/v1/models` confirms levels for `openai/gpt-6-luna`. No setting is sent; current model defaults remain unchanged.

Stable system instructions, response schema and selected public knowledge/examples precede mutable methodology/client/dialogue/target/message data. Request IDs are retained in diagnostics, not inserted at the beginning of the model payload. Context is freshly assembled on every call; there is no CoachFlow cache of client answers/data, no artificial padding and no explicit cache TTL/control. Different selected public sections can legitimately change the prefix.

Automatic caching and cache-read/write usage are provider-controlled. A hit, TTL or route-specific discount is not guaranteed. The approved conservative estimate remains 17.5 RUB/M input and 68 RUB/M output: all input is priced once, reasoning is already included in output, cache is not added as extra tokens or assumed to yield a discount.

## Telemetry

- Provider `firstContentMs`: first content delta, which may contain a JSON delimiter.
- Provider `firstVisibleMs`: first publishable answer text, relative to provider HTTP generation start; excludes reservation/checkpoint latency.
- `generationMs`: provider HTTP generation duration.
- `outputTokensPerSecond`: total reported output tokens / full provider generation seconds, including reasoning tokens; not an estimate of visible-text tokens.
- Browser `firstVisibleTokenMs`: send-to-first text DOM commit, separately marked as browser-reported, not server-trusted. It includes preceding authorization, context and checkpoint work.
- Input/output/reasoning/cache-read/cache-write tokens, original finish reason, calculated cost, validation and test credits remain in durable receipts. Missing counters remain null.

## Verification on 2026-12-02

One separately owner-authorized synthetic paid control request proved actual Luna SSE delivery: 116 publishable text updates, `finish_reason=stop`, first content 1,998 ms, provider duration 3,597 ms. The unchanged saved answer passes the existing dialogue validator offline. This was a server-runtime control, not a physical iPhone or production-browser latency measurement.

That first control omitted `include_usage` and returned no usage. This was an implementation omission, corrected after consulting the official schema. Its 2 RUB reservation is retained as uncertain, test credits are zero, and actual cost/token counts are unknown pending reconciliation against the Timeweb log. No second paid request was made. The original receipt/output are unchanged. Its old `firstVisibleMs=14144` included reservation overhead; the final implementation corrects that clock and has a regression test. Do not compare that old metric to provider TTFT.

The session now holds 40 RUB across 20 calls; the prior 19 calls/38 RUB and the separate old Qwen ledger are unchanged. Until the new uncertain charge is verified, financial guards correctly block new calls. Do not bypass them to activate streaming.

Offline tests cover framing, incremental JSON strings, actual saved Luna content, privacy boundaries, final usage, missing usage, wrong model, missing DONE, authenticated transport recovery without POST replay, update-guard cleanup and prefix stability. Browser tests cover incremental full/mini chat, mobile keyboard-sized viewports, persisted history, one debit, subscriber loss/reload and themes. Physical iPhone/Safari testing and a real call with the corrected usage flag remain unverified; additional paid checks require separate authorization.

## Sources

- [Timeweb streaming support](https://timeweb.cloud/services/ai-gateway)
- [Official gateway OpenAPI](https://github.com/timeweb-cloud/sdk-go/blob/main/api/openapi.yaml), `ai-gateway-chat-completion-request`, `ai_gateway_chat_completion_request_stream_options`.
- [Token caching](https://timeweb.cloud/docs/ai-gateway/token-caching)
- [Model-specific capabilities](https://timeweb.cloud/docs/ai-gateway/models)
- [Gateway request logs and raw JSON export](https://timeweb.cloud/docs/ai-gateway/logs)

Public documentation is not proof of a successful cache hit or route-specific reasoning support. Do not report expected acceleration as measured improvement.
