"""Drive only the common file dialog of the isolated Windows test process."""
import ctypes as c
from ctypes import wintypes as w
from pathlib import Path
import sys
import time

user = c.WinDLL("user32", use_last_error=True)
kernel = c.WinDLL("kernel32", use_last_error=True)
callback = c.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
kernel.OpenProcess.restype = w.HANDLE
kernel.QueryFullProcessImageNameW.argtypes = [w.HANDLE, w.DWORD, w.LPWSTR, c.POINTER(w.DWORD)]
kernel.CloseHandle.argtypes = [w.HANDLE]
user.EnumWindows.argtypes = [callback, w.LPARAM]
user.EnumChildWindows.argtypes = [w.HWND, callback, w.LPARAM]
user.GetClassNameW.argtypes = [w.HWND, w.LPWSTR, c.c_int]
user.GetWindowThreadProcessId.argtypes = [w.HWND, c.POINTER(w.DWORD)]
user.GetDlgCtrlID.argtypes = [w.HWND]
user.IsWindowVisible.argtypes = [w.HWND]
user.SendMessageW.argtypes = [w.HWND, w.UINT, w.WPARAM, w.LPCWSTR]
user.PostMessageW.argtypes = [w.HWND, w.UINT, w.WPARAM, w.LPARAM]


def class_name(hwnd):
    buf = c.create_unicode_buffer(128)
    user.GetClassNameW(hwnd, buf, len(buf))
    return buf.value


def windows(parent=None):
    items = []

    @callback
    def collect(hwnd, _):
        if user.IsWindowVisible(hwnd):
            items.append(hwnd)
        return True

    if parent:
        user.EnumChildWindows(parent, collect, 0)
    else:
        user.EnumWindows(collect, 0)
    return items


def choose(pid, filename):
    end = time.monotonic() + 12
    while time.monotonic() < end:
        for dialog in windows():
            owner = w.DWORD()
            user.GetWindowThreadProcessId(dialog, c.byref(owner))
            if owner.value != pid or class_name(dialog) != "#32770":
                continue
            for child in windows(dialog):
                if user.GetDlgCtrlID(child) not in (1001, 1148) or class_name(child) != "Edit":
                    continue
                if filename and not user.SendMessageW(child, 12, 0, filename):
                    raise RuntimeError("Cannot set filename")
                if not user.PostMessageW(dialog, 0x111, 1 if filename else 2, 0):
                    raise RuntimeError("Cannot submit file picker")
                return
        time.sleep(0.1)
    raise TimeoutError("No file dialog in the test process")


if __name__ == "__main__":
    pid = int(sys.argv[1])
    process = kernel.OpenProcess(0x1000, False, pid)
    try:
        name = c.create_unicode_buffer(32768)
        length = w.DWORD(len(name))
        if not process or not kernel.QueryFullProcessImageNameW(process, 0, name, c.byref(length)):
            raise RuntimeError("Cannot identify application")
        if Path(name.value).resolve() != Path(sys.argv[2]).resolve() or Path(name.value).name != "AstralGraphics.exe":
            raise RuntimeError("Not the expected test process")
        filename = sys.argv[3] if len(sys.argv) > 3 else None
        if filename and (not Path(filename).is_absolute() or not Path(filename).parent.name.startswith("desktop-test-")):
            raise ValueError("Expected an isolated test path")
        choose(pid, filename)
    finally:
        if process:
            kernel.CloseHandle(process)
