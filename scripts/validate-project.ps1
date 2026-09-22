$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
Get-ChildItem -LiteralPath $root -Recurse -File -Filter '*.json' |
    Where-Object { $_.FullName -notlike '*\.history\*' -and $_.FullName -notlike '*\.git\*' -and $_.FullName -notlike '*\node_modules\*' } |
    ForEach-Object { $null = Get-Content -LiteralPath $_.FullName -Encoding utf8 -Raw | ConvertFrom-Json }

$bp = Get-Content -LiteralPath (Join-Path $root 'make\DEV\DEV_Luxservice_AI_Agent.blueprint.json') -Encoding utf8 -Raw | ConvertFrom-Json
$agent = $bp.flow | Where-Object { $_.module -eq 'ai-local-agent:RunLocalAIAgent' }
if (-not $agent) { throw 'Blueprint must contain ai-local-agent:RunLocalAIAgent.' }
Write-Host 'OK: JSON files parse, agent module present.'
