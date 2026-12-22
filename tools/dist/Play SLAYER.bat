@echo off
REM SLAYER - Secret Duelist Ascendancy (Concept Vertical Slice)
REM Starts a small local server for the game folder and opens the game in Chrome / Edge (app window, F11 = fullscreen).
start "" powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0game\launch.ps1"
