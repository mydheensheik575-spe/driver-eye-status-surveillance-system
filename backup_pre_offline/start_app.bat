@echo off
echo Starting Driver Surveillance System...
echo Starting Local Server...

set "PY_EXE=python"
if exist "..\.venv\Scripts\python.exe" set "PY_EXE=..\.venv\Scripts\python.exe"
if exist ".venv\Scripts\python.exe" set "PY_EXE=.venv\Scripts\python.exe"

start "Python Server" "%PY_EXE%" server.py
echo Waiting for server to initialize...
timeout /t 3 /nobreak >nul
echo Opening in default browser...
start http://localhost:8000
pause

