$ErrorActionPreference = 'Stop'

$node = Get-Command node.exe -ErrorAction SilentlyContinue
if ($node) {
    $ejecutable = $node.Source
} else {
    $code = Get-Process -Name Code -ErrorAction SilentlyContinue |
        Where-Object Path | Select-Object -First 1
    if (-not $code) { throw 'Abri VS Code o instala Node.js para iniciar Promo.' }
    $ejecutable = $code.Path
}

$tokenAnterior = $env:PROMOS_TOKEN
$modoAnterior = $env:ELECTRON_RUN_AS_NODE
try {
    if (-not $env:PROMOS_TOKEN) {
        $tokenSeguro = Read-Host 'Ingresa el valor de PROMOS_TOKEN de Apps Script (no se muestra)' -AsSecureString
        if (-not $tokenSeguro.Length) { throw 'Falta PROMOS_TOKEN.' }
        $puntero = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($tokenSeguro)
        try {
            $env:PROMOS_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($puntero)
        } finally {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($puntero)
            $tokenSeguro.Dispose()
        }
    }

    if (-not $node) { $env:ELECTRON_RUN_AS_NODE = '1' }
    & $ejecutable (Join-Path $PSScriptRoot 'server.mjs')
} finally {
    $env:PROMOS_TOKEN = $tokenAnterior
    $env:ELECTRON_RUN_AS_NODE = $modoAnterior
}
