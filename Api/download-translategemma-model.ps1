param(
    [string]$Destination = (Join-Path $env:LOCALAPPDATA 'DualSubs\Translation\translategemma-4b-int4-cpu')
)

$ErrorActionPreference = 'Stop'
$revision = 'cd8ba94a262ae3d7f9f3fdad63ef3dc1d9b04701'
$repository = 'Menterium/translategemma-4b-it-onnx-int4-cpu'
$files = @(
    @{ Name = 'model.onnx'; Sha256 = '58595a56c5c25f6b8808fbe94c1c1b0652ac1eb433cf4cdbcfbd0185658ed677' },
    @{ Name = 'model.onnx.data'; Sha256 = 'e328c3b176039dc090b2bafec1ae4f096393d55c63183786e106cfdacbe109ba' },
    @{ Name = 'tokenizer.json'; Sha256 = '4667f2089529e8e7657cfb6d1c19910ae71ff5f28aa7ab2ff2763330affad795' },
    @{ Name = 'tokenizer_config.json'; Sha256 = 'f26fee47e7e7c2fb729431e77cc23b3c7e0c8455c2479dea72bbfa1a2f806af5' },
    @{ Name = 'special_tokens_map.json'; Sha256 = '88d16a8f41b25d29d30b7865c65404fa9527bbc9c5a652f68a1c25c4b0ae0fd1' },
    @{ Name = 'genai_config.json'; Sha256 = '4dcbba258d34205b02a4328c9b4e7cf1789009c7aab6375c6ce462f4581248bd' },
    @{ Name = 'NOTICE'; Sha256 = '66f856d7da72797f528fca46b7c80634ab481f917bfe020960e123d84b19f75f' },
    @{ Name = 'GEMMA_TERMS_OF_USE.txt'; Sha256 = 'fec9c1d325e002a1baa5fb6c181ab32b06f956e21c7e260a8a46706c1ad4ca7d' }
)

New-Item -ItemType Directory -Force -Path $Destination | Out-Null
foreach ($file in $files) {
    $path = Join-Path $Destination $file.Name
    if (Test-Path -LiteralPath $path) {
        $existingSha256 = (Get-FileHash -Algorithm SHA256 $path).Hash.ToLowerInvariant()
        if ($existingSha256 -eq $file.Sha256) {
            continue
        }
    }

    $uri = "https://huggingface.co/$repository/resolve/$revision/$($file.Name)?download=true"
    & curl.exe -L --fail --retry 3 --silent --show-error -o $path $uri
    if ($LASTEXITCODE -ne 0) {
        throw "Download failed for $($file.Name)."
    }

    $actualSha256 = (Get-FileHash -Algorithm SHA256 $path).Hash.ToLowerInvariant()
    if ($actualSha256 -ne $file.Sha256) {
        Remove-Item -LiteralPath $path -Force
        throw "SHA-256 validation failed for $($file.Name)."
    }
}

Write-Output "TranslateGemma 4B CPU model installed at $Destination"
