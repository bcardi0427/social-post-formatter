#Requires -Version 5.1
param(
    [string]$RemoteHost = "deploy@192.168.1.116",
    [string]$RemoteDir = "/var/www/skool-formatter",
    [switch]$SkipTests
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$SiteRoot = $PSScriptRoot
$StageDir = Join-Path ([System.IO.Path]::GetTempPath()) ("skool-formatter-stage-" + [Guid]::NewGuid().ToString("N"))

Push-Location $SiteRoot
try {
    if (-not $SkipTests) {
        Write-Host "Running test suite..."
        & npm test
        if ($LASTEXITCODE -ne 0) {
            throw "Tests failed with exit code $LASTEXITCODE."
        }
    }

    $assets = @(
        "index.html",
        "favicon.svg",
        "robots.txt",
        "sitemap.xml",
        "src/unicode-maps.js",
        "src/platforms.js",
        "src/thread-splitter.js",
        "src/docx-parser.js",
        "src/rtf-parser.js",
        "src/media.js",
        "src/converter.js",
        "src/mermaid-browser.js",
        "src/slide-renderer.js",
        "src/app.js",
        "src/styles.css",
        "vendor/mermaid.min.js"
    )

    New-Item -ItemType Directory -Force -Path $StageDir | Out-Null
    foreach ($relPath in $assets) {
        $srcPath = Join-Path $SiteRoot $relPath
        if (-not (Test-Path $srcPath)) {
            throw "Missing required asset: $relPath"
        }
        $destPath = Join-Path $StageDir $relPath
        $destParent = Split-Path -Parent $destPath
        if (-not (Test-Path $destParent)) {
            New-Item -ItemType Directory -Force -Path $destParent | Out-Null
        }
        Copy-Item -Path $srcPath -Destination $destPath -Force
    }

    Write-Host "Deploying static assets to $RemoteHost`:$RemoteDir..."
    $remoteCmd = "rm -rf /tmp/skool-deploy && mkdir -p /tmp/skool-deploy && tar -xf - -C /tmp/skool-deploy && mkdir -p '$RemoteDir' && find '$RemoteDir' -mindepth 1 -maxdepth 1 -exec rm -rf {} + && cp -a /tmp/skool-deploy/. '$RemoteDir/' && chmod -R a+rX '$RemoteDir' && rm -rf /tmp/skool-deploy"

    # Use cmd /c so binary tar stdout streams cleanly to ssh across both Windows PowerShell 5.1 and PowerShell 7+
    $pipeCmd = "tar -C `"$StageDir`" -cf - . | ssh -o BatchMode=yes $RemoteHost `"$remoteCmd`""
    cmd /c $pipeCmd
    if ($LASTEXITCODE -ne 0) {
        throw "Deployment transfer failed with exit code $LASTEXITCODE."
    }

    $hostOnly = ($RemoteHost -split "@")[-1]
    $baseUrl = "http://$hostOnly"
    Write-Host "Verifying HTTP 200 smoke checks on $baseUrl..."
    foreach ($ep in @("/", "/src/app.js", "/src/converter.js", "/src/platforms.js", "/src/thread-splitter.js", "/src/docx-parser.js", "/src/rtf-parser.js", "/src/slide-renderer.js", "/vendor/mermaid.min.js")) {
        $res = Invoke-WebRequest -Uri ($baseUrl + $ep) -UseBasicParsing -TimeoutSec 15
        if ($res.StatusCode -ne 200) {
            throw "Verification failed on $ep (HTTP $($res.StatusCode))."
        }
        Write-Host ("  GET  {0,-24} -> HTTP {1}" -f $ep, $res.StatusCode)
    }

    Write-Host "Deploy succeeded! Live at $baseUrl"
}
finally {
    if (Test-Path $StageDir) {
        Remove-Item -Recurse -Force $StageDir -ErrorAction SilentlyContinue
    }
    Pop-Location
}
