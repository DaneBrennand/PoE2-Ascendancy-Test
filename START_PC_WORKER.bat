@echo off
REM Starts the BeastShellDemo PC worker (runs test/build jobs Claude drops into tools\pcjobs). Minimised; stop with tools\pcjobs\STOP.
set PY=
where py >nul 2>nul && set PY=py -3
if "%PY%"=="" where python >nul 2>nul && set PY=python
if "%PY%"=="" if exist "C:\Program Files\Autodesk\Maya2023\bin\mayapy.exe" set PY="C:\Program Files\Autodesk\Maya2023\bin\mayapy.exe"
if "%PY%"=="" (echo No Python found & pause & exit /b 1)
start "BeastShell PC worker" /min %PY% "%~dp0tools\pc_worker.py"
