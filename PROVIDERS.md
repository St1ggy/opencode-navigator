# Provider Quota Sources

Navigator follows the currently selected host model and active provider connection.
It never treats session token/cost totals as remaining provider quota. Subscription
windows, API rate limits, configured capacities, and monetary balances are different
measurements and are labelled separately.

The experimental Desktop entry shares quota normalization, refresh scheduling,
account binding and reset-attempt rules with TUI. Its renderer uses the selected
session's live server client/cache. Local Codex subprocess access is restricted to
typed Desktop-main IPC for a host-verified same-machine connection; remote or
unverified targets never borrow the Desktop's local account or binding. No tokens
or credential files are returned to the renderer. Remote provider reads use the
selected server's existing quota RPC. Missing capabilities and authentication
failures remain explicit rather than enabling an alternate credential reader.

The December 2026 review covers the built-in inventory. The runtime also includes providers from
the host catalog; an unrecognized provider gets an explicit unverified-source state
rather than fabricated quota values. Availability depends on the selected account,
permissions, region, transport, and supported host APIs.

## Audited Read Sources

Console/Go uses the selected host's public usage API in the V2 TUI and both Desktop adapters.
The packaged Rune test exercises signed-out behavior, synthetic Console and Go
HTTP responses, and rejection of a response for another directory. The Electron
2.2.6 renderer test substitutes a synthetic usage response after the signed-out
check, switches from Console to Go and then restores the signed-out response.
Electron 2.5.1 has signed-out accessibility coverage. These checks do not
access a live billing account.
Per-model budgets require an explicit spending value for the selected provider and model.
If it is missing, Navigator omits that budget and keeps any independently reported workspace budgets.
It takes priority for verified host coverage; an auth, permission, rate-limit or
network failure does not switch to a credential-based or external reader.

| Provider | Native source | Scope and prerequisites | Reference |
| --- | --- | --- | --- |
| Kimi Code | Plan summary and individual usage windows | Selected regional API key or OAuth connection. The CLI appends `/usages` to the platform base URL. Global `api.kimi.ai` follows that convention and has only synthetic coverage. No assumed weekly reset. | [Kimi CLI](https://github.com/MoonshotAI/kimi-cli/blob/9ab1286b8fe4e6bcd116949a27ce5e0ac3389c82/src/kimi_cli/ui/shell/usage.py), [regional catalog](https://github.com/anomalyco/models.dev/tree/9863d19429d7bd8f7d9fbcdb4fcb5578da501356/providers) |
| Z.ai / Zhipu GLM Coding Plan | Token plan percentages and reported reset dates | Personal Coding Plan keys only, on their respective regional hosts. Excludes team overrides and MCP call counters. | [Official usage plugin](https://github.com/zai-org/zai-coding-plugins/blob/0446d0bb0bc537d97d3ab3664c4b8b9c4a0e1254/plugins/glm-plan-usage/skills/usage-query-skill/scripts/query-usage.mjs) |
| Chutes | Current subscription usage and caps | Selected key's four-hour and capped monthly percentages; uncapped periods have no finite counter | [Subscription usage](https://github.com/chutesai/chutes-api/blob/main/api/user/router.py) |
| Venice AI | USD, DIEM and bundled credits for the selected key; configured RPM, TPM and RPD for the exact API model | Remaining counters and reset times come from native inference responses. The request period is unspecified. | [Key balances](https://docs.venice.ai/api-reference/endpoint/api_keys/rate_limits), [Rate limits](https://docs.venice.ai/api-reference/rate-limiting) |
| Mistral | Organization API limits observed for the selected model | Only explicit request or token counters with a period on authenticated `api.mistral.ai` responses. A capacity error alone supplies no counter. No extra inference calls. | [Rate limits](https://docs.mistral.ai/resources/known-limitations), [429 errors](https://docs.mistral.ai/resources/error-glossary) |
| Ollama Cloud | Included and purchased USD balances, included monthly allowance or legacy session and weekly percentages | Only the `ollama-cloud` integration; team balances are shared. Local Ollama keys are excluded. | [Balance](https://docs.ollama.com/api/balance) |
| Hugging Face | Shared Hub credits in USD | Requires billing read access. `X-HF-Bill-To` selects an organization; conflicting targets and resource group IDs are unsupported. No personal fallback after rejection. | [Billing](https://huggingface.co/docs/inference-providers/pricing), [Hub credits](https://github.com/huggingface/huggingface_hub/blob/main/src/huggingface_hub/hf_api.py) |
| OpenCode Console / Go | Public OpenCode 2.2 `usage.limits` client API | Workspace identity, applicable USD budgets and percent-based Go windows; no Navigator server required | [Published client](https://cdn.jsdelivr.net/npm/@opencode/client@2.2.5/dist/promise/generated/client.d.ts), [Usage schema](https://github.com/anomalyco/opencode/blob/v2.2.5/packages/schema/src/usage-limits.ts) |
| OpenAI / Codex ChatGPT | Codex app-server account/rate-limit RPC, native credit balance and manual reset credits | Verified account identity; ordinary `codex` quota and `credits.balance` are account-scoped even with null model metadata. Keep the provider's balance string precision and explicit unlimited state; missing balance is not zero. Balances are independent of `rateLimitResetCredits`. Separate model buckets need explicit association; native durations describe quota windows, not time until reset | [Codex protocol](https://github.com/openai/codex/tree/main/codex-rs/app-server-protocol) |
| OpenAI API | HTTP request/token/project-token rate-limit headers | Actual response for the selected model/account; HTTP transport | [Rate limits](https://developers.openai.com/api/docs/guides/rate-limits) |
| Anthropic API | Native response headers and organization rate-limits API | Per-model headers; configured limits need an eligible org/admin credential and explicit model association | [Rate limits API](https://platform.claude.com/docs/en/manage-claude/rate-limits-api) |
| Azure OpenAI | Native remaining request/token headers | Actual deployment response; does not expose a ChatGPT subscription | [Quotas and limits](https://learn.microsoft.com/en-us/azure/ai-foundry/openai/quotas-limits) |
| Groq | Native request/day and token/minute response headers | Actual response for the selected model/account | [Rate limits](https://console.groq.com/docs/rate-limits) |
| Fireworks | Model response throughput headers; account quotas API | Tokens per minute for total, uncached and cache-adjusted prompts and generated output; account lookup must be unambiguous, and GPU quotas are excluded from chat-model views | [Serverless headers](https://docs.fireworks.ai/serverless/overview), [Quotas API](https://docs.fireworks.ai/api-reference/list-quotas) |
| OpenRouter | Current-key USD spending budget and free-model daily requests | Normal inference key; free-model counters apply only to documented free variants | [Key API](https://openrouter.ai/docs/api/api-reference/api-keys/get-current-api-key) |
| OpenRouter management | Account purchased/used credits in USD | Management key required; never substitute key budget for account balance | [Credits API](https://openrouter.ai/docs/api/api-reference/credits/get-remaining-credits) |
| DeepSeek | Current-user currency balances | Existing inference API key; API supplies USD/CNY and separates granted/top-up balances | [Balance API](https://api-docs.deepseek.com/api/get-user-balance) |
| Moonshot / Kimi API | Available, voucher, and cash balance | Region-specific API key; international USD and China CNY are not interchangeable | [International balance](https://platform.moonshot.ai/docs/api/balance), [China balance](https://platform.moonshot.cn/docs/api/balance) |
| MiniMax Token Plan | Documented token-plan remains endpoint and provider-owned response types | Subscription key; explicit model rows/percentages only, without guessing ambiguous legacy count direction | [Token Plan FAQ](https://platform.minimax.io/docs/token-plan/faq), [Official quota SDK](https://github.com/MiniMax-AI/cli/tree/main/src/sdk/quota) |
| GitHub Copilot | Official SDK account quota RPC with explicit host token | Isolated SDK subprocess; token-scoped model lookup and quota read; automatic login disabled | [Official SDK](https://github.com/microsoft/copilot-sdk), [Authentication](https://github.com/microsoft/copilot-sdk/blob/v2.0.16/docs/auth/authenticate.md) |
| NanoGPT | USD/Nano balances and daily/weekly subscription input-token quotas | Existing inference key; only models in the same API host's subscription-only catalog; null/degraded counters remain unknown | [Balance](https://docs.nano-gpt.com/api-reference/endpoint/check-balance), [Usage](https://docs.nano-gpt.com/api-reference/endpoint/subscription-usage), [Models](https://docs.nano-gpt.com/api-reference/endpoint/models) |
| SiliconFlow / China | Current-user available, charged, and granted balances | Region-specific inference key; retain unknown currency when the response omits it | [User info](https://docs.siliconflow.com/en/api-reference/userinfo/get-user-info) |
| Novita | Available balance, cash balance, credit limit, pending charges, and outstanding invoices | Existing inference key; exact 1/10000 USD scaling | [Balance](https://novita.ai/docs/api-reference/basic-get-user-balance) |
| Poe | Current combined plan/add-on point balance | Existing API credential; points are not dollars or tokens | [Usage API](https://creator.poe.com/docs/resources/usage-api) |
| AIHubMix | Current-user USD balance | Manage Key required; quota units scale by 500000 per USD | [Current user](https://docs.aihubmix.com/en/api/CliEndpoints/get-self) |

## Capability Constraints And Other Providers

| Provider / product | Constraint or additional capability required | Public reference |
| --- | --- | --- |
| Claude Pro/Max / Claude Code | Session-local `rate_limits` statusline exists; it does not provide a portable OpenCode cross-process subscription read API | [Statusline](https://code.claude.com/docs/en/statusline) |
| Google Gemini API | Project/model rate limits; AI Studio and cloud quota permissions are separate from a plain inference key | [Gemini limits](https://ai.google.dev/gemini-api/docs/rate-limits) |
| Google Vertex AI | Project/region quota and cloud authentication; shared/dynamic quotas are not a personal subscription balance | [Vertex quotas](https://cloud.google.com/vertex-ai/generative-ai/docs/quotas) |
| Amazon Bedrock | IAM/region Service Quotas and CloudWatch require additional cloud capabilities and exact model/quota mapping | [Bedrock quotas](https://docs.aws.amazon.com/bedrock/latest/userguide/quotas.html) |
| Azure AI / Microsoft Foundry | Resource/deployment quotas and cloud management permissions; no portable credit balance from an inference key alone | [Foundry quotas](https://learn.microsoft.com/en-us/azure/ai-foundry/openai/quotas-limits) |
| Cerebras | Organization/project/model rate limits; parse only self-describing native counters actually present in the model response, never copy console tier examples | [Cerebras limits](https://inference-docs.cerebras.ai/support/rate-limits) |
| Together AI | Current serverless API exposes a retry interval on 429, not remaining counters; a portable remaining-credit API is not established by billing UI documentation | [Credits](https://docs.together.ai/docs/billing-credits), [Rate limits](https://docs.together.ai/docs/rate-limits) |
| xAI / Grok | API usage differs from consumer subscriptions; management billing needs separate team credentials | [Developer docs](https://docs.x.ai/) |
| Perplexity | API credits are separate from the consumer subscription and Computer credits; billing UI does not establish a remaining-credit read endpoint | [API billing](https://www.perplexity.ai/help-center/en/articles/10354847-api-payment-and-billing) |
| Qwen / Alibaba Cloud / DashScope | `bl usage token-plan --output json` reports Token Plan usage. The CLI profile has no verified association with the selected OpenCode connection. Coding Plan and ordinary API billing are separate. | [Model Studio CLI](https://docs.bailian.console.aliyun.com/zh/model-studio/cli/usage-quota) |
| Hugging Face Inference Providers | Hub request quotas are not automatically inference-model quotas or inference credits | [Hub limits](https://huggingface.co/docs/hub/rate-limits), [Inference pricing](https://huggingface.co/docs/inference-providers/pricing) |
| Cloudflare Workers AI | Account billing/analytics and model/resource limits; do not derive remaining free allowance from static daily examples | [Workers AI limits](https://developers.cloudflare.com/workers-ai/platform/limits/) |
| OpenCode Console / Go boundaries | Native workspace budgets and Go allowance are supported, not an inferred wallet balance; other providers need their own documented source | [Host usage source](https://github.com/anomalyco/opencode/blob/v2.2.5/packages/core/src/usage-limits.ts) |
| Cursor | Consumer account usage requires a supported external API; no browser cookies or local credential extraction | [Cursor docs](https://docs.cursor.com/) |
| Windsurf / Codeium | Consumer plan usage is separate from API response rate limits; no private account endpoints | [Windsurf docs](https://docs.windsurf.com/) |
| Amp | Product credits require a supported external account API; no credential-file or cookie integrations | [Amp manual](https://ampcode.com/manual) |
| OpenAI-compatible gateways | Protocol compatibility does not prove account identity, native quota units, or backend bucket/model mapping | [OpenCode providers](https://opencode.ai/docs/providers/) |
| Ollama / LM Studio / local models | Local inference generally has no provider subscription quota to read; cloud offerings are separate products | [Ollama API](https://docs.ollama.com/api), [LM Studio API](https://lmstudio.ai/docs/developer) |
| NVIDIA NIM / NGC | Cloud/trial and self-hosted limits differ; an inference endpoint does not identify an NGC credit balance | [NIM docs](https://docs.nvidia.com/nim/) |
| Cohere | Organization/API rate limits are distinct from subscription windows and account credit balances | [Cohere rate limits](https://docs.cohere.com/docs/rate-limits) |
| AI21 | Project/model rate limits; no independently verified subscription remaining-window API | [AI21 docs](https://docs.ai21.com/) |
| Replicate | Model execution billing is distinct from subscription quota; no inferred remaining credits from prediction cost | [Billing](https://replicate.com/docs/topics/billing) |
| Baseten / ModelScope / Nebius / Vultr / v0 | Additional billing permissions or an independently verified model/quota contract are required; protocol compatibility alone is insufficient | [OpenCode providers](https://opencode.ai/docs/providers/) |
| Requesty | Management key/key ID and budget semantics are required; dated usage reports are not remaining quota | [Key management API](https://docs.requesty.ai/features/key-management-api) |

## Authentication And Host Boundaries

- OpenCode 2 metadata matching uses public provider/credential APIs and the built-in
  ChatGPT OAuth `metadata.accountID`. Account IDs are compared with Codex's own
  reported identity; a provider name or model-name similarity is not proof.
- ChatGPT token-sharing OAuth is recognized, but its `metadata.clientID` is not an
  account ID. Without `accountID`, explicitly confirm the Codex account link once
  per connection. The displayed quotas belong to that Codex account, not a separately
  verified token-sharing allowance.
- A confirmation is saved once per connection, or per provider when the host has
  no connection API. Models do not need separate confirmations. Conflicting older
  model-specific records remain isolated until an explicit relink.
- Additional read-only sources use Navigator's OpenCode 2 server plugin and public
  integration/HTTP-response hooks. Secrets remain on the server and are never
  returned by quota RPCs, written to Navigator preferences, or included in logs.
- Native response observations do not issue extra model requests. No quota read
  triggers inference, a credit purchase, a reset, or an authorization flow.
- HTTP-only observations may be absent for WebSocket transports. Report that
  limitation instead of changing the host transport or reading private frames.
- Console/Go use the host client API directly; other native provider adapters use
  the OpenCode 2 server plugin. OpenCode 1.x keeps Codex support and capability
  guidance without accessing host internals.
- REST credentials are not reused against a native provider origin when the host
  explicitly configures a different gateway origin. Redirects are rejected.
- Contract fixtures cover endpoint selection, regions, units, pagination, account
  ambiguity/rotation, malformed bodies, cancellation, and partial-data handling.
  These are deterministic checks, not live billing-account probes.
- Documentation from reference implementations is used only to discover APIs;
  browser cookies, credential-file readers, private endpoints, and organization-
  specific stacks are excluded.
