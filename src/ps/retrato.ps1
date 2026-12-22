# Retrato leve do que esta instalado e do que abre sozinho, para a vigia comparar com o anterior.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
Gravar-Saida $Saida ([pscustomobject]@{
    programas = @(foreach ($r in $raizesUninstall) { Get-ChildItem $r | ForEach-Object { $_.GetValue('DisplayName') } | Where-Object { $_ } } ) | Select-Object -Unique
    inicializacao = @(foreach ($c in $chavesRun) { $k = Get-Item $c; if ($k) { $k.GetValueNames() | Where-Object { $_ } } }) +
        @(foreach ($p in [Environment]::GetFolderPath('Startup'), [Environment]::GetFolderPath('CommonStartup')) { Get-ChildItem -LiteralPath $p -File | Where-Object { $_.Name -ne 'desktop.ini' } | ForEach-Object { $_.Name } })
    servicos = @(Get-CimInstance Win32_Service | Where-Object { $_.PathName -notmatch '\\Windows\\' } | ForEach-Object { [string]$_.DisplayName })
    # Defesas do PC: se algo aqui mudar sem voce pedir, e sinal de invasao
    defesas = @(
        foreach ($p in Get-NetFirewallProfile -PolicyStore ActiveStore) { "Firewall $($p.Name): $(if ([string]$p.Enabled -eq 'True') { 'ligado' } else { 'desligado' })" }
        foreach ($a in Get-CimInstance -Namespace 'root\SecurityCenter2' AntiVirusProduct) { "Antivirus $($a.displayName): $(if (([int]$a.productState -shr 12) -band 1) { 'ligado' } else { 'desligado' })" }
        # So o DNS fixado a mao: o que vem do roteador muda a cada Wi-Fi
        foreach ($i in Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Services\Tcpip\Parameters\Interfaces\*') { if ($i.NameServer) { "DNS fixo: $($i.NameServer)" } }
        $h = Get-FileHash -LiteralPath "$env:SystemRoot\System32\drivers\etc\hosts" -Algorithm SHA256
        if ($h) { "Arquivo hosts: $($h.Hash.Substring(0, 12))" }
        $i = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'
        "Proxy: $(if ($i.ProxyEnable) { $i.ProxyServer } elseif ($i.AutoConfigURL) { $i.AutoConfigURL } else { 'nenhum' })"
        foreach ($u in Get-LocalGroupMember -SID 'S-1-5-32-544') { "Administrador: $($u.Name)" }
    )
    portas = @(Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -lt 49152 -and $_.LocalAddress -notmatch '^(127\.|::1$)' } | ForEach-Object {
        "$((Get-Process -Id $_.OwningProcess).ProcessName), porta $($_.LocalPort)" } | Select-Object -Unique)
    tarefas = @(Get-ScheduledTask | Where-Object { $_.TaskPath -notlike '\Microsoft\*' } | ForEach-Object { [string]$_.TaskName })
})
