# Descarga la base de problemas de Lichess (licencia CC0) a la carpeta de datos de la app.
$url = 'https://database.lichess.org/lichess_db_puzzle.csv.zst'
$dir = Join-Path $env:APPDATA 'Entrenador de Ajedrez'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$dest = Join-Path $dir 'lichess_db_puzzle.csv.zst'
$part = "$dest.part"
if (Test-Path $dest) { "Ya estaba descargada: $dest"; exit 0 }
curl.exe -L --fail --retry 3 -C - -o $part $url
if ($LASTEXITCODE -ne 0 -and -not (Test-Path $part)) { "La descarga fallo (codigo $LASTEXITCODE). Vuelve a ejecutar el script para continuarla."; exit 1 }
# Comprueba que tiene el tamaño que anuncia el servidor y que es un archivo zstd:
# empieza por un bloque normal (28 b5 2f fd) o por uno saltable (5x 2a 4d 18).
$expected = [int64](curl.exe -sIL $url | Select-String -Pattern '^content-length:\s*(\d+)' | Select-Object -Last 1).Matches[0].Groups[1].Value
$size = (Get-Item $part).Length
$stream = [System.IO.File]::OpenRead($part); $head = New-Object byte[] 4; [void]$stream.Read($head, 0, 4); $stream.Close()
$hex = ($head | ForEach-Object { $_.ToString('x2') }) -join ''
$isZstd = $hex -eq '28b52ffd' -or $hex -match '^5[0-9a-f]2a4d18$'
if ($size -ne $expected -or -not $isZstd) { "Archivo incompleto o no valido: $size de $expected bytes, cabecera $hex"; exit 1 }
Move-Item -Force $part $dest
"LISTO: $dest ($size bytes)"
