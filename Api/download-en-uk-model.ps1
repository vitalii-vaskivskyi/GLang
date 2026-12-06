param(
    [string]$Destination = (Join-Path $env:LOCALAPPDATA 'DualSubs\Translation\en-uk-int8')
)

$ErrorActionPreference = 'Stop'
$revision = 'dd7a1fd465181b8ab1041891bf3af481fc5b74f8'
$repository = 'Linguonnx/opus-mt-en-uk-onnx'
$files = @(
    @{ Name = 'encoder_model.onnx'; Sha256 = 'eaf60210e61f09d3a4cdb0650814a1bcd38807414e0780953e5feb94b8a0e775' },
    @{ Name = 'decoder_model.onnx'; Sha256 = '3174e7a961c847cb329c443986443bb4c4f8149e3a8d765d5a8ff11d45476051' },
    @{ Name = 'decoder_with_past_model.onnx'; Sha256 = '41f3419b90a7df30c30bc9c85615799f6ae8a834701801a8d7cc5903f9c07915' },
    @{ Name = 'source.spm'; Sha256 = '4dc9157e60a15b157c2f3d5f892379b03aed111c9fe8ac7cecba5f2aa56379ef' },
    @{ Name = 'target.spm'; Sha256 = '7abd810b2df512e6fe177f8732f6a0b3107614c84cc52aba20d805b4cb0d7b6b' },
    @{ Name = 'config.json'; Sha256 = '8825b6e5b85045f693f514c86d489b191fb1a8e02447cdc399cff18a13069b65' },
    @{ Name = 'vocab.json'; Sha256 = 'e8b45188b1db6a4e0f960813e1bd493948ab0bc4d57b069ea03e77a78b7567d4' }
)

New-Item -ItemType Directory -Force -Path $Destination | Out-Null
foreach ($file in $files) {
    $path = Join-Path $Destination $file.Name
    $uri = "https://huggingface.co/$repository/resolve/$revision/int8/$($file.Name)?download=true"
    if (Test-Path $path) {
        $existingSha256 = (Get-FileHash -Algorithm SHA256 $path).Hash.ToLowerInvariant()
        if ($existingSha256 -eq $file.Sha256) {
            continue
        }
    }

    & curl.exe -L --fail --retry 3 --silent --show-error -o $path $uri
    if ($LASTEXITCODE -ne 0) {
        throw "Download failed for $($file.Name)."
    }

    $actualSha256 = (Get-FileHash -Algorithm SHA256 $path).Hash.ToLowerInvariant()
    if ($actualSha256 -ne $file.Sha256) {
        throw "SHA-256 validation failed for $($file.Name)."
    }
}

Write-Output "English-to-Ukrainian ONNX model installed at $Destination"
