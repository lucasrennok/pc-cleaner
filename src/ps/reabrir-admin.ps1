param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$e = Ler-Entrada $Entrada
try {
    if ($e.args) { Start-Process -FilePath $e.exe -ArgumentList $e.args -Verb RunAs -ErrorAction Stop } else { Start-Process -FilePath $e.exe -Verb RunAs -ErrorAction Stop }
    Gravar-Saida $Saida ([pscustomobject]@{ ok = $true })
}
catch { Gravar-Saida $Saida ([pscustomobject]@{ ok = $false }) }
