# Firma la versión de Android con tu clave propia.
# La primera vez crea la clave. La contraseña la escribes tú y no se guarda en ningún archivo.
param(
  [string]$Clave = (Join-Path $PSScriptRoot '..\..\clave-android\entrenador.p12'),
  [string]$Salida = $PSScriptRoot,
  [securestring]$Contrasena
)
$ErrorActionPreference = 'Stop'
$alias = 'entrenador'
$version = '1.1.1'
$entrada = Join-Path $PSScriptRoot 'android-sin-firmar'
$apkIn = Join-Path $entrada 'entrenador.apk'
$aabIn = Join-Path $entrada 'entrenador.aab'
$apkOut = Join-Path $Salida "Entrenador-de-Ajedrez-Android-$version-firmado.apk"
$aabOut = Join-Path $Salida "Entrenador-de-Ajedrez-Android-$version-GooglePlay.aab"

$jbr = Join-Path $env:ProgramFiles 'Android\Android Studio\jbr\bin'
$java = Join-Path $jbr 'java.exe'; $keytool = Join-Path $jbr 'keytool.exe'; $jarsigner = Join-Path $jbr 'jarsigner.exe'
$bt = Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Android\Sdk\build-tools') -Directory | Sort-Object { [version]($_.Name -replace '[^\d.].*$', '') } | Select-Object -Last 1
$apksigner = Join-Path $bt.FullName 'lib\apksigner.jar'
foreach ($f in $java, $keytool, $jarsigner, $apksigner, $apkIn, $aabIn) { if (-not (Test-Path $f)) { throw "Falta el archivo: $f" } }

function ConvertTo-Text([securestring]$s) { (New-Object System.Net.NetworkCredential('', $s)).Password }
function Invoke-Tool([string]$que, [string]$exe, [string[]]$lista) {
  # Las herramientas de Java escriben avisos inofensivos por la salida de errores: solo cuenta el código de salida.
  $antes = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  $texto = & $exe @lista 2>&1 | ForEach-Object { "$_" }
  $codigo = $LASTEXITCODE; $ErrorActionPreference = $antes
  if ($codigo -ne 0) { throw "$que ha fallado:`n$($texto -join "`n")" }
  $texto
}

$nueva = -not (Test-Path $Clave)
if (-not $Contrasena) {
  if ($nueva) {
    Write-Host 'Vas a crear la clave que identifica tu aplicación.' -ForegroundColor Green
    Write-Host 'Elige una contraseña de 12 caracteres o más, sin acentos ni eñes, y guárdala en un sitio seguro.'
    Write-Host 'Mientras la escribes no se ve nada en pantalla: es normal.'
    $Contrasena = Read-Host 'Contraseña nueva' -AsSecureString
    $otra = Read-Host 'Repítela' -AsSecureString
    if ((ConvertTo-Text $Contrasena) -cne (ConvertTo-Text $otra)) { throw 'Las contraseñas no coinciden. Vuelve a ejecutar el script.' }
  } else { $Contrasena = Read-Host 'Contraseña de tu clave' -AsSecureString }
}
$plano = ConvertTo-Text $Contrasena
if ($nueva -and $plano -cnotmatch '^[\x21-\x7e]{12,}$') { throw 'La contraseña debe tener 12 caracteres o más, sin espacios, acentos ni eñes.' }

$tmpApk = "$apkOut.tmp"; $tmpAab = "$aabOut.tmp"
try {
  $env:ENTRENADOR_CLAVE = $plano
  if ($nueva) {
    New-Item -ItemType Directory -Force (Split-Path $Clave) | Out-Null
    Invoke-Tool 'Crear la clave' $keytool @('-genkeypair', '-keystore', $Clave, '-storetype', 'PKCS12', '-alias', $alias, '-keyalg', 'RSA', '-keysize', '4096', '-validity', '10950', '-dname', 'CN=yoider00', '-storepass:env', 'ENTRENADOR_CLAVE') | Out-Null
  }
  Invoke-Tool 'Firmar el APK (¿contraseña equivocada?)' $java @('--enable-native-access=ALL-UNNAMED', '-jar', $apksigner, 'sign', '--ks', $Clave, '--ks-key-alias', $alias, '--ks-pass', 'env:ENTRENADOR_CLAVE', '--v4-signing-enabled', 'false', '--out', $tmpApk, $apkIn) | Out-Null
  Invoke-Tool 'Firmar el paquete de Google Play' $jarsigner @('-keystore', $Clave, '-storetype', 'PKCS12', '-storepass:env', 'ENTRENADOR_CLAVE', '-sigalg', 'SHA256withRSA', '-digestalg', 'SHA-256', '-signedjar', $tmpAab, $aabIn, $alias) | Out-Null
  $certs = Invoke-Tool 'Comprobar el APK' $java @('--enable-native-access=ALL-UNNAMED', '-jar', $apksigner, 'verify', '--print-certs', $tmpApk)
  $ver = Invoke-Tool 'Comprobar el paquete' $jarsigner @('-J-Duser.language=en', '-verify', $tmpAab)
  if (-not ($ver -match 'jar verified')) { throw 'El paquete de Google Play no ha quedado bien firmado.' }
  Move-Item -Force $tmpApk $apkOut; Move-Item -Force $tmpAab $aabOut
} finally {
  Remove-Item Env:ENTRENADOR_CLAVE -ErrorAction SilentlyContinue
  $plano = $null
  foreach ($t in $tmpApk, $tmpAab) { if (Test-Path $t) { Remove-Item -Force $t } }
}

Write-Host ''
Write-Host 'Listo. Archivos firmados:' -ForegroundColor Green
Write-Host "  Para instalar en el teléfono: $apkOut"
Write-Host "  Para subir a Google Play:     $aabOut"
Write-Host "  Huella: $((@($certs | Where-Object { $_ -match 'certificate SHA-256' })[0]) -replace '^.*digest:\s*', '')"
if ($nueva) {
  Write-Host ''
  Write-Host "Tu clave está en: $([IO.Path]::GetFullPath($Clave))" -ForegroundColor Yellow
  Write-Host 'Guarda una copia fuera de este ordenador (por ejemplo, en un USB) y no la compartas con nadie.' -ForegroundColor Yellow
  Write-Host 'Si pierdes la clave o la contraseña, el APK ya no se podrá actualizar.' -ForegroundColor Yellow
}
