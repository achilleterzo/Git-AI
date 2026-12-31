; Electron's GPU sandbox runs as an AppContainer and must be able to read the app
; folder. Where the parent folder grants another AppContainer but not "all
; application packages", the app closes at launch, so grant read and execute to
; S-1-15-2-1 and S-1-15-2-2. Files in the folder inherit both entries.
!macro customInstall
  nsExec::ExecToLog '"$SYSDIR\icacls.exe" "$INSTDIR" /grant "*S-1-15-2-1:(OI)(CI)(RX)" "*S-1-15-2-2:(OI)(CI)(RX)" /C /Q'
  Pop $0
!macroend
