param(
    [string]$DocPath = ""
)

try {
    $word = [Runtime.InteropServices.Marshal]::GetActiveObject("Word.Application")
    $targetName = if (-not [string]::IsNullOrWhiteSpace($DocPath)) { [System.IO.Path]::GetFileName($DocPath) } else { "" }
    foreach ($d in $word.Documents) {
        if ([string]::IsNullOrWhiteSpace($targetName) -or $d.FullName -eq $DocPath -or $d.Name -eq $targetName) {
            $d.Save()
        }
    }
    $word.Quit()
} catch {}

Start-Sleep -Milliseconds 600
Get-Process WINWORD -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 500
Write-Host "Word salvato e chiuso."
