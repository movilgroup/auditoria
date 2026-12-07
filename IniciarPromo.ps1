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

$modoAnterior = $env:ELECTRON_RUN_AS_NODE
try {
    if (-not $node) { $env:ELECTRON_RUN_AS_NODE = '1' }
    & $ejecutable (Join-Path $PSScriptRoot 'server.mjs')
} finally {
    $env:ELECTRON_RUN_AS_NODE = $modoAnterior
}
