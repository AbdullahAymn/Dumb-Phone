Add-Type -AssemblyName System.Drawing

$assetsDir = "A:\PROJs\Dumb-Phone\assets"
New-Item -ItemType Directory -Force -Path $assetsDir | Out-Null

function New-RoundedRectPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2.0
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

function Draw-DumbPhoneMark([System.Drawing.Graphics]$g, [float]$scale, [System.Drawing.Color]$fg, [bool]$monochromeOnly) {
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality

  $cx = 512.0
  $cy = 512.0

  # Base phone body dimensions before scaling (strictly balanced minimalist silhouette)
  $bodyW = 392.0 * $scale
  $bodyH = 656.0 * $scale
  $bodyR = 72.0 * $scale
  $bx = $cx - ($bodyW / 2.0)
  $by = $cy - ($bodyH / 2.0)

  $strokeW = [float](36.0 * $scale)
  $pen = New-Object System.Drawing.Pen($fg, $strokeW)
  $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round

  $bodyPath = New-RoundedRectPath $bx $by $bodyW $bodyH $bodyR
  $g.DrawPath($pen, $bodyPath)

  $brush = New-Object System.Drawing.SolidBrush($fg)
  $dimColor = if ($monochromeOnly) { $fg } else { [System.Drawing.Color]::FromArgb(200, $fg.R, $fg.G, $fg.B) }
  $dimBrush = New-Object System.Drawing.SolidBrush($dimColor)

  # Subtle top earpiece slot
  $earW = 92.0 * $scale
  $earH = 18.0 * $scale
  $earPath = New-RoundedRectPath ($cx - $earW / 2.0) ($by + 64.0 * $scale) $earW $earH ($earH / 2.0)
  $g.FillPath($dimBrush, $earPath)

  # Minimalist screen divider / time horizon bar
  $lineY = $by + 160.0 * $scale
  $thinPen = New-Object System.Drawing.Pen($fg, [float](20.0 * $scale))
  $thinPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $thinPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round

  # Minimalist clock bars (represents pure text-only OLED home screen)
  $timeBar1W = 164.0 * $scale
  $timeBar1H = 28.0 * $scale
  $timePath1 = New-RoundedRectPath ($bx + 68.0 * $scale) ($by + 178.0 * $scale) $timeBar1W $timeBar1H ($timeBar1H / 2.0)
  $g.FillPath($brush, $timePath1)

  # Subtle progress hairline
  $hairW = 256.0 * $scale
  $hairH = 14.0 * $scale
  $hairPath = New-RoundedRectPath ($bx + 68.0 * $scale) ($by + 236.0 * $scale) $hairW $hairH ($hairH / 2.0)
  $g.FillPath($dimBrush, $hairPath)

  # Three quiet minimalist favorite-app lines (no icons, just calm text rows)
  $rowWidths = @(196.0, 148.0, 176.0)
  for ($i = 0; $i -lt $rowWidths.Length; $i++) {
    $rw = $rowWidths[$i] * $scale
    $rh = 22.0 * $scale
    $ry = $by + (356.0 + $i * 58.0) * $scale
    $rp = New-RoundedRectPath ($bx + 68.0 * $scale) $ry $rw $rh ($rh / 2.0)
    $g.FillPath($brush, $rp)
    $rp.Dispose()
  }

  # Calm home dot indicator at bottom
  $dotD = 34.0 * $scale
  $g.FillEllipse($brush, [float]($cx - $dotD / 2.0), [float]($by + $bodyH - 86.0 * $scale), [float]$dotD, [float]$dotD)

  $hairPath.Dispose()
  $timePath1.Dispose()
  $earPath.Dispose()
  $bodyPath.Dispose()
  $thinPen.Dispose()
  $dimBrush.Dispose()
  $brush.Dispose()
  $pen.Dispose()
}

function Save-IconPng([string]$path, [bool]$transparentBg, [float]$scale, [System.Drawing.Color]$fg, [bool]$monochromeOnly) {
  $bmp = New-Object System.Drawing.Bitmap(1024, 1024, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  if ($transparentBg) {
    $g.Clear([System.Drawing.Color]::Transparent)
  } else {
    $g.Clear([System.Drawing.Color]::FromArgb(255, 0, 0, 0))
  }
  Draw-DumbPhoneMark $g $scale $fg $monochromeOnly
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
  Write-Output ("Generated " + $path + " (" + (Get-Item $path).Length + " bytes)")
}

$offWhite = [System.Drawing.Color]::FromArgb(255, 245, 245, 245)
$pureWhite = [System.Drawing.Color]::FromArgb(255, 255, 255, 255)

# Standard full icon (1024x1024, #000000 OLED bg)
Save-IconPng (Join-Path $assetsDir "icon.png") $false 1.0 $offWhite $false

# Android Adaptive Icon foreground (transparent, scaled strictly inside central ~58% safe zone)
Save-IconPng (Join-Path $assetsDir "adaptive-icon.png") $true 0.80 $offWhite $false

# Android 13+ Monochrome Themed Icon (pure white silhouette, central safe zone)
Save-IconPng (Join-Path $assetsDir "monochrome-icon.png") $true 0.80 $pureWhite $true

# Splash Icon (OLED #000000 bg, slightly smaller calm mark)
Save-IconPng (Join-Path $assetsDir "splash-icon.png") $false 0.62 $offWhite $false
