# VoidStar - Room Rotation, Windows launcher.
#
# The counterpart to start.command on macOS. Same job: install what is missing,
# build, open the browser, keep the machine awake, and never disappear without
# saying why. Invoked by start.bat, which is the file you double-click.

$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

$port = if ($env:PORT) { $env:PORT } else { 3000 }

function Die($message) {
  Write-Host ''
  Write-Host $message -ForegroundColor Red
  Write-Host ''
  Write-Host 'Press any key to close this window.'
  $null = $Host.UI.RawUI.ReadKey('NoEcho,IncludeKeyDown')
  exit 1
}

Clear-Host
Write-Host 'VoidStar - Room Rotation' -ForegroundColor White
Write-Host ''

# Node is the only prerequisite, and this installs it if it is missing rather
# than sending you off to a website. It goes into .runtime\ inside this folder —
# not into the system — so it needs no administrator rights, triggers no UAC
# prompt, changes nothing else on the machine, and disappears with the folder.
$runtime = Join-Path (Get-Location) '.runtime\node'

function Ensure-Node {
  if (Get-Command node -ErrorAction SilentlyContinue) { return }

  # A runtime downloaded on a previous run.
  if (Test-Path (Join-Path $runtime 'node.exe')) {
    $env:Path = "$runtime;$env:Path"
    return
  }

  $arch = switch ($env:PROCESSOR_ARCHITECTURE) {
    'AMD64' { 'win-x64' }
    'ARM64' { 'win-arm64' }
    'x86'   { 'win-x86' }
    default { $null }
  }
  if (-not $arch) {
    Die "Unsupported processor: $env:PROCESSOR_ARCHITECTURE. Install Node.js manually from https://nodejs.org"
  }

  Write-Host 'Node.js is not installed - fetching it now.' -ForegroundColor White
  Write-Host 'About 30 MB, one time only. It goes in this folder, not into your system.' -ForegroundColor DarkGray
  Write-Host ''

  # nodejs.org lists releases newest-first, so the first entry with an lts name
  # is the current LTS.
  $version = 'v22.11.0'   # last resort if the index is unreachable
  try {
    $index = Invoke-RestMethod 'https://nodejs.org/dist/index.json' -TimeoutSec 30
    $latest = $index | Where-Object { $_.lts -ne $false } | Select-Object -First 1
    if ($latest) { $version = $latest.version }
  } catch { }

  $name = "node-$version-$arch"
  $zip  = Join-Path $env:TEMP "$name.zip"
  $tmp  = Join-Path $env:TEMP "ihub-node-$([guid]::NewGuid().ToString('N'))"

  try {
    # Invoke-WebRequest is dramatically faster with the progress bar suppressed.
    $prior = $ProgressPreference
    $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest "https://nodejs.org/dist/$version/$name.zip" -OutFile $zip -TimeoutSec 600
    $ProgressPreference = $prior
  } catch {
    Die 'Could not download Node.js. Check your internet connection, or install it from https://nodejs.org'
  }

  try {
    Expand-Archive -Path $zip -DestinationPath $tmp -Force
    New-Item -ItemType Directory -Force -Path (Split-Path $runtime) | Out-Null
    if (Test-Path $runtime) { Remove-Item $runtime -Recurse -Force }
    Move-Item (Join-Path $tmp $name) $runtime
  } catch {
    Die 'Could not unpack Node.js. Delete the .runtime folder and try again.'
  } finally {
    Remove-Item $zip -Force -ErrorAction SilentlyContinue
    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
  }

  $env:Path = "$runtime;$env:Path"

  if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Die 'Node.js was downloaded but will not run. Delete the .runtime folder and try again.'
  }

  Write-Host ''
  Write-Host "Installed Node $(node --version) into this folder." -ForegroundColor DarkGray
  Write-Host ''
}

Ensure-Node

if (-not (Test-Path 'node_modules')) {
  Write-Host 'First run - installing dependencies. This takes a minute.' -ForegroundColor DarkGray
  npm install --silent
  if ($LASTEXITCODE -ne 0) { Die 'Could not install dependencies. Check your internet connection and try again.' }
  Write-Host ''
}

Write-Host 'Preparing the board...' -ForegroundColor DarkGray
npm run build --silent | Out-Null
if ($LASTEXITCODE -ne 0) { Die "Could not build the board. Run 'npm run build' in a terminal to see why." }

# A leftover copy of this script from earlier would stop the new one binding,
# which looks like a crash rather than the double-launch it actually is.
$existing = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if ($existing) {
  Write-Host "Something is already running on port $port - stopping it first." -ForegroundColor Yellow
  $existing | Select-Object -ExpandProperty OwningProcess -Unique |
    ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 1
}

# Open the board once the server is actually answering, not merely launched.
$opener = Start-Job {
  param($port)
  for ($i = 0; $i -lt 40; $i++) {
    try {
      Invoke-WebRequest "http://localhost:$port/api/health" -UseBasicParsing -TimeoutSec 1 | Out-Null
      Start-Process "http://localhost:$port"
      break
    } catch { Start-Sleep -Milliseconds 250 }
  }
} -ArgumentList $port

# Windows has no caffeinate. SetThreadExecutionState holds off sleep for as long
# as THIS process lives and clears automatically when it exits, so it never
# leaves the machine's power settings permanently changed the way powercfg would.
$keptAwake = $false
try {
  Add-Type -Name Power -Namespace Win32 -MemberDefinition @'
[DllImport("kernel32.dll", SetLastError = true)]
public static extern uint SetThreadExecutionState(uint esFlags);
'@
  # ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED
  [Win32.Power]::SetThreadExecutionState([uint32]'0x80000000' -bor [uint32]'0x1' -bor [uint32]'0x2') | Out-Null
  $keptAwake = $true
} catch {
  $keptAwake = $false
}

Write-Host ''
Write-Host 'Leave this window open for the whole event.' -ForegroundColor White
Write-Host 'Closing it, or pressing Ctrl-C, stops the board for everyone.' -ForegroundColor DarkGray
if (-not $keptAwake) {
  Write-Host 'Could not keep this machine awake automatically - turn off sleep in Windows settings.' -ForegroundColor Yellow
}
Write-Host ''

try {
  node server/index.js
} finally {
  if ($keptAwake) {
    # ES_CONTINUOUS on its own releases the request.
    [Win32.Power]::SetThreadExecutionState([uint32]'0x80000000') | Out-Null
  }
  Remove-Job $opener -Force -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host 'The board has stopped. Press any key to close this window.'
$null = $Host.UI.RawUI.ReadKey('NoEcho,IncludeKeyDown')
