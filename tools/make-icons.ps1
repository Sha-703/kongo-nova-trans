# Génère les icônes PNG d'Kongo Nova Trans (sans Node ni Python).
# Usage : powershell -ExecutionPolicy Bypass -File tools/make-icons.ps1

Add-Type -AssemblyName System.Drawing

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$iconsDir = Join-Path $root 'icons'
New-Item -ItemType Directory -Force -Path $iconsDir | Out-Null

function New-RoundedPath([single]$x, [single]$y, [single]$w, [single]$h, [single]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = [single]($r * 2)
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

function Draw-Car([System.Drawing.Graphics]$g) {
  $dark   = [System.Drawing.ColorTranslator]::FromHtml('#070b12')
  $gold1  = [System.Drawing.ColorTranslator]::FromHtml('#ffd782')
  $gold2  = [System.Drawing.ColorTranslator]::FromHtml('#efa72c')
  $goldInk= [System.Drawing.ColorTranslator]::FromHtml('#2b1c00')

  $gradRect = New-Object System.Drawing.RectangleF 60, 60, 420, 400
  $gold = New-Object System.Drawing.Drawing2D.LinearGradientBrush($gradRect, $gold1, $gold2, [single]55)

  # Cabine
  $cabin = New-RoundedPath 158 190 196 112 36
  $g.FillPath($gold, $cabin)

  # Vitres
  $darkBrush = New-Object System.Drawing.SolidBrush($dark)
  $w1 = New-RoundedPath 178 210 68 70 14
  $w2 = New-RoundedPath 264 210 64 70 14
  $g.FillPath($darkBrush, $w1)
  $g.FillPath($darkBrush, $w2)

  # Caisse
  $body = New-RoundedPath 92 272 328 104 40
  $g.FillPath($gold, $body)

  # Phare
  $lightBrush = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#fff6dc'))
  $light = New-RoundedPath 384 296 22 20 7
  $g.FillPath($lightBrush, $light)

  # Roues
  $wheelFill = New-Object System.Drawing.SolidBrush($dark)
  $goldPen = New-Object System.Drawing.Pen($gold2, 12)
  foreach ($cx in 166, 346) {
    $g.FillEllipse($wheelFill, $cx - 50, 330, 100, 100)
    $g.DrawEllipse($goldPen, $cx - 44, 336, 88, 88)
    $g.FillEllipse($gold, $cx - 15, 365, 30, 30)
  }

  # Pièce de monnaie
  $coinX = 402; $coinY = 148; $coinR = 66
  $g.FillEllipse($gold, $coinX - $coinR, $coinY - $coinR, $coinR * 2, $coinR * 2)
  $ringPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(110, 43, 28, 0), 5)
  $g.DrawEllipse($ringPen, $coinX - 52, $coinY - 52, 104, 104)

  $font = New-Object System.Drawing.Font('Segoe UI', 76, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $fmt = New-Object System.Drawing.StringFormat
  $fmt.Alignment = [System.Drawing.StringAlignment]::Center
  $fmt.LineAlignment = [System.Drawing.StringAlignment]::Center
  $coinRect = New-Object System.Drawing.RectangleF ($coinX - 70), ($coinY - 70), 140, 140
  $ink = New-Object System.Drawing.SolidBrush($goldInk)
  $g.DrawString('$', $font, $ink, $coinRect, $fmt)
  $font.Dispose()
}

function New-Icon([int]$size, [bool]$maskable, [string]$name) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)

  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $g.Clear([System.Drawing.Color]::Transparent)

  $s = [single]($size / 512.0)
  $g.ScaleTransform($s, $s)

  $bgRect = New-Object System.Drawing.RectangleF 0, 0, 512, 512
  $c1 = [System.Drawing.ColorTranslator]::FromHtml('#1d3152')
  $c2 = [System.Drawing.ColorTranslator]::FromHtml('#070b12')
  $bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($bgRect, $c1, $c2, [single]130)

  if ($maskable) {
    $g.FillRectangle($bgBrush, $bgRect)
  } else {
    $bgPath = New-RoundedPath 0 0 512 512 112
    $g.FillPath($bgBrush, $bgPath)
    $edge = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(40, 255, 255, 255), 3)
    $g.DrawPath($edge, $bgPath)
  }

  # Halo doré
  $haloBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(30, 245, 183, 64))
  $g.FillEllipse($haloBrush, 250, -70, 330, 330)

  $state = $g.Save()
  if ($maskable) {
    $g.TranslateTransform(256, 256)
    $g.ScaleTransform([single]0.72, [single]0.72)
    $g.TranslateTransform(-256, -256)
  }
  Draw-Car $g
  $g.Restore($state)

  $out = Join-Path $iconsDir $name
  $bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
  Write-Host ("  {0}  ({1}x{1})" -f $name, $size)
}

Write-Host 'Génération des icônes Kongo Nova Trans…'
New-Icon 512 $false 'icon-512.png'
New-Icon 512 $true  'icon-maskable-512.png'
New-Icon 192 $false 'icon-192.png'
New-Icon 180 $true  'apple-touch-icon.png'
Write-Host 'Terminé.'
