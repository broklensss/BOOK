@echo off
cd /d "%~dp0"
where git >nul 2>nul
if errorlevel 1 goto nogit
git config user.email >nul 2>nul || git config user.email "user@example.com"
git config user.name >nul 2>nul || git config user.name "user"
if exist ".git" goto normal
echo.
echo Paste your GitHub repository link and press Enter.
echo Example: https://github.com/yourname/yourrepo.git
set /p REPO=Link: 
git init
git branch -M main
git remote add origin %REPO%
git add -A
git commit -m "update"
git push -u origin main --force
goto done
:normal
git add -A
git commit -m "update"
git push -u origin main
:done
echo.
echo Done. Open your repo on GitHub, tab Actions, wait 3-5 minutes,
echo then the APK appears in Releases.
pause
exit /b
:nogit
echo Git is not installed. Opening the download page.
echo Install it with default options, then double click upload.bat again.
start https://git-scm.com/download/win
pause
