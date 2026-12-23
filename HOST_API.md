# Public Host APIs And Remaining Gaps

## Code Mode activity and routing

- The shared operation inspector presents code from a public code input or text from a single exact plain-text output envelope. Concrete full-parameters/response/error JSON actions retain the complete value, including extra fields, attachments, multiple items, null, false and provider metadata. TUI and Electron preserve independent per-view scroll state in Code/Response/Error tabs. Their live elapsed time uses the existing controller clock rather than new requests or polling.

- A bounded lexical reader extracts literal source references such as `tools.namespace.method`, direct `tools.method()` syntax, and their bracket/optional-chain equivalents. It skips comments and strings and stops conservatively at ambiguous slash/template syntax, private identifiers or unsupported non-ASCII syntax outside strings/comments. Dynamic references and exhausted bounds remain partial/unknown. Labels explicitly say In code: references are not confirmed calls, per-method outcomes or nested-call counts. Each execute run keeps only its own public status/duration.

- Effective configuration documents use the native MCP shape, but a discovered source file may retain the supported legacy `mcp.<server>` form. Routing previews locate that exact source definition (including partial overriding definitions) without migrating it, copying credentials or modifying connection flags. Ambiguous mixed forms and duplicate keys are refused. Desktop routing and other configuration/preset/import previews use native settings sections/rows and code blocks; only layout and semantic metadata are Navigator-owned.

- OpenCode 2.x TUI and Desktop use the selected server's public message cache and tool events for `execute` runs. IDs, statuses, input, output/error and timestamps are projected independently of source-reference inspection, without treating an execute run as an MCP call. Reverted messages are excluded. Unknown timing stays unknown; clock ticks do not request snapshots.
- Configured MCP routing comes from ordered public configuration documents, not connection state. Actual per-agent tool availability and a stable nested-call/payload contract are not exposed by the audited client; both remain explicitly unavailable. Generic metadata is not interpreted as undocumented telemetry.
- The audited `experimental.config.update` only updates the shell. `experimental.mcp.add` takes an entire server definition without a source selector; it is not equivalent to changing one routing field. Navigator uses the selected server's existing config/file APIs to preview and confirm a precise JSONC `codemode` edit in the highest-precedence defining file. It does not copy server definitions, change permissions, or reconnect/cancel running work. Replace this focused file adapter when a public source-aware routing mutation becomes equivalent.
- Preview/apply rechecks server/session/location identity, configuration precedence and exact file contents. Non-file definitions, unavailable sources, malformed/duplicate JSONC and request/authentication failures are errors, not permission to select a different write path. A server-discovered file may be shared with other projects; no unsupported Global/Project scope is inferred from its basename.
- The audited 1.x SDK does not expose the matching routing/execute contract. Existing MCP connection controls stay available with a Code Mode capability notice; this does not claim that Code Mode cannot exist anywhere in that host line.

The compact Limits reset-time row uses the public Desktop Button and TUI sidebar
interaction controller for keyboard and mouse activation. Desktop 2.2.6 exports
neither a swap icon nor arbitrary Button style/ARIA props, so the native button
contains one small swap SVG, a clipped time label and a screen-reader action hint.
Replace only the SVG when a supported public swap icon becomes available; do not
replace the native button or reach into host DOM. Relative/absolute presentation
is local per quota-window identity and never invokes the quota adapter.

Quota gauge and clock glyphs are also absent from that public icon catalog;
small presentation-only SVGs cover those two symbols until the host exports them.
The provider display name comes from the selected server's public reactive
`data.location.provider.list(location)` cache, with the selected provider ID as
the loading fallback, and does not issue a quota request.

Navigator supports stable OpenCode **1.x from 1.19.5** and **2.x from 2.2.6**.
The host engine, SDK peers and development SDK requirements use compatible
ranges. The lockfile resolves **1.19.6** and **2.6.7** for reproducible checks.
The required CI checks cover both endpoints in each line. Published SDK
declarations and real-host checks define the boundary; internal host components
are not plugin APIs.

## Approved Desktop Integration Contract

Electron Desktop support uses the independent `./gui-experimental` entry available
from Navigator 0.27.0, not the TUI entrypoint. Earlier packages do not include this GUI.
The two TUI host lines remain behind explicit adapters. Base loader requirements
are reported in the package metadata; optional behavior is checked at the API
boundary rather than by version.

OpenCode 2.6.0's Rune Desktop does not load the Electron CJS entry. The repository
tests a separate `plugin.toml` fixture against the official Rune package and the
existing Navigator server RPC. The fixture verifies the native loader contract;
it does not provide the Navigator sidebar or imply Rune feature parity.
The separate Rune release archive (`bun scripts/build-rune.ts`) uses a native
session panel and Settings page. It provides individual MCP connection actions,
read-only Todo and its legacy archive, direct Subagent discovery, Skill review
and activation, read-only Code Mode activity, Search Everything, and a subset
of Quick Actions. It is built outside the main npm package and attached to the
same GitHub Release. The `--fixture native` smoke extracts the archive as a
local plugin directory. The regular package retains the Electron GUI export.

- Rune loads the GUI from the local sidecar. Catalog reads and MCP mutations
  target the server that owns the routed session, even when two servers expose
  identical directory and MCP names. Only the `server-write` capability is
  requested. MCP connection state is read back from OpenCode.
- Todo uses the public message cursor and staged revert boundary. Only completed
  `todowrite` results affect the list. The legacy archive calls the existing
  read-only RPC on the session's server. Rune does not yet include the
  configuration preview for enabling Todo.
- Direct Subagent discovery follows the public `parentID` cursor. Known-session
  projections provide titles and activity when available; the native active
  session endpoint also covers children the window has not opened. A
  grandchild belongs to its own parent.
- Skill activation requires confirmation on every use. The selected server's
  unique Skill ID and source are re-read after confirmation, and a session or
  connection change cancels the action. A refresh can retain the host's cached
  rows while their activation controls wait for the catalog to become ready.
- Limits reads the active composer's model through the existing
  `opencode-navigator.quotas/read` RPC on the session's server and directory.
  Refresh is explicit; the visible reset countdown only updates presentation.
  An observed model, session, server, or relevant credential change invalidates the
  existing result. A missing RPC and a failed request have distinct states.
  The published Composer API does not expose a model-change signal or account
  identity. This path does not use a local Codex account for a remote session.
- Search Everything uses the same fuzzy ranking as TUI and Electron. The
  shared query spans Skills, Subagents, MCP, and Actions. Skill review and
  MCP connection changes keep the search open. The action list reuses the
  Navigator allowlist; the Rune adapter can open a draft on the selected server
  and navigate the public timeline's reported turns. Other actions show an
  unavailable reason in search. Independent scroll restoration is still
  unavailable: in the packaged 2.6.6 host, switching back after scrolling two
  populated tabs lost the previous offset. The `ui.virtualList` probe opened a
  filtered long list at its last rows even with a first-row target. Keep the
  existing native list until the replacement preserves first-open navigation
  as well as tab restoration.
- Code Mode reads public `execute` tool states from the same message pages and
  staged-revert boundary as Todo. Details show the code, full execute parameters,
  response, and error where exposed. Static source references are labeled
  `In code`; they are not nested MCP execution records. Rune currently places
  activity in its own section. Changing routing still requires the existing
  configuration preview and write path on the supported TUI or Electron hosts.
- The Rune build does not yet share the Electron/TUI private preferences file
  and lock. Its native Store does not expose that file, and server RPC handlers
  cannot identify a trusted local GUI caller. Private scoped settings, grouped
  MCP controls, Skill bookmarks, and Code Mode placement depend on that boundary.
- Rune's local workspace file service does not provide equivalent selected-server
  and global configuration sources or the write preconditions used by Navigator's
  guarded JSONC previews. Todo enablement and Code Mode routing retain the
  existing preview flows on the supported TUI and Electron hosts.
- The selected-server quota RPC does not expose Codex Banked Resets discovery
  or redemption. Automatic refresh, local account binding, and Banked Resets
  are unavailable in Rune until the shared account and preference contracts
  can be preserved.
- Execute payloads use native scroll containers with selectable text and full
  payload access. Rune 2.6.6 retained a response offset across a tab visit in
  which the other view was not scrolled, but resetting occurred after scrolling
  both views. `Layout.ScrollGet` and `ScrollSet` store numeric values without
  setting a native container's offset.
- Float uses the `window.overlay` viewport dimensions and the host's semantic
  palette. Rune 2.6.0 and 2.6.3 lack those dimensions, so they use the native
  panel and narrow drawer. Rune 2.6.6 exposes the dimensions and stacks overlays
  below modals. The adapter checks the viewport rather than the host version.

| Capability | Published Electron Desktop contract | Navigator integration constraint |
| --- | --- | --- |
| GUI loading | `./gui-experimental`, `@opencode/plugin/gui`, one CJS bundle through `gui/vite` | Load from global server configuration; a CLI-only plugin entry does not enable Desktop. Preserve the server plugin's historical identity. |
| Data and requests | Reactive session `server.data` and live `server.client` | Resolve the selected session's server on every operation; the plugin-level client is the desktop sidecar, not an arbitrary remote session. |
| Session identity | Host session keys include server identity; location can be unavailable during reconnect | Partition domain state and reject stale actions by server/session/location; never put credentials in cache keys. |
| Layout | Native side panels, host-controlled bottom placement, narrow drawers, panel-specific width | Use native containers first. The optional floating view is an in-app presentation of the same state, not a detached OS window. |
| Commands and composer | Native command registry and reactive routed composer/model | Map verified commands explicitly; never emulate GUI actions by fabricating terminal command events. |
| Dialogs and settings | Native nested dialogs, SettingsPage and settings/menu components | Share validation and action state, not terminal dialog renderers or focus loops. |
| Local operations | Desktop main, validated IPC, Node/Electron only in main | Renderer models have no filesystem, subprocess or token access. Preserve the existing private store and lock rather than copying preferences to GUI storage. |
| Remote operations | The selected server's public client and existing plugin RPC | Do not read local project files or use local provider credentials for a remote target. Missing server capabilities remain explicit. |
| Native windows | Public main context can inspect existing windows; no panel detach operation | Detached OS windows are outside this delivery. Do not mutate host DOM or use private app internals to simulate support. |

The GUI API is experimental. Browser Web is not a verified target in this cycle.
The renderer and headless models must remain independent of Electron so a later
Web adapter does not require a second implementation of product rules.

Verification uses the same npm-style tarball in official checksum-verified Linux
ARM64 Desktop packages under Xvfb. The earlier fixture retains the complete CDP
interaction, geometry, and capture checks. The later Electron package runs native
keyboard and AT-SPI checks. The packaged Rune smoke uses the host's local
inspect socket on an isolated virtual display without capturing screenshots.
It registers a second disposable OpenCode server over authenticated loopback
and checks same-directory routing. Rune 2.6.0, 2.6.3, 2.6.6, and 2.6.7 exercise
manual Limits, the presentation countdown, retry, model changes, and all three
Timeline jump actions in the packaged host. Rune 2.6.6 and 2.6.7 also exercise Float
drag, resize, keyboard, bounds, theme changes, Home, modal yield, automatic
narrow redocking, and the same Limits snapshot across Float/Dock. The lifecycle
fixture checks that unchanged files retain trust after restarting Desktop and
that changed files stay inactive if trust is deferred. It reopens Navigator after reload from
Extensions → Plugins. A separate `--plugin-hot` run edits a disposable
command-line plugin directory and observes the change in the open Settings page.
The virtual-display smoke resizes the focused host window to 660 points to
exercise the mobile panel and checks that search opened
in a second main window stays out of the first window. Neither driver modifies
the host package. Native macOS/Windows are not claimed as real-host coverage.
The unminified TUI remains limited to 360,000 bytes; the single-file Electron
GUI has its own 675,000-byte budget.

Native Settings temporarily has no mounted session and may have no active tab.
Navigator retains only a previously observed public session reference still
confirmed by the public tab list, server and location; Home, closing that tab or
changing its target clears it. Settings/profile operations use that reference's
live client/cache rather than substituting the sidecar.

Private favorites, trust, presets, account bindings and reset attempts remain in
the established filesystem preferences store/lock via typed main IPC. Native GUI
storage holds presentation only. Explicit Reload flushes writes, refreshes private
preferences and selected-server configured defaults, and clears temporary layout
overrides. Project profiles use the selected server RPC with exact file previews
and stale-file checks; workspace-placed filesystems are rejected until the public
server contract provides a verified placement-aware atomic write operation.

GUI permission actions open native Settings. No supported Desktop startup/Home
interception or LSP status contract was found; those terminal capabilities are not
simulated. Revisit the gaps when equivalent public APIs become available. Changelog
browsing is independent of the one-time version claim used by startup notes.

On narrow Desktop windows, Navigator uses **More → Navigator**, the host's
native drawer. The floating view redocks when the viewport becomes narrow.
Desktop 2.2.6 keeps drawer opening in its own mobile navigation; Navigator does
not click or move host elements to force it open. Revisit automatic drawer
opening when the public layout API exposes that operation.

GUI forms use `ctx.ui.Switch`, `TextInput`, `Select`, `Button` and the native
Settings rows rather than importing or bundling `@opencode/ui`. Desktop 2.2.6's
public UI facade has no multiline input, progress bar, disclosure row, or bookmark
icon. Those focused semantic controls remain plugin-owned, using the host theme's
surface, text, focus and elevation tokens. Remove these fallbacks when equivalent
public controls preserve their multiline, expanded/selected and progress semantics.

Reset-credit cards are semantic list-item layouts with host-themed borders; the
public facade has no generic card component. Their actions, detail disclosure and
icons use public `Ui.Button` and `Ui.Icon`. Expiry progress keeps the existing
provider-timestamp model and accessible progress semantics rather than implying
that a missing date means unlimited credit lifetime.

Desktop model and reasoning-effort selection belongs to the native chat controls.
Navigator does not duplicate these selectors in its sidebar. Limits continue to
follow the host's reactive selected model; the TUI retains its model/variant controls.

The public UI facade also has no sortable list or tab component. Accessible
ordering and selection retain focused wrappers, with native controls wherever
their public props preserve the required semantics. `Ui.MenuItem` is not a generic
list row: the host requires it to render inside a menu. Section disclosure keeps
`aria-expanded` on its semantic button and uses a native icon with fixed geometry.
Revisit these wrappers when the host exposes equivalent accessible components.

Desktop's Extensions page does have native pill tabs: the packaged 2.2.6 renderer
uses its internal Tabs root, List, Trigger and Content components. They are not
exported by the plugin UI facade. Navigator therefore composes its category
navigation from public small neutral/ghost-muted Buttons, matching its Todo filters,
without importing the private Tabs module or copying the host DOM. Settings panels
mount on first visit and remain hidden rather than unmounting on category changes,
preserving drafts. Settings search passes the public `SettingsPage.render.target`
through to reveal the Behavior category for the registered entries. Replace this
wrapper when public tabs support selection, keyboard navigation and retained panels.

The native Todo popover has no public content slot. Composer pill contributions
are adjacent pills, not extensions of native Todo, so Navigator cannot add search
or tabs there through Desktop 2.2.6's public API. Its read-only Todo rows follow
the native `todo-pill.tsx`/`todo-pill.css` geometry, status colors and completed or
cancelled strikethrough. `TodoGlyph` is private; remove the focused SVG fallback
when an equivalent public Todo/status component is available.

Native package installation provides no byte totals or intermediate transfer
events. Main IPC publishes the actual active stage to Desktop windows; the owned
snapshot installer optionally streams bounded stage records to TUI. Neither path
fabricates transfer percentages or bypasses confirmation and source guards.

The isolated Desktop 2.2.6 host also has a native dialog-context defect: opening
its command palette after a plugin dialog in a session can fail with
`Command context must be used within a context provider`. The same minimal
fixture reproduces this with Navigator disabled; Home does not reproduce it.
Navigator does not patch host contexts. Interaction smokes keep this native-only
probe separate and exercise subsequent plugin commands through the public
`commands.run` API. Recheck this limitation on the next audited Desktop target.

Sources: [GUI plugins](https://opencode.ai/docs/build/plugins/gui),
[TUI plugins](https://opencode.ai/docs/build/plugins/cli),
[RPC](https://opencode.ai/docs/build/plugins/rpc), and the published
`@opencode/plugin@2.2.6` declaration archive, audited on 2026-11-10.

## Host-Owned Services

### Dependency audit limits

The production-only dependency audit reported no advisories. The full audit
still reports advisories in the development graph after compatible updates to
Cross-spawn, Tar and WS. The 1.x SDK pins older Cross-spawn, Effect and Zod
versions; its Effect graph constrains TOML. Both 2.x SDKs pin Glob and Minimatch,
and their packaging tools constrain Tar to the 7.x line. Navigator follows the
published dependency ranges. Review the remaining advisories again before
publication and take compatible upstream fixes when available.

### Selected-server quota services

Desktop Codex reads and reset submissions run behind typed main-process IPC,
only for the host-verified `sameMachine` sidecar. Main rechecks the session
directory, live client, active connection and private account binding; it never
returns credentials or provider headers to the renderer. Remote sessions use
their selected server's quota RPC and never borrow the Desktop's local account.
Public session and quota-event locations expose only a directory, not a workspace
ID. Workspace requests retain explicit location guards, and quota observations
without sufficient workspace identity do not trigger an automatic read.

The ordinary Codex bucket is account-scoped even when `normalModelSlug` is null.
Missing reset-credit details do not erase the provider's available count. Reset
submission requires a separate confirmation and an authoritative persisted
attempt; uncertain retries retain its idempotency key. No credit is spent during
review, refresh or account linking.

| Capability | OpenCode 1.x (from 1.19.5) | OpenCode 2.x (from 2.2.6) |
| --- | --- | --- |
| Todo | Supported host Todo source/events | Public message cache, completed `todowrite` and revert boundary |
| Skills | Host discovery and prompt insertion | Native Skill cache and `experimental.session.skill` with exact ID |
| MCP | Host status and connection API | Native cache, sync/invalidate and `experimental.mcp.connect/disconnect` |
| Subagents | Supported child/status API and events | Native session cache/status, execution start time and typed execution events |
| Commands | Public keymap | Public owned layers, targets, priorities, modes, discovery and dispatch |
| Dialogs/toasts | Public dialog components and mounting | Public show/prompt/confirm/set/clear and toast |
| Model/variant | Saved session model and host pickers | Reactive prompt model, variant API and host pickers |
| Provider usage | Codex's documented external protocol | Public Console/Go usage first; documented external sources outside coverage |
| Package updates | Public plugin manager | Public plugin manager |

OpenCode 2.6.0 exposes MCP Skills by exact catalog ID, but the public `skill://`
path is derived from that ID and can be identical across different servers.
Navigator requires confirmation for each use of a Skill with that virtual source
or no source path. Keep this rule until the host exposes a verified originating
server and resource identity for persisted trust.

## Focused Navigator Implementations

Each row records a missing capability, rather than a request failure that would
justify bypassing a native API.

| Implementation | Missing equivalent / preserved semantics | Removal condition |
| --- | --- | --- |
| Shared private preferences and atomic lock | A common 1.x/2.x store with existing data, Global/Worktree overrides, portable-default precedence and user-wide pins/groups/trust. The 2.x host store is per-channel/plugin, not this cross-host contract. No mirrored store is created. | A public shared store and supported migration preserving scopes and concurrency. |
| Nested dialog frames | The host has one active dialog, not the preceding frame's query, selection, scroll and unsaved draft. OpenCode 1 prompts and standalone confirmations delegate to native APIs. The 2.x promise prompt replaces its owner and loses Navigator's return callback, reproduced in the real toolbar-text smoke; Navigator-owned nested one-line prompts use a focused Shared editor. | Native nested frames and prompt ownership/dismissal semantics with equivalent restore and stale-target behavior. |
| About service port and manual release history | Navigator-specific metadata/update state must be shared between footer, shortcuts and deferred Settings. The shipped changelog is read separately from the first-launch claim; no second updater or preference mirror is created. Nested update confirmations stay in the existing frame stack. | Public host facilities preserving Navigator release identity, changelog browsing and nested return state. |
| Bug-report transport and external browser launch | Neither supported public TUI contract provides GitHub issue creation or an external browser opener. Direct sending uses the user's authenticated `gh` without reading credential files; a `type: Bug` repository form handles browser reports. Bounded argv-based OS launch has a visible link/clipboard fallback on remote or headless hosts. | Equivalent public host issue/browser APIs preserving authentication ownership, editable draft, real issue type and confirmation semantics. |
| Literal Ctrl+, hook on 2.x | Public plugin bindings are strings; the comma expander splits literal commas into alternatives. The named parser does not normalize `comma` to the actual comma event. Dispatch still uses the native command API. | A documented literal-comma binding passing the real Settings smoke. |
| Subagent child discovery | Published TUI Data caches sessions but has no complete children-sync operation. Initial/manual/reconnect discovery uses the public paginated API and syncs unknown IDs into the host cache. | A complete children-sync/query on the supplied public Data interface. |
| Subagent observation history and retry details | Native status, `SessionInfo.time.busy` and cached retry data are used first. Valid current-execution start times give exact active durations without a pre-observation marker; missing/invalid timing keeps the observed fallback. Recent runs, errors and unloaded-child retry details remain observation history. The prior execution's `idle`/`outcome` never completes a currently running execution. | Equivalent public observed-run/retry history without loading every transcript. |
| Read-only Todo projection | Native completed tool calls and revert are public; the host's `sessionTodos` helper is not exported. No direct CRUD/priority API exists. | A public equivalent projection; editing also requires an explicitly selected interaction and supported API. |
| Native Todo enablement | `config.get` exposes ordered sources, but `experimental.config.update` supports only shell. The setup feature previews and confirms a JSONC leaf edit in an existing discovered source through public server file APIs. File reads are location-confined, so selected-file IO is routed to its server-side parent; the original session/location remains the stale-target guard. Reads immediately before writes reject changed previews, and readback verifies the file and effective flag. The public write API has no CAS, so this is not an atomic transaction against concurrent external writers; uncertain outcomes require Refresh before retry. No model, shell or Todo event is used. | A public Todo config patch API preserving source precedence, unrelated JSONC content and conditional-write semantics. |
| Console/Go request lifecycle and projection | `client.experimental.usage.limits` is public, but the internal usage cache and budget selectors are not in published Plugin Context. Workspace IDs are not provider account IDs. | Equivalent public cache and selector on the plugin interface. |
| External quotas / reset credits | Console/Go is not a universal provider API and has no Codex reset-credit consume operation. Sources stay documented, account-bound and portable. Native auth/request errors never enable a bypass reader. | Host APIs matching provider/account/units/resets and idempotent consume semantics. |
| Pinned-file snapshot installer | Native package updates do not implement the recognized versioned wrapper/staging layout. Preserve installation source and scope. | A public atomic file-snapshot update API with equivalent verification. |
| Exact npm revision updates | Native `plugin.check`/`plugin.update` skip exact revisions. After a successful native check, query the public npm latest record; confirmed updates replace only the owning JSONC string, retaining options and scope. TUI uses its global `cli.json` first; server-owned entries use public server file APIs. Reject ambiguous owners, changed files, clients and locations. Server writes have no CAS: preflight checks and readback are safeguards, not an atomic transaction. A changed pin is prepared configuration, not evidence that the new runtime is loaded. | A native exact-revision update API preserving source, options, scope and stale-target protection. |
| Corner masks and product UI | Multiline shape, three-cell controls, filters, groups, presets and pins are product features. Paint hooks only draw; scroll restoration runs outside paint. | Equivalent public primitives preserving geometry, behavior and fallback mode. |

## Unavailable Features

- OpenCode 2.2 publishes no LSP source, restart operation or diagnostic counters
  to TUI plugins. The 1.x status source remains available.
- The 2.x title is host-owned; no public fixed-title/date visibility slot exists.
- The 1.19.5 TUI API lacks a prompt-model accessor before submission.
- GUI, image-generation and instructions-entry APIs do not reactivate retired
  Todo guidance or unrelated features.

## Verification And Runtime

MCP catalog access, connection changes, Todo projection, effective Todo
configuration and configuration editing are separate capabilities. Their adapters
test the relevant public methods on the active target. A readable catalog stays
available without connection mutations; an unavailable Todo cache does not look
like an empty list. A server that exposes read-only Todo configuration keeps
working but does not offer Enable Todo. Changes in route, connection, feature
enablement or permissions are not inferred from the version string.

Both current hosts have isolated real-host checks. Historical installer fixtures
exercise migration only; they do not extend the supported host matrix.
The published 2.2.6 TUI declarations are identical to 2.2.5. OpenTUI 0.8 retains
the drawing-only paint-hook contract; renderer tests,
nested dialogs and frame-level typing probes run against the updated runtime.
Development uses Bun 1.5.0 and OpenTUI 0.9.18, leaving Solid/OpenTUI external so the
host owns its runtime. The OpenCode 2.6.7 theme package still requires OpenTUI
0.9.18, and its client requires Effect 4.1.0. The 1.x host ships older runtime
modules; its actual smoke must pass rather than injecting the development
modules into it.

OpenTUI 0.8 supports Node >=26.4.0 or Bun >=1.3.14. The updater verifies a staged
target with an available compatible runtime before switching a recognized local
wrapper. A lazy root import succeeding under an older Node does not prove full
renderer/FFI support. CI and package verification use Node 26.15.1.

### Deliberate Compatibility Pins

- `web-tree-sitter` stays at **0.25.10**, the exact peer required by OpenTUI
  0.9. Upgrade it when the supported host runtime publishes a compatible peer
  contract; the independent 0.27 line is not a compatible substitution.
- `typescript` is **6.0.3**, selected to match the complete published
  `@st1ggy/linter-config` **10.0.0** preset. SonarJS and typescript-eslint JS
  plugins remain enabled without the former TS7 projection or override.
  [Lint coverage](LINT_COVERAGE.md) records the current setup and historical exclusions.
- Oxlint **1.90.0**, Oxfmt **0.75.0** and oxlint-tsgolint **7.0.2005** match the
  preset's exact peer versions. Advance them when the preset supports newer engines.
- OpenTUI's transitive `bun-ffi-structs` **0.3.1** declares the outdated compiler
  peer `typescript: ^5`. A root-only Bun metadata patch expands it to `^5 || ^6`;
  no runtime bytes or declarations change. Strict declaration compilation with
  library checks enabled, packing regressions and the resolved compiler graph
  verify the selected TS6 use. Remove the patch when upstream accepts TS6.
  Bun patches apply only in this repository, not transitively in consumer projects
  or the separately generated snapshot runtime manifest. Those installations may
  still report the upstream peer warning; this is not an upstream fix.
- Bun is pinned at **1.5.0**. Direct dependencies
  otherwise use their latest compatible stable releases; transitive updates stay
  within upstream ranges. Runtime peers remain host-owned and are not bundled.
- The Electron build uses an exact development-only alias of `@opencode/plugin`
  **2.5.1** for the public UI declarations and Vite preset. Production Electron
  imports continue to resolve to the host's `@opencode/plugin/gui`. The V2 TUI and
  server development SDK resolve to **2.6.7**. Remove the Electron alias when
  the legacy Desktop entry is no longer supported.
- The optional Copilot quota reader uses `@microsoft/copilot-sdk` **2.0.16**
  through an explicitly spawned stdio runtime. It keeps temporary runtime data
  in an isolated directory and disables automatic login. The model catalog
  and quota requests continue to carry the selected host connection's token.
