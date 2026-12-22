# So procura. Quem baixa e instala e o proprio Windows Update.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
try {
    $busca = (New-Object -ComObject Microsoft.Update.Session).CreateUpdateSearcher()
    $r = $busca.Search('IsInstalled=0 and IsHidden=0')
    # Categorias "Atualizacoes de Seguranca" e "Atualizacoes Criticas"
    $graves = '0fa1201d-4330-4fa8-8ae9-b877473b6441', 'e6cf1350-c01b-414d-a61f-263d14d133b4'
    Gravar-Saida $Saida ([pscustomobject]@{ erro = $null; itens = @(foreach ($u in $r.Updates) {
        [pscustomobject]@{ titulo = [string]$u.Title; opcional = [bool]$u.BrowseOnly
            seguranca = [bool](@($u.Categories | Where-Object { $graves -contains $_.CategoryID }).Count -or $u.MsrcSeverity) } }) })
}
catch { Gravar-Saida $Saida ([pscustomobject]@{ erro = $_.Exception.Message; itens = @() }) }
