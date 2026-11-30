param(
    [string]$DocPath = ""
)

if ([string]::IsNullOrWhiteSpace($DocPath) -or -not (Test-Path -LiteralPath $DocPath)) {
    Write-Host "Documento non specificato o inesistente: $DocPath"
    exit 0
}

# Pulizia eventuali flag resiliency di Word
Remove-ItemProperty -Path "HKCU:\Software\Microsoft\Office\16.0\Word\Resiliency" -Name "PotentialDataLossInfo2" -ErrorAction SilentlyContinue
Remove-Item "HKCU:\Software\Microsoft\Office\16.0\Word\Resiliency" -Recurse -Force -ErrorAction SilentlyContinue

Start-Process -FilePath $DocPath -WindowStyle Maximized
Write-Host "Word avviato su: $DocPath"
