from __future__ import annotations

import shutil
import subprocess


def word_converter_executable() -> str | None:
    """Return a working LibreOffice executable, if this runtime has one."""
    for command in ("libreoffice", "soffice"):
        executable = shutil.which(command)
        if not executable:
            continue
        try:
            subprocess.run([executable, "--version"], check=True, timeout=5,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return executable
        except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
            continue
    return None
