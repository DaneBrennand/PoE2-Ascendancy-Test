# SLAYER - Secret Duelist Ascendancy (Concept Vertical Slice) - launcher
# A tiny local web server (plain TCP: no admin rights, no URL ACL, no Python) serves the game folder to Chrome / Edge,
# opened as an app window. Everything is local; nothing is downloaded. The server stops when the game window closes.
param([int]$UsePort = 0, [switch]$NoBrowser, [int]$Seconds = 0)   # (-NoBrowser -UsePort n -Seconds n: serve only, for automated checks)
$ErrorActionPreference = 'Stop'
try { Add-Type -AssemblyName System.Windows.Forms } catch { }
$Root = $PSScriptRoot   # (this script lives in the game folder it serves)
# (01:12) fully portable: everything the game keeps between runs (the browser profile with its compiled-shader cache and
# settings, the launcher's small handshake files) lives in the 'cache' folder next to the game folder - nothing in
# AppData / Temp. A profile an older version left in AppData is moved over once (and AppData cleared). Only if the game
# sits somewhere it cannot write (e.g. a read-only drive) does it fall back to AppData.
$Data = Join-Path (Split-Path $Root -Parent) 'cache'
try { New-Item -ItemType Directory -Force -Path $Data | Out-Null; $probe = Join-Path $Data '.w'; [IO.File]::WriteAllText($probe, ''); Remove-Item $probe -ErrorAction SilentlyContinue }
catch { $Data = Join-Path $env:LOCALAPPDATA 'SlayerAscendancyDemo' }
$BrowserProfile = Join-Path $Data 'browser'   # browser profile (keeps its shader cache between runs)
$old = Join-Path $env:LOCALAPPDATA 'SlayerAscendancyDemo'
if ($Data -ne $old -and (Test-Path (Join-Path $old 'browser')) -and -not (Test-Path $BrowserProfile)) {
  try { Move-Item (Join-Path $old 'browser') $BrowserProfile -ErrorAction Stop; Remove-Item $old -Recurse -Force -ErrorAction SilentlyContinue } catch { } }
New-Item -ItemType Directory -Force -Path $BrowserProfile | Out-Null

# ---- a free port on 127.0.0.1
$listener = $null; $port = 0   # (PowerShell names are case-insensitive: the parameter is UsePort, not Port)
$ports = if ($UsePort) { @($UsePort) } else { 8790..8810 }
foreach ($p in $ports) {
  try { $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $p); $listener.Start(); $port = $p; break }
  catch { $listener = $null }
}
if (-not $listener) { [System.Windows.Forms.MessageBox]::Show('No free local port (8790-8810).') | Out-Null; exit 1 }
# (00:37) the Windows mouse pointer size (Settings > Accessibility > Mouse pointer: CursorBaseSize, 32 = default), so the
# game's own arrow cursor is drawn at the size the user has chosen for theirs
$cur = 32; try { $v = (Get-ItemProperty 'HKCU:\Control Panel\Cursors' -Name CursorBaseSize -ErrorAction Stop).CursorBaseSize; if ($v -ge 16 -and $v -le 256) { $cur = [int]$v } } catch {}
$url = "http://127.0.0.1:$port/index.html?cur=$cur"

$mime = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript'; '.json' = 'application/json'; '.webp' = 'image/webp'; '.png' = 'image/png';
  '.glb' = 'model/gltf-binary'; '.bin' = 'application/octet-stream'; '.ogg' = 'audio/ogg'; '.flac' = 'audio/flac'; '.woff2' = 'font/woff2'; '.txt' = 'text/plain; charset=utf-8'; '.md' = 'text/plain; charset=utf-8' }
$rootFull = [System.IO.Path]::GetFullPath($Root)

function Send-Response($client) {
  $client.ReceiveTimeout = 5000; $client.SendTimeout = 30000
  $ns = $client.GetStream()
  $reader = [System.IO.StreamReader]::new($ns, [System.Text.Encoding]::ASCII, $false, 4096, $true)
  $line = $reader.ReadLine(); if (-not $line) { return }
  while ($true) { $h = $reader.ReadLine(); if ($h -eq $null -or $h -eq '') { break } }
  $parts = $line.Split(' '); $method = $parts[0]; $target = if ($parts.Length -gt 1) { $parts[1] } else { '/' }
  $rel = [System.Uri]::UnescapeDataString(($target.Split('?')[0]).TrimStart('/')); if ($rel -eq '') { $rel = 'index.html' }
  $file = [System.IO.Path]::GetFullPath((Join-Path $rootFull $rel))
  $hdr = $null; $fs = $null
  if (-not $file.StartsWith($rootFull, [StringComparison]::OrdinalIgnoreCase) -or -not [System.IO.File]::Exists($file)) {
    $body = [System.Text.Encoding]::ASCII.GetBytes('not found')
    $hdr = "HTTP/1.1 404 Not Found`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n"
    $hb = [System.Text.Encoding]::ASCII.GetBytes($hdr); $ns.Write($hb, 0, $hb.Length); $ns.Write($body, 0, $body.Length); return
  }
  $fs = [System.IO.File]::OpenRead($file)
  try {
    $ext = [System.IO.Path]::GetExtension($file).ToLowerInvariant()
    $type = $mime[$ext]; if (-not $type) { $type = 'application/octet-stream' }
    # pre-compressed files (the build gzips the large models / animation data / code): sent as-is, the browser inflates them
    $b0 = $fs.ReadByte(); $b1 = $fs.ReadByte(); $fs.Position = 0
    $enc = if ($b0 -eq 0x1f -and $b1 -eq 0x8b -and $ext -ne '.gz') { "Content-Encoding: gzip`r`n" } else { '' }
    $hdr = "HTTP/1.1 200 OK`r`nContent-Type: $type`r`n$enc" + "Content-Length: $($fs.Length)`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n"
    $hb = [System.Text.Encoding]::ASCII.GetBytes($hdr); $ns.Write($hb, 0, $hb.Length)
    if ($method -ne 'HEAD') { $fs.CopyTo($ns, 262144) }
  } finally { $fs.Dispose() }
}

# ---- the browser: Chrome, else Edge, as an app window with its own profile
$cands = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe")
$exe = $cands | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
# the window: 2560x1400 real pixels, centred, never maximised (same as tools/resetwin.ps1 in the source tree)
$W = 2560; $H = 1400; $X = 0; $Y = 0
try {
  # (12:23) the real fix: work out the screen in real pixels and the display scale straight from Windows, then hand Chrome
  # its flags in its own scaled units, so it OPENS at 2560x1400 real pixels, centred (no move / resize after it appears).
  # (The old way read the scale through WinForms, which was already DPI-aware and cached, so it saw no scaling and a
  # 125 % screen got a 3200x1750 window off to the right.)
  Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class SlayerDpi {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern uint GetDpiForSystem();
  [DllImport("user32.dll")] public static extern bool SystemParametersInfo(int a, int b, ref RECT r, int c);
}
'@
  if ([SlayerDpi]::SetProcessDpiAwarenessContext([IntPtr](-4)) -eq [IntPtr]::Zero) { [SlayerDpi]::SetProcessDPIAware() | Out-Null }
  $s = [Math]::Max(1.0, [SlayerDpi]::GetDpiForSystem() / 96.0)              # 1.25 at 125 %, 1.5 at 150 %
  $wa = New-Object SlayerDpi+RECT; [SlayerDpi]::SystemParametersInfo(0x30, 0, [ref]$wa, 0) | Out-Null   # work area, real pixels
  $aw = $wa.R - $wa.L; $ah = $wa.B - $wa.T
  if ($aw -gt 0 -and $ah -gt 0) {
    $pw = [Math]::Min(2560, $aw); $ph = [Math]::Min(1400, $ah)
    $W = [int][Math]::Round($pw / $s); $H = [int][Math]::Round($ph / $s)
    $X = [int][Math]::Round(($wa.L + ($aw - $pw) / 2) / $s); $Y = [int][Math]::Round(($wa.T + ($ah - $ph) / 2) / $s) }
} catch { }
try {
  $pref = Join-Path $BrowserProfile 'Default\Preferences'
  if ($BrowserProfile -and (Test-Path $pref)) { $j = [IO.File]::ReadAllText($pref)
    $n = [regex]::Replace($j, '"app_window_placement":\{(?:[^{}]|\{[^{}]*\})*\}', '"app_window_placement":{}')
    $n = [regex]::Replace($n, '"window_placement":\{[^{}]*\}', '"window_placement":{}')
    if ($n -ne $j) { [IO.File]::WriteAllText($pref, $n, (New-Object Text.UTF8Encoding $false)) } }
} catch { }
$flags = @("--app=$url", "--user-data-dir=`"$BrowserProfile`"", "--window-size=$W,$H", "--window-position=$X,$Y", '--ignore-gpu-blocklist', '--disable-features=Translate', '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required', '--default-background-color=000000ff', '--force-dark-mode')
# (user 14:26) black cover first (cover.ps1), so the browser's grey empty window is never seen; then the browser
if (-not $NoBrowser -and $exe) { try {
  $rdy = Join-Path $Data ('cover_' + $PID + '.ready'); Remove-Item $rdy -ErrorAction SilentlyContinue
  Start-Process powershell -WindowStyle Hidden -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $PSScriptRoot 'cover.ps1')`"", '-X', $X, '-Y', $Y, '-W', $W, '-H', $H, '-Ready', "`"$rdy`"") | Out-Null
  $tw = [DateTime]::Now; while (-not (Test-Path $rdy) -and ([DateTime]::Now - $tw).TotalSeconds -lt 3) { Start-Sleep -Milliseconds 15 }
  Remove-Item $rdy -ErrorAction SilentlyContinue } catch { } }
if ($NoBrowser) { $proc = $null; $exe = $null } elseif ($exe) { $proc = Start-Process -FilePath $exe -ArgumentList $flags -PassThru } else { Start-Process $url; $proc = $null }

# ---- serve until the game window is gone (the profile's browser processes have all exited)
$lastCheck = [DateTime]::Now; $started = [DateTime]::Now
while ($true) {
  if ($listener.Pending()) {
    $c = $listener.AcceptTcpClient()
    try { Send-Response $c } catch { } finally { $c.Close() }
    continue
  }
  Start-Sleep -Milliseconds 4
  if (([DateTime]::Now - $lastCheck).TotalSeconds -ge 3 -and ([DateTime]::Now - $started).TotalSeconds -ge 10) {
    $lastCheck = [DateTime]::Now
    if ($Seconds -gt 0) { if (([DateTime]::Now - $started).TotalSeconds -ge $Seconds) { break } }
    elseif (-not $proc) { if (([DateTime]::Now - $started).TotalHours -ge 4) { break } }   # (no Chrome / Edge: the default browser - serve for up to 4 h)
    else {
      $alive = @(Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($BrowserProfile) }).Count
      if ($alive -eq 0) { break }
    }
  }
}
$listener.Stop()
