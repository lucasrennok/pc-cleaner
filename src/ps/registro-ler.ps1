# Lista so o que aponta para arquivo ou pasta que nao existe mais.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$itens = New-Object System.Collections.Generic.List[object]
function Juntar($tipo, $nome, $alvo, $chave) { $itens.Add([pscustomobject]@{ tipo = $tipo; nome = [string]$nome; alvo = [string]$alvo; chave = $chave }) }

foreach ($raiz in $raizesUninstall) {
    foreach ($k in Get-ChildItem $raiz) {
        $p = Get-ItemProperty -LiteralPath $k.PSPath
        if (-not $p.DisplayName -or $p.WindowsInstaller -eq 1) { continue }
        $c = Obter-Caminho $p.UninstallString
        if (Testar-Sumiu $c) { Juntar 'desinstalador' $p.DisplayName $c "$raiz\$($k.PSChildName)" }
    }
}
foreach ($chave in $chavesRun) {
    $k = Get-Item $chave
    if ($k) { foreach ($n in $k.GetValueNames()) { $c = Obter-Caminho $k.GetValue($n); if ($n -and (Testar-Sumiu $c)) { Juntar 'inicializacao' $n $c $chave } } }
}
foreach ($raiz in $raizesAppPaths) {
    foreach ($k in Get-ChildItem $raiz) { $c = Obter-Caminho $k.GetValue(''); if (Testar-Sumiu $c) { Juntar 'apppath' $k.PSChildName $c "$raiz\$($k.PSChildName)" } }
}
foreach ($h in 'HKCU', 'HKLM') {
    foreach ($parte in (Ler-Path $h) -split ';') {
        $c = [Environment]::ExpandEnvironmentVariables($parte).Trim().Trim('"')
        if ($c -match '^[A-Za-z]:\\' -and (Testar-Sumiu $c)) { Juntar 'path' $parte $c $h }
    }
}
$fw = Get-Item $chaveFirewall
foreach ($n in $fw.GetValueNames()) {
    $regra = [string]$fw.GetValue($n)
    if ($regra -match '\|App=([^|]+)\|') {
        $c = Obter-Caminho $Matches[1]
        if (Testar-Sumiu $c) { Juntar 'firewall' $(if ($regra -match '\|Name=([^|]+)\|') { $Matches[1] } else { $n }) $c $n }
    }
}
Gravar-Saida $Saida $itens.ToArray()
