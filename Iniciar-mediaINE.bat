@echo off
setlocal
title mediaINE
pushd "%~dp0" || goto badfolder
py -3 -c "import sys; sys.exit(not (sys.version_info >= (3, 11)))" >nul 2>nul
if not errorlevel 1 goto usepy
python -c "import sys; sys.exit(not (sys.version_info >= (3, 11)))" >nul 2>nul
if not errorlevel 1 goto usepython
echo mediaINE necesita Python 3.11 o posterior.
echo Instala Python desde https://www.python.org/downloads/windows/
echo Despues, vuelve a abrir este archivo.
set "rc=1"
goto done

:usepy
py -3 iniciar_local.py
set "rc=%errorlevel%"
goto done

:usepython
python iniciar_local.py
set "rc=%errorlevel%"

:done
popd
if not "%rc%"=="0" pause
exit /b %rc%

:badfolder
echo Descomprime todo el ZIP antes de abrir mediaINE.
pause
exit /b 1
