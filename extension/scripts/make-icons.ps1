# Draws the FTW monogram (brand/logo/ftw-icon-square.svg, slant baked in) as the extension's PNG icons.
# Run from the repo root: ./extension/scripts/make-icons.ps1
Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot "..\icons"
New-Item -ItemType Directory -Force $out | Out-Null

$indigo = @(
  @(@(0,0),@(22,0),@(4.37,100),@(-17.63,100)),
  @(@(-7.41,42),@(50.59,42),@(47.07,62),@(-10.93,62)),
  @(@(78,0),@(100,0),@(82.37,100),@(60.37,100)),
  @(@(0,0),@(122,0),@(118.12,22),@(-3.88,22))
)
$pink = @(
  @(@(122,0),@(166,0),@(157.12,22),@(118.12,22)),
  @(@(144,0),@(166,0),@(170.36,66),@(192.12,22),@(208.12,22),@(214.36,66),@(242,0),@(264,0),@(220.37,100),@(198.37,100),@(193.77,58),@(174.37,100),@(152.37,100))
)

foreach ($size in 16, 32, 48, 128) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $bg = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#0F1123'))
  $radius = [int]($size * 0.2)
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $path.AddArc(0, 0, $radius * 2, $radius * 2, 180, 90)
  $path.AddArc($size - $radius * 2 - 1, 0, $radius * 2, $radius * 2, 270, 90)
  $path.AddArc($size - $radius * 2 - 1, $size - $radius * 2 - 1, $radius * 2, $radius * 2, 0, 90)
  $path.AddArc(0, $size - $radius * 2 - 1, $radius * 2, $radius * 2, 90, 90)
  $g.FillPath($bg, $path)

  # Monogram spans x -17.63..264 and y 0..100; fit it to 84% of the width, centred.
  $scale = ($size * 0.84) / 281.63
  $ox = ($size - 281.63 * $scale) / 2 + 17.63 * $scale
  $oy = ($size - 100 * $scale) / 2
  foreach ($set in @(@{ c = '#8B83F5'; p = $indigo }, @{ c = '#FF2D87'; p = $pink })) {
    $brush = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml($set.c))
    foreach ($poly in $set.p) {
      $pts = $poly | ForEach-Object { New-Object System.Drawing.PointF ([single]($ox + $_[0] * $scale)), ([single]($oy + $_[1] * $scale)) }
      $g.FillPolygon($brush, [System.Drawing.PointF[]]$pts)
    }
  }
  $bmp.Save((Join-Path $out "icon$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}
Get-ChildItem $out
