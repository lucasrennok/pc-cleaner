# So le. Diz quais drivers estao em uso e quem assina cada arquivo pedido.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$e = Ler-Entrada $Entrada
$pedidos = @($e.assinar | Where-Object { $_ })
$controle = 'HKLM:\SYSTEM\CurrentControlSet\Control'
$seguro = Get-ItemProperty "$controle\SecureBoot\State"
Gravar-Saida $Saida ([pscustomobject]@{
    drivers = @(if (-not $pedidos.Count) { Get-CimInstance Win32_SystemDriver | Where-Object { $_.State -eq 'Running' } | ForEach-Object {
        Obter-Caminho ($_.PathName -replace '^\\SystemRoot', $env:SystemRoot -replace '^system32', "$env:SystemRoot\system32") } | Where-Object { $_ } })
    # Os arquivos do Windows sao assinados por catalogo, e este comando tambem procura la
    assinaturas = @(foreach ($c in $pedidos) {
        $s = Get-AuthenticodeSignature -LiteralPath $c
        if ($s) { [pscustomobject]@{ caminho = [string]$c; situacao = [string]$s.Status; dono = $(if ($s.SignerCertificate) { $s.SignerCertificate.Subject -replace '^CN="?([^",]+).*$', '$1' } else { '' }) } } })
    secureBoot = $(if ($seguro) { $seguro.UEFISecureBootEnabled -eq 1 } else { $null })
    # Neste modo o Windows aceita drivers sem assinatura
    modoDeTeste = [string](Get-ItemProperty $controle).SystemStartOptions -match 'TESTSIGNING'
})
