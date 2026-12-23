"""Verify the shipped Rune inspector on a disposable process and virtual display."""

import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import time


class InspectorError(Exception):
    def __init__(self, error):
        super().__init__(error)
        self.code = error["code"]


def connect(path):
    deadline = time.monotonic() + 30
    with socket.socket(socket.AF_UNIX) as connection:
        # Inspector replies can wait for the UI thread during startup indexing.
        connection.settimeout(10)
        while True:
            try:
                connection.connect(path)
                return connection.detach()
            except (FileNotFoundError, ConnectionRefusedError):
                if time.monotonic() >= deadline:
                    raise
                time.sleep(0.2)


def request(connection, stream, method, params):
    message = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
    connection.sendall((message + "\n").encode())
    response = json.loads(stream.readline())
    assert response.get("id") == 1, response
    if "error" in response:
        raise InspectorError(response["error"])
    return response["result"]


def find(connection, stream, query, seconds=30):
    deadline = time.monotonic() + seconds
    while True:
        result = request(connection, stream, "find", query)
        if result["matched"]:
            return result
        if time.monotonic() >= deadline:
            options = {"window": query["window"]} if "window" in query else {}
            tree = request(connection, stream, "tree", options)["tree"]
            lines = json.dumps(tree, indent=2).splitlines()
            diagnostic = "\n".join(line.strip() for line in lines if any(
                marker in line
                for marker in (
                    "Navigator", "plugin-trust", "Todo", "completed", "synthetic-",
                    "Quota fixture model", "Timeline anchor", "Could not import", "provider limits",
                    "Refresh Limits", "Reset time", "Synthetic final response paragraph",
                )
            ))
            raise AssertionError(f"Rune did not show {query!r}: {result}\n{diagnostic}")
        time.sleep(0.2)


def click(client, lines, query):
    deadline = time.monotonic() + 30
    while True:
        target = find(client, lines, query, seconds=max(0, deadline - time.monotonic()))
        try:
            request(
                client,
                lines,
                "action",
                {"revision": target["revision"], "window": target["window"], "key": target["match"]["key"], "action": "click"},
            )
            return
        except InspectorError as error:
            # The inspector rejects stale revisions before dispatching the click.
            if error.code != -32007 or time.monotonic() >= deadline:
                raise
            time.sleep(0.2)


def approve_fixtures(client, lines, native, verify):
    remaining = ['Enable plugin "Navigator Rune loader fixture"?']
    if native:
        remaining.append('Enable plugin "OpenCode Navigator"?')
    deadline = time.monotonic() + 60
    while remaining:
        for label in remaining:
            if request(client, lines, "find", {"text": label, "nth": 0})["matched"]:
                if label == 'Enable plugin "Navigator Rune loader fixture"?':
                    assert request(client, lines, "find", verify)["total"] == 0, "Rune loaded the fixture before trust"
                click(client, lines, {"role": "button", "label": "Enable", "nth": 0})
                remaining.remove(label)
                break
        else:
            if time.monotonic() >= deadline:
                raise AssertionError(f"Rune did not ask for fixture trust: {remaining}")
            time.sleep(0.2)


def assert_absent(client, lines, query):
    assert not request(client, lines, "find", query)["matched"], f"Unexpected Rune element: {query}"


def wait_absent(client, lines, query):
    deadline = time.monotonic() + 10
    while request(client, lines, "find", query)["matched"]:
        assert time.monotonic() < deadline, f"Rune element did not disappear: {query}"
        time.sleep(0.1)


def execute_row_geometry(client, lines):
    _, y, _, height = find(client, lines, {"key": "execute-refresh"})["match"]["rect"]
    previous_end = y + height
    widths = []
    for suffix in ("latest", "error", "old"):
        run = f"msg_fixture_execute_{suffix}:call_msg_fixture_execute_{suffix}"
        x, y, width, height = find(client, lines, {"key": f"setting-{run}"})["match"]["rect"]
        bx, by, bw, bh = find(client, lines, {"key": f"execute-details-{run}"})["match"]["rect"]
        assert y >= previous_end - 1, f"Execute row overlaps its predecessor: {run}"
        assert x <= bx and bx + bw <= x + width + 1 and y <= by and by + bh <= y + height + 1, (
            f"Details control overflows its Execute row: {run}"
        )
        previous_end = y + height
        widths.append(width)
    return min(widths)


def verify_execute_details(client, lines):
    complete = {"role": "button", "label": "Execute details: lookup · catalog → list"}
    error = {"role": "button", "label": "Execute details: MCP / method not identified"}
    close = {"role": "button", "label": "Close Execute details"}
    resize = {"role": "button", "label": "Resize panel"}
    click(client, lines, resize)
    first_width = execute_row_geometry(client, lines)
    click(client, lines, resize)
    second_width = execute_row_geometry(client, lines)
    assert abs(first_width - second_width) >= 30, "The two Code Mode layouts had the same effective width"
    click(client, lines, complete)
    find(client, lines, {"text": "Synthetic Execute response", "nth": 0})
    click(client, lines, {"role": "button", "label": "Full response JSON"})
    find(client, lines, {"text": '"type": "text"', "nth": 0})
    click(client, lines, {"key": "input", "label": "Code"})
    find(client, lines, {"text": "tools.lookup({}); tools.catalog.list({});", "nth": 0})
    click(client, lines, {"role": "button", "label": "All execute parameters"})
    find(client, lines, {"text": "Synthetic Execute parameter", "nth": 0})
    click(client, lines, close)
    wait_absent(client, lines, close)
    click(client, lines, error)
    find(client, lines, {"text": "Synthetic Execute failure", "nth": 0})
    find(client, lines, {"text": "Nested MCP calls and payloads are not exposed by this host.", "nth": 0})
    click(client, lines, close)
    wait_absent(client, lines, close)
    click(client, lines, {"role": "button", "label": "Stage revert"})
    wait_absent(client, lines, complete)
    find(client, lines, {"text": "Synthetic pending task", "nth": 0})
    find(client, lines, error)
    click(client, lines, {"role": "button", "label": "Clear revert"})
    find(client, lines, complete)
    find(client, lines, {"text": "Synthetic completed task", "nth": 0})
    print("Packaged Rune Desktop verified public Execute payloads, staged revert and three rows at two panel widths.", flush=True)


def active_x11_window():
    # Keyboard focus can belong to a 1×1 X11 input proxy rather than the Rune client.
    return subprocess.check_output(["/usr/bin/xdotool", "getactivewindow"], text=True, timeout=5).strip()


def type_search(client, lines, text):
    find(client, lines, {"key": "search-everything-query"})
    subprocess.run(["/usr/bin/xdotool", "type", text], check=True, timeout=5)


def verify_search(client, lines):
    button = {"key": "navigator-search"}
    close = {"key": "search-everything-close"}
    query = {"key": "search-everything-query"}
    click(client, lines, button)
    find(client, lines, query)
    review = {"role": "button", "label": "Review synthetic-rune-skill"}
    click(client, lines, review)
    prompt = {"text": "Activate synthetic-rune-skill?", "nth": 0}
    find(client, lines, prompt)
    click(client, lines, {"role": "button", "label": "Cancel", "nth": 0})
    wait_absent(client, lines, prompt)
    find(client, lines, close)

    click(client, lines, {"key": "Subagents", "label": "Subagents"})
    find(client, lines, {"role": "button", "label": "Open Subagent Synthetic direct Subagent"})
    click(client, lines, {"key": "Actions", "label": "Actions"})
    find(client, lines, {"key": "search-session.new"})
    click(client, lines, {"key": "MCP", "label": "MCP"})
    connect = {"key": "search-connection-synthetic-shared-mcp", "label": "Connect synthetic-shared-mcp"}
    disconnect = {"key": "search-connection-synthetic-shared-mcp", "label": "Disconnect synthetic-shared-mcp"}
    local_only = {"key": "search-connection-synthetic-local-only-mcp"}
    find(client, lines, local_only)
    click(client, lines, close)
    wait_absent(client, lines, close)
    click(client, lines, button)
    type_search(client, lines, "shared-mcp")
    click(client, lines, {"key": "MCP", "label": "MCP"})
    wait_absent(client, lines, local_only)
    click(client, lines, connect)
    find(client, lines, disconnect)
    assert_absent(client, lines, local_only)
    click(client, lines, disconnect)
    find(client, lines, connect)
    click(client, lines, {"key": "Skills", "label": "Skills"})
    assert_absent(client, lines, {"key": "search-connection-synthetic-shared-mcp"})
    find(client, lines, {"text": "No matching results.", "nth": 0})
    click(client, lines, {"key": "MCP", "label": "MCP"})
    find(client, lines, connect)
    assert_absent(client, lines, local_only)
    click(client, lines, close)
    wait_absent(client, lines, close)
    print("Packaged Rune Desktop verified Search Everything tabs, Skill review and live MCP results.", flush=True)


def verify_timeline_actions(client, lines):
    for action, title, target in (
        ("session.first", "First message", "first"),
        ("session.last", "Last message", None),
        ("session.first", "First message", "first"),
        ("session.messages_last_user", "Last user message", "last"),
    ):
        click(client, lines, {"key": "navigator-search"})
        type_search(client, lines, title)
        click(client, lines, {"key": "Actions", "label": "Actions"})
        click(client, lines, {"key": f"search-{action}"})
        wait_absent(client, lines, {"key": "search-everything-query"})
        if target:
            find(client, lines, {"text": f"Timeline anchor: msg_fixture_timeline_{target}", "nth": 0}, seconds=10)
        else:
            # The host can keep the preceding user message as its visible anchor
            # when it places an assistant reply below the sticky header.
            wait_absent(client, lines, {"text": "Timeline anchor: msg_fixture_timeline_first", "nth": 0})
            reply = find(client, lines, {"text": "Synthetic final response paragraph 1.", "nth": 0})
            footer = find(client, lines, {"key": "navigator-rune-open-native"})
            _, y, width, height = reply["match"]["rect"]
            assert 0 <= y < footer["match"]["rect"][1] and width > 0 and height > 0, "The last reply is out of view"
    print("Packaged Rune Desktop verified First message, Last user message and Last message.", flush=True)


def verify_narrow_panel(client, lines, open_panel, *, already_open=False):
    window = active_x11_window()
    geometry = subprocess.check_output(
        ["/usr/bin/xdotool", "getwindowgeometry", "--shell", window], text=True, timeout=5
    )
    sizes = dict(line.split("=", 1) for line in geometry.splitlines() if "=" in line)
    narrow = {"text": "Synthetic narrow shell ready", "nth": 0}
    subprocess.run(["/usr/bin/xdotool", "windowsize", window, "660", "820"], check=True, timeout=5)

    try:
        find(client, lines, narrow, seconds=10)
        if not already_open:
            click(client, lines, open_panel)
        control = find(client, lines, {"key": "navigator-search"})["match"]
        assert "::mobile/" in control["path"] and not control["inert"], control
        x, _, width, _ = control["rect"]
        assert x >= 0 and x + width <= 661, f"Navigator controls overflow the narrow window: {control}"
    finally:
        subprocess.run(
            ["/usr/bin/xdotool", "windowsize", window, sizes["WIDTH"], sizes["HEIGHT"]], check=True, timeout=5
        )

    wait_absent(client, lines, narrow)
    click(client, lines, open_panel)
    print("Packaged Rune Desktop verified Navigator's native drawer at 660 points and return to the side panel.", flush=True)


def wait_rect(client, lines, query, expected):
    deadline = time.monotonic() + 10
    while True:
        rect = find(client, lines, query)["match"]["rect"]
        if all(abs(actual - wanted) <= 2 for actual, wanted in zip(rect, expected)):
            return
        assert time.monotonic() < deadline, f"Unexpected Rune geometry for {query}: got {rect}, expected {expected}"
        time.sleep(0.1)


def has_overlay_viewport():
    # The published overlay viewport first shipped in this real-host test baseline.
    host = tuple(int(part) for part in os.environ["NAVIGATOR_DESKTOP_VERSION"].split("."))
    return host >= (2, 6, 6)


def verify_float(client, lines, open_panel):
    toggle = {"key": "navigator-float"}
    if not has_overlay_viewport():
        assert_absent(client, lines, toggle)
        return

    # Rune gives the overlay surface its own root key while preserving the label.
    floating = {"role": "region", "label": "Navigator mini-window"}
    move = {"key": "navigator-float-move"}
    resize = {"key": "navigator-float-resize"}
    search = {"key": "navigator-search"}
    click(client, lines, toggle)
    original = find(client, lines, floating)["match"]["rect"]
    x, y, width, height = original
    assert find(client, lines, search)["total"] == 1
    window = active_x11_window()

    def pointer(target, *actions):
        left, top, w, h = find(client, lines, target)["match"]["rect"]
        center_x, center_y = round(left + w / 2), round(top + h / 2)
        position = ["/usr/bin/xdotool", "mousemove", "--window", window, str(center_x), str(center_y)]
        subprocess.run(position + list(actions), check=True, timeout=5)

    def drag(target, dx, dy):
        left, top, w, h = find(client, lines, target)["match"]["rect"]
        pointer(target, "mousedown", "1", "mousemove", "--window", window,
                str(round(left + w / 2 + dx)), str(round(top + h / 2 + dy)), "mouseup", "1")

    drag(move, -60, 44)
    wait_rect(client, lines, floating, [x - 60, y + 44, width, height])
    pointer(move, "click", "1", "key", "shift+Left")
    wait_rect(client, lines, floating, [x - 70, y + 44, width, height])
    drag(resize, 24, 28)
    wait_rect(client, lines, floating, [x - 70, y + 44, width + 24, height + 28])
    pointer(resize, "click", "1", "key", "shift+Right")
    wait_rect(client, lines, floating, [x - 70, y + 44, width + 34, height + 28])
    pointer(move, "mousedown", "1", "mousemove", "--window", window, "1", "1", "mouseup", "1")
    wait_rect(client, lines, floating, [12, 12, width + 34, height + 28])

    click(client, lines, {"key": "navigator-float-reset"})
    wait_rect(client, lines, floating, original)
    click(client, lines, search)
    find(client, lines, {"key": "search-everything-query"})
    wait_absent(client, lines, floating)
    click(client, lines, {"key": "search-everything-close"})
    wait_rect(client, lines, floating, original)

    theme = {"key": "navigator-rune-theme-test"}
    palette = {"key": "navigator-rune-fixture-palette"}
    initial_palette = find(client, lines, palette)["match"]["text"]
    alternate_scheme = "Light " if initial_palette.startswith("Dark ") else "Dark "
    click(client, lines, theme)
    alternate_palette = find(client, lines, {**palette, "text": alternate_scheme})["match"]["text"]
    assert initial_palette.split()[-1] != alternate_palette.split()[-1]
    wait_rect(client, lines, floating, original)
    click(client, lines, theme)
    find(client, lines, {**palette, "text": initial_palette})

    click(client, lines, {"key": "navigator-rune-route-remote"})
    find(client, lines, {"text": "synthetic-remote-only-mcp", "nth": 0})
    assert_absent(client, lines, {"text": "synthetic-local-only-mcp", "nth": 0})
    wait_rect(client, lines, floating, original)
    click(client, lines, {"key": "navigator-rune-route-local"})
    find(client, lines, {"text": "synthetic-local-only-mcp", "nth": 0})
    assert_absent(client, lines, {"text": "synthetic-remote-only-mcp", "nth": 0})

    click(client, lines, {"key": "home", "role": "button"})
    resume = {"key": "navigator-rune-resume"}
    find(client, lines, resume)
    wait_absent(client, lines, floating)
    click(client, lines, resume)
    wait_rect(client, lines, floating, original)

    click(client, lines, {"key": "navigator-float-dock"})
    wait_absent(client, lines, floating)
    click(client, lines, toggle)
    find(client, lines, floating)
    verify_narrow_panel(client, lines, open_panel, already_open=True)
    assert_absent(client, lines, floating)
    print("Packaged Rune Desktop verified Float move/resize, bounds, reset, modal, theme, routing, Home and redock.", flush=True)


def verify_second_window(client, lines, open_panel):
    first = find(client, lines, {"key": "navigator-search"})["window"]
    subprocess.run(["/usr/bin/xdotool", "key", "ctrl+shift+n"], check=True, timeout=5)
    deadline = time.monotonic() + 10
    while True:
        windows = request(client, lines, "windows", {})["windows"]
        second = next((window["key"] for window in windows if window["key"] != first and window["shown"]), None)
        if second:
            break
        assert time.monotonic() < deadline, "The host did not expose a second window"
        time.sleep(0.1)

    click(client, lines, {"role": "button", "label": "Resume synthetic Navigator session", "window": second})
    click(client, lines, {**open_panel, "window": second})
    click(client, lines, {"key": "navigator-search", "window": second})
    find(client, lines, {"key": "search-everything-query", "window": second})
    assert_absent(client, lines, {"key": "search-everything-query", "window": first})
    click(client, lines, {"key": "search-everything-close", "window": second})
    subprocess.run(["/usr/bin/xdotool", "key", "ctrl+shift+w"], check=True, timeout=5)
    deadline = time.monotonic() + 10
    while any(window["key"] == second for window in request(client, lines, "windows", {})["windows"]):
        assert time.monotonic() < deadline, "The second host window did not close"
        time.sleep(0.1)
    find(client, lines, {"key": "navigator-search", "window": first})
    print("Packaged Rune Desktop verified independent Navigator panels across two host windows.", flush=True)


def verify_remote_limits(client, lines):
    refresh = {"key": "limits-refresh"}
    reset = {"key": "reset-synthetic-period"}
    model_switch = {"key": "navigator-rune-quota-model"}
    chosen_model = {"text": "Quota fixture model: synthetic", "nth": 0}
    find(client, lines, model_switch)
    if not request(client, lines, "find", chosen_model)["matched"]:
        click(client, lines, model_switch)
    find(client, lines, chosen_model)
    click(client, lines, refresh)
    find(client, lines, {"label": "Reading provider limits", "nth": 0})
    find(client, lines, {"text": "37%", "nth": 0})
    find(client, lines, {"text": "12.35", "nth": 0})
    find(client, lines, {"text": "Reset time unknown", "nth": 0})
    find(client, lines, {**reset, "label": "Synthetic window: Reset in 2m"})
    if has_overlay_viewport():
        click(client, lines, {"key": "navigator-float"})
        find(client, lines, {"key": "navigator-float-dock"})
    find(client, lines, {**reset, "label": "Synthetic window: Reset in <1m"}, seconds=20)
    if has_overlay_viewport():
        click(client, lines, {"key": "navigator-float-dock"})
        find(client, lines, {"key": "navigator-float"})
    click(client, lines, reset)
    assert find(client, lines, reset)["match"]["label"].startswith("Synthetic window: Resets ")
    find(client, lines, {"text": "12.35", "nth": 0})
    click(client, lines, refresh)
    find(client, lines, {"text": "Could not read provider limits. Refresh to retry.", "nth": 0})
    click(client, lines, refresh)
    find(client, lines, {"text": "14.35", "nth": 0})
    assert find(client, lines, reset)["match"]["label"].startswith("Synthetic window: Resets ")
    click(client, lines, model_switch)
    find(client, lines, {"text": "Quota fixture model: synthetic-other", "nth": 0})
    wait_absent(client, lines, {"text": "14.35", "nth": 0})
    click(client, lines, refresh)
    find(client, lines, {"text": "Synthetic provider rate limited the read.", "nth": 0})
    print("Packaged Rune Desktop verified selected-server Limits, reset display, credit precision and retry.", flush=True)


def verify_native(client, lines):
    open_panel = {"role": "button", "label": "Open native Navigator panel"}
    local_only = {"text": "synthetic-local-only-mcp", "nth": 0}
    remote_only = {"text": "synthetic-remote-only-mcp", "nth": 0}
    connect = {"key": "connection-synthetic-shared-mcp", "label": "Connect synthetic-shared-mcp"}
    disconnect = {"key": "connection-synthetic-shared-mcp", "label": "Disconnect synthetic-shared-mcp"}
    click(client, lines, open_panel)
    find(client, lines, local_only)
    find(client, lines, connect)
    find(client, lines, {"text": "1 of 1 completed", "nth": 0})
    find(client, lines, {"text": "Synthetic completed task", "nth": 0})
    assert_absent(client, lines, {"text": "Synthetic pending task", "nth": 0})
    find(client, lines, {"label": "Open Synthetic direct Subagent", "nth": 0})
    assert_absent(client, lines, {"label": "Open Synthetic nested Subagent", "nth": 0})
    review_skill = {"role": "button", "label": "Review Skill synthetic-rune-skill"}
    click(client, lines, review_skill)
    review_title = {"text": "Activate synthetic-rune-skill?", "nth": 0}
    find(client, lines, review_title)
    click(client, lines, {"role": "button", "label": "Cancel", "nth": 0})
    wait_absent(client, lines, review_title)
    click(client, lines, {"role": "button", "label": "Open Todo archive"})
    find(client, lines, {"text": "No archived tasks for this session.", "nth": 0})
    close_archive = {"role": "button", "label": "Close Todo archive"}
    click(client, lines, close_archive)
    wait_absent(client, lines, close_archive)
    verify_execute_details(client, lines)
    verify_search(client, lines)
    verify_narrow_panel(client, lines, open_panel)
    verify_second_window(client, lines, open_panel)
    click(client, lines, {"role": "button", "label": "Refresh MCP"})
    find(client, lines, local_only)
    assert_absent(client, lines, remote_only)

    click(client, lines, {"role": "button", "label": "Open synthetic remote session"})
    find(client, lines, {"text": "Synthetic Rune remote session", "nth": 0})
    click(client, lines, open_panel)
    find(client, lines, remote_only)
    verify_remote_limits(client, lines)
    assert_absent(client, lines, local_only)
    assert_absent(client, lines, {"text": "Synthetic completed task", "nth": 0})
    assert_absent(client, lines, {"label": "Open Synthetic direct Subagent", "nth": 0})
    assert_absent(client, lines, review_skill)
    assert_absent(client, lines, {"role": "button", "label": "Execute details: lookup · catalog → list"})
    click(client, lines, connect)
    find(client, lines, {"label": "synthetic-shared-mcp: Changing connection", "nth": 0})
    assert_absent(client, lines, connect)

    click(client, lines, {"role": "button", "label": "Return to synthetic local session"})
    find(client, lines, local_only)
    find(client, lines, connect)
    assert_absent(client, lines, remote_only)
    assert_absent(client, lines, {"text": "Synthetic provider rate limited the read.", "nth": 0})

    click(client, lines, {"role": "button", "label": "Open synthetic remote session"})
    find(client, lines, remote_only)
    find(client, lines, disconnect)
    click(client, lines, disconnect)
    find(client, lines, connect)
    click(client, lines, {"key": "navigator-search"})
    click(client, lines, {"key": "Actions", "label": "Actions"})
    click(client, lines, {"key": "search-session.new"})
    find(client, lines, {"text": "Synthetic remote draft ready", "nth": 0})
    assert_absent(client, lines, {"key": "search-everything-query"})
    assert_absent(client, lines, {"key": "navigator-search"})
    click(client, lines, {"role": "button", "label": "Resume synthetic Navigator session"})
    find(client, lines, local_only)
    print("Packaged Rune Desktop verified routed MCP mutations, Todo and archive, and direct Subagent discovery.", flush=True)
    verify_timeline_actions(client, lines)
    verify_float(client, lines, open_panel)


def verify_restart(client, lines):
    click(client, lines, {"role": "button", "label": "Resume synthetic Navigator session"})
    click(client, lines, {"role": "button", "label": "Open native Navigator panel"})
    find(client, lines, {"text": "synthetic-local-only-mcp", "nth": 0})
    for label in ('Enable plugin "Navigator Rune loader fixture"?', 'Enable plugin "OpenCode Navigator"?'):
        assert_absent(client, lines, {"text": label, "nth": 0})
    print("Packaged Rune Desktop reused explicit trust and reopened Navigator after a process restart.", flush=True)
    session_window = find(client, lines, {"key": "navigator-settings"})["window"]
    click(client, lines, {"key": "navigator-settings"})
    click(client, lines, {"label": "Extensions", "nth": 0})
    click(client, lines, {"key": "settings-extensions-tab-plugins"})
    reload = {"key": "plugin-reload-opencode-navigator-rune"}
    settings_window = find(client, lines, reload)["window"]
    click(client, lines, reload)
    find(client, lines, reload)
    assert_absent(client, lines, {"text": 'Enable plugin "OpenCode Navigator"?', "nth": 0})
    close_settings = "Escape" if settings_window == session_window else "ctrl+shift+w"
    subprocess.run(["/usr/bin/xdotool", "key", close_settings], check=True, timeout=5)
    find(client, lines, {"key": "navigator-search"})
    find(client, lines, {"text": "synthetic-local-only-mcp", "nth": 0})
    print("Packaged Rune Desktop reopened Navigator after the host's Extensions → Plugins reload.", flush=True)


def verify_changed_plugin(client, lines):
    prompt = {"text": 'Enable plugin "OpenCode Navigator"?', "nth": 0}
    find(client, lines, prompt)
    click(client, lines, {"key": "plugin-trust-later"})
    wait_absent(client, lines, prompt)
    click(client, lines, {"role": "button", "label": "Resume synthetic Navigator session"})
    click(client, lines, {"role": "button", "label": "Open native Navigator panel"})
    assert_absent(client, lines, {"role": "button", "label": "Navigator Settings"})
    assert_absent(client, lines, {"text": "synthetic-local-only-mcp", "nth": 0})
    print("Packaged Rune Desktop withheld the changed plugin after trust was deferred.", flush=True)


def verify_hot_plugin(client, lines, entry):
    original = "Experimental Navigator for Rune Desktop"
    edited = "Synthetic live Navigator edit"
    click(client, lines, {"role": "button", "label": "Resume synthetic Navigator session"})
    click(client, lines, {"role": "button", "label": "Open native Navigator panel"})
    click(client, lines, {"key": "navigator-settings"})
    prior = {"text": original, "nth": 0}
    settings_window = find(client, lines, prior)["window"]
    source = entry.read_text()
    assert source.count(original) == 1
    entry.write_text(source.replace(original, edited))
    find(client, lines, {"text": edited, "window": settings_window, "nth": 0}, seconds=20)
    assert_absent(client, lines, {**prior, "window": settings_window})
    print("Packaged Rune Desktop picked up a Navigator edit in place through --plugin-hot.", flush=True)


def verify_startup(client, lines, native):
    verify = {"role": "button", "label": "Verify Navigator Rune loader"}
    approve_fixtures(client, lines, native, verify)
    click(client, lines, verify)
    find(client, lines, {"text": "Navigator Rune RPC ready", "nth": 0})
    if native:
        verify_native(client, lines)
        click(client, lines, {"role": "button", "label": "Navigator Settings"})
        find(client, lines, {"text": "Experimental Navigator for Rune Desktop", "nth": 0})
    else:
        click(client, lines, {"role": "button", "label": "Open Rune fixture panel"})
        find(client, lines, {"text": "Navigator Rune panel ready: Synthetic Navigator Rune session", "nth": 0})
        click(client, lines, {"role": "button", "label": "Open Rune fixture settings"})
        find(client, lines, {"text": "Navigator Rune settings ready", "nth": 0})
    print("Packaged Rune Desktop verified Navigator's public RPC, routed panel and Settings.", flush=True)


with socket.socket(fileno=connect(sys.argv[1])) as client, client.makefile("r") as lines:
    client.settimeout(15)
    if "changed" in sys.argv[2:]:
        verify_changed_plugin(client, lines)
    elif "restart" in sys.argv[2:]:
        verify_restart(client, lines)
    elif "hot" in sys.argv[2:]:
        verify_hot_plugin(client, lines, Path(sys.argv[3]))
    else:
        verify_startup(client, lines, "native" in sys.argv[2:])
