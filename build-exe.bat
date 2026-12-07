@echo off
cd /d "%~dp0"
echo ===================================================
echo   Dang dong goi Starry Sea Notes thanh file .EXE...
echo ===================================================
echo.

where npm >nul 2>nul
if errorlevel 1 (
  echo [LOI] Chua cai Node.js. Tai ban LTS tai https://nodejs.org roi chay lai file nay.
  pause
  exit /b 1
)

call npm install
if errorlevel 1 (
  echo.
  echo [LOI] npm install that bai. Xem thong bao loi o tren.
  pause
  exit /b 1
)

call npm run exe
if errorlevel 1 (
  echo.
  echo [LOI] Dong goi that bai. Xem thong bao loi o tren.
  pause
  exit /b 1
)

echo.
echo ===================================================
echo   Hoan tat! File .exe nam trong thu muc "release"
echo ===================================================
if exist "release" explorer "release"
pause
