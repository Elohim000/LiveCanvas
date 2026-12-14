"""Save an API key for this Windows user via DPAPI."""
from getpass import getpass
from pathlib import Path
import os
import win32crypt

def main():
    destination = Path(os.environ["LOCALAPPDATA"]) / "LiveCanvas" / "maas.dpapi"
    if destination.exists() and input("Replace the current LiveCanvas API key? [y/N] ").lower() != "y":
        return
    key = getpass("Astron MaaS API key: ").strip()
    if not key.startswith("ak-") or any(c.isspace() for c in key) or len(key) <= 3:
        raise SystemExit("Invalid API key format.")
    encrypted = win32crypt.CryptProtectData(key.encode(), "LiveCanvas", None, None, None, 1)
    destination.parent.mkdir(parents=True, exist_ok=True)
    pending = destination.with_suffix(".tmp")
    pending.write_bytes(encrypted)
    pending.replace(destination)
    print("API key saved for this Windows user.")

if __name__ == "__main__":
    main()
