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

- The session title and actions stay above the scrolling sections. Rune uses
  the shared default order and expansion; section disclosure is window-local
  and follows the panel into Float. The native Collapsible's trigger covers
  only its label and icons, so Navigator uses a focusable pressable host row
  for the whole heading beside the separate section actions.
- Subagents, Skills, Quick Actions, and MCP have native sidebar filters.
  Their queries belong to the routed session and server. Filtering a section
  does not restrict Search Everything, and Skill descriptions remain
  searchable without taking up space in the row.
- Rune loads the GUI from the local sidecar. Catalog reads and MCP mutations
  target the server that owns the routed session, even when two servers expose
  identical directory and MCP names. MCP connection mutations use `server-write`
  and read the connection state back from OpenCode.
- Skill and MCP responses that include a location must match the requested
  directory. This check also applies to Skill trust, activation, MCP switches
  and group or preset readback. Rune keeps the last verified Skill rows during
  a transient refresh failure on the same route, with activation disabled.
  A foreign catalog clears the rows. A matching `skill.updated` event refreshes
  the catalog and invalidates outstanding Skill confirmations.
- Todo uses the public message cursor and staged revert boundary. Only completed
  `todowrite` results affect the list. The legacy archive calls the existing
  read-only RPC on the session's server. Background message refreshes retain
  the last complete Todo view for the same route and revert boundary; task
  history reads validate the session ID and staged boundary before reading
  messages. A changed boundary invalidates retained tasks even when the
  window missed the revert event. Malformed boundaries fail closed. Task
  status uses fixed-size host icons. Text search and status tabs compose and
  reset when the routed session changes. Rune previews the Todo source and
  copies the setting after confirmation; users still edit the file manually.
- Direct Subagent discovery follows the public `parentID` cursor. The selected
  server's active-session snapshot covers children the window has never opened.
  Active, Recent, and Errors use the same observed run history as Electron.
  Execution and retry events update rows immediately; periodic reads and manual
  refresh retain the last complete catalog. Public start and finish timestamps
  are used when available. If a running session has no known start, the
  displayed duration is time observed so far. A failed or missing activity
  read cannot finish a run. History is scoped by server, directory, and parent;
  grandchildren remain under their own parent. Search Everything still uses
  the full direct-child catalog independently of the selected sidebar tab.
- Skill activation requires confirmation on every use. The selected server's
  unique Skill ID and source are re-read after confirmation, and a session or
  connection change cancels the action. A refresh can retain the host's cached
  rows while their activation controls wait for the catalog to become ready.
  Skill lists use single-line names; the review shows the full description
  and source.
- Limits reads the active composer's model through the existing
  `opencode-navigator.quotas/read` RPC on the session's server and directory.
  Opening the panel or selecting a different model schedules one cached read
  for the selected target once the active host catalog confirms the provider
  and model pair. Refresh forces a new read; the visible reset countdown only
  updates presentation.
  An observed model, session, server, or relevant credential change invalidates the
  existing result. A missing RPC and a failed request have distinct states.
  The published Composer API does not expose a model-change signal or account
  identity. This path does not use a local Codex account for a remote session.
- Search Everything uses the same fuzzy ranking as TUI and Electron. The
  shared query spans Skills, Subagents, MCP, and Actions. Skill review and
  MCP connection changes keep the search open. Native tabs show query-aware
  counts when a catalog is known. Up and Down in the query select a result;
  Enter runs its primary action when available. The query, tab, and per-tab
  selection survive reopening the dialog in the same routed session.
  The action list reuses the
  Navigator allowlist. It can open a draft on the selected server, navigate
  the public timeline's reported turns, and open the host's General settings
  for permissions. Rune's native command bridge also permits session search,
  the fork picker, previous/next message and Compact on 2.6.7. Navigator
  checks the active route before dispatch and requires a user message and a
  writable server for fork and Compact; Compact also requires a root session.
  The packaged Rune test dispatches Compact from Search Everything and checks
  for exactly one POST to the selected remote session. The fixture returns
  HTTP 409 before inference, so it does not verify a generated summary.
  Older hosts that reject built-in commands report that
  the action is unavailable. The same bridge does not permit the native
  session export command; the public Save As API requires the separate
  `workspace-write` capability. Rune offers a separate text-only export
  using `App.WriteDataFileAsync` with `temp: true`. Export and clipboard
  actions require confirmation and read the selected server's message pages
  with staged revert filtering. They stop on route or message changes,
  incomplete history, repeated cursors, or the 50-page / 1,000,000-character
  safety limits. The temporary file is local even for remote sessions.
- Search Everything and Execute details keep one keyed native container per
  scrolled view within the open dialog. Removing the container loses its offset
  after scrolling another tab on Rune 2.6.7. Inactive containers collapse to
  zero size and contain only an empty frame sized from the last native
  `onScroll` range. Only the active view renders text and controls. Clear
  those ranges when the dialog closes or its target changes. Revisit this
  workaround when native containers accept an explicit scroll offset.
- Code Mode reads public `execute` tool states from the same message pages and
  staged-revert boundary as Todo. Details show the code, full execute parameters,
  response, and error where exposed. Static source references are labeled
  `In code`; they are not nested MCP execution records. Active includes running
  and streaming runs; Recent includes completed and failed runs. Each count
  covers the loaded history, with five rows initially visible. Show more
  expands the current list; Load older activity reads another message page.
  Changing routing still requires the existing
  configuration preview and write path on the supported TUI or Electron hosts.
- Rune uses a bundled local Node helper for the shared Electron/TUI preference
  document and lock. The helper is staged only in the plugin's data directory
  and runs without a shell through the host's `process` capability. It reads
  and updates specific Navigator preferences rather than exposing the full
  document to the GUI or the server. Missing Node or denied process access
  leaves the rest of the panel usable and reports the failure in the settings
  action that needs the helper.
- Existing layout and MCP presets and their links use that shared document.
  Layout application updates the live workspace layout; MCP application
  re-reads the exact selected server before and after the operation. Rune can
  persist MCP preset states in Global or local Worktree scope. On local
  activation it restores remembered connection states, with Worktree settings
  taking precedence over Global settings. Both Electron `ServerRef.id` and Rune
  `ServerInfo.key` identify contributed servers as `plugin:id`. For simple
  identifiers Navigator uses Electron's exact JSON pair of server key and
  directory. An address key must be an HTTP(S) origin with an ASCII hostname,
  IPv4 address or bracketed canonical IPv6 literal and optional port.
  `Servers.Endpoint` must return the exact
  key and URL and `sameMachine: false`. Never derive an identity by removing
  credentials, query strings, paths or fragments. Unverified addresses, bare
  host:port pairs, zone identifiers and alternate IPv6 spellings stay temporary.
  The packaged Rune fixture supports `NAVIGATOR_RUNE_IPV6=1` and
  `NAVIGATOR_RUNE_TLS=1` together. With TLS it checks rejection of an untrusted
  issuer before adding a trusted loopback origin in the isolated profile.
  The adapter rechecks the
  active remote scope before launching a helper write.
  Saving or restoring remote MCP connections requires explicit
  Worktree opt-in. Only that Worktree's states can be restored; Global states
  never initiate remote connections. The helper checks the Worktree revision
  under the shared lock. Project profile creation and explicit replacement
  use the existing `opencode-navigator.profiles` preview/save RPC on the
  selected server, with a separate save after the exact
  `.opencode/navigator.json` preview.
- Rune Settings can copy the selected scope's effective layout, desired MCP
  states, toolbar overflow and Code Mode placement. Import parses the portable format, lists
  skipped fields, and saves only the confirmed settings under the shared lock.
  Personal catalog data stays out of portable output. Search Everything uses the
  shared Skill and MCP group names, existing bookmarks, and scoped Quick
  Action order. Bookmark actions keep the current search open.
- Rune Settings manages private MCP group assignments by exact server name
  and Skill assignments by exact source path through the same local helper.
  Configured MCP groups are defaults; clearing a private assignment reveals
  the configured group where one exists. A sidebar group switch uses the
  full bucket and the selected server's live readback, even while the sidebar
  filter hides some members. Retry keeps the original direction and targets
  only members whose requested state was not confirmed. Local group changes
  follow the same Worktree persistence policy as individual connections.
  Sections settings save visibility, initial expansion, ordering and row limits
  together for Global or an available Worktree. A limit of zero shows all rows.
  With no explicit limit, Code Mode initially shows five runs per tab.
  Todo and Subagents limit rows after filtering and keep full progress and
  tab counts. Subagent history still retains ten recent entries.
  MCP, Skills, and Quick Actions apply scoped item limits after sidebar
  filtering and sorting. Search Everything still reads the complete catalogs;
  group switches also include members hidden by an item limit.
- Rune Settings uses seven native tabs. The tab IDs are namespaced so the
  MCP category and the Inside MCP placement in a modal have distinct keys.
  A public frame around the tabs handles Left, Right, Home and End only
  inside that navigation area. Layout can save the selected scope's effective
  layout or reload shared preferences and clear temporary overrides. Separate
  confirmed resets clear layout, shared behavior or remembered MCP states
  under the scope revision guard. Resetting Skill confirmations checks the
  exact user-wide list under the same lock.
  Skills can skip activation review only for a trusted absolute source path
  on the app-owned local server with a same-machine endpoint. Navigator checks
  trust again after refreshing the Skill source and before activation.
  About reads the bundled changelog without updating startup history.
- The first visible Rune panel claims onboarding and the running version
  under the shared preference lock. About can reopen the seven-page guide
  and draft a public Bug report. Direct submission requires an explicit
  review and a second GitHub CLI readiness check. The browser path works
  without CLI authentication. Reports contain only the editable fields.
  Rune 2.6.7 rejects external URLs over 2048 bytes and encoded control
  characters, including line breaks. Navigator opens the shorter form URL
  and copies omitted fields for manual paste. Packaged checks use Rune's
  rooted `HARNESS_OPEN_EXTERNAL_LOG` to verify the exact external URL or
  reveal path without launching a browser or file manager.
- Rune uses the same private toolbar pins and appearance rules as Electron.
  Settings saves the whole draft under the lock after checking the original
  pins. Overflow follows the selected scope. The native button has one icon
  slot, so a pressable row groups multiple icons into one focus target.
  Rune uses the panel width and bounded button widths; it does not expose
  Electron's DOM text measurements.
- Rune Section and Quick Action settings use separate Global and Worktree drafts.
  Save writes the selected scope through the shared preference lock and
  checks the saved scope before changing it. The order editor uses the host's
  drag source and drop target, with an independent keyboard control and
  announcements. Sidebar visibility does not hide an action from Search
  Everything, and favorites retain their leading bucket in both views.
- Rune uses the same Code Mode placement preference as Electron and TUI.
  Configured defaults are applied before saved Global and Worktree
  settings. The activity has one disclosure and uses the same selected-session
  history in either placement. When nested, it follows MCP disclosure without
  depending on the MCP text filter. The MCP startup placeholder covers only
  the catalog so the nested activity remains available during discovery.
  Changing placement does not change routing.
- Rune reads ordered configuration documents on the selected server through
  `GET /api/config`. MCP rows show configured Direct or Code Mode routing
  independently of connection status. Todo guidance reflects the document
  setting only: a launch flag may also enable the tool. Existing task history
  remains visible. **Todo setup** offers eligible sources in precedence order,
  shows the selected server, directory, file and manual change, and rechecks
  the target before copying only the Todo setting. The MCP routing review
  likewise checks the defining document and effective mode again before
  copying only the opposite `codemode` field. No file is written.
  The guarded JSONC flows also need to preserve the source
  file bytes. The selected-server `Server.RequestAsync` bridge serializes
  request bodies as JSON, but the OpenCode file-write endpoint takes a raw
  byte body. The workspace file service reads within the active workspace
  and does not provide the equivalent selected-server write. Todo enablement
  and Code Mode routing retain the existing TUI and Electron preview flows.
- Rune uses noninteractive native controls to size placeholders for initially
  expanded sections awaiting data. The initial layout includes saved Worktree
  sections even when preferences arrive after the first frame. Manual disclosure
  ends the placeholder for that section. Quick Actions is synchronous.
  Todo uses the same native tabs for its filters and disabled loading controls.
  When setup is known to be available, the mask reserves the setup hint and
  both actions. Packaged tests compare these controls in the drawer and panel
  against the empty history layout, without assuming how many tasks will load.
  Refresh, a later disclosure and Float/Dock
  do not restart them. The public UI contract does not expose child rectangles
  for restoring the previous window's precise row geometry. Navigator does
  not invent task counts or quota values while the first read is pending.
- Rune Settings saves the Limits interval and MCP connection persistence
  in Global or Worktree preferences. The interval defaults to five
  minutes, with a one-minute minimum. Recurring reads require separate
  opt-in for the current session and a visible panel with a ready snapshot.
  Changing sessions or reconnecting clears the opt-in. After a read failure,
  use Refresh to retry.
- For an eligible ChatGPT OAuth connection, the quota RPC checks the session
  directory and exposes the active connection ID, method, canonical provider
  and optional host account ID. It never returns tokens or private account
  bindings. Rune requires `local` and `Servers.Endpoint('local').sameMachine`,
  then checks the endpoint and selected connection again after the local read.
  The Node helper uses Electron's Codex app-server client, quota adapter and
  private connection binding. An absent host account ID requires a saved or
  explicitly confirmed binding. A different CLI account cannot supply values.
  After separate review and confirmation, the local helper checks eligibility
  and asks the Rune window to verify the selected session, server endpoint and
  active connection over the supervised process pipes. Only then can it persist
  the private attempt and submit a reset. An uncertain reply retains the key
  for explicit reconciliation even when no credits remain.
  A credential change clears old values immediately. Rune waits for a quiet
  half-second after the associated catalog events before reading the visible
  selection again. Catalog events can carry their directory in
  `data.eventLocation.directory`; events from other directories are ignored.
  Older server builds without verified connection metadata retain the
  selected-server availability message.
- Execute payloads use native scroll containers with selectable text and full
  payload access. Code, Response, Error and their full JSON views have
  separate keys. `Layout.ScrollGet` and `ScrollSet` store numeric values without
  setting a native container's offset.
- Float uses the `window.overlay` viewport dimensions and the host's semantic
  palette. Rune 2.6.0 and 2.6.3 lack those dimensions, so they use the native
  panel and narrow drawer. Rune 2.6.6 exposes the dimensions and stacks overlays
  below modals. The adapter checks the viewport rather than the host version.
  Settings → Behavior also offers Float, Dock and position reset. The panel
  and overlay use separate native roots. On transfer, Navigator uses a
  viewport-height column with the actual sections and a temporary spacer
  equal to the last measured scroll offset. Native `stickBottom` aligns the
  new viewport, then Navigator releases the temporary range on scroll
  acknowledgement or after a bounded fallback. The destination can clamp
  the offset for shorter content. Changing sessions clears the measurement.
  The public layout contract also lacks measured child rectangles for the
  geometry-matched startup placeholders used in Electron.
- The Rune plugin updater is restricted to bundled callers and package
  targets. The local Node helper and the installer CLI share a narrow
  `src/app/navigator-install` implementation. It compares npm latest and
  gitHead with the stable GitHub release and tag, checks asset identity,
  size, SHA-256 and the exact supported Rune manifest, and stages only
  regular allowlisted files. Confirmation binds the release and local
  configuration revision. No paths, URLs or executable arguments come
  from server RPC. Unattended updates require local opt-in, rechecked
  under the installation lock. The helper never grants host trust.
  Settings replacements are atomic per file, with private backups and
  conditional rollback on caught errors. A process kill or machine crash
  may require manual recovery. Unrecognized installations retain the
  `gh release view` manual fallback. Prefer the public updater when it
  supports standalone archives and equivalent integrity and recovery.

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
  The pinned SDK returns `quotaSnapshots`. Compatibility with newer `meters`
  responses is covered by synthetic tests only.
- Electron reads `client.experimental.usage.limits` from the selected session.
  Rune requests `/api/experimental/usage/limits` with the selected directory.
  Both validate the returned location and workspace before projecting budgets.
- Chutes and Ollama Cloud subscription windows use the active connection scope
  when the provider supplies no account ID. Hugging Face Hub credit reads
  recheck the selected billing destination before accepting a response.
