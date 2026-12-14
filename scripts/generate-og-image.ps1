Add-Type -AssemblyName System.Drawing

$outputPath = Join-Path $PSScriptRoot '..\public\og-image.png'
$bitmap = New-Object System.Drawing.Bitmap 1200, 630
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

try {
    $background = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        (New-Object System.Drawing.Rectangle 0, 0, 1200, 630),
        ([System.Drawing.Color]::FromArgb(18, 15, 18)),
        ([System.Drawing.Color]::FromArgb(44, 23, 56)),
        35
    )
    $graphics.FillRectangle($background, 0, 0, 1200, 630)
    $background.Dispose()

    $glow = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(35, 124, 58, 237))
    $graphics.FillEllipse($glow, 760, -80, 520, 520)
    $glow.Dispose()

    $markBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(220, 105, 127, 239))
    $accentBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(220, 161, 161))
    $graphics.FillPolygon($markBrush, @(
        (New-Object System.Drawing.Point 83, 76), (New-Object System.Drawing.Point 99, 76),
        (New-Object System.Drawing.Point 77, 116), (New-Object System.Drawing.Point 61, 116)
    ))
    $graphics.FillPolygon($accentBrush, @(
        (New-Object System.Drawing.Point 108, 76), (New-Object System.Drawing.Point 124, 76),
        (New-Object System.Drawing.Point 102, 116), (New-Object System.Drawing.Point 86, 116)
    ))

    $fontEyebrow = New-Object System.Drawing.Font('Segoe UI', 15, [System.Drawing.FontStyle]::Bold)
    $fontHeadline = New-Object System.Drawing.Font('Segoe UI', 67, [System.Drawing.FontStyle]::Bold)
    $fontSubhead = New-Object System.Drawing.Font('Segoe UI', 54, [System.Drawing.FontStyle]::Bold)
    $fontDetail = New-Object System.Drawing.Font('Segoe UI', 22, [System.Drawing.FontStyle]::Regular)
    $fontBrand = New-Object System.Drawing.Font('Segoe UI', 18, [System.Drawing.FontStyle]::Bold)

    $cream = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(246, 239, 231))
    $muted = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(200, 188, 198))
    $rose = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(220, 161, 161))
    $eyebrow = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(220, 161, 161))
    $graphics.DrawString('VIBORA  /  INDEPENDENT WORK', $fontEyebrow, $eyebrow, 145, 82)
    $graphics.DrawString('Find your people.', $fontHeadline, $cream, 76, 220)
    $graphics.DrawString('Make room for good work.', $fontSubhead, $rose, 78, 322)
    $graphics.DrawString('Real freelancer profiles  |  Clear project briefs  |  Practical tools', $fontDetail, $muted, 82, 433)

    $pill = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(115, 124, 58, 80))
    $graphics.FillRectangle($pill, 111, 505, 298, 58)
    $graphics.FillEllipse($pill, 82, 505, 58, 58)
    $graphics.FillEllipse($pill, 380, 505, 58, 58)
    $graphics.DrawString('CLIENTS  &  FREELANCERS', $fontBrand, $cream, 108, 521)
    $pill.Dispose()

    $bitmap.Save((Resolve-Path (Join-Path $PSScriptRoot '..\public')).Path + '\og-image.png', [System.Drawing.Imaging.ImageFormat]::Png)
} finally {
    $graphics.Dispose()
    $bitmap.Dispose()
}
