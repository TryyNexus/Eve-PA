Add-Type -AssemblyName System.Drawing

$repoRoot = Split-Path -Parent $PSScriptRoot
$sourcePath = Join-Path $repoRoot 'src\mobile\icon.png'
$destPng = Join-Path $repoRoot 'src\renderer\assets\icon.png'
$destIco = Join-Path $repoRoot 'eve.ico'

# Ensure directory
$dir = Split-Path $destPng
if (-not (Test-Path $dir)) { 
    New-Item -ItemType Directory -Path $dir -Force | Out-Null 
}

# Load image
$img = [System.Drawing.Image]::FromFile($sourcePath)

# Save PNG
$img.Save($destPng, [System.Drawing.Imaging.ImageFormat]::Png)

# Resize to 256x256
$thumb = New-Object System.Drawing.Bitmap 256, 256
$graph = [System.Drawing.Graphics]::FromImage($thumb)
$graph.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$graph.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$graph.DrawImage($img, 0, 0, 256, 256)

# Extract icon and save
$hIcon = $thumb.GetHicon()
$icon = [System.Drawing.Icon]::FromHandle($hIcon)
$stream = [System.IO.File]::Create($destIco)
$icon.Save($stream)
$stream.Close()
$icon.Dispose()
$thumb.Dispose()
$graph.Dispose()
$img.Dispose()

Write-Host "Icon created successfully: $destIco"

# Create Desktop Shortcut
$desktopPath = [Environment]::GetFolderPath('Desktop')
$shortcutPath = Join-Path $desktopPath "EVE - Assistente AI.lnk"
$wsh = New-Object -ComObject WScript.Shell
$shortcut = $wsh.CreateShortcut($shortcutPath)
$shortcut.TargetPath = Join-Path $repoRoot 'Avvia-EVE.bat'
$shortcut.WorkingDirectory = $repoRoot
$shortcut.IconLocation = "$destIco, 0"
$shortcut.Description = "EVE - Assistente Personale AI per Desktop"
$shortcut.Save()

Write-Host "Desktop shortcut created: $shortcutPath"

# Also create shortcut in project directory
$localShortcutPath = "d:\Antigravity\EVE\EVE.lnk"
$localShortcut = $wsh.CreateShortcut($localShortcutPath)
$localShortcut.TargetPath = "d:\Antigravity\EVE\Avvia-EVE.bat"
$localShortcut.WorkingDirectory = "d:\Antigravity\EVE"
$localShortcut.IconLocation = "$destIco, 0"
$localShortcut.Description = "EVE - Assistente Personale AI"
$localShortcut.Save()

Write-Host "Local shortcut created: $localShortcutPath"
