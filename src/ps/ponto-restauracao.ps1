# Cria um ponto de restauracao do Windows antes de mexer no registro. O Windows so aceita um por dia, entao usa o que houver.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
function Ultimo {
    $datas = @(Get-ComputerRestorePoint | ForEach-Object { [datetime]::ParseExact(([string]$_.CreationTime).Substring(0, 14), 'yyyyMMddHHmmss', [Globalization.CultureInfo]::InvariantCulture, 'AssumeUniversal') } | Sort-Object -Descending)
    if ($datas.Count) { return $datas[0] }
    return $null
}
$desde = (Get-Date).AddHours(-24)
$antes = Ultimo
if ($antes -and $antes -gt $desde) { Gravar-Saida $Saida ([pscustomobject]@{ situacao = 'recente'; erro = $null }); return }
$erro = $null
try { Checkpoint-Computer -Description 'PC Cleaner' -RestorePointType MODIFY_SETTINGS -WarningAction SilentlyContinue -ErrorAction Stop } catch { $erro = $_.Exception.Message }
# Com a protecao do sistema desligada, o comando nem sempre reclama. Quem diz se deu certo e a lista.
$agora = Ultimo
Gravar-Saida $Saida ([pscustomobject]@{ situacao = $(if ($agora -and $agora -gt $desde) { 'criado' } else { 'desligado' }); erro = $erro })
