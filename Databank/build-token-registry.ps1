$ErrorActionPreference = "Stop"

function Get-RegistryGroup {
  param([string]$Category)

  if ($Category -match "memecoin") { return "memecoins" }
  if ($Category -match "stablecoin") { return "stablecoins" }
  if ($Category -match "commodity|commodities|precious.?metal") { return "commodities" }
  if ($Category -match "stock|equity|equities|security|securities") { return "stocks" }
  return "tokens"
}

function Build-OfflineBundle {
  param(
    [string]$CsvName,
    [string]$JsName,
    [string]$GlobalName,
    [string]$Label,
    [string]$RegistryType
  )

  $source = Join-Path $PSScriptRoot $CsvName
  $target = Join-Path $PSScriptRoot $JsName
  $rows = @(Import-Csv -LiteralPath $source)
  $header = (Get-Content -LiteralPath $source -TotalCount 1).TrimStart([char]0xFEFF)
  $columns = @($header.Split(',') | ForEach-Object { $_.Trim('"') })
  foreach ($required in @("mint_address", "decimals")) {
    if ($columns -notcontains $required) {
      throw "The $Label CSV is missing the required '$required' column."
    }
  }
  if ($columns -contains "category") {
    foreach ($row in $rows) {
      if ((Get-RegistryGroup ([string]$row.category)) -ne $RegistryType) {
        throw "The $Label CSV contains an entry categorized for a different registry: $($row.name) ($($row.category))."
      }
    }
  }

  $json = if ($rows.Count -eq 0) { "[]" } else { ConvertTo-Json -InputObject @($rows) -Depth 4 -Compress }
  $script = "window.$GlobalName = $json;"
  [System.IO.File]::WriteAllText($target, $script, (New-Object System.Text.UTF8Encoding($false)))
  Write-Output "Bundled $($rows.Count) $Label records to $target"
}

Build-OfflineBundle "solana_token_registry.csv" "solana_token_registry.js" "THEMIS_TOKEN_REGISTRY" "token registry" "tokens"
Build-OfflineBundle "solana_memecoin_registry.csv" "solana_memecoin_registry.js" "THEMIS_MEMECOIN_REGISTRY" "memecoin registry" "memecoins"
Build-OfflineBundle "solana_stablecoin_registry.csv" "solana_stablecoin_registry.js" "THEMIS_STABLECOIN_REGISTRY" "stablecoin registry" "stablecoins"
Build-OfflineBundle "solana_commodity_registry.csv" "solana_commodity_registry.js" "THEMIS_COMMODITY_REGISTRY" "commodity registry" "commodities"
Build-OfflineBundle "solana_stock_registry.csv" "solana_stock_registry.js" "THEMIS_STOCK_REGISTRY" "stock registry" "stocks"
