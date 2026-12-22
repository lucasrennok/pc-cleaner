# Quanto cada programa usa de processador e memoria, medido por 3 segundos.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$antes = @{}
foreach ($p in Get-Process) { $antes[$p.Id] = $p.TotalProcessorTime.TotalMilliseconds }
$relogio = [Diagnostics.Stopwatch]::StartNew()
Start-Sleep -Seconds 3
$depois = Get-Process
$total = $relogio.Elapsed.TotalMilliseconds * [Environment]::ProcessorCount
Gravar-Saida $Saida @($depois | Where-Object { $_.Id -gt 4 } | ForEach-Object {
    [pscustomobject]@{ nome = [string]$_.ProcessName; caminho = [string]$_.Path; descricao = [string]$_.Description; memoria = [double]$_.WorkingSet64
        cpu = $(if ($antes.ContainsKey($_.Id)) { [math]::Max(0, ($_.TotalProcessorTime.TotalMilliseconds - $antes[$_.Id]) / $total * 100) } else { 0 }) }
})
