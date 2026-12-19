@echo off
setlocal
pushd "%~dp0" || exit /b 1
if not exist ".venv\Scripts\python.exe" (
  echo Run the setup script first.
  goto fail
)
".venv\Scripts\python.exe" -X utf8 -m backend.launcher start
if errorlevel 1 goto fail
popd
exit /b 0
:fail
popd
if not defined PC_LEARN_NO_BROWSER pause
exit /b 1
