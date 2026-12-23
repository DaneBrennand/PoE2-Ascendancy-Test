@echo off
REM Soulslayer - Duelist Ascendancy Prototype (Beast Shell = the ascended form)
REM Launches the game in its own app window (no browser tabs / address bar), F11 toggles fullscreen.
REM Uses a dedicated profile folder next to the game, so its compiled-shader cache persists between launches.
setlocal
set URL=http://127.0.0.1:8765/index.html
set PROFILE=%~dp0.appprofile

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
set FLAGS=--app=%URL% --user-data-dir="%PROFILE%" --window-size=%WS% --window-position=%WP% --ignore-gpu-blocklist --disable-features=Translate --no-first-run --no-default-browser-check --autoplay-policy=no-user-gesture-required

set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
REM (11:58) tools\centerwin.ps1 waits for the game window and centres it on the screen in real pixels
start "" /min powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%~dp0tools\centerwin.ps1"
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
