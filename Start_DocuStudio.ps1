param(
    [int]$StartPort = 8765,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$script:AsTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await-WinRt($WinRtTask, $ResultType) {
    $netTask = $script:AsTaskGeneric.MakeGenericMethod($ResultType).Invoke($null, @($WinRtTask))
    $netTask.Wait(-1) | Out-Null
    return $netTask.Result
}

function Get-MimeType($path) {
    switch ([System.IO.Path]::GetExtension($path).ToLowerInvariant()) {
        ".html" { return "text/html; charset=utf-8" }
        ".css"  { return "text/css; charset=utf-8" }
        ".js"   { return "application/javascript; charset=utf-8" }
        ".json" { return "application/json; charset=utf-8" }
        ".png"  { return "image/png" }
        ".jpg"  { return "image/jpeg" }
        ".jpeg" { return "image/jpeg" }
        ".svg"  { return "image/svg+xml" }
        ".webp" { return "image/webp" }
        default { return "application/octet-stream" }
    }
}

function Write-JsonResponse($ctx, [int]$statusCode, $obj) {
    $json = $obj | ConvertTo-Json -Depth 7 -Compress
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    $ctx.Response.StatusCode = $statusCode
    $ctx.Response.ContentType = "application/json; charset=utf-8"
    $ctx.Response.ContentLength64 = $bytes.Length
    $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    $ctx.Response.Close()
}

function Get-WiaScanners {
    $list = @()
    try {
        $dm = New-Object -ComObject WIA.DeviceManager
        foreach ($info in $dm.DeviceInfos) {
            if ($info.Type -eq 1) {
                $name = "Scanner"
                try { $name = $info.Properties.Item("Name").Value } catch {}
                $list += @{ id = $info.DeviceID; name = [string]$name }
            }
        }
        return @{ ok = $true; wiaSupported = $true; scanners = $list }
    } catch {
        return @{ ok = $false; wiaSupported = $false; scanners = @(); error = $_.Exception.Message }
    }
}

function Invoke-WiaScan($deviceId, [int]$dpi = 200, [string]$colorMode = "color") {
    $tmpFile = Join-Path ([System.IO.Path]::GetTempPath()) ("docustudio_scan_" + [Guid]::NewGuid().ToString("N") + ".png")
    try {
        $dm = New-Object -ComObject WIA.DeviceManager
        $targetInfo = $null
        foreach ($info in $dm.DeviceInfos) {
            if ($info.Type -eq 1 -and ([string]::IsNullOrEmpty($deviceId) -or $info.DeviceID -eq $deviceId)) {
                $targetInfo = $info
                break
            }
        }

        $img = $null
        if ($targetInfo) {
            $device = $targetInfo.Connect()
            $item = $device.Items.Item(1)
            $intent = switch ($colorMode) {
                "bw"   { 4 }
                "gray" { 2 }
                default { 1 }
            }
            try { $item.Properties.Item("6146").Value = $intent } catch {}
            try { $item.Properties.Item("6147").Value = $dpi } catch {}
            try { $item.Properties.Item("6148").Value = $dpi } catch {}
            try {
                $img = $item.Transfer("{B96B3CAF-0728-11D3-9D7B-0000F81EF32E}")
            } catch {
                $img = $item.Transfer()
            }
        } else {
            $dlg = New-Object -ComObject WIA.CommonDialog
            $img = $dlg.ShowAcquireImage(1, 1, 65536, "{B96B3CAF-0728-11D3-9D7B-0000F81EF32E}", $false, $true, $false)
        }

        if (-not $img) {
            return @{ ok = $false; error = "Scan cancelled or no scanner image returned." }
        }

        $img.SaveFile($tmpFile)
        $bytes = [System.IO.File]::ReadAllBytes($tmpFile)
        $b64 = [Convert]::ToBase64String($bytes)
        $ext = [System.IO.Path]::GetExtension($tmpFile).TrimStart('.').ToLowerInvariant()
        if ($ext -eq "bmp") { $mime = "image/bmp" } elseif ($ext -eq "jpg" -or $ext -eq "jpeg") { $mime = "image/jpeg" } else { $mime = "image/png" }
        return @{ ok = $true; dataUrl = "data:$mime;base64,$b64" }
    } catch {
        return @{ ok = $false; error = $_.Exception.Message }
    } finally {
        if (Test-Path $tmpFile) { Remove-Item $tmpFile -Force -ErrorAction SilentlyContinue }
    }
}

function Invoke-WinOcr([string]$dataUrl) {
    $tmpFile = Join-Path ([System.IO.Path]::GetTempPath()) ("docustudio_ocr_" + [Guid]::NewGuid().ToString("N") + ".png")
    $stream = $null
    try {
        if (-not $dataUrl -or -not ($dataUrl -match "^data:image/[^;]+;base64,(.+)$")) {
            return @{ ok = $false; error = "Invalid image data." }
        }
        $bytes = [Convert]::FromBase64String($Matches[1])
        [System.IO.File]::WriteAllBytes($tmpFile, $bytes)

        $null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
        $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
        $null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
        $null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType = WindowsRuntime]

        $sf = Await-WinRt ([Windows.Storage.StorageFile]::GetFileFromPathAsync($tmpFile)) ([Windows.Storage.StorageFile])
        $stream = Await-WinRt ($sf.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
        $dec = Await-WinRt ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
        $sbmp = Await-WinRt ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])

        $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
        if (-not $engine) {
            $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new("en-US"))
        }
        if (-not $engine) {
            return @{ ok = $false; error = "Windows OCR language pack not available." }
        }

        $res = Await-WinRt ($engine.RecognizeAsync($sbmp)) ([Windows.Media.Ocr.OcrResult])
        $linesOut = @()
        $wordsOut = @()
        foreach ($line in $res.Lines) {
            $linesOut += [string]$line.Text
            foreach ($w in $line.Words) {
                $wordsOut += @{
                    text = [string]$w.Text
                    x = [math]::Round($w.BoundingRect.X, 1)
                    y = [math]::Round($w.BoundingRect.Y, 1)
                    w = [math]::Round($w.BoundingRect.Width, 1)
                    h = [math]::Round($w.BoundingRect.Height, 1)
                }
            }
        }
        return @{
            ok = $true
            engine = "Windows OCR"
            text = ($linesOut -join "`n")
            words = $wordsOut
        }
    } catch {
        return @{ ok = $false; error = $_.Exception.Message }
    } finally {
        if ($stream) { $stream.Dispose() }
        if (Test-Path $tmpFile) { Remove-Item $tmpFile -Force -ErrorAction SilentlyContinue }
    }
}

$listener = $null
$port = $StartPort
for ($i = 0; $i -lt 20; $i++) {
    $tryPort = $StartPort + $i
    $l = New-Object System.Net.HttpListener
    $l.Prefixes.Add("http://127.0.0.1:$tryPort/")
    try {
        $l.Start()
        $listener = $l
        $port = $tryPort
        break
    } catch {
        $l.Close()
    }
}

if (-not $listener) {
    Write-Host "Could not bind a local port. Opening index.html directly..." -ForegroundColor Yellow
    Start-Process (Join-Path $Root "index.html")
    exit 0
}

$url = "http://127.0.0.1:$port/"
Write-Host "DocuStudio is running at $url" -ForegroundColor Cyan
Write-Host "Close this window when you are done using DocuStudio." -ForegroundColor Gray

if (-not $NoBrowser) {
    $edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
    $chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
    if (Test-Path $edge) {
        Start-Process $edge "--app=$url"
    } elseif (Test-Path $chrome) {
        Start-Process $chrome "--app=$url"
    } else {
        Start-Process $url
    }
}

try {
    while ($listener.IsListening) {
        $ctx = $listener.GetContext()
        $rawPath = $ctx.Request.Url.AbsolutePath

        if ($rawPath -eq "/api/scanners") {
            Write-JsonResponse $ctx 200 (Get-WiaScanners)
            continue
        }

        if ($rawPath -eq "/api/scan" -and $ctx.Request.HttpMethod -eq "POST") {
            $reader = New-Object System.IO.StreamReader($ctx.Request.InputStream, $ctx.Request.ContentEncoding)
            $bodyText = $reader.ReadToEnd()
            $reqObj = $null
            try { if ($bodyText) { $reqObj = $bodyText | ConvertFrom-Json } } catch {}
            $devId = if ($reqObj -and $reqObj.deviceId) { [string]$reqObj.deviceId } else { "" }
            $dpi = if ($reqObj -and $reqObj.dpi) { [int]$reqObj.dpi } else { 200 }
            $cm = if ($reqObj -and $reqObj.colorMode) { [string]$reqObj.colorMode } else { "color" }
            $res = Invoke-WiaScan -deviceId $devId -dpi $dpi -colorMode $cm
            Write-JsonResponse $ctx 200 $res
            continue
        }

        if ($rawPath -eq "/api/ocr" -and $ctx.Request.HttpMethod -eq "POST") {
            $reader = New-Object System.IO.StreamReader($ctx.Request.InputStream, $ctx.Request.ContentEncoding)
            $bodyText = $reader.ReadToEnd()
            $reqObj = $null
            try { if ($bodyText) { $reqObj = $bodyText | ConvertFrom-Json } } catch {}
            $dataUrl = if ($reqObj -and $reqObj.dataUrl) { [string]$reqObj.dataUrl } else { "" }
            $res = Invoke-WinOcr -dataUrl $dataUrl
            Write-JsonResponse $ctx 200 $res
            continue
        }

        $reqPath = $rawPath.TrimStart("/")
        if ([string]::IsNullOrWhiteSpace($reqPath)) { $reqPath = "index.html" }
        $safePath = $reqPath.Replace("/", [System.IO.Path]::DirectorySeparatorChar)
        $fullPath = [System.IO.Path]::GetFullPath((Join-Path $Root $safePath))

        if (-not $fullPath.StartsWith($Root, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $fullPath -PathType Leaf)) {
            $ctx.Response.StatusCode = 404
            $ctx.Response.Close()
            continue
        }

        $bytes = [System.IO.File]::ReadAllBytes($fullPath)
        $ctx.Response.ContentType = Get-MimeType $fullPath
        $ctx.Response.ContentLength64 = $bytes.Length
        $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
        $ctx.Response.Close()
    }
} finally {
    $listener.Stop()
    $listener.Close()
}
