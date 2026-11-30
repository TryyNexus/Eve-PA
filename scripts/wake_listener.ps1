param(
    [string]$DeviceName = ""
)

Add-Type -AssemblyName System.Speech

$culture = [System.Globalization.CultureInfo]::GetCultureInfo("en-US")
$engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine($culture)

# Grammar choices tuned for Italian speaker pronouncing "Eve" (/i:v/ -> "iv") & "Sveglia Eve"
$choices = New-Object System.Speech.Recognition.Choices
$choices.Add(@(
    "Hey Eve",
    "Hay Eve",
    "Hi Eve",
    "A Eve",
    "Ok Eve",
    "Hello Eve",
    "Eve",
    "Yves",
    "Hey Yves",
    "Sveglia Eve",
    "Sveglia",
    "Svegliati Eve",
    "Svegliati",
    "Svegli Eve",
    "Sveia Eve",
    "Svelia Eve",
    "Svea Eve",
    "Stella Eve",
    "Swell Eve",
    "Wake up Eve",
    "Wake Eve"
))

$gb = New-Object System.Speech.Recognition.GrammarBuilder($choices)
$gb.Culture = $culture
$grammar = New-Object System.Speech.Recognition.Grammar($gb)
$engine.LoadGrammar($grammar)

Register-ObjectEvent -InputObject $engine -EventName "SpeechRecognized" -Action {
    $txt = $Event.SourceEventArgs.Result.Text
    $conf = $Event.SourceEventArgs.Result.Confidence
    [Console]::WriteLine("WAKE_DETECTED|$txt|$conf")
    [Console]::Out.Flush()
} | Out-Null

Register-ObjectEvent -InputObject $engine -EventName "SpeechRecognitionRejected" -Action {
    $r = $Event.SourceEventArgs.Result
    if ($r) {
        if ($r.Confidence -gt 0.30 -and -not [string]::IsNullOrEmpty($r.Text)) {
            [Console]::WriteLine("WAKE_DETECTED|$($r.Text)|$($r.Confidence)")
            [Console]::Out.Flush()
        } elseif ($r.Alternates) {
            foreach ($alt in $r.Alternates) {
                if ($alt.Confidence -gt 0.28) {
                    [Console]::WriteLine("WAKE_DETECTED|$($alt.Text)|$($alt.Confidence)")
                    [Console]::Out.Flush()
                    break
                }
            }
        }
    }
} | Out-Null

$engine.SetInputToDefaultAudioDevice()

if (-not [string]::IsNullOrEmpty($DeviceName) -and $DeviceName -ne "default") {
    try {
        $sapi = New-Object -ComObject SAPI.SpInprocRecognizer
        $inputs = $sapi.GetAudioInputs()
        $targetDevice = $null
        foreach ($i in $inputs) {
            $desc = $i.GetDescription()
            $cleanDesc = $desc -replace '\(.*\)', ''
            $cleanTarget = $DeviceName -replace '\(.*\)', ''
            if ($desc -like "*$DeviceName*" -or $DeviceName -like "*$desc*" -or $cleanDesc.Trim() -eq $cleanTarget.Trim()) {
                $targetDevice = $i
                break
            }
        }
        if ($targetDevice) {
            $flags = [System.Reflection.BindingFlags]"NonPublic, Instance"
            $sapiRecField = $engine.GetType().GetField("_sapiRecognizer", $flags)
            $sapiRec = $sapiRecField.GetValue($engine)
            $setInputMethod = $sapiRec.GetType().GetMethod("SetInput", $flags, $null, @([System.Object], [System.Boolean]), $null)
            $setInputMethod.Invoke($sapiRec, @($targetDevice, $true))
            [Console]::WriteLine("BOUND_DEVICE|$($targetDevice.GetDescription())")
        }
    } catch {
        [Console]::WriteLine("DEVICE_BIND_FALLBACK|$($_.Exception.Message)")
    }
}

$engine.RecognizeAsync([System.Speech.Recognition.RecognizeMode]::Multiple)

[Console]::WriteLine("LISTENING_READY")
[Console]::Out.Flush()

while ($true) {
    Start-Sleep -Seconds 1
}
