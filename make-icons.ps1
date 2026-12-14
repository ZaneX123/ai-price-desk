Add-Type -AssemblyName System.Drawing
foreach ($size in (192, 512)) {
    $image = [Drawing.Bitmap]::new($size, $size)
    $drawing = [Drawing.Graphics]::FromImage($image)
    $drawing.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $drawing.TextRenderingHint = [Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $drawing.Clear([Drawing.ColorTranslator]::FromHtml('#152f29'))
    $ink = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#152f29'))
    $green = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#d3ed96'))
    $drawing.FillPolygon($green, [Drawing.PointF[]] @(
        [Drawing.PointF]::new((.17*$size),(.33*$size)),
        [Drawing.PointF]::new((.37*$size),(.18*$size)),
        [Drawing.PointF]::new((.81*$size),(.18*$size)),
        [Drawing.PointF]::new((.81*$size),(.82*$size)),
        [Drawing.PointF]::new((.37*$size),(.82*$size)),
        [Drawing.PointF]::new((.17*$size),(.67*$size))
    ))
    $drawing.FillEllipse($ink, [single](.24*$size), [single](.46*$size), [single](.08*$size), [single](.08*$size))
    $font = [Drawing.Font]::new('Georgia', [single](.43*$size), [Drawing.FontStyle]::Bold, [Drawing.GraphicsUnit]::Pixel)
    $drawing.DrawString([string][char]0x00a5, $font, $ink, [single](.35*$size), [single](.26*$size))
    $image.Save((Join-Path $PSScriptRoot "site/icon-$size.png"), [Drawing.Imaging.ImageFormat]::Png)
    $font.Dispose()
    $ink.Dispose()
    $green.Dispose()
    $drawing.Dispose()
    $image.Dispose()
}

