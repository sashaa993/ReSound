Unicode true
RequestExecutionLevel user
!include "MUI2.nsh"
!include "x64.nsh"
Name "ReSound"
OutFile "..\release\ReSound-Setup-${VER}-x64.exe"
InstallDir "$LOCALAPPDATA\Programs\ReSound"
SetCompressor /SOLID zlib
!define MUI_ICON "..\out\ReSound.ico"
!define MUI_UNICON "..\out\ReSound.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\ReSound.exe"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Russian"
!insertmacro MUI_LANGUAGE "English"
VIProductVersion "${VER}.0"
VIAddVersionKey "ProductName" "ReSound"
VIAddVersionKey "FileDescription" "ReSound Setup"
VIAddVersionKey "FileVersion" "${VER}"
VIAddVersionKey "LegalCopyright" "ReSound"
Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK "ReSound requires Windows x64."
    Abort
  ${EndIf}
FunctionEnd
Section
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File /r "..\release\ReSound\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\ReSound.lnk" "$INSTDIR\ReSound.exe"
  CreateShortcut "$DESKTOP\ReSound.lnk" "$INSTDIR\ReSound.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ReSound" "DisplayName" "ReSound"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ReSound" "DisplayVersion" "${VER}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ReSound" "DisplayIcon" "$INSTDIR\ReSound.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ReSound" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
  SetShellVarContext current
  Delete "$SMPROGRAMS\ReSound.lnk"
  Delete "$DESKTOP\ReSound.lnk"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ReSound"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "ReSound"
  !include "..\release\remove.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
