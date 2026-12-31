@echo off
setlocal
title Kavach - Local tests
cd /d "%~dp0" || exit /b 1
set "NODE_OPTIONS="
set "NODE_PATH="
"runtime\node.exe" --disable-warning=ExperimentalWarning --test "tests\checks.cjs"
pause
