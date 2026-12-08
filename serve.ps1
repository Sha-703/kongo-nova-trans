# Petit serveur statique local pour tester Kongo Nova Trans (aucune installation requise).
# Usage : powershell -ExecutionPolicy Bypass -File serve.ps1 -Port 5173
# Puis ouvrir http://localhost:5173

param(
  [int]$Port = 5173
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$prefix = "http://localhost:$Port/"

$mime = @{
  '.html'        = 'text/html; charset=utf-8'
  '.htm'         = 'text/html; charset=utf-8'
  '.css'         = 'text/css; charset=utf-8'
  '.js'          = 'text/javascript; charset=utf-8'
  '.mjs'         = 'text/javascript; charset=utf-8'
  '.json'        = 'application/json; charset=utf-8'
  '.webmanifest' = 'application/manifest+json; charset=utf-8'
  '.svg'         = 'image/svg+xml'
  '.png'         = 'image/png'
  '.jpg'         = 'image/jpeg'
  '.jpeg'        = 'image/jpeg'
  '.ico'         = 'image/x-icon'
  '.webp'        = 'image/webp'
  '.sql'         = 'text/plain; charset=utf-8'
  '.txt'         = 'text/plain; charset=utf-8'
  '.md'          = 'text/plain; charset=utf-8'
  '.woff2'       = 'font/woff2'
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($prefix)

try {
  $listener.Start()
} catch {
  Write-Host "Impossible d'ouvrir $prefix" -ForegroundColor Red
  Write-Host $_.Exception.Message -ForegroundColor Red
  exit 1
}

Write-Host ''
Write-Host '  Kongo Nova Trans - serveur local' -ForegroundColor Yellow
Write-Host "  -> $prefix" -ForegroundColor Green
Write-Host '  Ctrl+C pour arreter.'
Write-Host ''

while ($listener.IsListening) {
  try {
    $context = $listener.GetContext()
    $request = $context.Request
    $response = $context.Response

    $relative = [System.Uri]::UnescapeDataString($request.Url.AbsolutePath)
    if ([string]::IsNullOrWhiteSpace($relative) -or $relative -eq '/') {
      $relative = '/index.html'
    }

    $candidate = Join-Path $root ($relative.TrimStart('/') -replace '/', '\')
    $fullPath = [System.IO.Path]::GetFullPath($candidate)
    $rootFull = [System.IO.Path]::GetFullPath($root)

    $isInside = $fullPath.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase)

    if ($isInside -and (Test-Path $fullPath -PathType Leaf)) {
      $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
      $contentType = $mime[$ext]
      if (-not $contentType) { $contentType = 'application/octet-stream' }

      $bytes = [System.IO.File]::ReadAllBytes($fullPath)
      $response.StatusCode = 200
      $response.ContentType = $contentType
      $response.Headers.Add('Cache-Control', 'no-store, must-revalidate')
      $response.Headers.Add('X-Content-Type-Options', 'nosniff')
      $response.ContentLength64 = $bytes.Length
      $response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
      $response.StatusCode = 404
      $response.ContentType = 'text/plain; charset=utf-8'
      $body = [System.Text.Encoding]::UTF8.GetBytes("404 - Fichier introuvable : $relative")
      $response.ContentLength64 = $body.Length
      $response.OutputStream.Write($body, 0, $body.Length)
    }
  } catch {
    Write-Host $_.Exception.Message -ForegroundColor DarkRed
  } finally {
    try { $context.Response.OutputStream.Close() } catch { }
  }
}
