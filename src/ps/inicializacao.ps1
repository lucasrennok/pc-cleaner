param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
# Primeiro byte impar = desativado no Gerenciador de Tarefas
function Testar-Ativo($aprovadas, $nome) {
    $v = (Get-Item $aprovadas).GetValue($nome)
    return -not ($v -is [byte[]] -and $v.Length -and ($v[0] % 2))
}
$itens = @(foreach ($chave in $chavesRun) {
    $k = Get-Item $chave
    $nomes = @(if ($k) { $k.GetValueNames() | Where-Object { $_ } })
    foreach ($n in $nomes) {
        $c = Obter-Caminho $k.GetValue($n)
        [pscustomobject]@{ nome = $n; caminho = [string]$c; chave = $chave; aprovacao = $chavesAprovadas[$chave]; registro = $n; atalho = $null; existe = -not (Testar-Sumiu $c); ativo = (Testar-Ativo $chavesAprovadas[$chave] $n); resto = $false }
    }
    # Sobras no controle do Gerenciador de Tarefas, de programas que ja sairam da inicializacao
    $a = Get-Item $chavesAprovadas[$chave]
    if ($a) { foreach ($n in $a.GetValueNames()) { if ($n -and $nomes -notcontains $n) {
        [pscustomobject]@{ nome = $n; caminho = ''; chave = $chavesAprovadas[$chave]; aprovacao = $null; registro = $n; atalho = $null; existe = $false; ativo = $false; resto = $true } } } }
})
$shell = New-Object -ComObject WScript.Shell
$itens += @(foreach ($p in @('usuario', [Environment]::GetFolderPath('Startup')), @('todos', [Environment]::GetFolderPath('CommonStartup'))) {
    $aprovadas = $chavesAprovadas[$p[0]]
    $nomes = @()
    foreach ($a in Get-ChildItem -LiteralPath $p[1] -File | Where-Object { $_.Name -ne 'desktop.ini' }) {
        $nomes += $a.Name
        $alvo = if ($a.Extension -eq '.lnk') { $shell.CreateShortcut($a.FullName).TargetPath } else { $a.FullName }
        [pscustomobject]@{ nome = $a.BaseName; caminho = [string]$alvo; chave = $null; aprovacao = $aprovadas; registro = $a.Name; atalho = $a.FullName; existe = -not (Testar-Sumiu $alvo); ativo = (Testar-Ativo $aprovadas $a.Name); resto = $false }
    }
    $k = Get-Item $aprovadas
    if ($k) { foreach ($n in $k.GetValueNames()) { if ($n -and $nomes -notcontains $n) {
        [pscustomobject]@{ nome = $n; caminho = ''; chave = $aprovadas; aprovacao = $null; registro = $n; atalho = $null; existe = $false; ativo = $false; resto = $true } } } }
})
Gravar-Saida $Saida $itens
