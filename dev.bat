@echo off
REM Vocal Scorer dev mode: backend with auto-reload + Vite dev server
set "ROOT=%~dp0"

if not exist "%ROOT%backend\.venv\Scripts\python.exe" (
  echo Backend venv not found. See docs\setup.md
  exit /b 1
)

start "Vocal Scorer API" cmd /k "cd /d "%ROOT%backend" && .venv\Scripts\python -m uvicorn app.main:app --reload --port 8000"

if exist "%ROOT%frontend\package.json" (
  start "Vocal Scorer UI" cmd /k "cd /d "%ROOT%frontend" && npm run dev"
  timeout /t 4 >nul
  start "" http://localhost:5173
) else (
  timeout /t 3 >nul
  start "" http://localhost:8000/api/health
)
