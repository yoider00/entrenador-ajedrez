# Instala Entrenador de Ajedrez para este usuario (sin permisos de administrador) y comprueba los accesos directos.
param([switch]$SoloComprobar)
if (-not $SoloComprobar) {
  $setup = Join-Path $PSScriptRoot 'Entrenador-de-Ajedrez-Setup-1.1.0.exe'
  Start-Process -FilePath $setup -ArgumentList '/S' -Wait
}
$shell = New-Object -ComObject WScript.Shell
foreach ($lnk in @(
    (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Entrenador de Ajedrez.lnk'),
    (Join-Path ([Environment]::GetFolderPath('Programs')) 'Entrenador de Ajedrez.lnk'))) {
  if (Test-Path $lnk) {
    $target = $shell.CreateShortcut($lnk).TargetPath
    "$lnk -> $target (existe: $(Test-Path $target))"
  } else { "Falta: $lnk" }
}
