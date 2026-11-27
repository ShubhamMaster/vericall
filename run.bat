@echo off
cd /d "%~dp0"
echo Starting VeriCall Studio on http://localhost:8765 ...
start "" http://localhost:8765
python -m uvicorn app.main:app --port 8765
pause
