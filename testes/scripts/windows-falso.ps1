# Um Windows de mentira para rodar os scripts de src/ps no Linux, sem tocar em nada de verdade.
# As funcoes daqui tem o mesmo nome dos comandos do PowerShell e guardam tudo em $global:W, que sai em -Estado.
param([string]$Script, [string]$Entrada, [string]$Saida, [string]$Estado, [string]$Inicial)
$global:W = if ($Inicial) { [IO.File]::ReadAllText($Inicial) | ConvertFrom-Json -AsHashtable } else { @{} }
foreach ($k in 'registro', 'servicos', 'regras', 'clevo', 'cim') { if (-not $W.ContainsKey($k)) { $W[$k] = @{} } }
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
function global:Remove-ItemProperty { param($LiteralPath, $Name, $ErrorAction) if ($global:W.registro.ContainsKey($LiteralPath)) { $global:W.registro[$LiteralPath].Remove($Name) } }
function global:reg.exe { Anotar "reg $($args[0])"; if ($args[0] -eq 'export') { [IO.File]::WriteAllText($args[2], "Windows Registry Editor Version 5.00`r`n`r`n[$($args[1] -replace '^HKLM', 'HKEY_LOCAL_MACHINE' -replace '^HKCU', 'HKEY_CURRENT_USER')]`r`n") }; $global:LASTEXITCODE = 0 }

# ---------- Servicos e firewall ----------
function global:Get-Service { param($Name) $s = $global:W.servicos[$Name]; if ($s) { [pscustomobject]@{ StartType = $s.inicio; Status = $(if ($s.rodando) { 'Running' } else { 'Stopped' }) } } }
function global:Set-Service { param($Name, $StartupType, $ErrorAction) $global:W.servicos[$Name].inicio = $StartupType }
function global:Start-Service { param($Name, $ErrorAction) $global:W.servicos[$Name].rodando = $true }
function global:Stop-Service { param($Name, [switch]$Force, $ErrorAction) $global:W.servicos[$Name].rodando = $false }
function global:New-NetFirewallRule { param($Name, $DisplayName, $Program, $RemoteAddress, $Direction, $Action, $ErrorAction) $global:W.regras[$Name] = @{ DisplayName = $DisplayName; alvo = "$Program$RemoteAddress"; Direction = $Direction; Action = $Action } }
function global:Get-NetFirewallRule { param($Name, $ErrorAction) foreach ($k in @($global:W.regras.Keys)) { if ($k -like $Name) { [pscustomobject]@{ Name = $k; DisplayName = $global:W.regras[$k].DisplayName } } } }
function global:Remove-NetFirewallRule { param($Name, [Parameter(ValueFromPipeline)]$InputObject) process { $n = $(if ($InputObject) { $InputObject.Name } else { $Name }); if (-not $global:W.regras.ContainsKey($n)) { throw 'Regra nao encontrada' }; $global:W.regras.Remove($n) } }
function global:Set-NetFirewallRule { param($Name, $Enabled, $Profile, $ErrorAction) if (-not $global:W.regras.ContainsKey($Name)) { throw 'Regra nao encontrada' }; if ($Enabled) { $global:W.regras[$Name].Enabled = "$Enabled" }; if ($Profile) { $global:W.regras[$Name].Profile = "$Profile" } }
function global:Set-NetFirewallProfile { param([switch]$All, $Name, $Enabled, $AllowInboundRules, $LogBlocked, $ErrorAction) Anotar "perfil$(if ($Name) { " $Name" }) Enabled=$Enabled AllowInboundRules=$AllowInboundRules LogBlocked=$LogBlocked" }

# ---------- Consultas ----------
function global:Get-CimInstance { param($ClassName, $Namespace, $Filter, $ErrorAction) foreach ($x in @($global:W.cim[$ClassName])) { if ($x) { [pscustomobject]$x } } }
function global:Get-NetTCPConnection { param($State, $ErrorAction) }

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
    function global:Get-AuthenticodeSignature { param($LiteralPath) [pscustomobject]@{ Status = $(if ($global:W.clevo.semAssinatura) { 'NotSigned' } else { 'Valid' }) } }
    function global:Add-Type { param($AssemblyName, $TypeDefinition, $ReferencedAssemblies, $ErrorAction)
        if (-not $TypeDefinition) { return }
        if ($temDchu) { $TypeDefinition = $TypeDefinition.Replace('static class Notebook', 'static class NotebookReal') + $dchu }
        & $add -TypeDefinition $TypeDefinition
    }
}
function global:Get-WmiObject { param($Class, $Namespace, $ErrorAction)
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
if ($Estado) { [IO.File]::WriteAllText($Estado, (ConvertTo-Json $global:W -Depth 8 -Compress)) }
