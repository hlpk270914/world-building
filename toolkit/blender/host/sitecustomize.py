"""Use Python's native Windows version fallback in headless Blender only.

On Windows a stalled WMI provider may block imports before Blender starts
our script. CPython's platform module normally falls back to Win32 when its
optional WMI extension is absent. Select that path in this child only.
"""
import sys

if sys.platform == "win32":
    import platform
    if hasattr(platform, "_wmi"):
        platform._wmi = None
