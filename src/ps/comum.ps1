# Funcoes usadas pelos outros scripts. Entrada e saida sao sempre arquivos JSON.
$ErrorActionPreference = 'SilentlyContinue'
# So os modulos do Windows. Um vetor comum de invasao e deixar um modulo falso na pasta Documentos da pessoa.
$env:PSModulePath = [IO.Path]::Combine($PSHOME, 'Modules')

# Com 'canal', os dados vem e vao pelo proprio processo, e nenhum outro programa consegue trocar no caminho
function Ler-Entrada($arquivo) {
    if ($arquivo -ne 'canal') { return ([IO.File]::ReadAllText($arquivo) | ConvertFrom-Json) }
    $leitor = New-Object IO.StreamReader([Console]::OpenStandardInput(), (New-Object Text.UTF8Encoding($false)))
    return ($leitor.ReadToEnd() | ConvertFrom-Json)
}
function Gravar-Saida($arquivo, $dados) {
    # ConvertTo-Json do PowerShell 5.1 transforma lista de 1 item em objeto; por isso o @() e o -InputObject.
    $json = ConvertTo-Json -InputObject $dados -Depth 6 -Compress
    if ($arquivo -ne 'canal') { [IO.File]::WriteAllText($arquivo, $json); return }
    $bytes = [Text.Encoding]::ASCII.GetBytes("`n<<PCC:$([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json)))>>`n")
    $canal = [Console]::OpenStandardOutput()
    $canal.Write($bytes, 0, $bytes.Length)
    $canal.Flush()
}
# Tira o caminho do executavel de uma linha de comando
function Obter-Caminho($cmd) {
    $c = [Environment]::ExpandEnvironmentVariables([string]$cmd).Trim() -replace '^\\\?\?\\', ''
    if ($c -match '^"([^"]+)"') { $c = $Matches[1] }
    elseif ($c -match '^(.+?\.(exe|com|bat|cmd|sys|dll|ps1|vbs|js|msc|ico))(\s|,|$)') { $c = $Matches[1] }
    if ($c -match '^[A-Za-z]:\\') { return $c }
    return $null
}
# So diz que sumiu quando o disco existe e o local nao e protegido pelo Windows
function Testar-Sumiu($caminho) {
    if (-not $caminho -or $caminho -match '\\WindowsApps\\') { return $false }
    if (-not [IO.Directory]::Exists($caminho.Substring(0, 3))) { return $false }
    return -not ([IO.File]::Exists($caminho) -or [IO.Directory]::Exists($caminho))
}

$raizesUninstall = @('HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall',
    'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall',
    'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall')
$chavesRun = @('HKCU:\Software\Microsoft\Windows\CurrentVersion\Run', 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run',
    'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run')
# Onde o Gerenciador de Tarefas guarda se cada item da inicializacao esta ativado
$chavesAprovadas = @{
    'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'
    'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run' = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'
    'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run' = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run32'
    'usuario' = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\StartupFolder'
    'todos' = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\StartupFolder'
}
$raizesAppPaths = @('HKLM:\Software\Microsoft\Windows\CurrentVersion\App Paths', 'HKCU:\Software\Microsoft\Windows\CurrentVersion\App Paths')
$chaveFirewall = 'HKLM:\SYSTEM\CurrentControlSet\Services\SharedAccess\Parameters\FirewallPolicy\FirewallRules'
$chavesPath = @{ HKCU = 'HKCU:\Environment'; HKLM = 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Environment' }

# Varios comandos entendem * ? [ ] como "qualquer coisa", e um item com esses sinais no nome levaria outros junto.
# No registro, -LiteralPath ja faz o nome valer ao pe da letra. Escapar o nome ali faz o Windows nao achar o item.
# A regra do firewall com exatamente este nome. Regras criadas pelo Windows tem o caminho do programa no nome.
function Achar-Regra($nome) {
    $r = @($(if ([string]$nome -match '[*?\[\]`]') { Get-NetFirewallRule } else { Get-NetFirewallRule -Name $nome -ErrorAction Stop }) | Where-Object { $_.Name -eq $nome })
    if ($r.Count -ne 1) { throw 'A regra nao foi encontrada' }
    return $r[0]
}

function Ler-Path($hive) { return [string](Get-Item $chavesPath[$hive]).GetValue('Path', '', 'DoNotExpandEnvironmentNames') }
