# Remove (acao=remover), devolve (acao=devolver) ou liga e desliga (acao=alternar) itens do registro.
# Ao remover, confere de novo se o alvo sumiu e devolve em "dados" o que precisa para desfazer.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$e = Ler-Entrada $Entrada

function Raiz-Valida($chave, $raizes) { return ($raizes -contains (Split-Path $chave)) }
function Exportar-Chave($chave) {
    $tmp = [IO.Path]::GetTempFileName()
    reg.exe export ($chave -replace '^(HK..):', '$1') $tmp /y | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Nao deu para fazer o backup da chave' }
    $texto = [IO.File]::ReadAllText($tmp); Remove-Item $tmp
    if ($texto.Length -lt 40) { throw 'O backup da chave saiu vazio' }
    return $texto
}
function Exigir-Sumiu($cmd) { if (-not (Testar-Sumiu (Obter-Caminho $cmd))) { throw 'O programa existe agora, entao nada foi mudado' } }
# O texto do backup fica em um arquivo comum. So entram chaves de dentro dos lugares que o app limpa.
function Exigir-Reg($texto) {
    $aceitas = @($raizesUninstall + $raizesAppPaths | ForEach-Object { ($_ -replace '^HKLM:', 'HKEY_LOCAL_MACHINE' -replace '^HKCU:', 'HKEY_CURRENT_USER') + '\' })
    $chaves = @(([string]$texto -split "`r?`n") | Where-Object { $_ -match '^\s*\[' })
    if (-not $chaves) { throw 'O backup desta chave esta vazio' }
    foreach ($c in $chaves) {
        $c = $c.Trim().Trim('[', ']')
        if (-not @($aceitas | Where-Object { $c.StartsWith($_, [StringComparison]::OrdinalIgnoreCase) }).Count) { throw 'O backup desta chave foi mudado' }
    }
}
function Gravar-Path($hive, $partes) {
    $novo = $partes -join ';'
    if (-not $novo) { throw 'O PATH ficaria vazio' }
    Set-ItemProperty $chavesPath[$hive] -Name Path -Value $novo -Type ExpandString -ErrorAction Stop
}

function Remover($i) {
    switch ($i.tipo) {
        { $_ -in 'desinstalador', 'apppath' } {
            $raizes = if ($i.tipo -eq 'apppath') { $raizesAppPaths } else { $raizesUninstall }
            if (-not (Raiz-Valida $i.chave $raizes)) { throw 'Chave invalida' }
            $k = Get-Item -LiteralPath $i.chave -ErrorAction Stop
            Exigir-Sumiu $(if ($i.tipo -eq 'apppath') { $k.GetValue('') } else { $k.GetValue('UninstallString') })
            $texto = Exportar-Chave $i.chave
            Remove-Item -LiteralPath $i.chave -Recurse -ErrorAction Stop
            return @{ tipo = 'chave'; reg = $texto }
        }
        'inicializacao' {
            if ($chavesRun -notcontains $i.chave) { throw 'Chave invalida' }
            $k = Get-Item $i.chave -ErrorAction Stop
            if ($k.GetValueNames() -notcontains $i.nome) { throw 'O item ja nao existe' }
            if (-not $i.forcar) { Exigir-Sumiu $k.GetValue($i.nome) }
            $d = @{ tipo = 'valor'; chave = $i.chave; nome = $i.nome; formato = [string]$k.GetValueKind($i.nome)
                valor = [string]$k.GetValue($i.nome, '', 'DoNotExpandEnvironmentNames') }
            Remove-ItemProperty -LiteralPath $i.chave -Name $i.nome -ErrorAction Stop
            # Sem isto, o Gerenciador de Tarefas continua lembrando do item
            Remove-ItemProperty -LiteralPath $chavesAprovadas[$i.chave] -Name $i.nome
            return $d
        }
        'aprovacao' {
            if ($chavesAprovadas.Values -notcontains $i.chave) { throw 'Chave invalida' }
            $v = (Get-Item $i.chave -ErrorAction Stop).GetValue($i.nome)
            if ($v -isnot [byte[]]) { throw 'O item ja nao existe' }
            Remove-ItemProperty -LiteralPath $i.chave -Name $i.nome -ErrorAction Stop
            return @{ tipo = 'aprovacao'; chave = $i.chave; nome = $i.nome; valor = [Convert]::ToBase64String($v) }
        }
        'path' {
            if (-not $chavesPath.ContainsKey($i.chave)) { throw 'Chave invalida' }
            $partes = @((Ler-Path $i.chave) -split ';' | Where-Object { $_ })
            if ($partes -notcontains $i.nome) { throw 'O item ja nao existe' }
            Exigir-Sumiu ('"' + $i.nome.Trim('"') + '"')
            Gravar-Path $i.chave @($partes | Where-Object { $_ -ne $i.nome })
            return @{ tipo = 'path'; chave = $i.chave; parte = $i.nome }
        }
        'firewall' {
            $k = Get-Item $chaveFirewall -ErrorAction Stop
            $regra = [string]$k.GetValue($i.chave)
            if ($regra -notmatch '\|App=([^|]+)\|') { throw 'A regra ja nao existe' }
            if (-not $i.forcar) { Exigir-Sumiu $Matches[1] }
            Achar-Regra $i.chave | Remove-NetFirewallRule -ErrorAction Stop
            return @{ tipo = 'firewall'; nome = $i.chave; regra = $regra }
        }
        default { throw 'Tipo desconhecido' }
    }
}

# Liga ou desliga um item da inicializacao do mesmo jeito que o Gerenciador de Tarefas: o item continua la.
# O primeiro byte diz se vale (2 ligado, 3 desligado), e os ultimos oito, quando foi desligado.
function Alternar($i) {
    if ($chavesAprovadas.Values -notcontains $i.chave) { throw 'Chave invalida' }
    Garantir-Chave $i.chave
    $v = New-Object byte[] 12
    if ($i.ativar) { $v[0] = 2 } else { $v[0] = 3; [BitConverter]::GetBytes([DateTime]::UtcNow.ToFileTime()).CopyTo($v, 4) }
    New-ItemProperty -LiteralPath $i.chave -Name $i.nome -Value $v -PropertyType Binary -Force -ErrorAction Stop | Out-Null
}

# A chave pode ter sumido desde o backup. So cria se faltar, porque New-Item -Force apaga o que ja houver nela.
function Garantir-Chave($chave) { if (-not (Test-Path -LiteralPath $chave)) { New-Item -Path $chave -Force -ErrorAction Stop | Out-Null } }
function Devolver($d) {
    switch ($d.tipo) {
        'chave' {
            Exigir-Reg $d.reg
            $tmp = [IO.Path]::GetTempFileName()
            [IO.File]::WriteAllText($tmp, $d.reg, [Text.Encoding]::Unicode)
            reg.exe import $tmp 2>&1 | Out-Null; $codigo = $LASTEXITCODE
            Remove-Item $tmp
            if ($codigo -ne 0) { throw 'O Windows recusou o backup desta chave. Abra o app como administrador e tente de novo.' }
        }
        'valor' {
            if ($chavesRun -notcontains $d.chave) { throw 'Chave invalida' }
            Garantir-Chave $d.chave
            if ((Get-Item $d.chave).GetValueNames() -contains $d.nome) { throw 'Ja existe um item com este nome' }
            New-ItemProperty -LiteralPath $d.chave -Name $d.nome -Value $d.valor -PropertyType $d.formato -ErrorAction Stop | Out-Null
        }
        'aprovacao' {
            if ($chavesAprovadas.Values -notcontains $d.chave) { throw 'Chave invalida' }
            Garantir-Chave $d.chave
            Set-ItemProperty -LiteralPath $d.chave -Name $d.nome -Value ([Convert]::FromBase64String($d.valor)) -Type Binary -ErrorAction Stop
        }
        'path' {
            if (-not $chavesPath.ContainsKey($d.chave)) { throw 'Chave invalida' }
            $partes = @((Ler-Path $d.chave) -split ';' | Where-Object { $_ })
            # O PATH do sistema nunca e vazio. Se veio vazio, a leitura falhou, e gravar apagaria o resto.
            if (-not $partes.Count -and $d.chave -eq 'HKLM') { throw 'Nao deu para ler o PATH' }
            if ($partes -notcontains $d.parte) { Gravar-Path $d.chave ($partes + $d.parte) }
        }
        'firewall' { New-ItemProperty -LiteralPath $chaveFirewall -Name $d.nome -Value $d.regra -PropertyType String -ErrorAction Stop | Out-Null }
        default { throw 'Tipo desconhecido' }
    }
}

$r = @(foreach ($i in $e.itens) {
    try {
        if ($e.acao -eq 'alternar') { Alternar $i; [pscustomobject]@{ ok = $true; erro = $null; dados = $null } }
        elseif ($e.acao -eq 'devolver') { Devolver $i; [pscustomobject]@{ ok = $true; erro = $null; dados = $null } }
        else { [pscustomobject]@{ ok = $true; erro = $null; dados = (Remover $i) } }
    }
    catch { [pscustomobject]@{ ok = $false; erro = $_.Exception.Message; dados = $null } }
})
Gravar-Saida $Saida $r
