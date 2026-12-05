param([string]$Bridge = '', [string]$Data = '', [string]$Workspace = '', [switch]$Install)
$ErrorActionPreference = 'Stop'
$dshName = 'DeepSeek Harness.exe'
if ($Install -and !$Bridge) {
  $Bridge = Join-Path $PSScriptRoot 'dsh-bridge.mjs'
  $appFolder = Join-Path $env:APPDATA (-join [char[]]@(0x6816,0x4f34))
  $Data = Join-Path $appFolder 'data'
  $Workspace = Join-Path $appFolder 'workspace'
}
function Find-Desktop {
  $handler = Get-Item 'Registry::HKEY_CURRENT_USER\Software\Classes\dsh\shell\open\command' -ErrorAction SilentlyContinue
  $command = if ($handler) { $handler.GetValue('') } else { '' }
  $candidates = @()
  if ($command -match '^"([^"]+)"') { $candidates += $Matches[1] }
  $candidates += (Join-Path $env:LOCALAPPDATA "Programs\DeepSeek Harness\$dshName")
  foreach ($candidate in $candidates) {
    if ((Split-Path -Leaf $candidate) -eq $dshName -and (Test-Path -LiteralPath $candidate -PathType Leaf)) { return $candidate }
  }
}
$exe = Find-Desktop
if (!$exe -and $Install) {
  $url = 'https://download.deepseek.com/dsh-desk/bin/win-x64/stable/deepseek-harness-0.2.2-rc.5-win-x64.exe'
  $digest = 'fuoQRNZstCSpgmXpmrUrEtx4+dQ0VJg0zkBtMBFqP8E772upeG6Wx3aR+3D2mD57QGCqa+S7u8h5l1x1l6SxIg=='
  $download = Join-Path ([IO.Path]::GetTempPath()) ('qiban-dsh-' + [guid]::NewGuid() + '.exe')
  try {
    Invoke-WebRequest -Uri $url -OutFile $download -UseBasicParsing
    $hex = (Get-FileHash -Algorithm SHA512 -LiteralPath $download).Hash
    $hashBytes = for ($i = 0; $i -lt $hex.Length; $i += 2) { [Convert]::ToByte($hex.Substring($i,2),16) }
    $actual = [Convert]::ToBase64String([byte[]]$hashBytes)
    if ($actual -cne $digest) { throw 'DeepSeek Harness installer checksum mismatch' }
    $installer = Start-Process -FilePath $download -ArgumentList '/S' -Wait -PassThru -WindowStyle Hidden
    if ($installer.ExitCode -ne 0) { throw "DeepSeek Harness installer exited with $($installer.ExitCode)" }
    $exe = Find-Desktop
  } finally { if (Test-Path -LiteralPath $download) { Remove-Item -LiteralPath $download } }
}
if (!$exe) { throw 'DeepSeek Harness Desktop is not installed' }
$bin = Join-Path (Split-Path $exe) 'resources\runtime\cli\bin'
$cli = Join-Path $bin 'dsh.cmd'
if (!(Test-Path -LiteralPath $cli -PathType Leaf)) { throw 'Update DeepSeek Harness Desktop for its bundled dsh command' }
if ($Install) {
  $userPath = [Environment]::GetEnvironmentVariable('Path','User')
  $entries = @($userPath -split ';' | Where-Object { $_ })
  $remaining = @($entries | Where-Object { $_.Trim().TrimEnd('\') -ine $bin.TrimEnd('\') })
  $newPath = (@($bin) + $remaining) -join ';'
  if ($newPath -cne $userPath) { [Environment]::SetEnvironmentVariable('Path',$newPath,'User') }
}
if ($Bridge) {
  $dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.dsh' }
  if ($dshHome -match '^~[/\\]') { $dshHome = Join-Path $env:USERPROFILE $dshHome.Substring(2) }
  $profile = Join-Path $dshHome 'profiles\desktop'
  $patch = Join-Path $profile 'cordis.patch.yml'
  $plugin = Join-Path $profile 'qiban-voice-bridge.mjs'
  $queue = Join-Path $Data 'dsh-desktop-queue'
  New-Item -ItemType Directory -Force $profile,$queue,$Workspace | Out-Null
  $marker = '# QIBAN-DESKTOP-BRIDGE'
  $patchBody = if (Test-Path -LiteralPath $patch) { [IO.File]::ReadAllText($patch) } else { '' }
  $line = [Uri]::new($plugin).AbsoluteUri
  $block = @"
$marker BEGIN
- insert:
    - id: qiban-voice-bridge
      name: "$line"
      config:
        queue: $(ConvertTo-Json -InputObject ($queue -replace '\\','/') -Compress)
        workspace: $(ConvertTo-Json -InputObject ($Workspace -replace '\\','/') -Compress)
$marker END
"@
  $clean = [regex]::Replace($patchBody, '(?ms)^# QIBAN-DESKTOP-BRIDGE BEGIN\r?\n.*?^# QIBAN-DESKTOP-BRIDGE END\r?\n?', '').TrimEnd()
  if ($clean.Trim() -eq '[]') { $clean = '' }
  $updated = ($clean + "`n" + $block + "`n").TrimStart()
  $bytes = [Text.UTF8Encoding]::new($false)
  if ($patchBody.Trim() -cne $updated.Trim()) {
    if (Test-Path -LiteralPath $patch) { Copy-Item -LiteralPath $patch -Destination ($patch + '.qiban-' + [guid]::NewGuid() + '.bak') }
    [IO.File]::WriteAllText($patch,$updated,$bytes)
  }
  if (!(Test-Path -LiteralPath $plugin) -or (Get-FileHash -LiteralPath $plugin).Hash -ne (Get-FileHash -LiteralPath $Bridge).Hash) {
    Copy-Item -LiteralPath $Bridge -Destination $plugin -Force
  }
}
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Write-Output $exe
