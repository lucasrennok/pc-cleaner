# Fecha os processos que rodam exatamente dos caminhos recebidos, para o arquivo poder ser isolado.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$e = Ler-Entrada $Entrada
$n = 0
foreach ($p in Get-Process) { if ($p.Path -and $e.caminhos -contains $p.Path) { Stop-Process -Id $p.Id -Force; $n++ } }
if ($n) { Start-Sleep -Milliseconds 800 }
Gravar-Saida $Saida ([pscustomobject]@{ encerrados = $n })
