@echo off
setlocal
pushd "%~dp0" || exit /b 1
py -3.13 -m venv .venv || goto fail
if exist "wheels\*.whl" (
  ".venv\Scripts\python.exe" -m pip install --no-index --find-links wheels -r requirements.txt || goto fail
) else (
  ".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r requirements.txt || goto fail
)
".venv\Scripts\python.exe" -m pip check || goto fail
echo Ready. Run the start script.
popd
pause
exit /b 0
:fail
echo Setup failed. Check Python 3.13 and package availability.
popd
pause
exit /b 1
