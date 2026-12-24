"""Time the isolated native picker. Diagnostic runs also track process-tree private bytes."""

import json
import runpy
import sys
import threading
import time
from pathlib import Path

import psutil

dialog = runpy.run_path(str(Path(__file__).with_name("desktop-dialog.py")))
pid, exe, dest, mode = sys.argv[1:]
app = psutil.Process(int(pid))
if Path(app.exe()).resolve() != Path(exe).resolve() or Path(exe).name != "AstralGraphics.exe":
    raise ValueError("Wrong process")
path = Path(dest)
if (
    not path.is_absolute()
    or not path.parent.name.startswith("desktop-test-")
    or path.parent.parent.resolve() != Path(app.cwd()).resolve()
    or path.name != "传输.zip"
    or path.is_symlink()
):
    raise ValueError("Expected an isolated test path")


def check_original():
    if path.read_bytes() != b"AstralGraphics save113 original":
        raise ValueError("Expected the test fixture")


if mode in ("failure", "cancel", "retry"):
    check_original()
elif path.exists():
    raise ValueError("Expected a fresh test path")


def memory():
    total = app.memory_info().private
    for child in app.children(recursive=True):
        try:
            if child.name().lower() == "msedgewebview2.exe":
                total += child.memory_info().private
        except psutil.NoSuchProcess:
            pass
    return total / 1048576


stop = threading.Event()
stats = {}


def monitor():
    sys.stdin.readline()
    stop.set()


def dialogs():
    for window in dialog["windows"]():
        owner = dialog["w"].DWORD()
        dialog["user"].GetWindowThreadProcessId(window, dialog["c"].byref(owner))
        if owner.value == app.pid and dialog["class_name"](window) == "#32770":
            yield window


def confirm_replace(picker):
    # Only click Yes in the isolated picker's own overwrite confirmation.
    user, w = dialog["user"], dialog["w"]
    user.GetWindow.argtypes = [w.HWND, w.UINT]
    user.GetWindow.restype = w.HWND
    for window in dialogs():
        if user.GetWindow(window, 4) != picker:  # GW_OWNER
            continue
        for child in dialog["windows"](window):
            if dialog["class_name"](child) != "Button":
                continue
            # DirectUI exposes zero for both button IDs. Check the label instead.
            label = dialog["c"].create_unicode_buffer(128)
            user.SendMessageW(child, 0x000D, len(label), label)  # WM_GETTEXT
            if label.value.replace("&", "").lower() not in ("yes", "是(y)", "是"):
                continue
            check_original()
            if not user.PostMessageW(child, 0x00F5, 0, 0):  # BM_CLICK
                raise RuntimeError("Cannot confirm replacement")
            return True
    return False


if mode == "memory":
    stats["initialMiB"] = stats["peakMiB"] = memory()
threading.Thread(target=monitor, daemon=True).start()
print("ready", flush=True)
deadline = time.monotonic() + (155 if mode == "idle" else 30)
picker = None
while not stop.wait(0.01):
    if time.monotonic() > deadline:
        raise TimeoutError("Save timeout")
    if mode == "memory":
        stats["peakMiB"] = max(stats["peakMiB"], memory())
    if "visible" not in stats and (picker := next(dialogs(), None)):
        stats["visible"] = time.time_ns() / 1e6
        dialog["choose"](app.pid, None if mode == "cancel" else dest)
        stats["submitted"] = time.time_ns() / 1e6
    elif picker and mode in ("failure", "retry") and confirm_replace(picker):
        stats["confirmedReplace"] = True
        picker = None
if mode == "memory":
    stats["growthMiB"] = stats["peakMiB"] - stats["initialMiB"]
print(json.dumps(stats))
