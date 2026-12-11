@echo off
rem ==========================================================================
rem  Webapp gestione cantiere 26_071 Gardesana
rem  Da eseguire UNA VOLTA, con doppio clic, prima di caricare la cartella su GitHub.
rem  1. copia qui le planimetrie raster (cartella "tiles", migliaia di file)
rem     dalla cartella della webapp del sopralluogo;
rem  2. toglie la cartella "apps-script" della versione precedente con Google.
rem  Dopo la copia questa cartella contiene tutto e non dipende dal sopralluogo.
rem ==========================================================================
setlocal
cd /d "%~dp0"
set "SRC=%~dp0..\webapp_sopralluogo_26071_gardesana\Gardesana\tiles"
if not exist "%SRC%\tavole" goto nosrc
echo Copio le planimetrie: alcune migliaia di file, qualche minuto...
robocopy "%SRC%" "%~dp0tiles" /E /NFL /NDL /NJH /NP /R:1 /W:1
if errorlevel 8 goto copyerr
if exist "%~dp0apps-script" rmdir /s /q "%~dp0apps-script"
echo.
echo Fatto. La cartella contiene tutto quello che serve: ora puoi caricarla su GitHub.
pause
exit /b 0
:nosrc
echo Non trovo la cartella delle planimetrie:
echo    %SRC%
echo Copia a mano la cartella "tiles" della webapp del sopralluogo dentro questa cartella.
pause
exit /b 1
:copyerr
echo La copia non e' riuscita. Riprova, oppure copia a mano la cartella "tiles".
pause
exit /b 1
