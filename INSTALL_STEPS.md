# Install Steps

## Step 1 — Install Node.js

Download and install Node.js (LTS version) from:
https://nodejs.org/

- **Windows**: run the downloaded `.msi` installer and follow the prompts.
- **Mac**: run the downloaded `.pkg` installer, or install via Homebrew:
  ```
  brew install node
  ```

Verify the install by opening a terminal (macOS: Terminal, Windows: Command Prompt/PowerShell) and running:
```
node -v
npm -v
```
Both commands should print a version number.

## Step 2 — Install project dependencies

Open a terminal in the project's root directory (the folder containing `package.json`), then run:

```
npm install
```

This must be run fresh on **each machine** (do not copy the `node_modules` folder between Mac and Windows — it contains OS-specific native binaries and will not work across platforms).

## Step 3 — Run the app

- **Windows**: double-click `start.bat` in the project root (or run it from a terminal). It launches `scripts\start.ps1` via PowerShell, which starts the app and keeps the machine awake for the event.
- **Mac**: double-click `start.command` in the project root (or run it from Terminal).

If Windows blocks the PowerShell script from running, right-click `start.bat` → **Run as administrator**, or open PowerShell and run:
```
powershell -ExecutionPolicy Bypass -File scripts\start.ps1
```
