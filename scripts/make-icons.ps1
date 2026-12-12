Add-Type -AssemblyName System.Drawing

$src = Join-Path $PSScriptRoot 'source.jpg'
$img = [System.Drawing.Image]::FromFile($src)

function Save-Resized($img, $size, $path) {
    $bmp = New-Object System.Drawing.Bitmap($size, $size)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.DrawImage($img, 0, 0, $size, $size)
    $g.Dispose()
    $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
}

$out = Join-Path $PSScriptRoot '..\assets\icons'
New-Item -ItemType Directory -Force -Path $out | Out-Null

Save-Resized $img 512 (Join-Path $out 'icon-512.png')
Save-Resized $img 192 (Join-Path $out 'icon-192.png')
Save-Resized $img 180 (Join-Path $out 'icon-180.png')

# maskable: same art with 12% padding so Android can crop it safely
$bmp = New-Object System.Drawing.Bitmap(512, 512)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.Clear([System.Drawing.ColorTranslator]::FromHtml('#0e1522'))
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.DrawImage($img, 62, 62, 388, 388)
$g.Dispose()
$bmp.Save((Join-Path $out 'icon-maskable-512.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()

$img.Dispose()
Write-Output 'icons ready'
