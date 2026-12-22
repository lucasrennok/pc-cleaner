# So le as pecas do PC. Numeros de serie ficam de fora de proposito.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class Telas {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Disp { public int cb; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string nome; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string texto; public int estado; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string id; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string chave; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Modo { [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dev; public short spec, driver, tam, extra; public int campos, x, y, orient, fixa; public short cor, duplex, yres, tt, colate; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string form; public short log; public int bits, larg, alt, flags, hz, a, b, c, d, e, f, g, h; }
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplayDevices(string d, uint i, ref Disp s, uint f);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettings(string d, int i, ref Modo m);
    public static string[] Ler() {
        List<string> r = new List<string>();
        Disp s = new Disp(); s.cb = Marshal.SizeOf(typeof(Disp));
        for (uint i = 0; EnumDisplayDevices(null, i, ref s, 0); i++) {
            if ((s.estado & 1) != 0) {
                Modo m = new Modo(); m.tam = (short)Marshal.SizeOf(typeof(Modo));
                if (EnumDisplaySettings(s.nome, -1, ref m)) {
                    int l = m.larg, a = m.alt, hz = m.hz, max = m.hz;
                    for (int k = 0; EnumDisplaySettings(s.nome, k, ref m); k++) if (m.larg == l && m.alt == a && m.hz > max) max = m.hz;
                    r.Add(l + "|" + a + "|" + hz + "|" + max + "|" + s.texto);
                }
            }
            s.cb = Marshal.SizeOf(typeof(Disp));
        }
        return r.ToArray();
    }
}
'@
$pc = Get-CimInstance Win32_ComputerSystem
$placaMae = Get-CimInstance Win32_BaseBoard
$bios = Get-CimInstance Win32_BIOS
$so = Get-CimInstance Win32_OperatingSystem
$cv = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
$bateria = Get-CimInstance Win32_Battery | Select-Object -First 1
$cheia = (Get-CimInstance -Namespace 'root\wmi' BatteryFullChargedCapacity | Select-Object -First 1).FullChargedCapacity
$projeto = (Get-CimInstance -Namespace 'root\wmi' BatteryStaticData | Select-Object -First 1).DesignedCapacity
$memVideo = @{}
Get-ChildItem 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}' | ForEach-Object {
    $x = Get-ItemProperty $_.PSPath
    if ($x.DriverDesc -and $x.'HardwareInformation.qwMemorySize') { $memVideo[$x.DriverDesc] = [double]$x.'HardwareInformation.qwMemorySize' }
}
Gravar-Saida $Saida ([pscustomobject]@{
    pc = [pscustomobject]@{ fabricante = [string]$pc.Manufacturer; modelo = [string]$pc.Model; notebook = [bool]($pc.PCSystemType -eq 2 -or $bateria) }
    placaMae = [pscustomobject]@{ fabricante = [string]$placaMae.Manufacturer; modelo = [string]$placaMae.Product; versao = [string]$placaMae.Version }
    bios = [pscustomobject]@{ fabricante = [string]$bios.Manufacturer; versao = [string]$bios.SMBIOSBIOSVersion; data = $(if ($bios.ReleaseDate) { $bios.ReleaseDate.ToString('yyyy-MM-dd') }) }
    windows = [pscustomobject]@{ nome = [string]$so.Caption; versao = "$($cv.DisplayVersion) ($($so.BuildNumber).$($cv.UBR))"; arquitetura = [string]$so.OSArchitecture }
    processadores = @(Get-CimInstance Win32_Processor | ForEach-Object { [pscustomobject]@{ nome = [string]$_.Name; fabricante = [string]$_.Manufacturer; nucleos = [int]$_.NumberOfCores; threads = [int]$_.NumberOfLogicalProcessors
        mhz = [int]$_.MaxClockSpeed; soquete = [string]$_.SocketDesignation; l2 = [int]$_.L2CacheSize; l3 = [int]$_.L3CacheSize; descricao = [string]$_.Description } })
    pentes = @(Get-CimInstance Win32_PhysicalMemory | ForEach-Object { [pscustomobject]@{ bytes = [double]$_.Capacity; fabricante = [string]$_.Manufacturer; modelo = [string]$_.PartNumber; tipo = [int]$_.SMBIOSMemoryType
        velocidade = [int]$_.Speed; usando = [int]$_.ConfiguredClockSpeed; lugar = [string]$_.DeviceLocator } })
    encaixes = [int](Get-CimInstance Win32_PhysicalMemoryArray | Measure-Object MemoryDevices -Sum).Sum
    videos = @(Get-CimInstance Win32_VideoController | ForEach-Object { [pscustomobject]@{ nome = [string]$_.Name; fabricante = [string]$_.AdapterCompatibility; versao = [string]$_.DriverVersion
        data = $(if ($_.DriverDate) { $_.DriverDate.ToString('yyyy-MM-dd') }); memoria = $(if ($memVideo[$_.Name]) { $memVideo[$_.Name] } else { [double]$_.AdapterRAM }) } })
    telas = @([Telas]::Ler())
    discos = @(Get-PhysicalDisk | ForEach-Object { [pscustomobject]@{ nome = [string]$_.FriendlyName; tipo = [string]$_.MediaType; ligacao = [string]$_.BusType; bytes = [double]$_.Size; saude = [string]$_.HealthStatus
        desgaste = ($_ | Get-StorageReliabilityCounter).Wear } })
    redes = @(Get-NetAdapter -Physical | ForEach-Object { [pscustomobject]@{ nome = [string]$_.InterfaceDescription; velocidade = [string]$_.LinkSpeed; ligada = [string]$_.Status -eq 'Up' } })
    sons = @(Get-CimInstance Win32_SoundDevice | ForEach-Object { [string]$_.Name })
    bateria = $(if ($bateria) { [pscustomobject]@{ saude = $(if ($cheia -and $projeto) { [math]::Min(100, [math]::Round($cheia / $projeto * 100)) } else { $null }) } } else { $null })
    # 2 = isolamento do nucleo rodando
    isolamento = [bool]((Get-CimInstance -Namespace 'root\Microsoft\Windows\DeviceGuard' Win32_DeviceGuard).SecurityServicesRunning -contains 2)
})
