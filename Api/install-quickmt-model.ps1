param(
    [string]$ModelDirectory = (Join-Path $env:LOCALAPPDATA 'DualSubs\Translation\quickmt-en-uk'),
    [string]$RuntimeDirectory = (Join-Path $env:LOCALAPPDATA 'DualSubs\quickmt-runtime')
)

$ErrorActionPreference = 'Stop'

$pythonCommand = Get-Command py -ErrorAction SilentlyContinue
if ($pythonCommand) {
    & py -3 -m venv $RuntimeDirectory
} else {
    $pythonCommand = Get-Command python -ErrorAction SilentlyContinue
    if (-not $pythonCommand) {
        throw 'Python 3 is required for QuickMT. Install Python 3 and ensure the py launcher or python.exe is on PATH.'
    }
    & python -m venv $RuntimeDirectory
}
if ($LASTEXITCODE -ne 0) { throw 'Failed to create the QuickMT Python environment.' }

$python = Join-Path $RuntimeDirectory 'Scripts\python.exe'
& $python -m pip install --upgrade pip
if ($LASTEXITCODE -ne 0) { throw 'Failed to update pip.' }
& $python -m pip install ctranslate2 sentencepiece huggingface_hub
if ($LASTEXITCODE -ne 0) { throw 'Failed to install CTranslate2, SentencePiece, and Hugging Face Hub.' }

$env:QUICKMT_MODEL_DIR = $ModelDirectory
@'
import os
from huggingface_hub import snapshot_download

snapshot_download(
    repo_id="quickmt/quickmt-en-uk",
    local_dir=os.environ["QUICKMT_MODEL_DIR"],
    ignore_patterns=["eole-model/*", "eole_model/*", "*.safetensors"],
)
snapshot_download(
    repo_id="quickmt/quickmt-pl-en",
    local_dir=os.path.join(os.environ["QUICKMT_MODEL_DIR"], "pl-en"),
    ignore_patterns=["eole-model/*", "eole_model/*", "*.safetensors"],
)
'@ | & $python -
if ($LASTEXITCODE -ne 0) { throw 'Failed to download the QuickMT translation models.' }

Write-Output "QuickMT installed. Python: $python"
Write-Output "Model: $ModelDirectory"
