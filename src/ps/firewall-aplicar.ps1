# As regras criadas aqui tem nome PCCleaner-*. As outras so saem com backup, por registro-aplicar.ps1.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$e = Ler-Entrada $Entrada
function Aplicar($i) {
    switch ($i.acao) {
        'ligar' { Achar-Regra $i.nome | Set-NetFirewallRule -Enabled True -ErrorAction Stop }
        'desligar' { Achar-Regra $i.nome | Set-NetFirewallRule -Enabled False -ErrorAction Stop }
        # A regra continua valendo em casa e na empresa, mas nao em Wi-Fi de rua
        'privada' { Achar-Regra $i.nome | Set-NetFirewallRule -Profile 'Domain, Private' -ErrorAction Stop }
        'todas' { Achar-Regra $i.nome | Set-NetFirewallRule -Profile Any -ErrorAction Stop }
        'perfil' {
            if ($i.perfil -notin 'Domain', 'Private', 'Public') { throw 'Rede desconhecida' }
            Set-NetFirewallProfile -Name $i.perfil -Enabled $(if ($i.ligar) { 'True' } else { 'False' }) -ErrorAction Stop
        }
        'apagar' {
            if ($i.nome -notlike 'PCCleaner-*') { throw 'So as regras criadas pelo app podem ser apagadas' }
            Achar-Regra $i.nome | Remove-NetFirewallRule -ErrorAction Stop
        }
        'bloquearPrograma' {
            if (-not [IO.File]::Exists($i.caminho)) { throw 'O programa nao existe' }
            $nome = [IO.Path]::GetFileNameWithoutExtension($i.caminho)
            foreach ($d in 'Inbound', 'Outbound') {
                New-NetFirewallRule -Name "PCCleaner-$([guid]::NewGuid())" -DisplayName "PC Cleaner: $nome sem internet" -Program $i.caminho -Direction $d -Action Block -ErrorAction Stop | Out-Null
            }
        }
        # Tira so os cortes que o app fez para este programa
        'liberarPrograma' {
            foreach ($n in @($i.nomes)) {
                if ($n -notlike 'PCCleaner-*') { throw 'So as regras criadas pelo app podem ser apagadas' }
                Achar-Regra $n | Remove-NetFirewallRule -ErrorAction Stop
            }
        }
        'bloquearIp' {
            $ip = [Net.IPAddress]::Parse($i.ip).ToString()
            foreach ($d in 'Inbound', 'Outbound') {
                New-NetFirewallRule -Name "PCCleaner-$(if ($i.temporario) { 'tmp-' })$([guid]::NewGuid())" -DisplayName "PC Cleaner: IP $ip bloqueado" -RemoteAddress $ip -Direction $d -Action Block -ErrorAction Stop | Out-Null
            }
        }
        # Tira os bloqueios de 1 hora feitos pela vigia: os de um endereco ou, sem endereco, todos os que sobraram
        'liberarTemporarios' {
            Get-NetFirewallRule -Name 'PCCleaner-tmp-*' -ErrorAction SilentlyContinue |
                Where-Object { -not $i.ip -or $_.DisplayName -eq "PC Cleaner: IP $($i.ip) bloqueado" } | Remove-NetFirewallRule -ErrorAction Stop
        }
        # Tira todos os bloqueios que o app fez para um endereco, temporarios ou nao
        'liberarIp' {
            $ip = [Net.IPAddress]::Parse($i.ip).ToString()
            Get-NetFirewallRule -Name 'PCCleaner-*' -ErrorAction SilentlyContinue |
                Where-Object { $_.DisplayName -eq "PC Cleaner: IP $ip bloqueado" } | Remove-NetFirewallRule -ErrorAction Stop
        }
        # Ignora as excecoes: nada de fora entra, so o que o PC pediu
        'blindar' { Set-NetFirewallProfile -All -Enabled True -AllowInboundRules $(if ($i.ligar) { 'False' } else { 'True' }) -ErrorAction Stop }
        'registrarBloqueios' { Set-NetFirewallProfile -All -LogBlocked $(if ($i.ligar) { 'True' } else { 'False' }) -ErrorAction Stop }
        default { throw 'Acao desconhecida' }
    }
}
Gravar-Saida $Saida @(foreach ($i in $e) {
    try { Aplicar $i; [pscustomobject]@{ ok = $true; erro = $null } } catch { [pscustomobject]@{ ok = $false; erro = $_.Exception.Message } }
})
