"""Verify the shipped Rune inspector on a disposable process and virtual display."""

import json
import os
from pathlib import Path
import re
import socket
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
                    "Navigator", "plugin-trust", "Todo", "completed", "synthetic-", "GitHub", "gh ", "report-",
                    "Quota fixture", "quota fixture", "Timeline anchor", "Could not import", "provider limits",
                    "Refresh Limits", "Reset time", "Synthetic final response paragraph", "Codex", "Banked", "1234", "OpenAI", "limits-",
                    "settings-general", "auto-accept", "Auto-accept",
                    "Search categories", "search-everything", "Actions", "Skills", "Subagents",
                    "Scope:", "Connection states", "could not load Navigator configuration",
                    "Portable", "Settings JSON", "Skipped:", "Imported settings", "Malformed settings",
                    "Synthetic remote Subagent", "Retry ", "Failed ·", "Execute", "execute-", "Every 1 min", "setting saved",
                    "Fixture events:", "Could not save", "search-bookmark-", "remote-lookup", "foreign-skill",
                )
            ))
            raise AssertionError(f"Rune did not show {query!r}: {result}\n{diagnostic}")
        time.sleep(0.2)


def click(client, lines, query, wait_enabled=False):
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
            declined = wait_enabled and error.code == -32008
            if (error.code != -32007 and not declined) or time.monotonic() >= deadline:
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


def wait_absent(client, lines, query, seconds=10):
    deadline = time.monotonic() + seconds
    while request(client, lines, "find", query)["matched"]:
        if time.monotonic() >= deadline:
            tree = request(client, lines, "tree", {})["tree"]
            hints = [line.strip() for line in json.dumps(tree, indent=1).splitlines() if any(
                marker in line for marker in (
                    "Could not", "Updating preset data", "changed.", "Refresh MCP before", "Malformed settings",
                    "Session or server changed", "Review the refreshed preview",
                )
            )]
            raise AssertionError(f"Rune element did not disappear: {query}\n" + "\n".join(hints))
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


def verify_todo_refresh(client, lines):
    # Measure Todo refresh after the independent startup read above it settles.
    wait_absent(client, lines, {"label": "Reading provider limits", "nth": 0})
    rows = (
        "0:Synthetic in-progress task",
        "1:Synthetic not started task",
        "0:Synthetic completed task",
        "0:Synthetic cancelled task",
    )
    queries = [{"key": f"todo-{piece}-{row}"} for row in rows for piece in ("status", "text")]
    queries.extend([{"key": "todo-setup"}, {"key": "todo-archive"}])
    before = [find(client, lines, query)["match"]["rect"] for query in queries]
    for icon, text in zip(before[:-2:2], before[1:-2:2]):
        assert icon[2:] == [16.0, 16.0], f"Wrong Todo icon size: {icon}"
        assert text[0] >= icon[0] + icon[2], f"Todo icon overlaps its text: {icon}, {text}"
    assert max(rect[0] for rect in before[:-2:2]) - min(rect[0] for rect in before[:-2:2]) < 1

    click(client, lines, {"key": "todo-refresh", "label": "Refresh Todo"})
    after = [request(client, lines, "find", query) for query in queries]
    assert all(result["matched"] for result in after), "Task rows disappeared during refresh"
    refreshed = [result["match"]["rect"] for result in after]
    assert refreshed == before, f"Todo refresh shifted the task rows: {before} → {refreshed}"
    print("Packaged Rune Desktop verified four Todo status icons and stable rows during refresh.", flush=True)


def toggle_section(client, lines, section):
    key = f"navigator-section-{section}-toggle"
    click(client, lines, {"key": key, "role": "button"})


def send_input(client, lines, query, *events):
    window = find(client, lines, query)["window"]
    request(client, lines, "input", {"window": window, "events": events})


def tap(client, lines, query):
    target = find(client, lines, query)
    x, y, width, height = target["match"]["rect"]
    request(client, lines, "input", {
        "window": target["window"],
        "event": {"type": "tap", "x": x + width / 2, "y": y + height / 2},
    })


def same_frame_rects(client, lines, queries):
    deadline = time.monotonic() + 10
    while True:
        captures = [find(client, lines, query) for query in queries]
        if len({(capture["window"], capture["frame"], capture["revision"]) for capture in captures}) == 1:
            return [capture["match"]["rect"] for capture in captures]
        assert time.monotonic() < deadline, "Navigator geometry did not settle in one frame"


def verify_sidebar_layout(client, lines):
    order = ("limits", "todo", "subagents", "skills", "quick_actions", "mcp")
    queries = [{"key": f"navigator-section-{section}-toggle"} for section in order]
    queries.extend([{"key": "navigator-session-title"}, {"key": "navigator-search"}])
    *headings, title, search = same_frame_rects(client, lines, queries)
    assert all(upper[1] + upper[3] <= lower[1] + 1 for upper, lower in zip(headings, headings[1:])), headings
    collapsed = headings[order.index("subagents"):]
    assert all(lower[1] - upper[1] <= 38 for upper, lower in zip(collapsed, collapsed[1:])), collapsed
    assert title[1] + title[3] <= search[1] <= headings[0][1], "The title and actions must precede the sections"

    todo = {"key": "todo-query"}
    find(client, lines, todo)
    heading = {"key": "navigator-section-todo-toggle"}
    tap(client, lines, heading)
    wait_absent(client, lines, todo)
    send_input(client, lines, heading, {"type": "key", "name": "Enter"})
    find(client, lines, todo)
    for section in ("subagents", "skills", "quick_actions", "mcp"):
        assert_absent(client, lines, {"key": f"navigator-section-{section}-body"})
        toggle_section(client, lines, section)
    find(client, lines, {"key": "mcp-code-mode"})
    verify_action_alignment(client, lines)
    verify_mcp_alignment(client, lines)
    print("Packaged Rune Desktop verified default section order and disclosure.", flush=True)


def verify_mcp_alignment(client, lines):
    server = "synthetic-local-only-mcp"
    bookmark, title, switch = same_frame_rects(client, lines, [
        {"key": f"bookmark-{server}"},
        {"text": server, "nth": 0},
        {"key": f"connection-{server}"},
    ])
    delta = bookmark[1] + bookmark[3] / 2 - title[1] - title[3] / 2
    assert abs(delta) <= 1, (delta, bookmark, title, switch)
    assert bookmark[0] + bookmark[2] <= title[0] < switch[0]
    print("MCP bookmark offset from server name:", delta, flush=True)


def verify_action_alignment(client, lines):
    bookmark, run, title = same_frame_rects(client, lines, [
        {"key": "bookmark-session.new"},
        {"role": "button", "label": "Run New session"},
        {"text": "New session", "nth": 0},
    ])
    centers = [y + height / 2 for _, y, _, height in (bookmark, run, title)]
    assert max(centers) - min(centers) <= 1, (bookmark, run, title)
    print("Aligned Quick Action bookmark, Run and title:", centers, flush=True)


def verify_skill_density(client, lines):
    skills = ("synthetic-rune-skill", "synthetic-volume-report-generator-with-a-long-name-for-layout")
    queries = [{"role": "button", "label": f"Review Skill {name}"} for name in skills]
    queries.append({"key": "navigator-section-skills-body"})
    *rows, body = same_frame_rects(client, lines, queries)
    rows.sort(key=lambda rect: rect[1])
    assert all(20 <= row[3] <= 28 for row in rows), f"Skill rows are not compact: {rows}"
    assert rows[0][1] + rows[0][3] <= rows[1][1] + 1 and rows[1][1] - rows[0][1] <= 32, rows
    left, _, width, _ = body
    assert all(left <= row[0] and row[0] + row[2] <= left + width + 1 for row in rows), rows
    assert_absent(client, lines, {"text": "This long description belongs in the review dialog.", "nth": 0})


def verify_todo_filters(client, lines):
    completed = {"text": "Synthetic completed task", "nth": 0}
    pending = {"text": "Synthetic not started task", "nth": 0}
    active = {"key": "tab-todo-active", "label": "Active"}
    all_tasks = {"key": "tab-todo-all", "label": "All"}
    query = {"key": "todo-query"}
    click(client, lines, active)
    find(client, lines, pending)
    assert_absent(client, lines, completed)

    tap(client, lines, query)
    send_input(client, lines, query, {"type": "type", "text": "completed"})
    wait_absent(client, lines, pending)
    click(client, lines, all_tasks)
    find(client, lines, completed)
    assert_absent(client, lines, pending)
    toggle_section(client, lines, "todo")
    wait_absent(client, lines, query)
    toggle_section(client, lines, "todo")
    find(client, lines, completed)
    assert_absent(client, lines, pending)

    tap(client, lines, query)
    send_input(client, lines, query, {"type": "key", "name": "a", "cmd": True}, {"type": "key", "name": "Backspace"})
    find(client, lines, pending)
    print("Packaged Rune Desktop verified Todo text search, tabs and filter retention on disclosure.", flush=True)


def enter_filter(client, lines, query, text):
    tap(client, lines, query)
    send_input(client, lines, query, {"type": "type", "text": text})


def show_sidebar_field(client, lines, query):
    scroll = {"key": "navigator-sections"}
    _, viewport_y, _, viewport_h = find(client, lines, scroll)["match"]["rect"]
    for _ in range(5):
        _, field_y, _, field_h = find(client, lines, query)["match"]["rect"]
        if viewport_y <= field_y and field_y + field_h <= viewport_y + viewport_h:
            return
        delta = viewport_y + viewport_h / 2 - field_y
        send_input(client, lines, scroll, {"type": "wheel", "key": scroll["key"], "dy": delta})
    raise AssertionError(f"Could not scroll {query} into view")


def verify_skill_filter(client, lines):
    query = {"key": "skills-query"}
    short_skill = {"label": "Review Skill synthetic-rune-skill", "nth": 0}
    long_skill = {"label": "Review Skill synthetic-volume-report-generator-with-a-long-name-for-layout", "nth": 0}
    toggle_section(client, lines, "todo")
    wait_absent(client, lines, {"key": "todo-query"})
    show_sidebar_field(client, lines, query)
    before = settled_marker(client, lines, query)
    enter_filter(client, lines, query, "belongs in the review dialog")
    try:
        wait_absent(client, lines, long_skill)
    except AssertionError:
        print("Skill field before and after input:", before, find(client, lines, query)["match"], flush=True)
        raise
    find(client, lines, short_skill)
    click(client, lines, {"key": "skills-refresh"})
    find(client, lines, short_skill)
    assert_absent(client, lines, long_skill)
    tap(client, lines, query)
    send_input(client, lines, query, {"type": "key", "name": "a", "cmd": True}, {"type": "key", "name": "Backspace"})
    find(client, lines, long_skill)
    toggle_section(client, lines, "todo")
    print("Packaged Rune Desktop verified Skill description filtering and refresh retention.", flush=True)


def verify_sidebar_scroll(client, lines):
    body = {"key": "navigator-sections"}
    send_input(client, lines, body, {"type": "wheel", "key": body["key"], "dy": 2000})
    show_sidebar_field(client, lines, {"key": "navigator-section-limits-toggle"})
    title = {"key": "navigator-session-title"}
    actions = {"key": "navigator-search"}
    section = {"key": "navigator-section-todo-toggle"}
    title_rect = find(client, lines, title)["match"]["rect"]
    action_rect = find(client, lines, actions)["match"]["rect"]
    section_rect = find(client, lines, section)["match"]["rect"]
    send_input(client, lines, body, {"type": "wheel", "key": body["key"], "dy": -200})
    deadline = time.monotonic() + 5
    while find(client, lines, section, seconds=1)["match"]["rect"][1] >= section_rect[1] - 1:
        assert time.monotonic() < deadline, "The sections did not scroll"
        time.sleep(0.1)
    assert find(client, lines, title)["match"]["rect"] == title_rect
    assert find(client, lines, actions)["match"]["rect"] == action_rect
    if has_overlay_viewport():
        marker = {"key": "navigator-section-limits-toggle"}

        def relative_y():
            return settled_marker(client, lines, marker)[1] - settled_marker(client, lines, body)[1]

        docked = relative_y()
        assert docked < -25
        click(client, lines, {"key": "navigator-float"})
        find(client, lines, {"key": "navigator-float-dock"})
        wait_absent(client, lines, {"key": "navigator-scroll-transfer"})
        assert abs(relative_y() - docked) <= 2
        scroll_marker(client, lines, body, marker, 71)
        moved = relative_y()
        click(client, lines, {"key": "navigator-float-dock"})
        find(client, lines, {"key": "navigator-float"})
        wait_absent(client, lines, {"key": "navigator-scroll-transfer"})
        assert abs(relative_y() - moved) <= 2
        print("Packaged Rune verified sidebar offsets across Float and Dock:", docked, moved, flush=True)
    send_input(client, lines, body, {"type": "wheel", "key": body["key"], "dy": 400})
    wait_rect(client, lines, section, section_rect)
    print("Packaged Rune Desktop verified the title and actions stay fixed while sections scroll.", flush=True)


def settled_marker(client, lines, marker):
    deadline = time.monotonic() + 5
    rect = find(client, lines, marker)["match"]["rect"]
    while True:
        time.sleep(0.15)
        next_rect = find(client, lines, marker)["match"]["rect"]
        if rect == next_rect:
            return rect
        assert time.monotonic() < deadline, (marker, rect, next_rect)
        rect = next_rect


def scroll_marker(client, lines, viewport, marker, distance=137, horizontal=False):
    settled_marker(client, lines, viewport)
    initial = settled_marker(client, lines, marker)
    axis = 0 if horizontal else 1
    wheel = {"type": "wheel", "key": viewport["key"],
             "dx": -distance if horizontal else 0, "dy": 0 if horizontal else -distance}
    send_input(client, lines, viewport, wheel)
    retry = time.monotonic() + 1 if viewport["key"].startswith("search-results-") else None
    deadline = time.monotonic() + 5
    while True:
        rect = find(client, lines, marker)["match"]["rect"]
        if rect[axis] < initial[axis] - 25:
            return settled_marker(client, lines, marker)
        if retry and time.monotonic() >= retry and rect == initial:
            # A newly selected search tab can miss the first wheel event.
            retry = None
            send_input(client, lines, viewport, wheel)
        assert time.monotonic() < deadline, (find(client, lines, viewport)["match"]["rect"], initial, rect)
        time.sleep(0.1)


def verify_execute_details(client, lines):
    complete = {"role": "button", "label": "Execute details: lookup · catalog → list"}
    find(client, lines, complete)
    click(client, lines, {"key": "tab-execute-active"})
    empty = {"text": "No observed Execute runs in this view.", "nth": 0}
    find(client, lines, empty)
    assert_absent(client, lines, complete)
    click(client, lines, {"key": "execute-refresh"})
    find(client, lines, empty)
    click(client, lines, {"key": "tab-execute-recent"})
    find(client, lines, complete)
    error = {"role": "button", "label": "Execute details: MCP / method not identified"}
    close = {"role": "button", "label": "Close Execute details"}
    resize = {"role": "button", "label": "Resize panel"}
    click(client, lines, resize)
    first_width = execute_row_geometry(client, lines)
    click(client, lines, resize)
    second_width = execute_row_geometry(client, lines)
    assert abs(first_width - second_width) >= 30, "The two Code Mode layouts had the same effective width"
    click(client, lines, complete)
    response = {"text": "Synthetic Execute response", "nth": 0}
    viewport = {"key": "msg_fixture_execute_latest:call_msg_fixture_execute_latest:output:false"}
    scrolled = scroll_marker(client, lines, viewport, response)
    tap(client, lines, {"key": "input", "label": "Code"})
    code = {"text": "tools.lookup({}); tools.catalog.list({});", "nth": 0}
    assert_absent(client, lines, response)
    assert settled_marker(client, lines, viewport)[3] <= 1
    code_view = {"key": "msg_fixture_execute_latest:call_msg_fixture_execute_latest:input:false"}
    code_scroll = scroll_marker(client, lines, code_view, code, 241)
    assert abs(code_scroll[1] - scrolled[1]) > 50, (code_scroll, scrolled)
    code_scroll = scroll_marker(client, lines, code_view, code, 149, horizontal=True)
    tap(client, lines, {"key": "output", "label": "Response"})
    wait_rect(client, lines, response, scrolled)
    click(client, lines, {"role": "button", "label": "Full response JSON"})
    json_response = {"text": '"type": "text"', "nth": 0}
    json_view = {"key": "msg_fixture_execute_latest:call_msg_fixture_execute_latest:output:true"}
    json_scroll = scroll_marker(client, lines, json_view, json_response, 87, horizontal=True)
    click(client, lines, {"role": "button", "label": "Show response"})
    wait_rect(client, lines, response, scrolled)
    tap(client, lines, {"key": "input", "label": "Code"})
    wait_rect(client, lines, code, code_scroll)
    click(client, lines, {"role": "button", "label": "All execute parameters"})
    find(client, lines, {"text": "Synthetic Execute parameter", "nth": 0})
    click(client, lines, {"role": "button", "label": "Show code"})
    wait_rect(client, lines, code, code_scroll)
    tap(client, lines, {"key": "output", "label": "Response"})
    click(client, lines, {"role": "button", "label": "Full response JSON"})
    wait_rect(client, lines, json_response, json_scroll)
    print("Packaged Rune verified independent Code and Response scroll across tabs and JSON views.", flush=True)
    click(client, lines, close)
    wait_absent(client, lines, close)
    click(client, lines, error)
    failure = {"text": "Synthetic Execute failure", "nth": 0}
    error_view = {"key": "msg_fixture_execute_error:call_msg_fixture_execute_error:error:false"}
    error_scroll = scroll_marker(client, lines, error_view, failure)
    click(client, lines, {"role": "button", "label": "Full error JSON"})
    find(client, lines, {"text": '"type": "unknown"', "nth": 0})
    click(client, lines, {"role": "button", "label": "Show error"})
    wait_rect(client, lines, failure, error_scroll)
    tap(client, lines, {"key": "input", "label": "Code"})
    assert settled_marker(client, lines, error_view)[3] <= 1
    tap(client, lines, {"key": "error", "label": "Error"})
    wait_rect(client, lines, failure, error_scroll)
    print("Packaged Rune verified long Error scroll after switching to Code and back.", flush=True)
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


def type_search(client, lines, text):
    query = {"key": "search-everything-query"}
    tap(client, lines, query)
    send_input(client, lines, query, {"type": "key", "name": "a", "cmd": True}, {"type": "key", "name": "Backspace"})
    if text:
        send_input(client, lines, query, {"type": "type", "text": text})


def select_search_tab(client, lines, group):
    results = {"key": f"search-active-{group}"}
    if request(client, lines, "find", results)["matched"]:
        return
    native = {"key": f"tab-{group}", "role": "tab", "label": group}
    click(client, lines, native if request(client, lines, "find", native)["matched"] else {"key": group, "label": group})
    find(client, lines, results)


def verify_search(client, lines):
    button = {"key": "navigator-search"}
    close = {"key": "search-everything-close"}
    query = {"key": "search-everything-query"}
    click(client, lines, button)
    find(client, lines, query)
    type_search(client, lines, "")
    select_search_tab(client, lines, "Skills")
    review = {"role": "button", "label": "Review synthetic-rune-skill"}
    find(client, lines, review)
    type_search(client, lines, "belongs in the review dialog")
    find(client, lines, review)
    assert_absent(client, lines, {"text": "This long description belongs in the review dialog.", "nth": 0})
    click(client, lines, review)
    prompt = {"text": "Activate synthetic-rune-skill?", "nth": 0}
    find(client, lines, prompt)
    click(client, lines, {"role": "button", "label": "Cancel", "nth": 0})
    wait_absent(client, lines, prompt)
    click(client, lines, close)
    wait_absent(client, lines, close)
    click(client, lines, button)
    type_search(client, lines, "")

    select_search_tab(client, lines, "Subagents")
    find(client, lines, {"role": "button", "label": "Open Subagent Synthetic direct Subagent"})
    select_search_tab(client, lines, "Actions")
    find(client, lines, {"key": "search-session.new"})
    select_search_tab(client, lines, "MCP")
    connect = {"key": "search-connection-synthetic-shared-mcp", "label": "Connect synthetic-shared-mcp"}
    disconnect = {"key": "search-connection-synthetic-shared-mcp", "label": "Disconnect synthetic-shared-mcp"}
    local_only = {"key": "search-connection-synthetic-local-only-mcp"}
    find(client, lines, local_only)
    click(client, lines, close)
    wait_absent(client, lines, close)
    click(client, lines, button)
    find(client, lines, {"key": "search-results-MCP"})
    type_search(client, lines, "shared-mcp")
    wait_absent(client, lines, local_only)
    click(client, lines, connect)
    find(client, lines, disconnect)
    assert_absent(client, lines, local_only)
    click(client, lines, disconnect)
    find(client, lines, connect)
    select_search_tab(client, lines, "Skills")
    assert_absent(client, lines, {"key": "search-connection-synthetic-shared-mcp"})
    select_search_tab(client, lines, "MCP")
    find(client, lines, connect)
    assert_absent(client, lines, local_only)
    click(client, lines, close)
    wait_absent(client, lines, close)
    print("Packaged Rune Desktop verified Search Everything tabs, Skill review and live MCP results.", flush=True)


def verify_search_keyboard(client, lines):
    query = {"key": "search-everything-query"}
    click(client, lines, {"key": "navigator-search"})
    type_search(client, lines, "synthetic")
    select_search_tab(client, lines, "Skills")
    skills = ("synthetic-rune-skill", "synthetic-volume-report-generator-with-a-long-name-for-layout")
    _, second = sorted(skills, key=lambda skill: find(client, lines, {
        "role": "button", "label": f"Review {skill}",
    })["match"]["rect"][1])
    tap(client, lines, query)
    send_input(client, lines, query, {"type": "key", "name": "ArrowDown"})
    select_search_tab(client, lines, "MCP")
    select_search_tab(client, lines, "Skills")
    click(client, lines, {"key": "search-everything-close"})
    wait_absent(client, lines, query)
    click(client, lines, {"key": "navigator-search"})
    tap(client, lines, query)
    send_input(client, lines, query, {"type": "key", "name": "Enter"})
    review = {"text": f"Activate {second}?", "nth": 0}
    find(client, lines, review)
    click(client, lines, {"role": "button", "label": "Cancel", "nth": 0})
    wait_absent(client, lines, review)
    find(client, lines, query)
    click(client, lines, {"key": "search-everything-close"})
    wait_absent(client, lines, query)
    print("Packaged Rune Desktop verified Search Everything keyboard activation and per-tab selection.", flush=True)


def verify_search_bookmarks(client, lines):
    def exercise(target, title, field, value):
        add = {**target, "label": f"Bookmark {title}"}
        remove = {**target, "label": f"Remove bookmark for {title}"}
        for desired in (True, False, True):
            click(client, lines, add if desired else remove, wait_enabled=True)
            find(client, lines, remove if desired else add)
            actual = synthetic_preferences()["user"].get(field, [])
            assert (value in actual) == desired, (title, actual)
            find(client, lines, {"key": "search-everything-query"})

    query = {"key": "search-everything-query"}
    bookmark = {"key": "search-bookmark-synthetic-local-only-mcp"}
    connection = {"key": "search-connection-synthetic-local-only-mcp"}
    close = {"key": "search-everything-close"}

    click(client, lines, {"key": "navigator-search"})
    select_search_tab(client, lines, "MCP")
    type_search(client, lines, "Synthetic bookmarked group")
    find(client, lines, connection)
    find(client, lines, {"text": "Synthetic bookmarked group", "nth": 0})
    exercise(bookmark, "synthetic-local-only-mcp", "favoriteMcpServers", "synthetic-local-only-mcp")
    find(client, lines, query)
    find(client, lines, connection)
    click(client, lines, close)
    click(client, lines, {"key": "navigator-search"})
    find(client, lines, {**bookmark, "label": "Remove bookmark for synthetic-local-only-mcp"})
    select_search_tab(client, lines, "Skills")
    type_search(client, lines, "synthetic-rune-skill")
    source = Path(os.environ["XDG_CONFIG_HOME"]) / "opencode" / "skills" / "synthetic-rune-skill" / "SKILL.md"
    exercise({"role": "button"}, "synthetic-rune-skill", "favoriteSkills", str(source))
    assert_absent(client, lines, {"text": "Activate synthetic-rune-skill?", "nth": 0})

    select_search_tab(client, lines, "Actions")
    type_search(client, lines, "New session")
    action = {"key": "search-bookmark-session.new"}
    exercise(action, "New session", "favoriteQuickActions", "session.new")
    click(client, lines, close)
    wait_absent(client, lines, query)
    verify_action_alignment(client, lines)
    print("Packaged Rune Desktop verified group search and bookmarking MCP, Skills and Actions without leaving Search Everything.", flush=True)


def verify_sidebar_groups(client, lines):
    local = "synthetic-local-only-mcp"
    shared = "synthetic-shared-mcp"
    group = "Synthetic bookmarked group"
    sidebar_bookmark = {"key": f"bookmark-{local}", "label": f"Remove bookmark for {local}"}
    find(client, lines, {"key": "mcp-group-Favorites"})
    verify_mcp_alignment(client, lines)
    assert synthetic_preferences()["user"]["favoriteMcpServers"] == [local]
    click(client, lines, sidebar_bookmark)
    find(client, lines, {"key": f"mcp-group-{group}"})

    session_window = find(client, lines, {"key": "navigator-settings"})["window"]
    click(client, lines, {"key": "navigator-settings"})
    click(client, lines, {"key": "tab-settings-mcp", "label": "MCP"})
    settings_window = find(client, lines, {"key": "navigator-mcp-groups"})["window"]
    click(client, lines, {"key": "navigator-remember-mcp"})
    click(client, lines, {"role": "option", "label": "Global"})
    click(client, lines, {"role": "option", "label": "Keep changes temporary"})
    find(client, lines, {"text": "Global setting saved", "nth": 0})
    saved = synthetic_preferences()
    assert saved["global"]["behavior"]["persistMcp"] is False
    assert saved["worktrees"][os.environ["NAVIGATOR_TEST_PROJECT"]]["behavior"]["persistMcp"] is True
    for label, expected in (("Keep changes temporary", False), ("Remember connections", True)):
        click(client, lines, {"key": "navigator-remember-mcp"}, wait_enabled=True)
        click(client, lines, {"role": "option", "label": "Worktree"})
        click(client, lines, {"role": "option", "label": label})
        wait_absent(client, lines, {"role": "option", "label": label})
        find(client, lines, {"text": "Worktree setting saved", "nth": 0})
        current = synthetic_preferences()
        assert current["global"] == saved["global"]
        assert current["worktrees"][os.environ["NAVIGATOR_TEST_PROJECT"]]["behavior"]["persistMcp"] is expected
        wait_absent(client, lines, {"text": "Worktree setting saved", "nth": 0})
    print("Packaged Rune verified Worktree MCP persistence off and on without changing Global.", flush=True)
    click(client, lines, {"key": "navigator-mcp-groups"})
    click(client, lines, {"role": "option", "label": shared})
    click(client, lines, {"role": "option", "label": group})
    find(client, lines, {"text": "Group assignment saved", "nth": 0})
    click(client, lines, {"key": "tab-settings-skills", "label": "Skills"})
    source = Path(os.environ["XDG_CONFIG_HOME"]) / "opencode" / "skills" / "synthetic-rune-skill" / "SKILL.md"
    trust = {"key": "navigator-trusted-skills"}
    click(client, lines, trust)
    click(client, lines, {"role": "option", "label": f"Trust synthetic-rune-skill ({source})"})
    click(client, lines, {"role": "button", "label": "Trust source"})
    find(client, lines, {"text": "Skill source trusted", "nth": 0})
    assert synthetic_preferences()["user"]["skippedSkillConfirmations"] == [str(source)]
    click(client, lines, trust)
    click(client, lines, {"role": "option", "label": f"Revoke ({source})"})
    click(client, lines, {"role": "button", "label": "Revoke trust"})
    find(client, lines, {"text": "Skill trust revoked", "nth": 0})
    assert "skippedSkillConfirmations" not in synthetic_preferences()["user"]
    click(client, lines, {"key": "navigator-skill-groups"})
    click(client, lines, {"role": "option", "label": f"synthetic-rune-skill ({source})"})
    click(client, lines, {"role": "option", "label": "Create a group…"})
    skill_group = "Synthetic Skill group"
    send_input(client, lines, {"key": "plugin-prompt-input"}, {"type": "type", "text": skill_group})
    click(client, lines, {"key": "plugin-prompt-confirm"})
    close_settings = (
        {"type": "key", "name": "Escape"} if settings_window == session_window
        else {"type": "key", "name": "w", "cmd": True, "shift": True}
    )
    request(client, lines, "input", {"window": settings_window, "event": close_settings, "awaitFrame": False})
    find(client, lines, {"key": "navigator-search"})

    connection = {"key": f"mcp-group-{group}-connection"}
    shared_switch = {"key": f"connection-{shared}"}
    query = {"key": "mcp-query"}
    click(client, lines, {**shared_switch, "label": f"Disconnect {shared}"}, wait_enabled=True)
    find(client, lines, {**shared_switch, "label": f"Connect {shared}"})
    show_sidebar_field(client, lines, query)
    enter_filter(client, lines, query, local)
    wait_absent(client, lines, shared_switch)
    click(client, lines, {**connection, "label": f"Connect MCP group {group}"}, wait_enabled=True)
    find(client, lines, {"label": f"{group}: Changing MCP connections", "nth": 0})
    find(client, lines, {**connection, "label": f"Disconnect MCP group {group}"})
    tap(client, lines, query)
    send_input(client, lines, query, {"type": "key", "name": "a", "cmd": True}, {"type": "key", "name": "Backspace"})
    find(client, lines, {**shared_switch, "label": f"Disconnect {shared}"})
    click(client, lines, {**connection, "label": f"Disconnect MCP group {group}"}, wait_enabled=True)
    find(client, lines, {**shared_switch, "label": f"Connect {shared}"})
    find(client, lines, {"key": f"connection-{local}", "label": f"Connect {local}"})
    preferences = synthetic_preferences()
    assert preferences["user"]["mcpServerGroups"][shared] == group, preferences["user"]["mcpServerGroups"]
    assert skill_group in preferences["user"]["skillGroups"].values(), preferences["user"]["skillGroups"]
    assert any(scope.get("mcp", {}).get(shared) == "disabled" for scope in preferences["worktrees"].values())
    click(client, lines, {**connection, "label": f"Connect MCP group {group}"}, wait_enabled=True)
    find(client, lines, {**shared_switch, "label": f"Disconnect {shared}"})
    find(client, lines, {"key": f"connection-{local}", "label": f"Disconnect {local}"})
    print("Packaged Rune Desktop verified shared group management and full-bucket MCP connect/disconnect with a filtered-out member.", flush=True)


def verify_timeline_actions(client, lines):
    for action, title, target in (
        ("session.first", "First message", "first"),
        ("session.last", "Last message", None),
        ("session.first", "First message", "first"),
        ("session.messages_last_user", "Last user message", "last"),
    ):
        run_search_action(client, lines, action, title)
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


def run_search_action(client, lines, action, title):
    click(client, lines, {"key": "navigator-search"})
    type_search(client, lines, title)
    select_search_tab(client, lines, "Actions")
    click(client, lines, {"key": f"search-{action}"})
    wait_absent(client, lines, {"key": "search-everything-query"})


def verify_native_quick_actions(client, lines):
    run_search_action(client, lines, "session.export", "Export session text")
    click(client, lines, {"role": "button", "label": "Cancel", "nth": 0})
    run_search_action(client, lines, "session.export", "Export session text")
    click(client, lines, {"role": "button", "label": "Save temporary file", "nth": 0})
    find(client, lines, {"text": "Session text saved", "nth": 0}, seconds=8)
    path = Path(find(client, lines, {"text": ".txt", "nth": 0})["match"]["text"])
    assert path.is_absolute() and path.name.startswith("navigator-")
    exported = path.read_text()
    assert exported.startswith("User:\nSynthetic first prompt\n\nUser:\nSynthetic last prompt\n\nAssistant:\n")
    assert exported.endswith("Synthetic final response paragraph 28.")
    assert "Synthetic Execute" not in exported and "Synthetic Todo result" not in exported
    click(client, lines, {"role": "button", "label": "Show in folder", "nth": 0})
    wait_absent(client, lines, {"text": "Session text saved", "nth": 0})
    log = Path(os.environ["HARNESS_OPEN_EXTERNAL_LOG"])
    records = [json.loads(line) for line in log.read_text().splitlines()]
    assert [item["path"] for item in records if item["kind"] == "reveal"] == [str(path)]
    for action, label in (("session.copy", "Copy transcript"), ("messages.copy", "Copy last response")):
        run_search_action(client, lines, action, label)
        click(client, lines, {"role": "button", "label": "Copy text", "nth": 0})
        find(client, lines, {"text": "Session text copied", "nth": 0})
    print("Packaged Rune verified temporary text export, exclusions and both copy actions.", flush=True)
    run_search_action(client, lines, "session.list", "Switch session")
    session_search = {"key": "switcher-input"}
    find(client, lines, session_search)
    send_input(client, lines, session_search, {"type": "key", "name": "Escape"})
    wait_absent(client, lines, session_search)
    print("Packaged Rune Desktop verified native session search opens without changing sessions.", flush=True)

    run_search_action(client, lines, "session.fork", "Fork session")
    fork = {"key": "fork-input"}
    find(client, lines, fork)
    find(client, lines, {"key": "fork-row-msg_fixture_timeline_first"})
    tap(client, lines, fork)
    send_input(client, lines, fork, {"type": "key", "name": "Escape"})
    wait_absent(client, lines, fork)
    print("Packaged Rune Desktop verified the native fork picker opens without forking.", flush=True)

    run_search_action(client, lines, "session.first", "First message")
    first = {"text": "Timeline anchor: msg_fixture_timeline_first", "nth": 0}
    last = {"text": "Timeline anchor: msg_fixture_timeline_last", "nth": 0}
    find(client, lines, first)
    run_search_action(client, lines, "session.message.next", "Next message")
    find(client, lines, last)
    run_search_action(client, lines, "session.message.previous", "Previous message")
    find(client, lines, first)
    print("Packaged Rune Desktop verified native next and previous message navigation.", flush=True)


def synthetic_preferences():
    state = Path(os.environ["XDG_STATE_HOME"]) / "opencode" / "opencode-pretty-sidebar" / "preferences.json"
    return json.loads(state.read_text())


def verify_presets(client, lines):
    preview_mcp = {"key": "preview-preset-Synthetic MCP"}
    preview_layout = {"key": "preview-preset-Synthetic layout"}
    apply = {"key": "preset-apply"}
    close = {"key": "preset-close"}
    connect = {"key": "connection-synthetic-shared-mcp", "label": "Connect synthetic-shared-mcp"}
    disconnect = {"key": "connection-synthetic-shared-mcp", "label": "Disconnect synthetic-shared-mcp"}
    skills = {"key": "navigator-section-skills-toggle"}

    click(client, lines, {"key": "navigator-mcp-presets"})
    click(client, lines, preview_mcp)
    find(client, lines, {"text": "Scope: Worktree", "nth": 0})
    find(client, lines, {"text": "Connection states will be remembered", "nth": 0})
    find(client, lines, {"text": "Skipped: server not found", "nth": 0})
    assert_absent(client, lines, disconnect)
    click(client, lines, close)
    find(client, lines, preview_mcp)
    click(client, lines, preview_mcp)
    click(client, lines, apply, wait_enabled=True)
    wait_absent(client, lines, apply, seconds=20)
    find(client, lines, disconnect)
    click(client, lines, disconnect)
    find(client, lines, connect)
    worktree = synthetic_preferences()["worktrees"][os.environ["NAVIGATOR_TEST_PROJECT"]]
    assert worktree["mcp"]["synthetic-shared-mcp"] == "disabled"

    click(client, lines, {"key": "navigator-layout-presets"})
    click(client, lines, preview_layout)
    find(client, lines, {"text": "Shown → Hidden", "nth": 0})
    find(client, lines, {"text": "Skipped: server not found", "nth": 0})
    send_input(client, lines, close, {"type": "key", "name": "Escape"})
    find(client, lines, preview_layout)
    find(client, lines, skills)
    click(client, lines, preview_layout)
    click(client, lines, apply, wait_enabled=True)
    wait_absent(client, lines, apply, seconds=20)
    wait_absent(client, lines, skills)
    find(client, lines, disconnect)
    print("Packaged Rune Desktop verified existing MCP presets, layout previews and linked application.", flush=True)


def verify_global_preset(client, lines):
    preview = {"key": "preview-preset-Synthetic MCP"}
    apply = {"key": "preset-apply"}
    presets = {"key": "navigator-mcp-presets"}
    before = synthetic_preferences()
    assert before["global"] == {"mcp": {"synthetic-local-only-mcp": "disabled"}, "behavior": {"limitsRefreshMinutes": 1}}, (
        "A remote or worktree preset touched Global preferences"
    )

    click(client, lines, presets)
    find(client, lines, preview)
    click(client, lines, {"key": "global", "label": "Global"})
    click(client, lines, preview)
    find(client, lines, {"text": "Scope: Global", "nth": 0})
    find(client, lines, {"text": "Connection states will be remembered", "nth": 0})
    click(client, lines, apply, wait_enabled=True)
    wait_absent(client, lines, apply, seconds=20)
    after = synthetic_preferences()
    assert after["global"]["mcp"] == {
        "synthetic-local-only-mcp": "disabled",
        "synthetic-shared-mcp": "enabled",
        "synthetic-missing-mcp": "disabled",
    }
    assert after["worktrees"] == before["worktrees"]

    click(client, lines, presets)
    find(client, lines, preview)
    click(client, lines, {"key": "worktree", "label": "Worktree"})
    click(client, lines, {"key": "preset-close"})
    print("Packaged Rune Desktop verified Global MCP persistence without replacing Worktree preferences.", flush=True)


def verify_preset_management(client, lines):
    prompt = {"key": "plugin-prompt-input"}
    confirm = {"key": "plugin-prompt-confirm"}
    close = {"key": "preset-close"}

    def save(name):
        click(client, lines, {"key": "preset-save"})
        send_input(client, lines, prompt, {"type": "type", "text": name})
        click(client, lines, confirm)
        find(client, lines, {"key": f"preview-preset-{name}"})

    click(client, lines, {"key": "navigator-layout-presets"})
    save("Synthetic saved layout")
    manage = {"key": "manage-preset-Synthetic saved layout"}
    click(client, lines, manage)
    click(client, lines, {"role": "option", "label": "Replace with current layout"})
    click(client, lines, confirm)
    wait_absent(client, lines, confirm)

    click(client, lines, manage, wait_enabled=True)
    click(client, lines, {"role": "option", "label": "Change linked MCP preset"})
    click(client, lines, {"role": "option", "label": "Synthetic MCP"})
    linked = {"key": "preview-preset-Synthetic saved layout"}
    click(client, lines, linked, wait_enabled=True)
    find(client, lines, {"text": "Skipped: server not found", "nth": 0})
    click(client, lines, close)

    click(client, lines, {"key": "manage-preset-Synthetic saved layout"})
    click(client, lines, {"role": "option", "label": "Rename preset"})
    send_input(client, lines, prompt, {"type": "key", "name": "a", "cmd": True})
    send_input(client, lines, prompt, {"type": "type", "text": "Synthetic renamed layout"})
    click(client, lines, confirm)
    find(client, lines, {"key": "preview-preset-Synthetic renamed layout"})
    assert_absent(client, lines, {"key": "preview-preset-Synthetic saved layout"})
    click(client, lines, {"key": "manage-preset-Synthetic renamed layout"})
    click(client, lines, {"role": "option", "label": "Delete preset"})
    click(client, lines, confirm)
    wait_absent(client, lines, {"key": "preview-preset-Synthetic renamed layout"})
    click(client, lines, close)

    click(client, lines, {"key": "navigator-mcp-presets"})
    save("Synthetic saved MCP")
    save("Temporary MCP")
    manage = {"key": "manage-preset-Temporary MCP"}
    click(client, lines, manage)
    click(client, lines, {"role": "option", "label": "Replace with current connections"})
    click(client, lines, confirm)
    wait_absent(client, lines, confirm)
    click(client, lines, manage, wait_enabled=True)
    click(client, lines, {"role": "option", "label": "Rename preset"})
    send_input(client, lines, prompt, {"type": "key", "name": "a", "cmd": True})
    send_input(client, lines, prompt, {"type": "type", "text": "Renamed MCP"})
    click(client, lines, confirm)
    renamed = {"key": "preview-preset-Renamed MCP"}
    find(client, lines, renamed)
    assert_absent(client, lines, manage)
    saved = synthetic_preferences()["user"]["mcpPresets"]
    assert saved["Renamed MCP"] == saved["Synthetic saved MCP"]
    click(client, lines, {"key": "manage-preset-Renamed MCP"})
    click(client, lines, {"role": "option", "label": "Delete preset"})
    click(client, lines, confirm)
    wait_absent(client, lines, renamed)
    assert "Renamed MCP" not in synthetic_preferences()["user"]["mcpPresets"]
    click(client, lines, close)
    print("Packaged Rune verified save, update, rename and deletion of layout and MCP presets and layout linking.", flush=True)


def verify_project_profile(client, lines):
    preview = {"key": "preview-preset-Synthetic layout"}
    project = {"key": "preset-preview-project"}
    prompt = {"key": "plugin-prompt-input"}
    save = {"key": "preset-save-project"}
    back = {"key": "preset-close"}
    file = Path(os.environ["NAVIGATOR_TEST_PROJECT"]) / ".opencode" / "navigator.json"

    def open_preview():
        click(client, lines, project)
        send_input(client, lines, prompt, {"type": "key", "name": "a", "cmd": True})
        send_input(client, lines, prompt, {"type": "type", "text": "Synthetic project profile"})
        click(client, lines, {"key": "plugin-prompt-confirm"})
        find(client, lines, {"text": "File preview: .opencode/navigator.json", "nth": 0})

    click(client, lines, {"key": "navigator-layout-presets"})
    click(client, lines, preview)
    original = file.read_bytes()
    open_preview()
    click(client, lines, back)
    wait_absent(client, lines, save)
    assert file.read_bytes() == original
    open_preview()
    click(client, lines, save)
    find(client, lines, {"text": "Project profile saved to .opencode/navigator.json.", "nth": 0})
    click(client, lines, back)
    find(client, lines, {"key": "preview-preset-Synthetic project profile"})
    click(client, lines, {"key": "preview-preset-Synthetic replacement layout"})
    click(client, lines, {"key": "preset-project-replace"})
    original = file.read_bytes()
    open_preview()
    find(client, lines, {"text": "Saving can replace a project profile with the same name.", "nth": 0})
    assert file.read_bytes() == original
    click(client, lines, save)
    find(client, lines, {"text": "Project profile saved to .opencode/navigator.json.", "nth": 0})
    click(client, lines, back)
    find(client, lines, {"key": "preview-preset-Synthetic project profile"})
    click(client, lines, back)
    print("Packaged Rune Desktop verified selected-project preview, cancellation, save, replacement and profile reload.", flush=True)


def verify_settings_resets(client, lines, before):
    state = Path(os.environ["XDG_STATE_HOME"]) / "opencode" / "opencode-pretty-sidebar" / "preferences.json"
    project = os.environ["NAVIGATOR_TEST_PROJECT"]
    confirm = {"key": "plugin-prompt-confirm"}
    restored = {"text": "Navigator settings restored", "nth": 0}
    for tab, action in (("skills", "trust"), ("behavior", "behavior"), ("mcp", "mcp")):
        click(client, lines, {"key": f"tab-settings-{tab}"})
        control = {"key": f"navigator-defaults-{action}"}
        seeded = json.loads(json.dumps(before))
        if action == "trust":
            seeded["user"]["skippedSkillConfirmations"] = ["/synthetic/one", "/synthetic/two"]
        if action == "behavior":
            seeded["worktrees"][project]["behavior"] = {"limitsRefreshMinutes": 42}
        state.write_text(json.dumps(seeded))
        try:
            for cancel in (True, False):
                click(client, lines, control, wait_enabled=True)
                if action != "trust":
                    click(client, lines, {"role": "option", "label": "Worktree"})
                if cancel:
                    send_input(client, lines, confirm, {"type": "key", "name": "Escape"})
                    wait_absent(client, lines, confirm)
                    assert synthetic_preferences() == seeded
                else:
                    wait_absent(client, lines, restored)
                    click(client, lines, confirm)
                    find(client, lines, restored)
                    if action == "trust":
                        del seeded["user"]["skippedSkillConfirmations"]
                    else:
                        del seeded["worktrees"][project][action]
                        if not seeded["worktrees"][project]:
                            del seeded["worktrees"][project]
                    assert synthetic_preferences() == seeded, action
        finally:
            state.write_text(json.dumps(before))
    click(client, lines, {"key": "tab-settings-layout"})
    print("Packaged Rune verified isolated trust, behavior and MCP resets with Escape.", flush=True)


def verify_settings_bounds(client, lines):
    categories = {
        "layout": ["section-settings", "defaults-save", "defaults-reload"],
        "behavior": ["overflow", "limits-auto", "code-mode-placement"],
        "actions": ["quick-action-settings", "toolbar"],
        "skills": ["trusted-skills", "defaults-trust", "skill-groups"],
        "mcp": ["remember-mcp", "mcp-groups", "defaults-mcp"],
        "presets": ["portable-open"],
        "about": ["changelog", "report", "project"],
    }
    window = find(client, lines, {"key": "tab-settings-layout"})["window"]
    _, _, original, height = find(client, lines, {"window": window, "key": "zoomed"})["match"]["rect"]
    before = synthetic_preferences()
    try:
        for width in (1120, 660):
            request(client, lines, "window.resize", {"window": window, "width": width, "height": 720})
            for category, keys in categories.items():
                click(client, lines, {"key": f"tab-settings-{category}"})
                controls = [{"key": f"navigator-{key}"} for key in keys]
                if category == "presets":
                    controls[:0] = [{"key": "settings-layout-presets"}, {"key": "settings-mcp-presets"}]
                settled_marker(client, lines, controls[-1])
                rects = same_frame_rects(client, lines, controls)
                print("Settings geometry:", category, width, rects, flush=True)
                assert all(x >= 0 and w > 0 and x + w <= width + 1 for x, _, w, _ in rects), (category, width, rects)
                assert all(abs(x + w - rects[0][0] - rects[0][2]) <= 1 for x, _, w, _ in rects), rects
                assert all(a[1] + a[3] <= b[1] + 1 for a, b in zip(rects, rects[1:])), (category, rects)
        layout_tab = {"key": "tab-settings-layout"}
        tap(client, lines, layout_tab)
        find(client, lines, {"key": "navigator-section-settings"}, seconds=4)
        for key, target in (("ArrowRight", "navigator-overflow"), ("End", "navigator-report"),
                            ("ArrowLeft", "navigator-portable-open"), ("Home", "navigator-section-settings")):
            send_input(client, lines, layout_tab, {"type": "key", "name": key})
            find(client, lines, {"key": target}, seconds=4)
        print("Packaged Rune verified Left, Right, Home and End within Settings tabs.", flush=True)
        click(client, lines, {"key": "navigator-section-settings"})
        click(client, lines, {"key": "tab-global"}, wait_enabled=True)
        click(client, lines, {"key": "limit-todo"})
        field = {"key": "plugin-prompt-input"}
        send_input(client, lines, field, {"type": "key", "name": "a", "cmd": True}, {"type": "type", "text": "37"})
        click(client, lines, {"key": "plugin-prompt-confirm"})
        draft = {"key": "limit-todo", "label": "Todo item limit: 37"}
        find(client, lines, draft)
        click(client, lines, {"key": "tab-worktree"})
        assert_absent(client, lines, draft)
        click(client, lines, {"key": "tab-global"})
        request(client, lines, "window.resize", {"window": window, "width": 660, "height": 420})
        scroll_marker(client, lines, {"key": "section-order-list"}, {"key": "reorder-limits"}, 80)
        find(client, lines, draft)
        send_input(client, lines, draft, {"type": "key", "name": "Escape"})
        wait_absent(client, lines, {"key": "sections-cancel"})
        assert synthetic_preferences() == before
    finally:
        request(client, lines, "window.resize", {"window": window, "width": original, "height": height})

    for action in ("save", "layout"):
        click(client, lines, {"key": f"navigator-defaults-{action}"}, wait_enabled=True)
        click(client, lines, {"role": "option", "label": "Worktree"})
        click(client, lines, {"key": "plugin-prompt-confirm"})
        message = "Layout default saved" if action == "save" else "Navigator settings restored"
        find(client, lines, {"text": message, "nth": 0})
        saved = synthetic_preferences()
        if action == "save":
            assert saved["worktrees"][os.environ["NAVIGATOR_TEST_PROJECT"]].pop("layout")["order"]
        assert saved == before
    verify_settings_resets(client, lines, before)
    click(client, lines, {"key": "navigator-defaults-reload"}, wait_enabled=True)
    find(client, lines, {"text": "Navigator settings reloaded", "nth": 0})
    print("Packaged Rune verified seven Settings tabs, scoped drafts, Escape, save default, restore and reload.", flush=True)


def verify_portable_settings(client, lines):
    workspace = synthetic_preferences()["worktrees"][os.environ["NAVIGATOR_TEST_PROJECT"]]
    assert workspace["mcp"] == {
        "synthetic-local-only-mcp": "enabled",
        "synthetic-shared-mcp": "enabled",
        "synthetic-missing-mcp": "disabled",
    }
    assert "layout" not in workspace, "Applying a layout must not change its saved default"

    click(client, lines, {"key": "navigator-settings"})
    verify_settings_bounds(client, lines)
    click(client, lines, {"key": "tab-settings-presets", "label": "Presets"})
    find(client, lines, {"key": "settings-layout-presets"})
    find(client, lines, {"key": "settings-mcp-presets"})
    click(client, lines, {"key": "navigator-portable-open"})
    click(client, lines, {"key": "navigator-portable-copy"}, wait_enabled=True)
    find(client, lines, {"text": "Portable settings copied.", "nth": 0})

    source = {
        "format": "opencode-navigator/settings",
        "version": 1,
        "layout": {"sections": {"skills": True}, "expanded": {"mcp": True}},
        "mcp": {"synthetic-shared-mcp": "disabled"},
        "behavior": {"codeModePlacement": "section", "toolbarOverflow": "wrap"},
        "history": ["private synthetic fixture"],
    }
    field = {"key": "navigator-portable-input"}
    tap(client, lines, field)
    send_input(client, lines, field, {"type": "type", "text": json.dumps(source, indent=2)})
    review = {"key": "navigator-portable-review"}
    confirm = {"key": "navigator-portable-apply"}
    click(client, lines, review)
    find(client, lines, {"text": "Skipped: /history", "nth": 0})
    find(client, lines, {"text": '"toolbarOverflow": "wrap"', "nth": 0})
    find(client, lines, {"text": '"codeModePlacement": "section"', "nth": 0})
    send_input(client, lines, {"key": "navigator-portable-back"}, {"type": "key", "name": "Escape"})
    wait_absent(client, lines, confirm)
    click(client, lines, review)
    click(client, lines, confirm)
    find(client, lines, {"text": "Imported settings saved.", "nth": 0})
    click(client, lines, {"key": "navigator-portable-back"})
    print("Packaged Rune Desktop verified portable settings scope, preview, Escape and confirmed import.", flush=True)
    verify_section_settings(client, lines)


def verify_section_settings(client, lines):
    def set_rows(value):
        click(client, lines, {"key": "limit-todo"})
        send_input(client, lines, {"key": "plugin-prompt-input"}, {"type": "key", "name": "a", "cmd": True},
                   {"type": "type", "text": value})
        click(client, lines, {"key": "plugin-prompt-confirm"})
        wait_absent(client, lines, {"key": "plugin-prompt-confirm"})

    click(client, lines, {"key": "tab-settings-layout", "label": "Layout"})
    manage = {"key": "navigator-section-settings"}
    cancel = {"key": "sections-cancel"}
    limits = {"key": "reorder-limits"}
    before = synthetic_preferences()
    click(client, lines, manage)
    find(client, lines, limits)
    click(client, lines, {"key": "tab-global", "label": "Global"})
    click(client, lines, {"key": "show-todo"})
    click(client, lines, {"key": "expand-todo"})
    set_rows("-1")
    find(client, lines, {"text": "Enter a whole number, 0 or greater.", "nth": 0})
    set_rows("2")
    find(client, lines, {"key": "limit-todo", "label": "Todo item limit: 2"})
    click(client, lines, cancel)
    wait_absent(client, lines, cancel)
    assert synthetic_preferences() == before
    click(client, lines, manage)
    tap(client, lines, limits)
    send_input(client, lines, limits, {"type": "key", "name": "ArrowDown"}, {"type": "key", "name": "Enter"})
    find(client, lines, {"key": "section-order-status", "text": "Placed Limits: position 2"})
    click(client, lines, {"key": "show-lsp"})
    click(client, lines, {"key": "expand-lsp"})
    set_rows("9")
    assert synthetic_preferences() == before
    click(client, lines, {"key": "sections-save"})
    find(client, lines, {"text": "Sections saved for Worktree.", "nth": 0})
    after = synthetic_preferences()
    scope = os.environ["NAVIGATOR_TEST_PROJECT"]
    assert after["worktrees"][scope]["behavior"]["sectionItemLimits"]["todo"] == 9
    assert "lsp" in after["worktrees"][scope]["layout"]["expanded"]
    assert after["global"] == before["global"] and after["user"] == before["user"]
    set_rows("0")
    click(client, lines, {"key": "sections-save"}, wait_enabled=True)
    find(client, lines, {"text": "Sections saved for Worktree.", "nth": 0})
    after["worktrees"][scope]["behavior"]["sectionItemLimits"]["todo"] = 0
    assert synthetic_preferences() == after
    click(client, lines, cancel)
    wait_absent(client, lines, cancel)
    click(client, lines, manage)
    find(client, lines, {"key": "limit-todo", "label": "Todo item limit: all"})
    click(client, lines, cancel)
    assert synthetic_preferences() == after
    print("Packaged Rune verified section order, visibility, expansion, row limits, Global cancel and Worktree save.", flush=True)


def verify_code_mode_placement(client, lines):
    settings = {"key": "navigator-settings"}
    manage = {"key": "navigator-code-mode-placement"}
    inside = {"key": "tab-mcp", "label": "Inside MCP"}
    separate = {"key": "tab-section", "label": "Separate section"}
    save = {"key": "code-mode-placement-save"}
    cancel = {"key": "code-mode-placement-cancel"}
    nested = {"key": "mcp-code-mode"}
    activity = {"key": "navigator-section-code_mode-toggle"}
    refresh = {"key": "execute-refresh"}
    details = {"role": "button", "label": "Execute details: lookup · catalog → list"}
    before = synthetic_preferences()
    session_window = find(client, lines, settings)["window"]

    def close_settings():
        window = find(client, lines, manage)["window"]
        event = ({"type": "key", "name": "Escape"} if window == session_window
                 else {"type": "key", "name": "w", "cmd": True, "shift": True})
        request(client, lines, "input", {"window": window, "event": event, "awaitFrame": False})
        find(client, lines, {"key": "navigator-search"})

    find(client, lines, activity)
    find(client, lines, nested)
    click(client, lines, settings)
    click(client, lines, {"key": "tab-settings-behavior", "label": "Behavior"})
    find(client, lines, {"key": "navigator-limits-auto"})
    find(client, lines, {"key": "navigator-limits-interval"})
    assert_absent(client, lines, {"key": "navigator-remember-mcp"})
    click(client, lines, manage)
    click(client, lines, {"key": "tab-global", "label": "Global"}, wait_enabled=True)
    click(client, lines, separate)
    click(client, lines, cancel)
    wait_absent(client, lines, save)
    assert synthetic_preferences() == before, "Cancel wrote Code Mode placement"

    click(client, lines, manage)
    click(client, lines, {"key": "tab-global", "label": "Global"}, wait_enabled=True)
    click(client, lines, separate)
    click(client, lines, save, wait_enabled=True)
    find(client, lines, {"text": "Code Mode placement saved for Global.", "nth": 0})
    after_global = synthetic_preferences()
    assert after_global["global"]["behavior"]["codeModePlacement"] == "section"
    assert after_global["global"]["mcp"] == before["global"]["mcp"]
    assert after_global["worktrees"] == before["worktrees"] and after_global["user"] == before["user"]
    click(client, lines, cancel)
    close_settings()
    wait_absent(client, lines, nested)
    find(client, lines, details)

    click(client, lines, settings)
    # Reopening settings retains the active tab.
    find(client, lines, {"key": "navigator-limits-interval"})
    click(client, lines, manage)
    click(client, lines, inside, wait_enabled=True)
    click(client, lines, save, wait_enabled=True)
    find(client, lines, {"text": "Code Mode placement saved for Worktree.", "nth": 0})
    after_worktree = synthetic_preferences()
    scope = os.environ["NAVIGATOR_TEST_PROJECT"]
    assert after_worktree["global"] == after_global["global"] and after_worktree["user"] == after_global["user"]
    assert after_worktree["worktrees"][scope]["behavior"]["codeModePlacement"] == "mcp"
    click(client, lines, cancel)
    click(client, lines, {"key": "navigator-limits-interval"})
    click(client, lines, {"role": "option", "label": "Worktree"})
    send_input(client, lines, {"key": "plugin-prompt-input"}, {"type": "key", "name": "a", "cmd": True},
               {"type": "type", "text": "7"})
    click(client, lines, {"key": "plugin-prompt-confirm"})
    find(client, lines, {"text": "Every 7 min while Navigator is visible.", "nth": 0})
    saved = synthetic_preferences()
    assert saved["worktrees"][scope]["behavior"]["limitsRefreshMinutes"] == 7
    assert saved["global"] == after_global["global"]
    print("Packaged Rune verified Worktree Limits interval without changing Global.", flush=True)
    if has_overlay_viewport():
        click(client, lines, {"key": "settings-placement", "label": "Float Navigator"}, wait_enabled=True)
        click(client, lines, {"key": "settings-reset-window"})
        click(client, lines, {"key": "settings-placement", "label": "Dock Navigator"}, wait_enabled=True)
        find(client, lines, {"key": "settings-placement", "label": "Float Navigator"})
        print("Packaged Rune verified Float, Reset and Dock controls in Behavior.", flush=True)
    close_settings()
    find(client, lines, nested)
    assert find(client, lines, activity)["total"] == find(client, lines, refresh)["total"] == 1
    find(client, lines, details)
    assert execute_row_geometry(client, lines) > 0
    query = {"key": "mcp-query"}
    show_sidebar_field(client, lines, query)
    enter_filter(client, lines, query, "no-matching-mcp-fixture")
    find(client, lines, {"text": "No matching MCP servers.", "nth": 0})
    find(client, lines, details)
    send_input(client, lines, query, {"type": "key", "name": "a", "cmd": True}, {"type": "key", "name": "Backspace"})
    click(client, lines, details)
    find(client, lines, {"text": "Synthetic Execute response", "nth": 0})
    click(client, lines, {"role": "button", "label": "Close Execute details"})
    toggle_section(client, lines, "mcp")
    wait_absent(client, lines, activity)
    toggle_section(client, lines, "mcp")
    find(client, lines, details)

    print("Packaged Rune Desktop verified both Code Mode placements, independent MCP filtering, disclosure, and scoped saves.", flush=True)


def verify_permissions_settings(client, lines):
    session_window = find(client, lines, {"key": "navigator-settings"})["window"]
    run_search_action(client, lines, "permission.mode", "Permissions settings")
    preferences = {"key": "settings-general-page"}
    settings_window = find(client, lines, preferences)["window"]
    find(client, lines, {"key": "auto-accept-switch", "window": settings_window})
    close_settings = (
        {"type": "key", "name": "Escape"} if settings_window == session_window
        else {"type": "key", "name": "w", "cmd": True, "shift": True}
    )
    request(client, lines, "input", {"window": settings_window, "event": close_settings, "awaitFrame": False})
    wait_absent(client, lines, preferences)
    print("Packaged Rune Desktop verified the native permissions settings action.", flush=True)


def verify_pin_manager(client, lines):
    manage = {"key": "navigator-toolbar"}
    add = {"key": "pins-add"}
    save = {"key": "pins-save"}
    back = {"key": "pins-back"}
    before = synthetic_preferences()
    click(client, lines, manage)
    click(client, lines, add)
    click(client, lines, {"role": "option", "label": "Rename"})
    click(client, lines, add)
    click(client, lines, {"role": "option", "label": "star"})
    terminal = {"key": "reorder-icon-0"}
    tap(client, lines, terminal)
    send_input(client, lines, terminal, {"type": "key", "name": "ArrowDown"}, {"type": "key", "name": "Enter"})
    find(client, lines, {"text": "Placed terminal: position 2", "nth": 0})
    click(client, lines, save)
    find(client, lines, {"key": "edit-action:session.rename"})
    assert synthetic_preferences() == before
    click(client, lines, save)
    wait_absent(client, lines, save)
    saved = synthetic_preferences()
    assert saved["user"]["toolbarPins"][0]["icons"] == ["star", "terminal"]
    click(client, lines, manage)
    click(client, lines, {"key": "edit-action:session.rename"})
    drag_below(client, lines, {"key": "reorder-icon-0"}, {"key": "grip-icon-0"}, {"key": "order-icon-1"})
    find(client, lines, {"text": "Placed star: position 2", "nth": 0})
    send_input(client, lines, back, {"type": "key", "name": "Escape"})
    find(client, lines, {"key": "edit-action:session.rename"})
    click(client, lines, {"key": "remove-action:session.rename"})
    click(client, lines, back)
    wait_absent(client, lines, back)
    assert synthetic_preferences() == saved
    click(client, lines, manage)
    click(client, lines, {"key": "remove-action:session.rename"})
    click(client, lines, save)
    wait_absent(client, lines, save)
    assert synthetic_preferences() == before
    print("Packaged Rune verified toolbar icon drafts, save, cancelled removal and unpin.", flush=True)


def drag_below(client, lines, handle, grip, destination):
    left, top, width, height = find(client, lines, grip)["match"]["rect"]
    x2, y2, w2, h2 = find(client, lines, destination)["match"]["rect"]
    source = {"x": left + width / 2, "y": top + height / 2}
    target = {"x": x2 + w2 / 2, "y": y2 + h2 * 0.8}
    send_input(client, lines, handle, {"type": "down", **source})
    send_input(client, lines, handle, {"type": "move", "x": source["x"], "y": source["y"] + 12})
    send_input(client, lines, handle, {"type": "move", **target})
    send_input(client, lines, handle, {"type": "up", **target})


def verify_quick_action_settings(client, lines):
    settings = {"key": "navigator-settings"}
    manage = {"key": "navigator-quick-action-settings"}
    rename = {"key": "reorder-session.rename"}
    grip = {"key": "grip-session.rename"}
    timeline = {"key": "order-session.timeline"}
    new_session = {"key": "show-session.new"}
    save = {"key": "quick-actions-save"}
    cancel = {"key": "quick-actions-cancel"}
    announcement = {"key": "quick-action-order-status"}
    before = synthetic_preferences()
    session_window = find(client, lines, settings)["window"]
    click(client, lines, settings)
    click(client, lines, {"key": "tab-settings-actions", "label": "Quick Actions"})
    verify_pin_manager(client, lines)
    window = find(client, lines, manage)["window"]
    click(client, lines, manage)
    find(client, lines, rename)
    click(client, lines, {"key": "tab-global", "label": "Global"})
    click(client, lines, new_session)
    click(client, lines, cancel)
    wait_absent(client, lines, save)
    assert synthetic_preferences() == before, "Cancel wrote Quick Action settings"

    click(client, lines, manage)
    find(client, lines, rename)
    drag_below(client, lines, rename, grip, timeline)
    find(client, lines, {**announcement, "text": "Placed Rename: position 2"})
    send_input(client, lines, rename, {"type": "key", "name": "Enter"})
    find(client, lines, {**announcement, "text": "Moving Rename: position 2"})
    send_input(client, lines, rename, {"type": "key", "name": "ArrowDown"})
    find(client, lines, {**announcement, "text": "Moving Rename: position 3"})
    send_input(client, lines, rename, {"type": "key", "name": "Escape"})
    find(client, lines, {**announcement, "text": "Reordering cancelled."})
    tap(client, lines, rename)
    send_input(client, lines, rename, {"type": "key", "name": "ArrowDown"}, {"type": "key", "name": "Enter"})
    find(client, lines, {**announcement, "text": "Placed Rename: position 3"})
    click(client, lines, new_session)
    assert synthetic_preferences() == before, "Draft changes wrote Quick Action settings"
    click(client, lines, save)
    find(client, lines, {"text": "Quick Actions saved for Worktree.", "nth": 0})
    after = synthetic_preferences()
    scope = after["worktrees"][os.environ["NAVIGATOR_TEST_PROJECT"]]["behavior"]
    assert scope["quickActionOrder"][:3] == ["session.timeline", "session.copy", "session.rename"], scope
    assert scope["quickActionVisibility"] == {"session.new": False}, scope
    assert after["global"] == before["global"] and after["user"] == before["user"]
    click(client, lines, {"key": "tab-global", "label": "Global"})
    click(client, lines, {"key": "show-session.rename"})
    click(client, lines, save)
    find(client, lines, {"text": "Quick Actions saved for Global.", "nth": 0})
    saved = synthetic_preferences()
    assert saved["global"]["behavior"]["quickActionVisibility"] == {"session.rename": False}
    assert saved["worktrees"] == after["worktrees"] and saved["user"] == after["user"]
    click(client, lines, cancel)
    close_settings = ({"type": "key", "name": "Escape"} if window == session_window
                      else {"type": "key", "name": "w", "cmd": True, "shift": True})
    request(client, lines, "input", {"window": window, "event": close_settings, "awaitFrame": False})
    find(client, lines, {"key": "navigator-search"})
    disclosure = {"key": "navigator-section-quick_actions-toggle"}
    if find(client, lines, disclosure)["match"]["label"].startswith("Expand"):
        click(client, lines, disclosure)
    find(client, lines, {"key": "quick-actions-query"})
    assert_absent(client, lines, {"key": "bookmark-session.new"})
    assert_absent(client, lines, {"key": "bookmark-session.rename"})
    click(client, lines, {"key": "navigator-search"})
    select_search_tab(client, lines, "Actions")
    type_search(client, lines, "New session")
    find(client, lines, {"key": "search-session.new"})
    click(client, lines, {"key": "search-everything-close"})
    print("Packaged Rune Desktop verified scoped Quick Action drafts, pointer and keyboard ordering, and independent Search Everything visibility.", flush=True)


def verify_narrow_panel(client, lines, open_panel, *, already_open=False):
    window = find(client, lines, {"key": "navigator-search"})["window"]
    _, _, original_width, original_height = find(client, lines, {"window": window, "key": "zoomed"})["match"]["rect"]
    narrow = {"text": "Synthetic narrow shell ready", "nth": 0}
    request(client, lines, "window.resize", {"window": window, "width": 660, "height": 820})

    try:
        find(client, lines, narrow, seconds=10)
        if not already_open:
            click(client, lines, open_panel)
        control = find(client, lines, {"key": "navigator-search"})["match"]
        assert "::mobile/" in control["path"] and not control["inert"], control
        x, _, width, _ = control["rect"]
        assert x >= 0 and x + width <= 661, f"Navigator controls overflow the narrow window: {control}"
        verify_skill_density(client, lines)
    finally:
        request(client, lines, "window.resize", {"window": window, "width": original_width, "height": original_height})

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
    def drag(target, dx, dy, *, edge=False):
        left, top, w, h = find(client, lines, target)["match"]["rect"]
        center = {"x": left + w / 2, "y": top + h / 2}
        destination = {"x": 1 if edge else center["x"] + dx, "y": 1 if edge else center["y"] + dy}
        send_input(client, lines, target,
                   {"type": "down", **center}, {"type": "move", **destination}, {"type": "up", **destination})

    drag(move, -60, 44)
    wait_rect(client, lines, floating, [x - 60, y + 44, width, height])
    tap(client, lines, move)
    send_input(client, lines, move, {"type": "key", "name": "ArrowLeft", "shift": True})
    wait_rect(client, lines, floating, [x - 70, y + 44, width, height])
    drag(resize, 24, 28)
    wait_rect(client, lines, floating, [x - 70, y + 44, width + 24, height + 28])
    tap(client, lines, resize)
    send_input(client, lines, resize, {"type": "key", "name": "ArrowRight", "shift": True})
    wait_rect(client, lines, floating, [x - 70, y + 44, width + 34, height + 28])
    drag(move, 0, 0, edge=True)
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


def new_window(client, lines):
    first = find(client, lines, {"key": "navigator-search"})["window"]
    send_input(client, lines, {"key": "navigator-search", "window": first},
               {"type": "key", "name": "n", "cmd": True, "shift": True})
    deadline = time.monotonic() + 10
    while True:
        windows = request(client, lines, "windows", {})["windows"]
        second = next((window["key"] for window in windows if window["key"] != first and window["shown"]), None)
        if second:
            break
        assert time.monotonic() < deadline, "The host did not expose a second window"
        time.sleep(0.1)
    return first, second


def verify_second_window(client, lines, open_panel):
    first, second = new_window(client, lines)
    click(client, lines, {"role": "button", "label": "Resume synthetic Navigator session", "window": second}, wait_enabled=True)
    click(client, lines, {**open_panel, "window": second})
    click(client, lines, {"key": "navigator-search", "window": second})
    find(client, lines, {"key": "search-everything-query", "window": second})
    assert_absent(client, lines, {"key": "search-everything-query", "window": first})
    click(client, lines, {"key": "search-everything-close", "window": second})
    close_second_window(client, lines, first, second)
    print("Packaged Rune Desktop verified independent Navigator panels across two host windows.", flush=True)


def close_second_window(client, lines, first, second):
    request(client, lines, "input", {
        "window": second,
        "event": {"type": "key", "name": "w", "cmd": True, "shift": True},
        "awaitFrame": False,
    })
    deadline = time.monotonic() + 10
    while any(window["key"] == second for window in request(client, lines, "windows", {})["windows"]):
        assert time.monotonic() < deadline, "The second host window did not close"
        time.sleep(0.1)
    find(client, lines, {"key": "navigator-search", "window": first})


def verify_remote_limits(client, lines):
    refresh = {"key": "limits-refresh"}
    reset = {"key": "reset-synthetic-period"}
    model_switch = {"key": "navigator-rune-quota-model"}
    chosen_model = {"text": "Quota fixture model: synthetic/synthetic", "nth": 0}
    find(client, lines, {"text": "Quota fixture catalog ready", "nth": 0})
    if not request(client, lines, "find", chosen_model)["matched"]:
        click(client, lines, model_switch)
    find(client, lines, chosen_model)
    find(client, lines, {"text": "37%", "nth": 0})
    find(client, lines, {"text": "12.35", "nth": 0})
    find(client, lines, {"text": "Reset time unknown", "nth": 0})
    find(client, lines, {**reset, "label": "Synthetic window: Reset in 2m"})
    track, quota, period = same_frame_rects(client, lines, [
        {"key": f"{part}-synthetic-period"} for part in ("quota-track", "quota-fill", "period-fill")
    ])
    assert track[:2] == quota[:2] == period[:2] and track[3] == quota[3] == period[3] == 14, (track, quota, period)
    left, right = same_frame_rects(client, lines, [
        {"key": f"{part}-label-synthetic-period"} for part in ("quota", "period")
    ])
    assert left[1] == right[1] > track[1] + track[3] and left[0] + left[2] < right[0], (track, left, right)
    assert left[0] == track[0] and abs(right[0] + right[2] - track[0] - track[2]) < 1, (track, left, right)
    assert abs(quota[2] - track[2] * 0.37) < 1 and 0 < period[2] <= track[2] * 0.011, (track, quota, period)
    print("Packaged Rune verified overlapping Limits layers.", track, quota, period, flush=True)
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
    session_window = find(client, lines, refresh)["window"]
    click(client, lines, {"key": "navigator-settings"})
    click(client, lines, {"key": "tab-settings-behavior", "label": "Behavior"})
    interval = {"key": "navigator-limits-interval"}
    settings_window = find(client, lines, interval)["window"]
    find(client, lines, {"text": "Every 3 min while Navigator is visible.", "nth": 0})
    before = synthetic_preferences()
    click(client, lines, interval)
    click(client, lines, {"role": "option", "label": "Worktree"})
    prompt = {"key": "plugin-prompt-input"}
    send_input(client, lines, prompt, {"type": "key", "name": "a", "cmd": True}, {"type": "type", "text": "1"})
    click(client, lines, {"key": "plugin-prompt-confirm"})
    find(client, lines, {"text": "Every 1 min while Navigator is visible.", "nth": 0})
    remote_key = json.dumps(["navigator-rune-loader-fixture:synthetic-remote", os.environ["NAVIGATOR_TEST_PROJECT"]], separators=(",", ":"))
    before["worktrees"][remote_key]["behavior"]["limitsRefreshMinutes"] = 1
    assert synthetic_preferences() == before
    click(client, lines, interval)
    click(client, lines, {"role": "option", "label": "Global"})
    send_input(client, lines, prompt, {"type": "key", "name": "a", "cmd": True}, {"type": "type", "text": "1"})
    click(client, lines, {"key": "plugin-prompt-confirm"})
    find(client, lines, {"text": "Global setting saved", "nth": 0})
    before["global"].setdefault("behavior", {})["limitsRefreshMinutes"] = 1
    assert synthetic_preferences() == before
    wait_absent(client, lines, {"text": "Worktree setting saved", "nth": 0})
    click(client, lines, {"key": "tab-settings-mcp", "label": "MCP"})
    click(client, lines, {"key": "navigator-remember-mcp"})
    click(client, lines, {"role": "option", "label": "Worktree"})
    click(client, lines, {"role": "option", "label": "Remember connections"})
    find(client, lines, {"text": "Worktree setting saved", "nth": 0})
    before["worktrees"][remote_key]["behavior"]["persistMcp"] = True
    assert synthetic_preferences() == before
    print("Packaged Rune verified an Electron-format remote Worktree and isolated same-path local settings.", flush=True)
    click(client, lines, {"key": "tab-settings-behavior", "label": "Behavior"})
    click(client, lines, {"key": "navigator-limits-auto"})
    close_settings = ({"type": "key", "name": "Escape"} if settings_window == session_window
                      else {"type": "key", "name": "w", "cmd": True, "shift": True})
    request(client, lines, "input", {"window": settings_window, "event": close_settings, "awaitFrame": False})
    find(client, lines, {"text": "14.35", "nth": 0})
    started = time.monotonic()
    find(client, lines, {"text": "12.35", "nth": 0}, seconds=75)
    assert time.monotonic() - started >= 55, "Limits refreshed before the saved interval"
    assert find(client, lines, reset)["match"]["label"].startswith("Synthetic window: Resets ")
    print("Packaged Rune verified an opted-in one-minute quota read on the selected server.", flush=True)
    click(client, lines, {"key": "navigator-rune-console"}, wait_enabled=True)
    find(client, lines, {"text": "Quota fixture model: synthetic-console/workspace", "nth": 0})
    find(client, lines, {"text": "Sign in to OpenCode Console to view workspace limits.", "nth": 0})
    assert_absent(client, lines, reset)
    print("Packaged Rune verified a signed-out Console workspace on the selected server.", flush=True)
    project = Path(os.environ["NAVIGATOR_TEST_PROJECT"])
    usage = project / "fixture-usage"
    foreign = project / "fixture-foreign"
    usage.touch()
    click(client, lines, refresh, wait_enabled=True)
    budget = {"text": "63 USD left", "nth": 0}
    find(client, lines, budget)
    foreign.touch()
    click(client, lines, refresh, wait_enabled=True)
    find(client, lines, {"text": "Could not read provider limits. Refresh to retry.", "nth": 0})
    assert_absent(client, lines, budget)
    foreign.unlink()
    click(client, lines, {"key": "navigator-rune-console"}, wait_enabled=True)
    find(client, lines, {"text": "Quota fixture model: opencode-go/workspace", "nth": 0})
    prior = ["73%", "61%", "48%"]
    for value in prior:
        find(client, lines, {"text": value, "nth": 0})
    assert_absent(client, lines, budget)
    usage.unlink()
    print("Packaged Rune verified selected-server Console, foreign location rejection and Go via synthetic HTTP.", flush=True)
    for provider, values in [
        ("venice", ["17 requests/min capacity", "9.81 USD", "0 DIEM", "6 BUNDLED_CREDITS"]),
        ("zai-coding-plan", ["64%"]),
        ("kimi-code-plan-cn", ["42%"]),
        ("kimi-code-plan-global", ["58%"]),
        ("chutes", ["75%"]),
        ("ollama-cloud", ["13 USD left", "8.19 USD"]),
        ("huggingface", ["31.52 USD"]),
        ("console", ["70 USD left", "15 USD left"]),
        ("opencode-go", ["80%", "0%", "100%"]),
    ]:
        click(client, lines, {"key": "navigator-rune-next-sample"}, wait_enabled=True)
        find(client, lines, {"text": f"Quota fixture model: synthetic/quota-{provider}", "nth": 0})
        find(client, lines, {"text": f"Fixture {provider} · Updated", "nth": 0})
        for value in values:
            find(client, lines, {"text": value, "nth": 0})
        for value in prior:
            assert_absent(client, lines, {"text": value, "nth": 0})
        prior = values
    print("Packaged Rune verified seven provider snapshots and two workspace projections via synthetic RPC.", flush=True)
    click(client, lines, {"key": "navigator-rune-alt-quota-model"})
    find(client, lines, {"text": "Quota fixture model: synthetic/synthetic-other", "nth": 0})
    wait_absent(client, lines, {"text": "14.35", "nth": 0})
    find(client, lines, {"text": "Synthetic provider rate limited the read.", "nth": 0})
    assert_absent(client, lines, {"text": "31.52 USD", "nth": 0})
    print("Packaged Rune Desktop verified automatic selected-server Limits, model changes, reset display and retry.", flush=True)


def verify_subagent_activity(client, lines):
    child = {"label": "Open Synthetic remote Subagent", "nth": 0}
    active = {"key": "tab-active", "role": "tab", "label": "Active"}
    recent = {"key": "tab-recent", "role": "tab", "label": "Recent"}
    errors = {"key": "tab-errors", "role": "tab", "label": "Errors"}
    toggle_section(client, lines, "subagents")
    find(client, lines, child)
    find(client, lines, active)
    find(client, lines, recent)
    assert_absent(client, lines, errors)
    find(client, lines, {"text": "Idle · run history not observed", "nth": 0})

    click(client, lines, {"key": "navigator-rune-run-subagent"})
    find(client, lines, {"text": "Running ·", "nth": 0})
    click(client, lines, {"key": "subagents-refresh"}, wait_enabled=True)
    find(client, lines, child)
    find(client, lines, {"text": "Retry 2", "nth": 0}, seconds=15)
    failure = {"text": "Failed ·", "nth": 0}
    finished = find(client, lines, failure, seconds=20)["match"]["text"]
    assert re.search(r"\b\d+s$", finished), finished
    click(client, lines, errors)
    find(client, lines, child)
    find(client, lines, {"text": "Synthetic Subagent refused", "nth": 0})
    click(client, lines, recent)
    find(client, lines, child)
    assert find(client, lines, failure)["match"]["text"] == finished
    query = {"key": "subagents-query"}
    show_sidebar_field(client, lines, query)
    enter_filter(client, lines, query, "synthetic missing subagent")
    wait_absent(client, lines, errors)
    assert_absent(client, lines, child)
    find(client, lines, active)
    find(client, lines, recent)
    send_input(client, lines, query, {"type": "key", "name": "a", "cmd": True}, {"type": "key", "name": "Backspace"})
    find(client, lines, errors)
    find(client, lines, child)
    toggle_section(client, lines, "subagents")
    print("Packaged Rune Desktop verified native Subagent Active, Recent, and Errors tabs with timing and retry events.", flush=True)


def verify_codex(client, lines):
    click(client, lines, {"key": "select-codex"}, wait_enabled=True)
    link = {"key": "limits-link-codex"}
    review = {"text": "Link Codex account?", "nth": 0}
    find(client, lines, link)
    click(client, lines, link)
    find(client, lines, review)
    find(client, lines, {"text": "synthetic-account", "nth": 0})
    click(client, lines, {"role": "button", "label": "Cancel", "nth": 0})
    wait_absent(client, lines, review)
    assert not synthetic_preferences()["user"].get("codexAccountBindings")
    click(client, lines, link)
    click(client, lines, {"role": "button", "label": "Link account", "nth": 0})
    find(client, lines, {"text": "1234.57", "nth": 0})
    click(client, lines, {"key": "limits-banked-resets"})
    for text in ("3 available", "Expiring credit", "Expired credit", "Expiry not supplied by the provider"):
        find(client, lines, {"text": text, "nth": 0})
    credit = {"key": "review-0", "label": "Review Expiring credit"}
    assert find(client, lines, {"key": "expiry-0"})["match"]["rect"][2] > 100
    assert_absent(client, lines, {"key": "expiry-2"})
    details = {"text": "Synthetic provider grant details", "nth": 0}
    assert_absent(client, lines, details)
    click(client, lines, {"key": "details-0"})
    find(client, lines, details)
    click(client, lines, {"key": "details-0"})
    wait_absent(client, lines, details)
    click(client, lines, credit)
    click(client, lines, {"role": "button", "label": "Cancel", "nth": 0})
    click(client, lines, {"key": "limits-banked-resets"})
    click(client, lines, credit)
    click(client, lines, {"role": "button", "label": "Use one credit", "nth": 0})
    pending = {"role": "button", "label": "Banked Resets (pending)", "nth": 0}
    click(client, lines, pending)
    click(client, lines, {"role": "option", "label": "Review pending reset", "nth": 0})
    click(client, lines, {"role": "button", "label": "Reconcile attempt", "nth": 0})
    find(client, lines, {"role": "button", "label": "Banked Resets (3)", "nth": 0})
    print("Packaged Rune verified local Codex binding, Credits and reset reconciliation.", flush=True)


def verify_native(client, lines):
    open_panel = {"role": "button", "label": "Open native Navigator panel"}
    local_only = {"text": "synthetic-local-only-mcp", "nth": 0}
    remote_only = {"text": "synthetic-remote-only-mcp", "nth": 0}
    connect = {"key": "connection-synthetic-shared-mcp", "label": "Connect synthetic-shared-mcp"}
    disconnect = {"key": "connection-synthetic-shared-mcp", "label": "Disconnect synthetic-shared-mcp"}
    click(client, lines, open_panel)
    for step in range(1, 8):
        find(client, lines, {"text": f"Navigator guide · {step} of 7", "nth": 0})
        if step == 7:
            find(client, lines, {"key": "guide-sections"})
        click(client, lines, {"key": "guide-next"})
    wait_absent(client, lines, {"key": "guide-next"})
    assert synthetic_preferences()["user"]["onboardingCompleted"] is True
    print("Packaged Rune verified the seven first-run guide pages.", flush=True)
    verify_sidebar_layout(client, lines)
    verify_permissions_settings(client, lines)
    find(client, lines, local_only)
    find(client, lines, {"text": "Synthetic bookmarked group", "nth": 0})
    find(client, lines, {"text": "Disconnected · Code Mode", "nth": 0})
    find(client, lines, {"text": "To enable Todo in server settings", "nth": 0})
    setup = {"key": "todo-setup"}
    source = {"role": "option", "label": str(Path(os.environ["NAVIGATOR_TEST_PROJECT"]).parent / "config/opencode/opencode.json")}
    config = Path(source["label"])
    original = config.read_bytes()
    click(client, lines, setup)
    click(client, lines, source)
    find(client, lines, {"text": "Enable Todo manually", "nth": 0})
    click(client, lines, {"role": "button", "label": "Cancel", "nth": 0})
    wait_absent(client, lines, {"text": "Enable Todo manually", "nth": 0})
    click(client, lines, setup)
    click(client, lines, source)
    click(client, lines, {"role": "button", "label": "Copy setting", "nth": 0})
    find(client, lines, {"text": "Todo setting copied", "nth": 0})
    assert config.read_bytes() == original
    print("Packaged Rune verified Todo source selection, manual preview, cancel and copy without a write.", flush=True)
    routing = {"key": "routing-synthetic-local-only-mcp"}
    for label in ("Cancel", "Copy routing setting"):
        click(client, lines, routing)
        find(client, lines, {"text": "Code Mode → Direct", "nth": 0})
        click(client, lines, {"role": "button", "label": label, "nth": 0})
        wait_absent(client, lines, {"text": "Review MCP routing", "nth": 0})
    find(client, lines, {"text": "Routing setting copied", "nth": 0})
    assert config.read_bytes() == original
    print("Packaged Rune verified routing preview, cancellation and copy without file changes.", flush=True)
    find(client, lines, {"key": "connection-synthetic-local-only-mcp", "label": "Disconnect synthetic-local-only-mcp"})
    find(client, lines, connect)
    print("Packaged Rune Desktop verified Worktree MCP restoration overriding the Global state at startup.", flush=True)
    verify_codex(client, lines)
    find(client, lines, {"text": "1 completed of 4", "nth": 0})
    find(client, lines, {"text": "Synthetic completed task", "nth": 0})
    assert_absent(client, lines, {"text": "Synthetic pending task", "nth": 0})
    verify_todo_refresh(client, lines)
    verify_todo_filters(client, lines)
    verify_skill_filter(client, lines)
    verify_sidebar_scroll(client, lines)
    find(client, lines, {"label": "Open Synthetic direct Subagent", "nth": 0})
    assert_absent(client, lines, {"label": "Open Synthetic nested Subagent", "nth": 0})
    review_skill = {"role": "button", "label": "Review Skill synthetic-rune-skill"}
    verify_skill_density(client, lines)
    click(client, lines, review_skill)
    review_title = {"text": "Activate synthetic-rune-skill?", "nth": 0}
    find(client, lines, review_title)
    find(client, lines, {"text": "This long description belongs in the review dialog.", "nth": 0})
    find(client, lines, {"text": "SKILL.md", "nth": 0})
    click(client, lines, {"role": "button", "label": "Cancel", "nth": 0})
    wait_absent(client, lines, review_title)
    print("Packaged Rune Desktop verified compact Skill rows and the full description and source in review.", flush=True)
    click(client, lines, {"role": "button", "label": "Open Todo archive"})
    find(client, lines, {"text": "No archived tasks for this session.", "nth": 0})
    close_archive = {"role": "button", "label": "Close Todo archive"}
    click(client, lines, close_archive)
    wait_absent(client, lines, close_archive)
    verify_execute_details(client, lines)
    verify_search(client, lines)
    verify_search_keyboard(client, lines)
    verify_native_quick_actions(client, lines)
    verify_narrow_panel(client, lines, open_panel)
    verify_second_window(client, lines, open_panel)
    click(client, lines, {"role": "button", "label": "Refresh MCP"})
    find(client, lines, local_only)
    assert_absent(client, lines, remote_only)

    click(client, lines, {"role": "button", "label": "Open synthetic remote session"})
    find(client, lines, {"text": "Synthetic Rune remote session", "nth": 0})
    click(client, lines, open_panel)
    toggle_section(client, lines, "mcp")
    find(client, lines, remote_only)
    verify_remote_limits(client, lines)
    assert_absent(client, lines, local_only)
    assert_absent(client, lines, {"text": "Synthetic completed task", "nth": 0})
    assert_absent(client, lines, {"label": "Open Synthetic direct Subagent", "nth": 0})
    assert_absent(client, lines, review_skill)
    assert_absent(client, lines, {"role": "button", "label": "Execute details: lookup · catalog → list"})
    verify_subagent_activity(client, lines)
    click(client, lines, {"key": "navigator-mcp-presets"})
    click(client, lines, {"key": "preview-preset-Synthetic MCP"})
    find(client, lines, {"text": "Scope: Worktree", "nth": 0})
    find(client, lines, {"text": "Connection states will be remembered", "nth": 0})
    click(client, lines, {"key": "preset-apply"}, wait_enabled=True)
    find(client, lines, disconnect)
    remote_key = json.dumps(["navigator-rune-loader-fixture:synthetic-remote", os.environ["NAVIGATOR_TEST_PROJECT"]], separators=(",", ":"))
    def remote_state():
        return synthetic_preferences()["worktrees"][remote_key]["mcp"]["synthetic-shared-mcp"]

    assert remote_state() == "enabled"
    click(client, lines, disconnect)
    find(client, lines, connect)
    assert remote_state() == "disabled"
    click(client, lines, connect)
    find(client, lines, {"label": "synthetic-shared-mcp: Changing connection", "nth": 0})
    assert_absent(client, lines, connect)
    # Pending starts before the helper reads the Worktree. Leaving before
    # persistence deliberately cancels that write on a stale route.
    deadline = time.monotonic() + 5
    while remote_state() != "enabled":
        assert time.monotonic() < deadline, "The selected remote Worktree did not record Connect"
        time.sleep(0.03)

    click(client, lines, {"role": "button", "label": "Return to synthetic local session"})
    find(client, lines, local_only)
    find(client, lines, connect)
    assert_absent(client, lines, remote_only)
    assert_absent(client, lines, {"text": "Synthetic provider rate limited the read.", "nth": 0})

    click(client, lines, {"role": "button", "label": "Open synthetic remote session"})
    find(client, lines, remote_only)
    find(client, lines, disconnect)
    run_search_action(client, lines, "messages.copy", "Copy last response")
    click(client, lines, {"role": "button", "label": "Copy text", "nth": 0})
    find(client, lines, {"text": "Session text copied", "nth": 0})
    click(client, lines, {"key": "navigator-search"})
    query = {"key": "search-everything-query"}
    tap(client, lines, query)
    send_input(client, lines, query, {"type": "key", "name": "a", "cmd": True}, {"type": "key", "name": "v", "cmd": True})
    # Rune puts the field key on the wrapper and the actual value on its input.
    wrapper = find(client, lines, query)["match"]["path"]
    pasted = find(client, lines, {"role": "textbox", "text": "Synthetic remote answer"})["match"]
    assert pasted["path"].startswith(wrapper + "/") and pasted["text"] == "Synthetic remote answer", pasted
    click(client, lines, {"key": "search-everything-close"})
    print("Packaged Rune verified the remote response through a clipboard round trip.", flush=True)
    click(client, lines, disconnect)
    find(client, lines, connect)
    run_search_action(client, lines, "session.compact", "Compact")
    click(client, lines, {"key": "navigator-search"})
    find(client, lines, {"key": "search-session.compact"})
    assert_absent(client, lines, {"key": "search-session.new"})
    type_search(client, lines, "")
    select_search_tab(client, lines, "Actions")
    click(client, lines, {"key": "search-session.new"})
    find(client, lines, {"text": "Synthetic remote draft ready", "nth": 0})
    assert_absent(client, lines, {"key": "search-everything-query"})
    assert_absent(client, lines, {"key": "navigator-search"})
    click(client, lines, {"role": "button", "label": "Resume synthetic Navigator session"}, wait_enabled=True)
    find(client, lines, local_only)
    print("Packaged Rune Desktop verified routed MCP mutations, Todo and archive, and direct Subagent discovery.", flush=True)
    verify_timeline_actions(client, lines)
    verify_float(client, lines, open_panel)
    verify_loading_body(client, lines)
    verify_presets(client, lines)
    verify_global_preset(client, lines)
    verify_preset_management(client, lines)
    def fixture_events():
        tree = request(client, lines, "tree", {})["tree"]
        return next((line.strip() for line in json.dumps(tree, indent=2).splitlines() if "Fixture events:" in line), "unavailable")

    print("Before profile:", fixture_events(), flush=True)
    verify_project_profile(client, lines)
    verify_search_bookmarks(client, lines)
    verify_sidebar_groups(client, lines)
    print("After bookmarks and groups:", fixture_events(), flush=True)
    verify_quick_action_settings(client, lines)
    verify_code_mode_placement(client, lines)
    verify_portable_settings(client, lines)


def verify_search_scroll(client, lines):
    click(client, lines, {"key": "seed-catalog"})
    find(client, lines, {"key": "seed-catalog", "label": "Catalog seeded"})
    window = find(client, lines, {"key": "navigator-search"})["window"]
    _, _, width, height = find(client, lines, {"window": window, "key": "zoomed"})["match"]["rect"]
    request(client, lines, "window.resize", {"window": window, "width": width, "height": 480})
    click(client, lines, {"key": "navigator-search"})
    type_search(client, lines, "")
    select_search_tab(client, lines, "Skills")
    marker = {"role": "button", "label": "Review synthetic-scroll-08"}
    scrolled = scroll_marker(client, lines, {"key": "search-results-Skills"}, marker)
    select_search_tab(client, lines, "MCP")
    find(client, lines, {"key": "search-connection-synthetic-shared-mcp"})
    server = {"key": "search-connection-scroll-server-4"}
    server_scroll = scroll_marker(client, lines, {"key": "search-results-MCP"}, server, 105)
    select_search_tab(client, lines, "Subagents")
    child = {"role": "button", "label": "Open Subagent Scroll child 8"}
    child_scroll = scroll_marker(client, lines, {"key": "search-results-Subagents"}, child, 173)
    select_search_tab(client, lines, "Actions")
    assert_absent(client, lines, marker)
    assert settled_marker(client, lines, {"key": "search-results-Skills"})[3] <= 1
    action = {"key": "search-session.fork"}
    actions_scrolled = scroll_marker(client, lines, {"key": "search-results-Actions"}, action, 65)
    select_search_tab(client, lines, "Skills")
    assert_absent(client, lines, action)
    wait_rect(client, lines, marker, scrolled)
    click(client, lines, {"key": "search-everything-refresh"}, wait_enabled=True)
    wait_rect(client, lines, marker, scrolled)
    select_search_tab(client, lines, "MCP")
    wait_rect(client, lines, server, server_scroll)
    select_search_tab(client, lines, "Subagents")
    wait_rect(client, lines, child, child_scroll)
    select_search_tab(client, lines, "Actions")
    wait_rect(client, lines, action, actions_scrolled)
    click(client, lines, {"key": "search-everything-close"})
    wait_absent(client, lines, {"key": "search-everything-close"})
    request(client, lines, "window.resize", {"window": window, "width": width, "height": height})
    print("Packaged Rune verified independent scroll across all four search tabs and refresh.", flush=True)


def verify_toolbar_overflow(client, lines):
    settings = {"key": "navigator-settings"}
    session_window = find(client, lines, settings)["window"]
    toolbar = {"key": "navigator-pins"}
    resize = {"key": "navigator-rune-resize"}
    pins = [{"key": f"pin-action:session.{name}"} for name in ("list", "new", "first")]
    skill = {"role": "button", "label": "Lookup · synthetic-rune-skill"}
    more = {"key": "pins-more"}
    widths = []
    for _ in range(2):
        click(client, lines, resize)
        bounds, *buttons = same_frame_rects(client, lines, [toolbar, *pins, skill])
        widths.append(bounds[2])
        for x, y, w, h in buttons:
            assert bounds[0] <= x and x + w <= bounds[0] + bounds[2] + 1, (bounds, buttons)
            assert bounds[1] <= y and y + h <= bounds[1] + bounds[3] + 1, (bounds, buttons)
        for a, b in zip(buttons, buttons[1:]):
            assert a[0] + a[2] <= b[0] or a[1] + a[3] <= b[1], buttons
        assert buttons[-1][1] > buttons[0][1], buttons
        assert_absent(client, lines, more)
    assert abs(widths[0] - widths[1]) >= 30, widths
    click(client, lines, settings)
    click(client, lines, {"key": "tab-settings-actions"})
    window = find(client, lines, {"key": "navigator-toolbar"})["window"]
    click(client, lines, {"key": "navigator-toolbar"})
    handle = {"key": "reorder-action:session.list"}
    drag_below(client, lines, handle, {"key": "grip-action:session.list"}, {"key": "order-action:session.new"})
    find(client, lines, {"text": "Placed Sessions: position 2", "nth": 0})
    tap(client, lines, handle)
    send_input(client, lines, handle, {"type": "key", "name": "ArrowDown"}, {"type": "key", "name": "Enter"})
    find(client, lines, {"text": "Placed Sessions: position 3", "nth": 0})
    click(client, lines, {"key": "pins-save"})
    wait_absent(client, lines, {"key": "pins-save"})
    click(client, lines, {"key": "tab-settings-behavior"})
    click(client, lines, {"key": "navigator-overflow"})
    click(client, lines, {"role": "option", "label": "Worktree"})
    click(client, lines, {"role": "option", "label": "One row with More"})
    find(client, lines, {"text": "Worktree setting saved", "nth": 0})
    event = ({"type": "key", "name": "Escape"} if window == session_window
             else {"type": "key", "name": "w", "cmd": True, "shift": True})
    request(client, lines, "input", {"window": window, "event": event, "awaitFrame": False})
    find(client, lines, more)
    bounds, first, last = same_frame_rects(client, lines, [toolbar, pins[1], more])
    assert first[1] == last[1] and first[0] + first[2] <= last[0], (first, last)
    assert last[0] + last[2] <= bounds[0] + bounds[2] + 1, (bounds, last)
    assert_absent(client, lines, skill)
    click(client, lines, more)
    click(client, lines, {"role": "option", "label": skill["label"]})
    prompt = {"text": "Activate synthetic-rune-skill?", "nth": 0}
    find(client, lines, prompt)
    click(client, lines, {"role": "button", "label": "Cancel", "nth": 0})
    wait_absent(client, lines, prompt)
    print("Packaged Rune verified wrapped button bounds, shortcut ordering and Worktree More.", flush=True)


def verify_restart(client, lines):
    # Wait for the local endpoint before routing. The restored panel can
    # already have opened its modal by the time the Inspector sees the tab.
    notes = {"text": f"Navigator {os.environ['NAVIGATOR_TEST_PREVIOUS']} → {os.environ['NAVIGATOR_TEST_CURRENT']}", "nth": 0}
    resume = {"key": "navigator-rune-resume"}
    find(client, lines, resume)
    early = False
    deadline = time.monotonic() + 30
    while True:
        assert time.monotonic() < deadline, "Local session did not become available after restart"
        if request(client, lines, "find", notes)["matched"]:
            assert not early, "Upgrade notes appeared twice"
            click(client, lines, {"role": "button", "label": "OK", "nth": 0})
            wait_absent(client, lines, notes)
            early = True
        start = {"key": "start-local"}
        target = start if request(client, lines, "find", start)["matched"] else resume
        try:
            click(client, lines, target)
            if target == resume:
                break
            wait_absent(client, lines, start)
        except InspectorError as error:
            if error.code != -32008 or time.monotonic() >= deadline:
                print("Restore target:", request(client, lines, "find", target), flush=True)
                raise
            time.sleep(0.2)
    opener = {"role": "button", "label": "Open native Navigator panel"}
    find(client, lines, opener)
    if not request(client, lines, "find", notes)["matched"] and not request(client, lines, "find", {"key": "pin-action:session.list"})["matched"]:
        try:
            click(client, lines, opener)
        except InspectorError as error:
            if error.code != -32008 or not request(client, lines, "find", notes)["matched"]:
                raise
            print("Packaged Rune restored the panel and opened upgrade notes before the click.", flush=True)
    if not early:
        find(client, lines, notes)
        click(client, lines, {"role": "button", "label": "OK", "nth": 0})
        wait_absent(client, lines, notes)
    assert_absent(client, lines, notes)
    print("Packaged Rune verified upgrade notes from a simulated prior version.", flush=True)
    pin = {"key": "pin-action:session.list"}
    find(client, lines, pin)
    assert_absent(client, lines, {"key": "pins-more"})
    # Inspector label matching also accepts the longer unavailable label during startup.
    lookup = {"role": "button", "label": "Lookup · synthetic-rune-skill"}
    deadline = time.monotonic() + 15
    while find(client, lines, lookup)["match"]["label"] != lookup["label"]:
        assert time.monotonic() < deadline, "The exact pinned Skill did not become available"
        time.sleep(0.05)
    click(client, lines, lookup)
    find(client, lines, {"text": "Activate synthetic-rune-skill?", "nth": 0})
    click(client, lines, {"role": "button", "label": "Cancel", "nth": 0})
    wait_absent(client, lines, {"text": "Activate synthetic-rune-skill?", "nth": 0})
    print("Packaged Rune verified private toolbar pins and a cancelled Skill activation.", flush=True)
    find(client, lines, {"text": "synthetic-local-only-mcp", "nth": 0})
    click(client, lines, {"key": "limits-refresh"}, wait_enabled=True)
    find(client, lines, {"text": "1234.57", "nth": 0})
    find(client, lines, {"key": "limits-banked-resets"})
    assert_absent(client, lines, {"key": "navigator-section-lsp-toggle"})
    assert_absent(client, lines, {"key": "guide-next"})
    todo = find(client, lines, {"key": "navigator-section-todo-toggle"})["match"]["rect"]
    limits = find(client, lines, {"key": "navigator-section-limits-toggle"})["match"]["rect"]
    assert todo[1] < limits[1], (todo, limits)
    assert_absent(client, lines, {"text": "Link Codex account?", "nth": 0})
    print("Packaged Rune verified the saved Codex binding after restart.", flush=True)
    assert_absent(client, lines, {"key": "mcp-code-mode"})
    find(client, lines, {"key": "navigator-section-code_mode-toggle"})
    find(client, lines, {"key": "mcp-group-Synthetic bookmarked group"})
    overflow = {"key": "mcp-show-more"}
    hidden = {"key": "connection-synthetic-shared-mcp"}
    find(client, lines, {**overflow, "label": "Show 17 more"})
    assert_absent(client, lines, hidden)
    switch = {"key": "mcp-group-Synthetic bookmarked group-connection"}
    click(client, lines, {**switch, "label": "Connect MCP group Synthetic bookmarked group"}, wait_enabled=True)
    find(client, lines, {**switch, "label": "Disconnect MCP group Synthetic bookmarked group"})
    assert_absent(client, lines, hidden)
    click(client, lines, {"key": "navigator-search"})
    select_search_tab(client, lines, "MCP")
    type_search(client, lines, "synthetic-shared-mcp")
    find(client, lines, {"key": "search-connection-synthetic-shared-mcp", "label": "Disconnect synthetic-shared-mcp"})
    click(client, lines, {"key": "search-everything-close"})
    click(client, lines, overflow)
    find(client, lines, hidden)
    click(client, lines, {**overflow, "label": "Show less"})
    wait_absent(client, lines, hidden)
    print("Packaged Rune Desktop verified Worktree list limits, expansion, full-bucket MCP changes and the complete Search Everything catalog.", flush=True)
    for label in ('Enable plugin "Navigator Rune loader fixture"?', 'Enable plugin "OpenCode Navigator"?'):
        assert_absent(client, lines, {"text": label, "nth": 0})
    print("Packaged Rune Desktop reused explicit trust and reopened Navigator after a process restart.", flush=True)
    verify_toolbar_overflow(client, lines)
    verify_search_scroll(client, lines)
    session_window = find(client, lines, {"key": "navigator-settings"})["window"]
    click(client, lines, {"key": "navigator-settings"})
    click(client, lines, {"key": "tab-settings-about"})
    managed = Path(os.environ["HOME"]) / "managed"
    local = managed / "config/opencode"
    data = managed / "data/opencode-navigator"
    upcoming = os.environ["NAVIGATOR_TEST_NEXT"]
    offer = {"key": "navigator-update", "label": f"Update to {upcoming}"}
    auto = {"key": "navigator-auto-update"}
    find(client, lines, offer)
    assert not (data / "automatic-updates").exists()
    click(client, lines, auto)
    click(client, lines, {"role": "button", "label": "Enable automatic updates", "nth": 0})
    click(client, lines, auto, wait_enabled=True)
    find(client, lines, offer)
    click(client, lines, offer, wait_enabled=True)
    click(client, lines, {"role": "button", "label": "Cancel", "nth": 0})
    assert not (data / "rune" / upcoming).exists()
    assert (data / "automatic-updates").read_text() == "disabled\n"
    click(client, lines, offer, wait_enabled=True)
    click(client, lines, {"role": "button", "label": "Install update", "nth": 0})
    find(client, lines, {"text": f"Installed {upcoming}. Restart", "nth": 0})
    pin = f"opencode-navigator@{upcoming}"
    assert json.loads((local / "cli.json").read_text())["plugins"][0]["package"] == pin
    assert json.loads((local / "opencode.json").read_text())["plugin"] == [pin, str(data / "rune" / upcoming)]
    assert (data / "rune" / upcoming / "init.js").is_file()
    print("Packaged Rune verified automatic checks, opt-in, cancellation and confirmed three-component update.", flush=True)
    click(client, lines, {"label": "Extensions", "nth": 0})
    click(client, lines, {"key": "settings-extensions-tab-plugins"})
    reload = {"key": "plugin-reload-opencode-navigator-rune"}
    settings_window = find(client, lines, reload)["window"]
    click(client, lines, reload)
    find(client, lines, reload)
    assert_absent(client, lines, {"text": 'Enable plugin "OpenCode Navigator"?', "nth": 0})
    close_settings = (
        {"type": "key", "name": "Escape"} if settings_window == session_window
        else {"type": "key", "name": "w", "cmd": True, "shift": True}
    )
    request(client, lines, "input", {"window": settings_window, "event": close_settings, "awaitFrame": False})
    find(client, lines, {"key": "navigator-search"})
    find(client, lines, {"text": "synthetic-local-only-mcp", "nth": 0})
    find(client, lines, {"key": "mcp-group-Synthetic bookmarked group"})
    print("Packaged Rune Desktop reopened Navigator after the host's Extensions → Plugins reload.", flush=True)
    before = synthetic_preferences()
    click(client, lines, {"key": "navigator-rune-route-remote"}, wait_enabled=True)
    find(client, lines, {"key": "navigator-rune-route-local"})
    find(client, lines, {"label": "Lookup · synthetic-rune-skill · Skill source unavailable or ambiguous", "nth": 0})
    click(client, lines, {"key": "navigator-search"})
    select_search_tab(client, lines, "MCP")
    type_search(client, lines, "synthetic-")
    find(client, lines, {"key": "search-connection-synthetic-remote-only-mcp"})
    find(client, lines, {"key": "search-connection-synthetic-shared-mcp", "label": "Connect synthetic-shared-mcp"})
    assert_absent(client, lines, {"key": "search-connection-synthetic-local-only-mcp"})
    click(client, lines, {"key": "search-everything-close"})
    click(client, lines, {"key": "navigator-rune-route-local"})
    find(client, lines, {"text": "synthetic-local-only-mcp", "nth": 0})
    find(client, lines, {**switch, "label": "Disconnect MCP group Synthetic bookmarked group"})
    assert synthetic_preferences() == before, "Restore must not rewrite either Worktree"
    click(client, lines, {"key": "reopen-address"}, wait_enabled=True)
    find(client, lines, {"key": "open-address-panel"})
    if not request(client, lines, "find", {"key": "navigator-settings"})["matched"]:
        click(client, lines, {"key": "open-address-panel"})
    click(client, lines, {"key": "navigator-search"})
    select_search_tab(client, lines, "MCP")
    type_search(client, lines, "synthetic-remote-only-mcp")
    find(client, lines, {"key": "search-connection-synthetic-remote-only-mcp", "label": "Connect synthetic-remote-only-mcp"})
    click(client, lines, {"key": "search-everything-close"})
    click(client, lines, {"key": "navigator-settings"})
    click(client, lines, {"key": "tab-settings-behavior"})
    find(client, lines, {"text": "Every 7 min while Navigator is visible.", "nth": 0})
    assert synthetic_preferences() == before, "Address restore rewrote preferences"
    print("Packaged Rune restored the address Worktree interval and disconnected a drifted MCP after restart.", flush=True)


def verify_changed_plugin(client, lines):
    prompt = {"text": 'Enable plugin "OpenCode Navigator"?', "nth": 0}
    find(client, lines, prompt)
    click(client, lines, {"key": "plugin-trust-later"})
    wait_absent(client, lines, prompt)
    click(client, lines, {"role": "button", "label": "Resume synthetic Navigator session"}, wait_enabled=True)
    click(client, lines, {"role": "button", "label": "Open native Navigator panel"})
    assert_absent(client, lines, {"role": "button", "label": "Navigator Settings"})
    assert_absent(client, lines, {"text": "synthetic-local-only-mcp", "nth": 0})
    print("Packaged Rune Desktop withheld the changed plugin after trust was deferred.", flush=True)


def verify_loading_body(client, lines):
    # Hold only one catalog per fresh window so the host can still run the
    # preferences helper and fetch the initial Worktree layout.
    for section in ("skills", "mcp", "subagents"):
        verify_loading_window(client, lines, section)
    verify_loading_window(client, lines, "skills", narrow=True)


def verify_skill_refresh(client, lines, window, project):
    row = {"role": "button", "label": "Review Skill remote-lookup", "window": window}
    refresh = {"key": "skills-refresh", "window": window}
    failure = {"text": "Could not refresh Skills.", "window": window, "nth": 0}
    missing = {"text": "Could not load Skills.", "window": window, "nth": 0}
    find(client, lines, row)
    empty = {"text": "No Skills in this workspace.", "window": window, "nth": 0}
    for name, message in (("fail-skills", failure), ("foreign-skills", missing), ("empty-skills", empty)):
        marker = Path(project) / name
        marker.touch(exist_ok=False)
        try:
            click(client, lines, refresh, wait_enabled=True)
            find(client, lines, message, seconds=10)
            assert_absent(client, lines, {"text": "foreign-skill", "window": window, "nth": 0})
            assert_absent(client, lines, {"key": "loading-skills", "window": window})
            if name == "fail-skills":
                find(client, lines, row)
            else:
                assert_absent(client, lines, row)
        finally:
            marker.unlink()
    click(client, lines, refresh, wait_enabled=True)
    find(client, lines, row)
    wait_absent(client, lines, missing)
    print("Packaged Rune retained Skills on error, rejected a foreign catalog and recovered on retry.", flush=True)


def verify_shared_history(client, lines, window, project, section):
    task = {"text": "History checkpoint", "nth": 0, "window": window}
    activity = {"label": "Execute details:", "nth": 0, "window": window}
    refresh = {"key": "execute-refresh", "window": window}
    for mode in ("loaded", "fail", "empty", "loaded"):
        marker = Path(project) / f"{mode}-history"
        marker.touch(exist_ok=False)
        try:
            click(client, lines, refresh, wait_enabled=True)
            if mode == "loaded":
                find(client, lines, task, seconds=8)
                find(client, lines, activity, seconds=8)
            elif mode == "fail":
                find(client, lines, {"text": "Could not read Execute activity.", "nth": 0, "window": window})
                find(client, lines, {"text": "Could not refresh Todo.", "nth": 0, "window": window})
                find(client, lines, task)
            else:
                find(client, lines, {"text": "No observed Execute runs in this view.", "nth": 0, "window": window})
                find(client, lines, {"text": "No matching tasks.", "nth": 0, "window": window})
                assert_absent(client, lines, task)
                assert_absent(client, lines, activity)
            for name in ("todo", "code_mode"):
                assert_absent(client, lines, {"key": f"loading-{name}", "window": window})
        finally:
            marker.unlink()
    print("Packaged Rune verified Todo and Execute failure, empty history and recovery:", section, flush=True)


def verify_todo_configuration(client, lines, window, project):
    task = {"text": "History checkpoint", "nth": 0, "window": window}
    setup = {"key": "todo-setup", "window": window}
    refresh = {"key": "todo-refresh", "window": window}
    error = {"text": "Could not read Todo configuration.", "nth": 0, "window": window}
    history = Path(project) / "loaded-history"
    history.touch(exist_ok=False)
    try:
        for name in ("failed-todo-config", None, "enabled-todo", None):
            marker = Path(project) / name if name else None
            if marker:
                marker.touch(exist_ok=False)
            try:
                click(client, lines, refresh, wait_enabled=True)
                if name == "failed-todo-config":
                    find(client, lines, error)
                elif name:
                    wait_absent(client, lines, setup)
                    wait_absent(client, lines, error)
                else:
                    find(client, lines, setup)
                if name:
                    assert_absent(client, lines, setup)
                find(client, lines, task)
                find(client, lines, {"key": "todo-archive", "window": window})
                assert_absent(client, lines, {"key": "loading-todo", "window": window})
            finally:
                if marker:
                    marker.unlink()
    finally:
        history.unlink()
    print("Packaged Rune retained Todo history across configuration failure, synthetic enablement and recovery.", flush=True)


def verify_loading_window(client, lines, section, narrow=False):
    first, second = new_window(client, lines)
    project = os.environ["NAVIGATOR_TEST_PROJECT"]
    marker = Path(project) / ("hold-history" if section == "skills" else f"hold-{section}")
    state = Path(os.environ["XDG_STATE_HOME"]) / "opencode" / "opencode-pretty-sidebar" / "preferences.json"
    remote = json.dumps(["navigator-rune-loader-fixture:synthetic-remote", project], separators=(",", ":"))
    prefs = synthetic_preferences()
    scope = prefs["worktrees"][remote]
    original = scope.get("layout")
    pins = prefs["user"].get("toolbarPins")
    lookup = {"role": "button", "label": "Lookup · remote-lookup", "window": second}
    if section == "skills":
        source = Path(project).parent / "remote/config/opencode/skills/remote-lookup/SKILL.md"
        prefs["user"]["toolbarPins"] = [{"kind": "skill", "location": str(source), "name": "remote-lookup",
                                         "icon": "bolt", "icons": [], "text": "Lookup"}]
    scope["layout"] = {"expanded": dict.fromkeys(["skills", "mcp", "subagents", "code_mode", "quick_actions"], True)}
    original_behavior = scope["behavior"].copy()
    scope["behavior"]["codeModePlacement"] = "mcp" if section == "mcp" else "section"
    state.write_text(json.dumps(prefs))
    marker.touch(exist_ok=False)
    try:
        click(client, lines, {"key": "resume-remote-history", "window": second}, wait_enabled=True)
        if narrow:
            _, _, width, height = find(client, lines, {"window": second, "key": "zoomed"})["match"]["rect"]
            request(client, lines, "window.resize", {"window": second, "width": 660, "height": 820})
            find(client, lines, {"text": "Synthetic narrow shell ready", "window": second, "nth": 0})
        if section == "mcp":
            click(client, lines, {"key": "navigator-rune-quota-model", "window": second}, wait_enabled=True)
            find(client, lines, {"text": "Quota fixture model: synthetic/synthetic", "nth": 0, "window": second})
        click(client, lines, {"role": "button", "label": "Open native Navigator panel", "window": second})
        find(client, lines, {"key": f"navigator-section-{section}-body", "window": second}, seconds=12)
        mask = settled_marker(client, lines, {"key": f"loading-{section}-filter", "window": second})
        assert_absent(client, lines, {"key": f"{section}-query", "window": second})
        find(client, lines, {"key": "quick-actions-query", "window": second})
        if section == "subagents":
            agent_tabs = settled_marker(client, lines, {"key": "loading-subagents-tabs", "window": second})
            heading = {"key": "navigator-section-subagents-toggle", "window": second}
            click(client, lines, {**heading, "label": "Collapse Subagents"})
            wait_absent(client, lines, {"key": "navigator-section-subagents-body", "window": second})
            click(client, lines, {**heading, "label": "Expand Subagents"})
            find(client, lines, {"key": "subagents-query", "window": second})
            assert_absent(client, lines, {"key": "loading-subagents", "window": second})
        if section == "mcp":
            find(client, lines, {"key": "loading-limits", "window": second}, seconds=5)
            assert_absent(client, lines, {"key": "reset-synthetic-period", "window": second})
            find(client, lines, {"key": "mcp-code-mode", "window": second}, seconds=4)
            find(client, lines, {"key": "execute-tabs", "window": second}, seconds=4)
            find(client, lines, {"key": "loading-mcp", "window": second})
            nested_tabs = settled_marker(client, lines, {"key": "execute-tabs", "window": second})
        if section == "skills":
            unavailable = find(client, lines, lookup)["match"]
            assert "unavailable" in unavailable["label"], unavailable
            skeleton = {"key": "loading-todo", "label": "Loading Todo", "window": second}
            find(client, lines, skeleton, seconds=8)
            field_mask = settled_marker(client, lines, {"key": "loading-todo-filter", "window": second})
            todo_tabs = settled_marker(client, lines, {"key": "loading-todo-tabs", "window": second})
            setup_mask = settled_marker(client, lines, {"key": "loading-todo-setup", "window": second})
            assert_absent(client, lines, {"key": "todo-setup", "window": second})
            body = find(client, lines, {"key": "navigator-section-todo-body", "window": second})["match"]["rect"]
            assert body[0] == field_mask[0] and body[2] == field_mask[2], (body, field_mask)
            archive_mask = find(client, lines, {"key": "loading-todo-archive", "window": second})["match"]["rect"]
            assert min(archive_mask[2:]) > 0
            find(client, lines, {"key": "navigator-section-todo-toggle", "window": second})
            assert_absent(client, lines, {"key": "todo-archive", "window": second})
            assert_absent(client, lines, {"key": "todo-query", "window": second})
            tab_mask = settled_marker(client, lines, {"key": "loading-code_mode-tabs", "window": second})
            failure = Path(project) / "fail-history"
            failure.touch(exist_ok=False)
    finally:
        marker.unlink()
        prefs = synthetic_preferences()
        scope = prefs["worktrees"][remote]
        if pins is None:
            prefs["user"].pop("toolbarPins", None)
        else:
            prefs["user"]["toolbarPins"] = pins
        scope["behavior"] = original_behavior
        if original is None:
            scope.pop("layout", None)
        else:
            scope["layout"] = original
        state.write_text(json.dumps(prefs))
    live = settled_marker(client, lines, {"key": f"{section}-query", "window": second})
    assert live[2:] == mask[2:], (section, live, mask)
    print("Packaged Rune verified saved startup expansion and filter size:", section, live[2:], flush=True)
    if section == "subagents":
        tabs = {"key": "subagents-tabs", "window": second}
        assert settled_marker(client, lines, tabs)[2:] == agent_tabs[2:]
        empty = Path(project) / "empty-subagents"
        refresh = {"key": "subagents-refresh", "window": second}
        empty.touch(exist_ok=False)
        try:
            click(client, lines, refresh, wait_enabled=True)
            find(client, lines, {"text": "No direct Subagents for this session.", "window": second, "nth": 0})
            assert_absent(client, lines, {"key": "loading-subagents", "window": second})
        finally:
            empty.unlink()
        click(client, lines, refresh, wait_enabled=True)
        find(client, lines, tabs)
        print("Packaged Rune verified Subagent tab mask, empty catalog and recovery.", agent_tabs[2:], flush=True)
    if section == "mcp":
        loaded_tabs = settled_marker(client, lines, {"key": "execute-tabs", "window": second})
        assert loaded_tabs[2:] == nested_tabs[2:], (loaded_tabs, nested_tabs)
        print("Packaged Rune verified nested Code Mode before and after MCP discovery.", loaded_tabs[2:], flush=True)
        find(client, lines, {"key": "reset-synthetic-period", "window": second})
        assert_absent(client, lines, {"key": "loading-limits", "window": second})
        print("Packaged Rune verified Limits startup and live replacement without placeholder values.", flush=True)
        period = {"key": "reset-synthetic-period", "window": second}
        retry = {"key": "limits-refresh", "window": second}
        for mode, text in (("empty", "No quota windows or balances supplied."), ("fail", "Could not read provider limits.")):
            flag = Path(project) / f"{mode}-limits"
            flag.touch(exist_ok=False)
            try:
                click(client, lines, retry, wait_enabled=True)
                find(client, lines, {"label": "Reading provider limits", "window": second, "nth": 0})
                assert_absent(client, lines, {"key": "loading-limits", "window": second})
                find(client, lines, {"text": text, "nth": 0, "window": second}, seconds=8)
                assert_absent(client, lines, period)
                find(client, lines, {"key": "todo-query", "window": second})
            finally:
                flag.unlink()
        click(client, lines, retry, wait_enabled=True)
        find(client, lines, period, seconds=8)
        print("Packaged Rune verified empty Limits, failure and retry without restarting masks.", flush=True)
        foreign = Path(project) / "foreign-mcp"
        refresh = {"key": "refresh-mcp", "window": second}
        error = {"text": "Could not load MCP servers.", "window": second, "nth": 0}
        server = {"text": "synthetic-remote-only-mcp", "window": second, "nth": 0}
        find(client, lines, server)
        foreign.touch(exist_ok=False)
        try:
            click(client, lines, refresh, wait_enabled=True)
            find(client, lines, error, seconds=10)
            assert_absent(client, lines, server)
            assert_absent(client, lines, {"text": "foreign-server", "window": second, "nth": 0})
            find(client, lines, {"key": "execute-tabs", "window": second})
        finally:
            foreign.unlink()
        click(client, lines, refresh, wait_enabled=True)
        find(client, lines, server)
        wait_absent(client, lines, error)
        empty = Path(project) / "empty-mcp"
        empty.touch(exist_ok=False)
        try:
            click(client, lines, refresh, wait_enabled=True)
            find(client, lines, {"text": "No MCP servers in this workspace.", "window": second, "nth": 0})
            find(client, lines, {"key": "execute-tabs", "window": second})
            assert_absent(client, lines, {"key": "loading-mcp", "window": second})
        finally:
            empty.unlink()
        click(client, lines, refresh, wait_enabled=True)
        find(client, lines, server)
        print("Packaged Rune rejected a foreign MCP catalog, retained Code Mode and recovered.", flush=True)
        verify_shared_history(client, lines, second, project, "nested")
    if section != "skills":
        close_second_window(client, lines, first, second)
        return
    wait_absent(client, lines, skeleton)
    find(client, lines, {"role": "button", "label": "Review Skill remote-lookup", "window": second})
    available = find(client, lines, lookup)["match"]
    assert available["label"] == lookup["label"] and available["rect"][2:] == unavailable["rect"][2:], available
    print("Packaged Rune verified an exact-source Skill pin became available without resizing.", flush=True)
    error = {"text": "Could not read the latest Todo state.", "window": second, "nth": 0}
    try:
        find(client, lines, error)
        assert_absent(client, lines, {"key": "todo-query", "window": second})
        tabs = find(client, lines, {"key": "execute-tabs", "window": second})["match"]["rect"]
        assert tabs[2:] == tab_mask[2:], (tabs, tab_mask)
    finally:
        failure.unlink()
    click(client, lines, {"key": "todo-refresh", "window": second}, wait_enabled=True)
    wait_absent(client, lines, error)
    assert_absent(client, lines, skeleton)
    print("Packaged Rune verified Todo history error and manual retry, and Code Mode tab bounds.", tabs[2:], flush=True)
    query = {"key": "todo-query", "window": second}
    settled_marker(client, lines, query)
    field, live_tabs, setup, archive = same_frame_rects(client, lines, [
        {"key": key, "window": second} for key in ("todo-query", "todo-filters", "todo-setup", "todo-archive")
    ])
    assert field[2:] == field_mask[2:], (field, field_mask)
    assert live_tabs[2:] == todo_tabs[2:], (live_tabs, todo_tabs)
    assert live_tabs[1] - field[1] == todo_tabs[1] - field_mask[1]
    for loaded, masked in ((setup, setup_mask), (archive, archive_mask)):
        assert loaded[2:] == masked[2:], (loaded, masked)
        assert abs(loaded[0] - field[0] - masked[0] + field_mask[0]) <= 1, (loaded, masked)
        assert abs(loaded[1] - field[1] - masked[1] + field_mask[1]) <= 1, (loaded, field, masked, field_mask)
    print("Packaged Rune verified Todo filter and tab mask geometry.", live_tabs[2:], flush=True)
    if narrow:
        assert 0 < live_tabs[2] < 660
        request(client, lines, "window.resize", {"window": second, "width": width, "height": height})
        close_second_window(client, lines, first, second)
        return
    find(client, lines, {"key": "execute-tabs", "window": second})
    failure.touch(exist_ok=False)
    marker.touch(exist_ok=False)
    try:
        click(client, lines, {"key": "todo-refresh", "window": second})
        find(client, lines, query)
        enter_filter(client, lines, query, "focus")
        assert_absent(client, lines, skeleton)
    finally:
        marker.unlink()
    stale = {"text": "Could not refresh Todo. Showing the last loaded tasks.", "nth": 0, "window": second}
    try:
        find(client, lines, stale)
        assert settled_marker(client, lines, query) == field
        send_input(client, lines, query, {"type": "type", "text": "-retained"})
        find(client, lines, {"text": "focus-retained", "window": second, "nth": 0}, seconds=5)
        send_input(client, lines, query, {"type": "key", "name": "a", "cmd": True}, {"type": "key", "name": "Backspace"})
        print("Packaged Rune retained Todo filter focus and position across a failed refresh.", flush=True)
        assert_absent(client, lines, skeleton)
    finally:
        failure.unlink()
    transient = Path(project) / "retry-history"
    transient.touch(exist_ok=False)
    click(client, lines, {"key": "todo-refresh", "window": second}, wait_enabled=True)
    deadline = time.monotonic() + 10
    while transient.exists() or (Path(project) / "recover-history").exists():
        assert time.monotonic() < deadline, "Expected a routed history retry after HTTP 503"
        time.sleep(0.05)
    find(client, lines, {"key": "todo-refresh", "window": second})
    assert_absent(client, lines, stale)
    assert_absent(client, lines, skeleton)
    assert settled_marker(client, lines, query) == field
    print("Packaged Rune verified cached Todo during failure and recovery after a transient 503.", flush=True)
    remote_config = Path(project).parent / "remote/config/opencode/opencode.json"
    local_config = Path(project).parent / "config/opencode/opencode.json"
    before = [path.read_bytes() for path in (remote_config, local_config)]
    click(client, lines, {"key": "todo-setup", "window": second}, wait_enabled=True)
    option = {"role": "option", "window": second}
    find(client, lines, {**option, "label": str(remote_config)})
    assert_absent(client, lines, {**option, "label": str(local_config)})
    click(client, lines, {**option, "label": str(remote_config)})
    find(client, lines, {"text": "Enable Todo manually", "window": second, "nth": 0})
    click(client, lines, {"role": "button", "label": "Copy setting", "window": second, "nth": 0})
    find(client, lines, {"text": "Todo setting copied", "window": second, "nth": 0})
    assert before == [path.read_bytes() for path in (remote_config, local_config)]
    print("Packaged Rune verified remote Todo setup isolation with an identical local directory.", flush=True)
    verify_skill_refresh(client, lines, second, project)
    verify_shared_history(client, lines, second, project, "separate")
    verify_todo_configuration(client, lines, second, project)
    assert before == [path.read_bytes() for path in (remote_config, local_config)]
    close_second_window(client, lines, first, second)
    print("Packaged Rune verified Todo startup masks against the filter and archive, then refresh.", field[2:], archive[2:], flush=True)


def verify_hot_plugin(client, lines, entry):
    original = "Choose which sections appear and in what order."
    edited = "Synthetic live Navigator edit"
    click(client, lines, {"role": "button", "label": "Resume synthetic Navigator session"}, wait_enabled=True)
    click(client, lines, {"role": "button", "label": "Open native Navigator panel"})
    click(client, lines, {"key": "navigator-settings"})
    prior = {"text": original, "nth": 0}
    settings_window = find(client, lines, prior)["window"]
    if os.environ.get("NAVIGATOR_RUNE_RESTART_FIXTURE") == "1":
        # Reload disposes the running plugin and its helper processes.
        # Keep the original window alive through the unattended transaction.
        root = Path(os.environ["HOME"]) / "unattended"
        server = root / "config/opencode/opencode.json"
        lock = root / "data/opencode-navigator/install.lock"
        expected = "opencode-navigator@" + os.environ["NAVIGATOR_TEST_NEXT"]
        deadline = time.monotonic() + 20
        while json.loads(server.read_text())["plugin"][0] != expected or lock.exists():
            assert time.monotonic() < deadline, "Unattended update did not finish before hot reload"
            time.sleep(0.1)
    source = entry.read_text()
    assert source.count(original) == 1
    entry.write_text(source.replace(original, edited))
    find(client, lines, {"text": edited, "window": settings_window, "nth": 0}, seconds=20)
    assert_absent(client, lines, {**prior, "window": settings_window})
    print("Packaged Rune Desktop picked up a Navigator edit in place through --plugin-hot.", flush=True)


def verify_address_scope(client, lines):
    profile = Path(os.environ["HOME"])
    server = json.loads((profile / "address-fixture.json").read_text())
    before = synthetic_preferences()
    window = find(client, lines, {"key": "settings-nav-servers"})["window"]
    click(client, lines, {"key": "settings-nav-servers"})
    click(client, lines, {"key": "settings-add-server"})
    menu = {"role": "menu", "label": "Add server", "window": window}
    x, y, width, height = find(client, lines, menu)["match"]["rect"]
    send_input(client, lines, menu, {"type": "tap", "x": x + width / 2, "y": y + height / 4})
    click(client, lines, {"key": "dialog-server-method"})
    if "untrusted" in server:
        field = {"key": "dialog-server-url"}
        tap(client, lines, field)
        send_input(client, lines, field, {"type": "type", "text": server["untrusted"]})
        click(client, lines, {"key": "dialog-server-submit"})
        find(client, lines, {"key": "dialog-server-error"})
        assert synthetic_preferences() == before
        tap(client, lines, field)
        send_input(client, lines, field, {"type": "key", "name": "a", "cmd": True}, {"type": "key", "name": "Backspace"})
        print("Packaged Rune rejected the untrusted HTTPS address.", flush=True)
    for key, value in (("dialog-server-url", server["address"]), ("dialog-server-password", server["password"])):
        field = {"key": key}
        tap(client, lines, field)
        send_input(client, lines, field, {"type": "type", "text": value})
    click(client, lines, {"key": "dialog-server-submit"})
    wait_absent(client, lines, {"key": "dialog-server-submit"})
    find(client, lines, {"key": "settings-server-row-" + server["address"]})
    request(client, lines, "input", {"window": window, "event": {"type": "key", "name": "Escape"}, "awaitFrame": False})
    click(client, lines, {"key": "open-address-session"})
    click(client, lines, {"key": "open-address-panel", "label": "Address panel: false"})
    find(client, lines, {"text": "Address fixture", "nth": 0})
    click(client, lines, {"key": "navigator-settings"})
    click(client, lines, {"key": "tab-settings-behavior"})
    click(client, lines, {"key": "navigator-limits-interval"})
    click(client, lines, {"role": "option", "label": "Worktree"})
    prompt = {"key": "plugin-prompt-input"}
    send_input(client, lines, prompt, {"type": "key", "name": "a", "cmd": True}, {"type": "type", "text": "7"})
    click(client, lines, {"key": "plugin-prompt-confirm"})
    find(client, lines, {"text": "Every 7 min while Navigator is visible.", "nth": 0})
    scope = json.dumps([server["address"], os.environ["NAVIGATOR_TEST_PROJECT"]], separators=(",", ":"))
    before["worktrees"][scope] = {"behavior": {"limitsRefreshMinutes": 7}}
    assert synthetic_preferences() == before
    click(client, lines, {"key": "tab-settings-mcp"})
    click(client, lines, {"key": "navigator-remember-mcp"})
    click(client, lines, {"role": "option", "label": "Worktree"})
    click(client, lines, {"role": "option", "label": "Remember connections"})
    before["worktrees"][scope]["behavior"]["persistMcp"] = True
    deadline = time.monotonic() + 8
    while synthetic_preferences() != before:
        assert time.monotonic() < deadline, "Address Worktree opt-in was not isolated"
        time.sleep(0.05)
    request(client, lines, "input", {"window": window, "event": {"type": "key", "name": "Escape"}, "awaitFrame": False})
    click(client, lines, {"key": "navigator-search"})
    type_search(client, lines, "synthetic-remote-only-mcp")
    select_search_tab(client, lines, "MCP")
    for state in ("enabled", "disabled"):
        click(client, lines, {"key": "search-connection-synthetic-remote-only-mcp"}, wait_enabled=True)
        before["worktrees"][scope]["mcp"] = {"synthetic-remote-only-mcp": state}
        deadline = time.monotonic() + 8
        while synthetic_preferences() != before:
            assert time.monotonic() < deadline, f"Address Worktree did not persist {state} in isolation"
            time.sleep(0.05)
    click(client, lines, {"key": "search-everything-close"})
    click(client, lines, {"key": "leave-address"})
    find(client, lines, {"key": "open-address-session"})
    print("Packaged Rune verified an address Worktree isolated from local and contributed servers.", flush=True)


def verify_startup(client, lines, native):
    verify = {"role": "button", "label": "Verify Navigator Rune loader"}
    approve_fixtures(client, lines, native, verify)
    click(client, lines, verify)
    find(client, lines, {"text": "Navigator Rune RPC ready", "nth": 0})
    if native:
        verify_native(client, lines)
        click(client, lines, {"key": "tab-settings-about", "label": "About"})
        find(client, lines, {"text": "Experimental Navigator for Rune Desktop", "nth": 0})
        before = synthetic_preferences()
        click(client, lines, {"key": "navigator-changelog"})
        version = {"role": "option", "label": f"Navigator {os.environ['NAVIGATOR_TEST_CHANGELOG_VERSION']}"}
        click(client, lines, version)
        click(client, lines, {"role": "button", "label": "OK", "nth": 0})
        find(client, lines, version)
        send_input(client, lines, version, {"type": "key", "name": "Escape"})
        wait_absent(client, lines, version)
        assert synthetic_preferences() == before, "Browsing changelog changed private preferences"
        print("Packaged Rune verified seven settings tabs, Skill trust and changelog navigation.", flush=True)
        update = {"key": "navigator-update"}
        opens = Path(os.environ["HARNESS_OPEN_EXTERNAL_LOG"])

        def external_urls():
            records = [json.loads(line) for line in opens.read_text().splitlines()] if opens.exists() else []
            return [record["url"] for record in records if record["kind"] == "openExternal"]

        initial = external_urls()
        metadata = Path(os.environ["HOME"]) / "release.json"
        original_release = metadata.read_text()
        installed = os.environ["NAVIGATOR_TEST_INSTALLED"]
        upcoming = os.environ["NAVIGATOR_TEST_NEXT"]
        metadata.write_text(original_release.replace(upcoming, installed))
        click(client, lines, update)
        find(client, lines, {"text": f"Rune {installed} is current.", "nth": 0}, seconds=8)
        metadata.write_text(original_release.replace(upcoming, os.environ["NAVIGATOR_TEST_PREVIOUS"]))
        click(client, lines, update)
        find(client, lines, {"text": f"Installed {installed} is ahead of", "nth": 0}, seconds=8)
        metadata.write_text(original_release)
        click(client, lines, update)
        find(client, lines, {"text": f"Rune {upcoming} is available.", "nth": 0}, seconds=8)
        metadata.unlink()
        click(client, lines, update)
        find(client, lines, {"text": "Could not verify the Rune archive", "nth": 0}, seconds=8)
        assert_absent(client, lines, {"role": "button", "label": "Open release", "nth": 0})
        assert external_urls() == initial
        click(client, lines, {"label": "Browse GitHub releases"})
        initial = initial + ["https://github.com/St1ggy/opencode-navigator/releases"]
        assert external_urls() == initial
        print("Packaged Rune verified current, ahead, failed recheck and manual releases fallback.", flush=True)
        metadata.write_text(original_release)
        click(client, lines, update)
        find(client, lines, {"text": f"Rune {os.environ['NAVIGATOR_TEST_NEXT']} is available.", "nth": 0}, seconds=8)
        click(client, lines, update)
        find(client, lines, {"role": "button", "label": "Open release", "nth": 0})
        click(client, lines, {"role": "button", "label": "Cancel", "nth": 0})
        assert external_urls() == initial
        click(client, lines, update)
        click(client, lines, {"role": "button", "label": "Open release", "nth": 0})
        wait_absent(client, lines, {"role": "button", "label": "Open release", "nth": 0})
        release = f"https://github.com/St1ggy/opencode-navigator/releases/tag/v{os.environ['NAVIGATOR_TEST_NEXT']}"
        assert external_urls() == initial + [release], external_urls()
        print("Packaged Rune verified archive recheck, cancellation and confirmed external URL dispatch.", flush=True)
        click(client, lines, {"key": "navigator-report"})
        field = {"key": "report-title"}
        find(client, lines, {"text": "Ready to send through your authenticated GitHub CLI.", "nth": 0})
        tap(client, lines, field)
        send_input(client, lines, field, {"type": "type", "text": "Synthetic issue"})
        click(client, lines, {"key": "report-review"})
        find(client, lines, {"key": "report-send"})
        find(client, lines, {"text": "Synthetic issue", "nth": 0})
        click(client, lines, {"key": "report-back"})
        find(client, lines, field)
        click(client, lines, {"key": "report-back"})
        wait_absent(client, lines, field)
        assert synthetic_preferences() == before
        print("Packaged Rune verified Bug report review and cancellation with synthetic gh.", flush=True)
        home = Path(os.environ["HOME"])
        assert (home / "fake-gh-ready").exists() and not (home / "report-count").exists()
        (home / "allow-synthetic-report").touch()
        click(client, lines, {"key": "navigator-report"})
        find(client, lines, {"text": "Ready to send through your authenticated GitHub CLI.", "nth": 0})
        tap(client, lines, field)
        send_input(client, lines, field, {"type": "type", "text": "Synthetic issue"})
        click(client, lines, {"key": "report-review"})
        click(client, lines, {"key": "report-send"})
        find(client, lines, {"text": "Bug report created.", "nth": 0}, seconds=8)
        assert_absent(client, lines, {"key": "report-send"})
        assert (home / "report-count").read_text() == "sent\n"
        report = (home / "report.txt").read_text()
        assert "OpenCode Rune Desktop" in report and str(home) not in report and "Synthetic first prompt" not in report
        click(client, lines, {"key": "report-back"})
        (home / "signed-out").touch()
        click(client, lines, {"key": "navigator-report"})
        find(client, lines, {"text": "Sign in with gh auth login", "nth": 0})
        tap(client, lines, field)
        send_input(client, lines, field, {"type": "type", "text": "Synthetic browser issue"})
        click(client, lines, {"key": "report-browser"})
        find(client, lines, {"text": "Report copied. Paste it into the GitHub form.", "nth": 0})
        click(client, lines, {"key": "report-link"})
        find(client, lines, {"text": "GitHub form link copied", "nth": 0})
        tap(client, lines, field)
        send_input(client, lines, field, {"type": "key", "name": "a", "cmd": True}, {"type": "key", "name": "v", "cmd": True})
        target = find(client, lines, {"text": "https://github.com/St1ggy/opencode-navigator/issues/new?", "nth": 0}, seconds=5)["match"]["text"]
        assert "Synthetic%20browser%20issue" in target and "report=" in target and str(home) not in target
        assert external_urls() == initial + [release, target.split("&report=")[0]]
        print("Packaged Rune verified signed-out external form dispatch against the clipboard URL.", flush=True)
        click(client, lines, {"key": "report-back"})
        assert synthetic_preferences() == before
        print("Packaged Rune verified synthetic issue submission and signed-out form link clipboard round trip.", flush=True)
        verify_address_scope(client, lines)
    else:
        click(client, lines, {"role": "button", "label": "Open Rune fixture panel"})
        find(client, lines, {"text": "Navigator Rune panel ready: Synthetic Navigator Rune session", "nth": 0})
        click(client, lines, {"role": "button", "label": "Open Rune fixture settings"})
        find(client, lines, {"text": "Navigator Rune settings ready", "nth": 0})
    print("Packaged Rune Desktop verified Navigator's public RPC, routed panel and Settings.", flush=True)


with socket.socket(fileno=connect(sys.argv[1])) as client, client.makefile("r") as lines:
    # Allow an Inspector response the same budget as find() during sidecar restarts.
    client.settimeout(30)
    if "changed" in sys.argv[2:]:
        verify_changed_plugin(client, lines)
    elif "restart" in sys.argv[2:]:
        verify_restart(client, lines)
    elif "hot" in sys.argv[2:]:
        verify_hot_plugin(client, lines, Path(sys.argv[3]))
    else:
        verify_startup(client, lines, "native" in sys.argv[2:])
