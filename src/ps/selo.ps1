# Cria, na primeira vez, e le a chave que sela os backups. So administradores e o proprio Windows conseguem ler.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$ErrorActionPreference = 'Stop'
$chave = 'HKLM:\SOFTWARE\PC Cleaner'
if (-not (Test-Path -LiteralPath $chave)) { New-Item -Path $chave -Force | Out-Null }
$acl = New-Object Security.AccessControl.RegistrySecurity
$acl.SetAccessRuleProtection($true, $false)
foreach ($sid in 'S-1-5-32-544', 'S-1-5-18') {
    $acl.AddAccessRule((New-Object Security.AccessControl.RegistryAccessRule((New-Object Security.Principal.SecurityIdentifier $sid), 'FullControl', 'ContainerInherit', 'None', 'Allow')))
}
Set-Acl -LiteralPath $chave -AclObject $acl
$v = (Get-Item -LiteralPath $chave).GetValue('Selo')
if ($v -isnot [byte[]] -or $v.Length -ne 32) {
    $v = New-Object byte[] 32
    $sorteio = [Security.Cryptography.RandomNumberGenerator]::Create()
    $sorteio.GetBytes($v)
    New-ItemProperty -LiteralPath $chave -Name 'Selo' -Value $v -PropertyType Binary -Force | Out-Null
}
Gravar-Saida $Saida ([pscustomobject]@{ selo = [Convert]::ToBase64String($v) })
