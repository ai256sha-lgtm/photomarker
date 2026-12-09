---
name: change-access-pin
description: >-
  Safely updates or resets the Photo Marker startup PIN lock using a salted
  SHA-256 hash without ever exposing or committing the plaintext PIN in source
  files, comments, commit messages, or git history. Activate this skill whenever
  the user asks to change, update, or disable the application PIN.
---

# Change Photo Marker Access PIN Safely

The repository is hosted on GitHub (and served publicly via GitHub Pages), so the plaintext PIN must **never** appear anywhere in any tracked file.

## Procedure

1. **Generate a New Salted SHA-256 Digest**:
   Compute the new hash in Python without writing the PIN to any workspace file:
   ```bash
   python3 -c '
   import hashlib, secrets
   salt = f"pm_v2_salt_{secrets.token_hex(3)}:"
   pin = "<NEW_PIN_FROM_USER>"
   digest = hashlib.sha256((salt + pin).encode()).hexdigest()
   print("PIN_SALT =", repr(salt))
   print("PIN_EXPECTED_SHA256 =", repr(digest))
   '
   ```

2. **Update `app.js`**:
   - Edit `PIN_SALT` and `PIN_EXPECTED_SHA256` at the top of `app.js` (lines 5–7) with the newly generated salt and hex digest.
   - Optionally increment `PIN_SESSION_KEY` (e.g., `'pm_unlocked_hash_v3'`) if existing open browser sessions should be required to re-authenticate immediately.

3. **Mandatory Leak Audit Before Commit/Push**:
   Run a recursive grep across the entire repository to verify exit code `1` (no matches found) for the plaintext PIN:
   ```bash
   grep -rn "<NEW_PIN_FROM_USER>" /path/to/photomarker/ && echo "STOP: LEAK DETECTED" || echo "SAFE: Zero plaintext PIN"
   ```
   Also ensure the commit message says only `"chore: update access PIN hash"` and never mentions the digits.
