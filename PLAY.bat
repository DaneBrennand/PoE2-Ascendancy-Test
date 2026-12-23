@echo off
REM Soulslayer - Duelist Ascendancy Prototype (Beast Shell = the ascended form)
REM Launches the game in its own app window (no browser tabs / address bar), F11 toggles fullscreen.
REM Uses a dedicated profile folder next to the game, so its compiled-shader cache persists between launches.
setlocal
REM (00:37) the Windows mouse pointer size (CursorBaseSize, 32 = default) for the game's own arrow cursor
set CUR=32
for /f "usebackq" %%v in (`powershell -NoProfile -Command "try { (Get-ItemProperty 'HKCU:\Control Panel\Cursors' -Name CursorBaseSize -ErrorAction Stop).CursorBaseSize } catch { 32 }"`) do set CUR=%%v
set URL=http://127.0.0.1:8765/index.html?cur=%CUR%
set PROFILE=%~dp0.appprofile
if not exist "%PROFILE%" mkdir "%PROFILE%"

REM make sure the local server is running (the Maya worker normally serves port 8765)
netstat -ano | find ":8765" | find "LISTENING" >nul
if errorlevel 1 (
  if exist "C:\Program Files\Autodesk\Maya2023\bin\mayapy.exe" (
    start "BeastShell server" /min "C:\Program Files\Autodesk\Maya2023\bin\mayapy.exe" "%~dp0tools\devserver.py"
  ) else (
    start "BeastShell server" /min python "%~dp0tools\devserver.py"
  )
  timeout /t 2 /nobreak >nul
)

REM 2560x1400 real pixels, centred (tools\resetwin.ps1 converts for display scaling and forgets a saved maximised state)
set WS=2560,1400& set WP=0,0
for /f "tokens=1,2" %%a in ('powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\resetwin.ps1" "%PROFILE%"') do (set WS=%%a& set WP=%%b)
set FLAGS=--app=%URL% --user-data-dir="%PROFILE%" --window-size=%WS% --window-position=%WP% --ignore-gpu-blocklist --disable-features=Translate --no-first-run --no-default-browser-check --autoplay-policy=no-user-gesture-required --default-background-color=000000ff --force-dark-mode

REM (user 14:26) a black cover where the window opens (tools\dist\cover.ps1) so the browser's grey empty window is never seen
for /f "tokens=1,2 delims=," %%a in ("%WS%") do (set CW=%%a& set CH=%%b)
for /f "tokens=1,2 delims=," %%a in ("%WP%") do (set CX=%%a& set CY=%%b)
set "RDY=%PROFILE%\cover.ready"
del "%RDY%" >nul 2>&1
start "" /min powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0tools\dist\cover.ps1" -X %CX% -Y %CY% -W %CW% -H %CH% -Ready "%RDY%"
powershell -NoProfile -Command "$t=[DateTime]::Now; while(-not (Test-Path $env:RDY) -and ([DateTime]::Now-$t).TotalSeconds -lt 3){Start-Sleep -Milliseconds 15}"
del "%RDY%" >nul 2>&1
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if exist "%CHROME%" (
  start "" "%CHROME%" %FLAGS%
  goto :eof
)
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if exist "%EDGE%" (
  start "" "%EDGE%" %FLAGS%
  goto :eof
)
REM fallback: default browser
start "" %URL%
