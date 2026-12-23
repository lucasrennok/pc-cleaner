# Copia o texto recebido pela entrada padrao sem deixar no historico (Win+V) nem na nuvem.
$ErrorActionPreference = 'Stop'
$env:PSModulePath = [IO.Path]::Combine($PSHOME, 'Modules')
Add-Type -AssemblyName System.Windows.Forms
$t = (New-Object IO.StreamReader([Console]::OpenStandardInput(), [Text.Encoding]::UTF8)).ReadToEnd()
$d = New-Object Windows.Forms.DataObject
$d.SetData([Windows.Forms.DataFormats]::UnicodeText, $t)
foreach ($n in 'ExcludeClipboardContentFromMonitorProcessing', 'CanIncludeInClipboardHistory', 'CanUploadToCloudClipboard') {
    $d.SetData($n, (New-Object IO.MemoryStream(, [byte[]](0, 0, 0, 0))))
}
[Windows.Forms.Clipboard]::SetDataObject($d, $true, 5, 100)
