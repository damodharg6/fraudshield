"""Write .env from .env.example with random passwords. An existing .env is never changed."""

import os
import secrets
import sys
from pathlib import Path


def make_env(folder: Path) -> bool:
    text = (folder / ".env.example").read_text()
    while "change-me" in text:
        text = text.replace("change-me", secrets.token_urlsafe(24), 1)
    try:
        # O_EXCL refuses to overwrite, and 0o600 lets only the owner read the file.
        handle = os.open(folder / ".env", os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        return False
    with os.fdopen(handle, "w") as file:
        file.write(text)
    return True


if __name__ == "__main__":
    if make_env(Path(__file__).resolve().parent.parent):
        print("Created .env with new random passwords", file=sys.stderr)
