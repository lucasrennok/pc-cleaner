param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$k = Get-Item $chaveFirewall
$perfis = @(Get-NetFirewallProfile)
Gravar-Saida $Saida ([pscustomobject]@{
    regras = @(foreach ($n in $k.GetValueNames()) { [pscustomobject]@{ nome = $n; regra = [string]$k.GetValue($n) } })
    perfis = @($perfis | ForEach-Object { [pscustomobject]@{ nome = [string]$_.Name; ligado = "$($_.Enabled)" -eq 'True'; registra = "$($_.LogBlocked)" -eq 'True'; log = [Environment]::ExpandEnvironmentVariables([string]$_.LogFileName) } })
    outros = @(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName FirewallProduct | Where-Object { (($_.productState -shr 8) -band 0xF0) -eq 0x10 } | ForEach-Object { [string]$_.displayName })
})
