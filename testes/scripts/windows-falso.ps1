# Um Windows de mentira para rodar os scripts de src/ps no Linux, sem tocar em nada de verdade.
# As funcoes daqui tem o mesmo nome dos comandos do PowerShell e guardam tudo em $global:W, que sai em -Estado.
param([string]$Script, [string]$Entrada, [string]$Saida, [string]$Estado, [string]$Inicial)
$global:W = if ($Inicial) { [IO.File]::ReadAllText($Inicial) | ConvertFrom-Json -AsHashtable } else { @{} }
foreach ($k in 'registro', 'servicos', 'regras', 'clevo', 'cim', 'marca') { if (-not $W.ContainsKey($k)) { $W[$k] = @{} } }
$W.feitos = @()
$env:SystemRoot = Join-Path ([IO.Path]::GetDirectoryName($Inicial)) 'Windows'
function global:Anotar($t) { $global:W.feitos += $t }

# ---------- Registro ----------
function global:Chave($c) { ([string]$c) -replace '^Microsoft\.PowerShell\.Core\\Registry::', '' }
function global:Objeto-Chave($c) {
    $o = [pscustomobject]@{ PSPath = $c; PSChildName = ($c -split '\\')[-1]; Dados = $global:W.registro[$c] }
    $o | Add-Member ScriptMethod GetValueNames { @($this.Dados.Keys) }
    $o | Add-Member ScriptMethod GetValue { param($n, $padrao, $opcao) if ($this.Dados.ContainsKey($n)) { $v = $this.Dados[$n]; if ($v -is [array]) { , [byte[]]$v } else { $v } } else { $padrao } }
    $o | Add-Member ScriptMethod GetValueKind { param($n) if ($this.Dados[$n] -is [string]) { 'String' } else { 'DWord' } }
    $o
}
# No Linux o de verdade troca as barras
function global:Split-Path { param($Path, [switch]$Leaf) $i = $Path.LastIndexOfAny('\/'.ToCharArray()); if ($Leaf) { $Path.Substring($i + 1) } elseif ($i -gt 0) { $Path.Substring(0, $i) } else { '' } }
function global:Get-Item { param($Path, $LiteralPath, $ErrorAction) $c = Chave $(if ($LiteralPath) { $LiteralPath } else { $Path }); if ($global:W.registro.ContainsKey($c)) { Objeto-Chave $c } elseif ("$ErrorAction" -eq 'Stop') { throw "Nao existe: $c" } }
function global:Get-ChildItem { param($Path, $LiteralPath, [switch]$File, [switch]$Recurse, $Depth, [switch]$Force)
    $c = Chave $(if ($LiteralPath) { $LiteralPath } else { $Path })
    foreach ($k in @($global:W.registro.Keys)) { if ($k.StartsWith("$c\") -and $k.Substring($c.Length + 1) -notmatch '\\') { Objeto-Chave $k } } }
function global:Test-Path { param($Path, $LiteralPath) $global:W.registro.ContainsKey((Chave $(if ($LiteralPath) { $LiteralPath } else { $Path }))) }
function global:New-Item { param($Path, [switch]$Force, $ErrorAction) $global:W.registro[$Path] = @{} }
function global:Remove-Item { param($Path, $LiteralPath, [switch]$Recurse, $ErrorAction)
    $c = $(if ($LiteralPath) { $LiteralPath } else { $Path })
    if ($c -like 'HK*') { $global:W.registro.Remove($c); Anotar "apagou $c" } else { [IO.File]::Delete($c) } }
function global:Get-ItemProperty { param($Path, $LiteralPath, $Name) $c = Chave $(if ($LiteralPath) { $LiteralPath } else { $Path }); if ($global:W.registro.ContainsKey($c)) { [pscustomobject]$global:W.registro[$c] } }
function global:New-ItemProperty { param($Path, $LiteralPath, $Name, $Value, $PropertyType, [switch]$Force, $ErrorAction)
    if ($LiteralPath -like 'HKLM:*' -and $global:W.semAdmin) { throw 'Acesso negado' }; $global:W.registro[$LiteralPath][$Name] = $Value }
function global:Set-ItemProperty { param($Path, $LiteralPath, $Name, $Value, $Type, $ErrorAction) $global:W.registro[$(if ($LiteralPath) { $LiteralPath } else { $Path })][$Name] = $Value }
# Como no Windows: com -LiteralPath, o nome vale ao pe da letra. Sem ele, * ? e [ ] levam todos os que baterem.
function global:Remove-ItemProperty { [CmdletBinding()]param($Path, $LiteralPath, $Name)
    $d = $global:W.registro[$(if ($LiteralPath) { $LiteralPath } else { $Path })]
    $achados = @(if ($d) { $d.Keys | Where-Object { if ($LiteralPath) { $_ -eq $Name } else { $_ -like $Name } } })
    if (-not $achados.Count) { Write-Error "A propriedade $Name nao existe"; return }
    foreach ($k in $achados) { $d.Remove($k) } }
function global:reg.exe { Anotar "reg $($args[0])"; if ($args[0] -eq 'export') { [IO.File]::WriteAllText($args[2], "Windows Registry Editor Version 5.00`r`n`r`n[$($args[1] -replace '^HKLM', 'HKEY_LOCAL_MACHINE' -replace '^HKCU', 'HKEY_CURRENT_USER')]`r`n") }; $global:LASTEXITCODE = 0 }

# ---------- Servicos e firewall ----------
function global:Get-Service { param($Name) $s = $global:W.servicos[$Name]; if ($s) { [pscustomobject]@{ StartType = $s.inicio; Status = $(if ($s.rodando) { 'Running' } else { 'Stopped' }) } } }
function global:Set-Service { param($Name, $StartupType, $ErrorAction) $global:W.servicos[$Name].inicio = $StartupType }
function global:Start-Service { param($Name, $ErrorAction) $global:W.servicos[$Name].rodando = $true }
function global:Stop-Service { param($Name, [switch]$Force, $ErrorAction) $global:W.servicos[$Name].rodando = $false }
function global:New-NetFirewallRule { param($Name, $DisplayName, $Program, $RemoteAddress, $Direction, $Action, $ErrorAction) $global:W.regras[$Name] = @{ DisplayName = $DisplayName; alvo = "$Program$RemoteAddress"; Direction = $Direction; Action = $Action } }
function global:Get-NetFirewallRule { param($Name, $ErrorAction) foreach ($k in @($global:W.regras.Keys)) { if (-not $Name -or $k -like $Name) { [pscustomobject]@{ Name = $k; DisplayName = $global:W.regras[$k].DisplayName } } } }
function global:Remove-NetFirewallRule { param($Name, [Parameter(ValueFromPipeline)]$InputObject) process { if ($InputObject) { $global:W.regras.Remove($InputObject.Name) } else { foreach ($k in @($global:W.regras.Keys)) { if ($k -like $Name) { $global:W.regras.Remove($k) } } } } }
function global:Set-NetFirewallRule { param($Name, [Parameter(ValueFromPipeline)]$InputObject, $Enabled, $Profile) process { $r = $global:W.regras[$(if ($InputObject) { $InputObject.Name } else { $Name })]; if (-not $r) { throw 'Regra nao encontrada' }; if ($Enabled) { $r.Enabled = "$Enabled" }; if ($Profile) { $r.Profile = "$Profile" } } }
function global:Set-NetFirewallProfile { param([switch]$All, $Name, $Enabled, $AllowInboundRules, $LogBlocked, $ErrorAction) Anotar "perfil$(if ($Name) { " $Name" }) Enabled=$Enabled AllowInboundRules=$AllowInboundRules LogBlocked=$LogBlocked" }

# ---------- Consultas ----------
function global:Get-CimInstance { param($ClassName, $Namespace, $Filter, $ErrorAction) foreach ($x in @($global:W.cim[$ClassName])) { if ($x) { [pscustomobject]$x } } }
function global:Get-Process { foreach ($x in @($global:W.processos)) { if ($x) { [pscustomobject]$x } } }
function global:Get-NetTCPConnection { param($State, $ErrorAction) }
function global:Get-NetAdapter { param([switch]$Physical) foreach ($x in @($global:W.placas)) { if ($x) { [pscustomobject]$x } } }
function global:Get-PhysicalDisk { foreach ($x in @($global:W.discos)) { if ($x) { [pscustomobject]$x } } }
function global:Get-StorageReliabilityCounter { param([Parameter(ValueFromPipeline)]$InputObject) process { $InputObject.contador } }
function global:Get-ComputerRestorePoint { foreach ($x in @($global:W.pontos)) { if ($x) { [pscustomobject]@{ CreationTime = $x } } } }
function global:Checkpoint-Computer { param($Description, $RestorePointType, $WarningAction, $ErrorAction) Anotar "ponto $Description"
    if ($global:W.semRestauracao -eq 'erro') { throw 'Servico desligado' }; if (-not $global:W.semRestauracao) { $global:W.pontos = @([datetime]::UtcNow.ToString('yyyyMMddHHmmss') + '.000000-000') } }
function global:Disable-PnpDevice { param($InstanceId, [switch]$Confirm, $ErrorAction) Anotar "desligou $InstanceId" }
function global:Enable-PnpDevice { param($InstanceId, [switch]$Confirm, $ErrorAction) Anotar "ligou $InstanceId" }
function global:Get-Partition { foreach ($x in @($global:W.particoes)) { if ($x) { [pscustomobject]$x } } }
function global:Mudar-Recurso($n, $v) { foreach ($x in @($global:W.cim.Win32_OptionalFeature)) { if ($x.Name -eq $n) { $x.InstallState = $v } } }
function global:Enable-WindowsOptionalFeature { param([switch]$Online, $FeatureName, [switch]$All, [switch]$NoRestart, $WarningAction, $ErrorAction) Mudar-Recurso $FeatureName 1 }
function global:Disable-WindowsOptionalFeature { param([switch]$Online, $FeatureName, [switch]$NoRestart, $WarningAction, $ErrorAction) Mudar-Recurso $FeatureName 2 }
function global:Get-NetNeighbor { foreach ($x in @($global:W.vizinhos)) { if ($x) { [pscustomobject]$x } } }
function global:Get-NetRoute { param($DestinationPrefix) foreach ($x in @($global:W.rotas)) { if ($x) { [pscustomobject]$x } } }

if ($Script -notlike '*sensores.ps1') {
    function global:Get-AuthenticodeSignature { param($LiteralPath) $d = $global:W.assinados[[IO.Path]::GetFileName($LiteralPath)]
        [pscustomobject]@{ Status = $(if ($d) { 'Valid' } else { 'NotSigned' }); SignerCertificate = $(if ($d) { [pscustomobject]@{ Subject = "CN=$d, O=x" } }) } }
}

# ---------- Ventoinha ----------
if ($Script -like '*sensores.ps1') {
    Add-Type 'namespace Windows.Forms { public class Energia { public string PowerLineStatus = "Online"; } public static class SystemInformation { public static Energia PowerStatus = new Energia(); } }'
    $add = Get-Command Add-Type -CommandType Cmdlet
    # A biblioteca do Control Center so existe no Windows. Aqui um notebook de mentira responde no lugar dela.
    $dchu = @'
public static class Notebook {
    public static int Bruto = 102, Cpu = 61, Video = 55; public static bool Manual, Surdo, Mudo; public static System.Collections.Generic.List<string> Feitos = new System.Collections.Generic.List<string>();
    public static bool Abrir(string dll) { return true; }
    public static byte[] Ler(int c) {
        if (Mudo || c != 12) return null;
        byte[] b = new byte[4096]; int n = 2156220 / System.Math.Max(1, Bruto * 20);
        b[2] = b[4] = (byte)(n >> 8); b[3] = b[5] = (byte)n; b[16] = b[19] = (byte)Bruto; b[18] = (byte)Cpu; b[21] = (byte)Video; return b;
    }
    public static bool Mandar(int c, uint v) {
        Feitos.Add(c + ":" + v);
        if (Surdo) return true;
        if (c == 0x68) { Manual = true; Bruto = (int)(v & 0xFF); } else if (c == 0x69 && (v & 1) == 1) { Manual = false; Bruto = 102; }
        return true;
    }
}
'@
    $temDchu = $global:W.clevo.tipo -eq 'dchu'
    if ($temDchu) {
        ${env:ProgramFiles(x86)} = Join-Path ([IO.Path]::GetDirectoryName($Inicial)) 'x86'
        $pastaDll = Join-Path ${env:ProgramFiles(x86)} 'ControlCenter/DCHU'
        [IO.Directory]::CreateDirectory($pastaDll) | Out-Null
        [IO.File]::WriteAllText((Join-Path $pastaDll 'InsydeDCHU.dll'), 'x')
    }
    # O driver da ASUS tambem. A curva pedida vira a velocidade, e escolher o modo volta ao automatico.
    $asus = @'
public static class Asus {
    public static int Fan = 22, Modo = 2; public static bool Manual; public static System.Collections.Generic.List<string> Feitos = new System.Collections.Generic.List<string>();
    public static bool Abrir() { return true; }
    public static int Ler(uint i) { return i == 0x00120075 ? Modo : i == 0x00110013 || i == 0x00110014 ? Fan : i == 0x00120094 ? 64 : i == 0x00120097 ? 51 : -65536; }
    public static bool TemCurva(uint i) { return true; }
    public static bool Mandar(uint i, byte[] d) {
        Feitos.Add(i.ToString("X8") + ":" + string.Join(",", d));
        if (i == 0x00120075) { Manual = false; Fan = 22; } else { Manual = true; Fan = d[8] * 55 / 100; }
        return true;
    }
}
'@
    function global:Get-AuthenticodeSignature { param($LiteralPath) [pscustomobject]@{ Status = $(if ($global:W.clevo.semAssinatura) { 'NotSigned' } else { 'Valid' }) } }
    function global:Add-Type { param($AssemblyName, $TypeDefinition, $ReferencedAssemblies, $ErrorAction)
        if (-not $TypeDefinition) { return }
        if ($temDchu) { $TypeDefinition = $TypeDefinition.Replace('static class Notebook', 'static class NotebookReal') + $dchu }
        if ($global:W.marca.tipo -eq 'asus') { $TypeDefinition = $TypeDefinition.Replace('static class Asus', 'static class AsusReal'); if ($TypeDefinition -like '*AsusReal*') { $TypeDefinition += $asus } }
        & $add -TypeDefinition $TypeDefinition
    }
}
# Notebooks de outras marcas: cada um guarda o que foi mandado e responde como o de verdade
function global:Notebook-Marca($classe, $listar) {
    $o = [pscustomobject]@{ Name = $classe }
    function global:Volta($v) { [pscustomobject]@{ ReturnValue = $true; saida = $v } }
    $m = $global:W.marca
    if ($m.tipo -eq 'dell' -and $classe -eq 'AWCCWmiMethodFunction') {
        $o | Add-Member ScriptMethod Thermal_Information { param($a) $a = [uint32]$a; $op = $a -band 0xFF; $id = ($a -shr 8) -band 0xFF
            Volta ([uint32]$(switch ($op) { 2 { 0x04000202 } 3 { @(0x32, 0x33)[$id] } 4 { $(if ($id -eq 1) { 66 } else { 58 }) } 5 { 1800 + 30 * [int]$global:W.marca["v$id"] } 11 { 0xA0 } default { 0 } })) }
        $o | Add-Member ScriptMethod GetFanSensors { param($a) Volta ([uint32]$(if ((([uint32]$a -shr 8) -band 0xFF) -eq 0x32) { 1 } else { 6 })) }
        $o | Add-Member ScriptMethod Thermal_Control { param($a) $a = [uint32]$a; Anotar "dell $a"
            if ($global:W.marca.recusa) { return Volta ([uint32]1) }
            if (($a -band 0xFF) -eq 1) { $global:W.marca.modo = ($a -shr 8) -band 0xFF } else { $global:W.marca["v$(($a -shr 8) -band 0xFF)"] = ($a -shr 16) -band 0xFF }
            Volta ([uint32]0) }
        return $o
    }
    if ($m.tipo -eq 'lenovo' -and $classe -eq 'LENOVO_FAN_METHOD') {
        $o | Add-Member ScriptMethod Fan_GetCurrentFanSpeed { param($f) Volta ([int]$(if ($global:W.marca.cheio) { 4900 } else { 2100 })) }
        $o | Add-Member ScriptMethod Fan_GetCurrentSensorTemperature { param($s) Volta ([int]$(if ($s -eq 3) { 67 } else { 54 })) }
        $o | Add-Member ScriptMethod Fan_Set_FullSpeed { param($s) Anotar "lenovo $s"; $global:W.marca.cheio = [bool]$s }
        return $o
    }
    if ($m.tipo -eq 'acer' -and $classe -eq 'ClasseDaAcer') {
        $o | Add-Member ScriptMethod GetGamingSysInfo { param($a) $id = ([uint32]$a -shr 8) -band 0xFF
            Volta ([uint64]$(switch ($id) { 1 { 63 * 256 } 10 { 52 * 256 } default { [uint64](2000 + 40 * [int]$global:W.marca.v) * 256 } })) }
        $o | Add-Member ScriptMethod SetGamingFanBehavior { param($a) Anotar "acer modo $a"; $global:W.marca.manual = [uint64]$a -eq 0xC30009; if (-not $global:W.marca.manual) { $global:W.marca.v = 0 }; Volta ([uint32]0) }
        $o | Add-Member ScriptMethod SetGamingFanSpeed { param($a) Anotar "acer vel $a"; $global:W.marca.v = ([uint64]$a -shr 8) -band 0xFF; Volta ([uint64]0) }
        return $o
    }
}
function global:Invoke-CimMethod { param($InputObject, $MethodName, $Arguments)
    $p = $Arguments.InData; $d = @(0) * 128
    if ($p.Command -ne 0x20008 -or ($p.Sign -join ',') -ne '83,69,67,85') { return [pscustomobject]@{ OutData = [pscustomobject]@{ rwReturnCode = 3; Data = $null } } }
    if ($p.CommandType -eq 0x27) { Anotar "hp $($p.hpqBData[0])"; $global:W.marca.cheio = $p.hpqBData[0] -eq 1 }
    if ($p.CommandType -eq 0x2D) { $d[0] = $d[1] = $(if ($global:W.marca.cheio) { 55 } else { 21 }) }
    [pscustomobject]@{ OutData = [pscustomobject]@{ rwReturnCode = $(if ($global:W.marca.recusa) { 3 } else { 0 }); Data = [byte[]]$d } } }
function global:New-CimInstance { param($ClassName, $Namespace, $Property, [switch]$ClientOnly) [pscustomobject]$Property }
function global:Get-WmiObject { param($Class, $Namespace, $ErrorAction, [switch]$List)
    if ($List) { return [pscustomobject]@{ Name = 'ClasseDaAcer'; Qualifiers = @{ guid = @{ Value = '{7A4DDFE7-5B5D-40B4-8595-4408E0CC7F56}' } } } }
    if ($Class -in 'AWCCWmiMethodFunction', 'LENOVO_FAN_METHOD', 'ClasseDaAcer') { return Notebook-Marca $Class }
    if ($Class -ne 'CLEVO_GET' -or $global:W.clevo.tipo -notin 'raw', 'g5') { return }
    $global:W.clevo.porcento = 40; $global:W.clevo.manual = $false
    $o = [pscustomobject]@{}
    function Dado($v) { [pscustomobject]@{ Data = [uint32]$v } }
    $info = { $c = $global:W.clevo; $p = $c.porcento
        [pscustomobject]@{ Data = [uint32]$(if ($c.tipo -eq 'g5') { (61 -shl 16) + ($p -shl 8) + 100 } else { (61 -shl 16) + [math]::Round($p * 2.55) }) } }
    $o | Add-Member ScriptMethod Fan1Info $info
    $o | Add-Member ScriptMethod Fan2Info $info
    $o | Add-Member ScriptMethod GetFan12RPM { $c = $global:W.clevo; $r = $c.porcento * 50
        $n = if ($c.parado) { 0 } elseif ($c.tipo -eq 'g5') { [math]::Round($r / 16) } else { [math]::Round(2156220 / $r) }
        [pscustomobject]@{ Data = [uint32](($n -shl 16) + $n) } }
    $o | Add-Member ScriptMethod SetFanDuty { param($v) $c = $global:W.clevo; Anotar "duty $v"
        if ($c.surdo) { return }
        if ($c.tipo -eq 'g5') { if ($c.manual -and $v -le 100) { $c.porcento = [int]$v } } else { $c.manual = $true; $c.porcento = [int][math]::Round(($v -band 0xFF) / 2.55) } }
    $o | Add-Member ScriptMethod SetFanAutoDuty { param($v) $c = $global:W.clevo; Anotar "auto $v"
        if ($c.tipo -eq 'g5') { $c.manual = $v -ne 0 } elseif ($v -band 1) { $c.manual = $false }
        if (-not $c.manual) { $c.porcento = 40 } }
    $o
}
# Em um escopo proprio, para as variaveis daqui nao se misturarem com as do script
if ($Entrada) { & $Script -Entrada $Entrada -Saida $Saida } else { & $Script }
if ($temDchu) { $W.clevo.manual = [Notebook]::Manual; $W.clevo.porcento = [int][math]::Round([Notebook]::Bruto / 2.55); $W.feitos += @([Notebook]::Feitos) }
if ($W.marca.tipo -eq 'asus') { $W.marca.manual = [Asus]::Manual; $W.feitos += @([Asus]::Feitos) }
if ($Estado) { [IO.File]::WriteAllText($Estado, (ConvertTo-Json $global:W -Depth 8 -Compress)) }
