param(
  [string]$SourceImage = "C:\Users\dmin\.gemini\antigravity\brain\dd7a850c-8aec-4cc1-b637-7944282b15a7\.user_uploaded\media_1796988807031_e9d78bae.jpg",
  [string]$RepoRoot = "C:\Users\dmin\.gemini\antigravity\scratch\hanzigo"
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$logoDir = Join-Path $RepoRoot "assets\branding\logo"
$iconsDir = Join-Path $RepoRoot "assets\branding\icons"
$androidDir = Join-Path $iconsDir "android"
$iosDir = Join-Path $iconsDir "ios\AppIcon.appiconset"
$splashDir = Join-Path $RepoRoot "assets\branding\splash"

foreach ($d in @($logoDir, $iconsDir, $androidDir, $iosDir, $splashDir)) {
  New-Item -ItemType Directory -Force -Path $d | Out-Null
}

# Keep canonical reference copy inside assets/branding/source-reference.jpg
Copy-Item -Path $SourceImage -Destination (Join-Path $RepoRoot "assets\branding\source-reference.jpg") -Force

$src = New-Object System.Drawing.Bitmap($SourceImage)
$w = $src.Width
$h = $src.Height

function New-RoundedAlphaBitmap([System.Drawing.Bitmap]$inputBmp, [int]$cornerRadius) {
  $out = New-Object System.Drawing.Bitmap($inputBmp.Width, $inputBmp.Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($out)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)

  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $cornerRadius * 2
  # Inset by 8px on 1024x1024 so zero white corner anti-aliased border from the JPG leaks through
  $inset = [Math]::Max(2, [int]([Math]::Round($inputBmp.Width * 0.012)))
  $rw = $inputBmp.Width - ($inset * 2)
  $rh = $inputBmp.Height - ($inset * 2)
  $path.AddArc($inset, $inset, $d, $d, 180, 90)
  $path.AddArc($inset + $rw - $d, $inset, $d, $d, 270, 90)
  $path.AddArc($inset + $rw - $d, $inset + $rh - $d, $d, $d, 0, 90)
  $path.AddArc($inset, $inset + $rh - $d, $d, $d, 90, 90)
  $path.CloseFigure()

  $brush = New-Object System.Drawing.TextureBrush($inputBmp)
  $g.FillPath($brush, $path)

  $brush.Dispose()
  $path.Dispose()
  $g.Dispose()
  return $out
}

function Resize-Bitmap([System.Drawing.Bitmap]$inputBmp, [int]$targetW, [int]$targetH) {
  $out = New-Object System.Drawing.Bitmap($targetW, $targetH, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($out)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)
  $g.DrawImage($inputBmp, 0, 0, $targetW, $targetH)
  $g.Dispose()
  return $out
}

# 1. FULL LOGO (1024x1024 with clean transparent outer corners, preserving 汉 + HanziGo wordmark)
$fullLogo = New-RoundedAlphaBitmap -inputBmp $src -cornerRadius 215
$fullLogoPath = Join-Path $logoDir "hanzigo-logo-full.png"
$fullLogo.Save($fullLogoPath, [System.Drawing.Imaging.ImageFormat]::Png)

$fullLogo512 = Resize-Bitmap -inputBmp $fullLogo -targetW 512 -targetH 512
$fullLogo512.Save((Join-Path $logoDir "hanzigo-logo-full-512.png"), [System.Drawing.Imaging.ImageFormat]::Png)

# 2. APP ICON (1024x1024 full-bleed square, 1:1 undistorted crop of the 汉 emblem WITHOUT HanziGo text)
# First create a clean text-free copy of $src where y >= 712 is painted with matching deep Chinese Red gradient
$cleanSrc = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$gClean = [System.Drawing.Graphics]::FromImage($cleanSrc)
$gClean.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
# Paint full bleed Chinese Red vertical gradient first so outer corners have zero white pixels
$bgRect = New-Object System.Drawing.Rectangle(0, 0, $w, $h)
$topRed = [System.Drawing.Color]::FromArgb(255, 248, 33, 29)
$bottomRed = [System.Drawing.Color]::FromArgb(255, 173, 4, 4)
$gradBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($bgRect, $topRed, $bottomRed, 90.0)
$gClean.FillRectangle($gradBrush, $bgRect)
# Draw the rounded-masked original image on top so outer white corners are replaced by the seamless red gradient
$gClean.DrawImage($fullLogo, 0, 0, $w, $h)
# Cover the bottom text area (y = 696..1024) reaching full opacity at y=714 (before HanziGo text starts at y=718)
for ($py = 696; $py -lt $h; $py++) {
  $alpha = 255
  if ($py -lt 714) {
    $alpha = [int]([Math]::Round((($py - 696) / 18.0) * 255))
  }
  $t = ($py - 696) / [double]($h - 696)
  $rVal = [int]([Math]::Round(186 - (18 * $t)))
  $gVal = [int]([Math]::Round(5 - (2 * $t)))
  $bVal = [int]([Math]::Round(6 - (3 * $t)))
  $linePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb($alpha, $rVal, $gVal, $bVal), 1)
  $gClean.DrawLine($linePen, 0, $py, $w, $py)
  $linePen.Dispose()
}
$gradBrush.Dispose()
$gClean.Dispose()

# Undistorted 1:1 square crop centered on 汉 + graduation cap + complete left & right swoosh (x=104..968, y=0..864 -> 864x864)
$cropSize = 864
$cropX = 100
$cropY = 0
$appIconSquare = New-Object System.Drawing.Bitmap(1024, 1024, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$gIcon = [System.Drawing.Graphics]::FromImage($appIconSquare)
$gIcon.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$gIcon.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$gIcon.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$srcRect = New-Object System.Drawing.Rectangle($cropX, $cropY, $cropSize, $cropSize)
$destRect = New-Object System.Drawing.Rectangle(0, 0, 1024, 1024)
$gIcon.DrawImage($cleanSrc, $destRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
$gIcon.Dispose()

# Save opaque 1024x1024 App Icon (ideal for iOS App Store, Android Legacy/Adaptive, High-Res Icon)
$appIcon1024Path = Join-Path $iconsDir "app-icon-1024.png"
$appIconSquare.Save($appIcon1024Path, [System.Drawing.Imaging.ImageFormat]::Png)

# Save rounded transparent App Icon (ideal for Web, PWA, Desktop, Favicons)
$appIconRounded1024 = New-RoundedAlphaBitmap -inputBmp $appIconSquare -cornerRadius 220
$appIconRounded1024.Save((Join-Path $iconsDir "app-icon-rounded-1024.png"), [System.Drawing.Imaging.ImageFormat]::Png)

foreach ($sz in @(512, 192, 180, 64, 32, 16)) {
  $rBmp = Resize-Bitmap -inputBmp $appIconRounded1024 -targetW $sz -targetH $sz
  if ($sz -eq 180) {
    $sBmp = Resize-Bitmap -inputBmp $appIconSquare -targetW 180 -targetH 180
    $sBmp.Save((Join-Path $iconsDir "apple-touch-icon.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    $sBmp.Dispose()
  } elseif ($sz -eq 32 -or $sz -eq 16) {
    $rBmp.Save((Join-Path $iconsDir ("favicon-" + $sz + "x" + $sz + ".png")), [System.Drawing.Imaging.ImageFormat]::Png)
  } else {
    $rBmp.Save((Join-Path $iconsDir ("icon-" + $sz + ".png")), [System.Drawing.Imaging.ImageFormat]::Png)
  }
  $rBmp.Dispose()
}

# Build valid multi-resolution favicon.ico (16x16, 32x32, 48x48 PNG-encoded ICO frames)
function Write-MultiSizeIco([System.Drawing.Bitmap]$bmp, [string]$outPath) {
  $sizes = @(16, 32, 48)
  $pngBuffers = @()
  foreach ($s in $sizes) {
    $rb = Resize-Bitmap -inputBmp $bmp -targetW $s -targetH $s
    $ms = New-Object System.IO.MemoryStream
    $rb.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $pngBuffers += ,($ms.ToArray())
    $ms.Dispose()
    $rb.Dispose()
  }

  $fs = [System.IO.File]::Open($outPath, [System.IO.FileMode]::Create)
  $bw = New-Object System.IO.BinaryWriter($fs)
  # ICONDIR header
  $bw.Write([UInt16]0)
  $bw.Write([UInt16]1)
  $bw.Write([UInt16]$sizes.Count)

  $offset = 6 + (16 * $sizes.Count)
  for ($i = 0; $i -lt $sizes.Count; $i++) {
    $s = $sizes[$i]
    $buf = $pngBuffers[$i]
    $bw.Write([byte]$s)
    $bw.Write([byte]$s)
    $bw.Write([byte]0)
    $bw.Write([byte]0)
    $bw.Write([UInt16]1)
    $bw.Write([UInt16]32)
    $bw.Write([UInt32]$buf.Length)
    $bw.Write([UInt32]$offset)
    $offset += $buf.Length
  }
  for ($i = 0; $i -lt $sizes.Count; $i++) {
    $bw.Write($pngBuffers[$i])
  }
  $bw.Flush()
  $bw.Dispose()
  $fs.Dispose()
}

Write-MultiSizeIco -bmp $appIconRounded1024 -outPath (Join-Path $iconsDir "favicon.ico")

# 3. ANDROID ICON PACK (mdpi=48, hdpi=72, xhdpi=96, xxhdpi=144, xxxhdpi=192 + adaptive 432x432)
$androidDensities = @{
  "mipmap-mdpi"    = 48
  "mipmap-hdpi"    = 72
  "mipmap-xhdpi"   = 96
  "mipmap-xxhdpi"  = 144
  "mipmap-xxxhdpi" = 192
}
foreach ($kv in $androidDensities.GetEnumerator()) {
  $dir = Join-Path $androidDir $kv.Key
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $sq = Resize-Bitmap -inputBmp $appIconRounded1024 -targetW $kv.Value -targetH $kv.Value
  $sq.Save((Join-Path $dir "ic_launcher.png"), [System.Drawing.Imaging.ImageFormat]::Png)

  # Circular round icon
  $circ = New-Object System.Drawing.Bitmap($kv.Value, $kv.Value, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $gc = [System.Drawing.Graphics]::FromImage($circ)
  $gc.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $gc.Clear([System.Drawing.Color]::Transparent)
  $gp = New-Object System.Drawing.Drawing2D.GraphicsPath
  $gp.AddEllipse(0, 0, $kv.Value, $kv.Value)
  $scaledSrc = Resize-Bitmap -inputBmp $appIconSquare -targetW $kv.Value -targetH $kv.Value
  $tb = New-Object System.Drawing.TextureBrush($scaledSrc)
  $gc.FillPath($tb, $gp)
  $circ.Save((Join-Path $dir "ic_launcher_round.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $tb.Dispose()
  $scaledSrc.Dispose()
  $gp.Dispose()
  $gc.Dispose()
  $circ.Dispose()
  $sq.Dispose()
}

# Android Adaptive Icon Foreground & Background (1024x1024 with safe zone)
$adaptiveBg = New-Object System.Drawing.Bitmap(1024, 1024, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$gAbg = [System.Drawing.Graphics]::FromImage($adaptiveBg)
$abgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush((New-Object System.Drawing.Rectangle(0,0,1024,1024)), $topRed, $bottomRed, 90.0)
$gAbg.FillRectangle($abgBrush, 0, 0, 1024, 1024)
$adaptiveBg.Save((Join-Path $androidDir "ic_launcher_background.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$abgBrush.Dispose()
$gAbg.Dispose()
$adaptiveBg.Dispose()

$adaptiveFg = New-Object System.Drawing.Bitmap(1024, 1024, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$gAfg = [System.Drawing.Graphics]::FromImage($adaptiveFg)
$gAfg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$gAfg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$gAfg.DrawImage($appIconSquare, 140, 140, 744, 744)
$adaptiveFg.Save((Join-Path $androidDir "ic_launcher_foreground.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$gAfg.Dispose()
$adaptiveFg.Dispose()

# 4. iOS ICON PACK (AppIcon.appiconset)
$iosSizes = @(
  @{ name = "Icon-20.png"; px = 20 },
  @{ name = "Icon-20@2x.png"; px = 40 },
  @{ name = "Icon-20@3x.png"; px = 60 },
  @{ name = "Icon-29.png"; px = 29 },
  @{ name = "Icon-29@2x.png"; px = 58 },
  @{ name = "Icon-29@3x.png"; px = 87 },
  @{ name = "Icon-40.png"; px = 40 },
  @{ name = "Icon-40@2x.png"; px = 80 },
  @{ name = "Icon-40@3x.png"; px = 120 },
  @{ name = "Icon-60@2x.png"; px = 120 },
  @{ name = "Icon-60@3x.png"; px = 180 },
  @{ name = "Icon-76.png"; px = 76 },
  @{ name = "Icon-76@2x.png"; px = 152 },
  @{ name = "Icon-83.5@2x.png"; px = 167 },
  @{ name = "Icon-1024.png"; px = 1024 }
)
foreach ($item in $iosSizes) {
  $ib = Resize-Bitmap -inputBmp $appIconSquare -targetW $item.px -targetH $item.px
  $ib.Save((Join-Path $iosDir $item.name), [System.Drawing.Imaging.ImageFormat]::Png)
  $ib.Dispose()
}

$contentsJson = @'
{
  "images": [
    { "size": "20x20", "idiom": "iphone", "filename": "Icon-20@2x.png", "scale": "2x" },
    { "size": "20x20", "idiom": "iphone", "filename": "Icon-20@3x.png", "scale": "3x" },
    { "size": "29x29", "idiom": "iphone", "filename": "Icon-29@2x.png", "scale": "2x" },
    { "size": "29x29", "idiom": "iphone", "filename": "Icon-29@3x.png", "scale": "3x" },
    { "size": "40x40", "idiom": "iphone", "filename": "Icon-40@2x.png", "scale": "2x" },
    { "size": "40x40", "idiom": "iphone", "filename": "Icon-40@3x.png", "scale": "3x" },
    { "size": "60x60", "idiom": "iphone", "filename": "Icon-60@2x.png", "scale": "2x" },
    { "size": "60x60", "idiom": "iphone", "filename": "Icon-60@3x.png", "scale": "3x" },
    { "size": "20x20", "idiom": "ipad", "filename": "Icon-20.png", "scale": "1x" },
    { "size": "20x20", "idiom": "ipad", "filename": "Icon-20@2x.png", "scale": "2x" },
    { "size": "29x29", "idiom": "ipad", "filename": "Icon-29.png", "scale": "1x" },
    { "size": "29x29", "idiom": "ipad", "filename": "Icon-29@2x.png", "scale": "2x" },
    { "size": "40x40", "idiom": "ipad", "filename": "Icon-40.png", "scale": "1x" },
    { "size": "40x40", "idiom": "ipad", "filename": "Icon-40@2x.png", "scale": "2x" },
    { "size": "76x76", "idiom": "ipad", "filename": "Icon-76.png", "scale": "1x" },
    { "size": "76x76", "idiom": "ipad", "filename": "Icon-76@2x.png", "scale": "2x" },
    { "size": "83.5x83.5", "idiom": "ipad", "filename": "Icon-83.5@2x.png", "scale": "2x" },
    { "size": "1024x1024", "idiom": "ios-marketing", "filename": "Icon-1024.png", "scale": "1x" }
  ],
  "info": { "version": 1, "author": "HanziGo" }
}
'@
Set-Content -Path (Join-Path $iosDir "Contents.json") -Value $contentsJson -Encoding UTF8

# 5. SPLASH SCREENS (Light & Dark 1284x2778 mobile portrait)
function New-SplashScreen([string]$outPath, [System.Drawing.Color]$bgTop, [System.Drawing.Color]$bgBottom, [System.Drawing.Bitmap]$centerLogo, [System.Drawing.Color]$textColor) {
  $sw = 1284
  $sh = 2778
  $sp = New-Object System.Drawing.Bitmap($sw, $sh, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $gs = [System.Drawing.Graphics]::FromImage($sp)
  $gs.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $gs.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $gs.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

  $sBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush((New-Object System.Drawing.Rectangle(0,0,$sw,$sh)), $bgTop, $bgBottom, 90.0)
  $gs.FillRectangle($sBrush, 0, 0, $sw, $sh)

  $logoSize = 440
  $lx = [int](($sw - $logoSize) / 2)
  $ly = [int](($sh - $logoSize) / 2) - 90
  $gs.DrawImage($centerLogo, $lx, $ly, $logoSize, $logoSize)

  $sf = New-Object System.Drawing.StringFormat
  $sf.Alignment = [System.Drawing.StringAlignment]::Center
  $fontSlogan = New-Object System.Drawing.Font("Segoe UI", 28, [System.Drawing.FontStyle]::Regular)
  $tBrush = New-Object System.Drawing.SolidBrush($textColor)
  $gs.DrawString("Learn Chinese. One Step at a Time.", $fontSlogan, $tBrush, ($sw / 2), ($ly + $logoSize + 48), $sf)

  $sp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)

  $tBrush.Dispose()
  $fontSlogan.Dispose()
  $sf.Dispose()
  $sBrush.Dispose()
  $gs.Dispose()
  $sp.Dispose()
}

New-SplashScreen -outPath (Join-Path $splashDir "splash-light.png") `
  -bgTop ([System.Drawing.Color]::FromArgb(255, 255, 251, 247)) `
  -bgBottom ([System.Drawing.Color]::FromArgb(255, 254, 241, 232)) `
  -centerLogo $fullLogo `
  -textColor ([System.Drawing.Color]::FromArgb(255, 168, 22, 22))

New-SplashScreen -outPath (Join-Path $splashDir "splash-dark.png") `
  -bgTop ([System.Drawing.Color]::FromArgb(255, 24, 15, 16)) `
  -bgBottom ([System.Drawing.Color]::FromArgb(255, 15, 10, 12)) `
  -centerLogo $fullLogo `
  -textColor ([System.Drawing.Color]::FromArgb(255, 252, 216, 156))

New-SplashScreen -outPath (Join-Path $splashDir "splash-red.png") `
  -bgTop ([System.Drawing.Color]::FromArgb(255, 218, 26, 24)) `
  -bgBottom ([System.Drawing.Color]::FromArgb(255, 150, 8, 10)) `
  -centerLogo $fullLogo `
  -textColor ([System.Drawing.Color]::FromArgb(255, 252, 216, 156))

# 6. SVG VERSIONS (Embedding the exact transparent high-res PNG artwork so the stylized 汉 emblem is NEVER altered or replaced by a generic font!)
$icon192Bmp = Resize-Bitmap -inputBmp $appIconRounded1024 -targetW 256 -targetH 256
$msIcon = New-Object System.IO.MemoryStream
$icon192Bmp.Save($msIcon, [System.Drawing.Imaging.ImageFormat]::Png)
$iconB64 = [Convert]::ToBase64String($msIcon.ToArray())
$msIcon.Dispose()
$icon192Bmp.Dispose()

$msFull = New-Object System.IO.MemoryStream
$fullLogo512.Save($msFull, [System.Drawing.Imaging.ImageFormat]::Png)
$fullB64 = [Convert]::ToBase64String($msFull.ToArray())
$msFull.Dispose()

$appIconSvg = @"
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256" role="img" aria-label="HanziGo Icon">
  <title>HanziGo</title>
  <image href="data:image/png;base64,$iconB64" x="0" y="0" width="256" height="256" preserveAspectRatio="xMidYMid meet" />
</svg>
"@
Set-Content -Path (Join-Path $iconsDir "app-icon.svg") -Value $appIconSvg -Encoding UTF8
Set-Content -Path (Join-Path $iconsDir "favicon.svg") -Value $appIconSvg -Encoding UTF8

$fullLogoSvg = @"
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" role="img" aria-label="HanziGo Full Logo">
  <title>HanziGo — 汉字 Go</title>
  <image href="data:image/png;base64,$fullB64" x="0" y="0" width="512" height="512" preserveAspectRatio="xMidYMid meet" />
</svg>
"@
Set-Content -Path (Join-Path $logoDir "hanzigo-logo-full.svg") -Value $fullLogoSvg -Encoding UTF8

$horizLightSvg = @"
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 88" width="360" height="88" role="img" aria-label="HanziGo">
  <title>HanziGo — Learn Chinese. One Step at a Time.</title>
  <image href="data:image/png;base64,$iconB64" x="4" y="8" width="72" height="72" preserveAspectRatio="xMidYMid meet" />
  <text x="92" y="50" font-family="Inter, 'Segoe UI', system-ui, sans-serif" font-size="36" font-weight="800" font-style="italic" letter-spacing="-0.5">
    <tspan fill="#1E1515">Hanzi</tspan><tspan fill="#D91E1D">Go</tspan>
  </text>
  <text x="94" y="72" font-family="'Noto Sans SC', 'Microsoft YaHei', sans-serif" font-size="14" font-weight="600" fill="#7A6565">汉字 Go · Học tiếng Trung từng bước</text>
</svg>
"@
Set-Content -Path (Join-Path $logoDir "hanzigo-logo-horizontal-light.svg") -Value $horizLightSvg -Encoding UTF8

$horizDarkSvg = @"
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 88" width="360" height="88" role="img" aria-label="HanziGo">
  <title>HanziGo — Learn Chinese. One Step at a Time.</title>
  <image href="data:image/png;base64,$iconB64" x="4" y="8" width="72" height="72" preserveAspectRatio="xMidYMid meet" />
  <text x="92" y="50" font-family="Inter, 'Segoe UI', system-ui, sans-serif" font-size="36" font-weight="800" font-style="italic" letter-spacing="-0.5">
    <tspan fill="#FFFFFF">Hanzi</tspan><tspan fill="#FCD89C">Go</tspan>
  </text>
  <text x="94" y="72" font-family="'Noto Sans SC', 'Microsoft YaHei', sans-serif" font-size="14" font-weight="600" fill="#D5C2C2">汉字 Go · Học tiếng Trung từng bước</text>
</svg>
"@
Set-Content -Path (Join-Path $logoDir "hanzigo-logo-horizontal-dark.svg") -Value $horizDarkSvg -Encoding UTF8

$fullLogo512.Dispose()
$appIconRounded1024.Dispose()
$appIconSquare.Dispose()
$cleanSrc.Dispose()
$fullLogo.Dispose()
$src.Dispose()

Write-Output "Branding assets generated successfully."
