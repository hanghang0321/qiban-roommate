!include "nsDialogs.nsh"

!macro customWelcomePage
  Page custom QibanWelcome QibanWelcomeLeave
  Var QibanCaption
  Var QibanFrame
  Var QibanBitmap

  Function QibanWelcome
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}
    !insertmacro MUI_HEADER_TEXT "欢迎来到栖伴" "准备你和室友的小房间"
    InitPluginsDir
    File /oname=$PLUGINSDIR\qiban-whale.bmp "${BUILD_RESOURCES_DIR}\setup-whale.bmp"
    ${NSD_CreateBitmap} 8u 15u 82u 81u ""
    Pop $0
    ${NSD_SetBitmap} $0 "$PLUGINSDIR\qiban-whale.bmp" $QibanBitmap
    ${NSD_CreateLabel} 96u 13u 185u 18u "溟月在这里等你。"
    Pop $0
    ${NSD_CreateLabel} 96u 36u 190u 18u "﹏　（・ω・）　﹏"
    Pop $QibanCaption
    ${NSD_CreateLabel} 96u 58u 192u 58u "安装程序会准备栖伴和 DeepSeek Harness 桌面端。首次打开后，室友会带你设置语音和后台任务。"
    Pop $0
    StrCpy $QibanFrame 0
    ${NSD_CreateTimer} QibanWelcomeTick 470
    nsDialogs::Show
    ${NSD_KillTimer} QibanWelcomeTick
    ${NSD_FreeBitmap} $QibanBitmap
  FunctionEnd

  Function QibanWelcomeTick
    IntOp $QibanFrame $QibanFrame + 1
    IntOp $QibanFrame $QibanFrame % 4
    ${If} $QibanFrame == 1
      ${NSD_SetText} $QibanCaption "﹏　　 （・ω・）°　﹏"
    ${ElseIf} $QibanFrame == 2
      ${NSD_SetText} $QibanCaption "﹏　　　 （−ω−）　○"
    ${ElseIf} $QibanFrame == 3
      ${NSD_SetText} $QibanCaption "﹏　　 （・ω・）　﹏"
    ${Else}
      ${NSD_SetText} $QibanCaption "﹏　（・ω・）　﹏"
    ${EndIf}
  FunctionEnd

  Function QibanWelcomeLeave
  FunctionEnd
!macroend

!macro customInstall
  DetailPrint "溟月正在检查 DeepSeek Harness 桌面端。缺失时会从 DeepSeek 官网下载安装。"
  SetOutPath "$INSTDIR\resources\dsh-integration"
  nsExec::ExecToLog '"$WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File .\setup-dsh.ps1 -Install'
  Pop $0
  SetOutPath "$INSTDIR"
  ${If} $0 != "0"
    MessageBox MB_OK|MB_ICONEXCLAMATION "栖伴已安装。DSH 暂未配置成功，可先进入房间，再按引导连接 DeepSeek Harness。" /SD IDOK
  ${EndIf}
!macroend
