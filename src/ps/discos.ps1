param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
Gravar-Saida $Saida @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Where-Object { $_.Size } | ForEach-Object {
    [pscustomobject]@{ letra = $_.DeviceID; nome = [string]$_.VolumeName; total = [double]$_.Size; livre = [double]$_.FreeSpace } })
