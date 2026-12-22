# SLAYER - Secret Duelist Ascendancy (Concept Vertical Slice) - launcher
# A tiny local web server (plain TCP: no admin rights, no URL ACL, no Python) serves the game folder to Chrome / Edge,
# opened as an app window. Everything is local; nothing is downloaded. The server stops when the game window closes.
param([int]$UsePort = 0, [switch]$NoBrowser, [int]$Seconds = 0)   # (-NoBrowser -UsePort n -Seconds n: serve only, for automated checks)
$ErrorActionPreference = 'Stop'
try { Add-Type -AssemblyName System.Windows.Forms } catch { }
$Root = $PSScriptRoot   # (this script lives in the game folder it serves)
$BrowserProfile = Join-Path $env:LOCALAPPDATA 'SlayerAscendancyDemo\browser'   # browser profile (keeps its shader cache between runs)
New-Item -ItemType Directory -Force -Path $BrowserProfile | Out-Null

# ---- a free port on 127.0.0.1
$listener = $null; $port = 0   # (PowerShell names are case-insensitive: the parameter is UsePort, not Port)
$ports = if ($UsePort) { @($UsePort) } else { 8790..8810 }
foreach ($p in $ports) {
  try { $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $p); $listener.Start(); $port = $p; break }
  catch { $listener = $null }
}
if (-not $listener) { [System.Windows.Forms.MessageBox]::Show('No free local port (8790-8810).') | Out-Null; exit 1 }
$url = "http://127.0.0.1:$port/index.html"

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
$flags = @("--app=$url", "--user-data-dir=`"$BrowserProfile`"", '--start-maximized', '--ignore-gpu-blocklist', '--disable-features=Translate', '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required')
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
