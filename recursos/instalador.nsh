; Fora de Arquivos de Programas, qualquer programa conseguiria trocar os arquivos do app, que depois rodam como
; administrador. Aqui a pasta escolhida ganha a mesma permissao: todos leem, so administradores mudam. Os codigos sao os
; dos grupos Administradores, Sistema e Usuarios, iguais em qualquer idioma.
!macro customInstall
  nsExec::ExecToLog '"$SYSDIR\icacls.exe" "$INSTDIR" /inheritance:r /grant:r *S-1-5-32-544:(OI)(CI)F *S-1-5-18:(OI)(CI)F *S-1-5-32-545:(OI)(CI)RX /q'
  Pop $0
  ${If} $0 != 0
    MessageBox MB_ICONEXCLAMATION|MB_OK "Nao deu para proteger a pasta do PC Cleaner. Instale em Arquivos de Programas." /SD IDOK
  ${EndIf}
!macroend
