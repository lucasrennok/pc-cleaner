# So le. O que falta saber para dizer quais problemas conhecidos valem para este PC.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$sb = 'HKLM:\SYSTEM\CurrentControlSet\Control\SecureBoot'
$kb = Get-HotFix | Where-Object { $_.InstalledOn } | Sort-Object InstalledOn -Descending | Select-Object -First 1
Gravar-Saida $Saida ([pscustomobject]@{
    secureBoot = (Get-ItemProperty "$sb\State").UEFISecureBootEnabled -eq 1
    # "updated" quando os certificados novos ja estao na placa-mae
    certificados = [string](Get-ItemProperty "$sb\Servicing").UEFICA2023Status
    ultimaAtualizacao = $(if ($kb) { [DateTimeOffset]::new($kb.InstalledOn).ToUnixTimeMilliseconds() })
    drivers = @(Get-CimInstance Win32_SystemDriver | Where-Object { $_.State -eq 'Running' } | ForEach-Object {
        $c = Obter-Caminho ($_.PathName -replace '^\\SystemRoot', $env:SystemRoot -replace '^system32', "$env:SystemRoot\system32")
        if ($c -match '\\(RTCore(32|64)|AMDRyzenMasterDriver\w*|gdrv\d?|WinRing0(x64)?|AsIO\d?|ene|inpoutx64)\.sys$') {
            [pscustomobject]@{ arquivo = [IO.Path]::GetFileName($c); caminho = $c; versao = [string][Diagnostics.FileVersionInfo]::GetVersionInfo($c).FileVersion } } })
    clevo = [IO.Directory]::Exists([IO.Path]::Combine(${env:ProgramFiles(x86)}, 'ControlCenter')) -or [bool](Get-CimInstance Win32_PnPEntity -Filter "DeviceID LIKE 'ACPI\\CLV0001%'")
})
