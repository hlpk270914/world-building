#requires -Version 7.5
# Manual observation only. This command does not read or change billing, fetch data, or transfer objects.
[CmdletBinding()]param(
 [Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$')][string]$Repository,
 [Parameter(Mandatory)][datetimeoffset]$ObservedAt,
 [Parameter(Mandatory)][decimal]$StorageGB,
 [Parameter(Mandatory)][decimal]$StorageUsedGB,
 [Parameter(Mandatory)][decimal]$BandwidthGB,
 [Parameter(Mandatory)][decimal]$BandwidthUsedGB,
 [Parameter(Mandatory)][long]$ReviewedReleaseBytes,
 [Parameter(Mandatory)][ValidateSet('USD0-usage-blocked')][string]$ObservedHardStop,
 [switch]$InspectOnly
)
$ErrorActionPreference='Stop'
$folder=Get-Item -LiteralPath (Join-Path $env:LOCALAPPDATA 'WorldBuilding')
if(($folder.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $folder.LinkType){throw 'Linked credentials directory'}
$homeAcl=Get-Acl -LiteralPath $folder.FullName
if(-not $homeAcl.AreAccessRulesProtected -or @($homeAcl.Access).Count -ne 1){throw 'Review private ACL'}
foreach($item in @('binding.json','known_hosts','ssh_config','budget.json')){
    $target=Join-Path $folder.FullName $item
    if($item -eq 'budget.json' -and !(Test-Path -LiteralPath $target)){continue}
    $file=Get-Item -LiteralPath $target
    if(($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $file.LinkType -or $file.PSIsContainer){throw 'Linked private file'}
}
$binding=Get-Content -Raw -LiteralPath (Join-Path $folder.FullName 'binding.json') | ConvertFrom-Json -DateKind String
if($binding.repository -cne $Repository -or $binding.read -cne "https://github.com/$Repository.git" -or $binding.push -cne "git@world-building-origin:$Repository.git"){throw 'Wrong repository'}
$stamp=$ObservedAt.ToUniversalTime()
if($stamp -gt [datetimeoffset]::UtcNow -or $stamp.AddHours(24) -le [datetimeoffset]::UtcNow){throw 'Review the current owner usage and hard limit first'}
if($StorageGB -le $StorageUsedGB -or $BandwidthGB -le $BandwidthUsedGB -or $StorageUsedGB -lt 0 -or $BandwidthUsedGB -lt 0 -or $ReviewedReleaseBytes -le 0){throw 'No verified margin'}
$registry=Join-Path $folder.FullName 'budget.json'
$record=[ordered]@{
  repositoryId=$binding.repositoryId
  owner=$Repository.Split('/')[0]
  asOf=$stamp.ToString('o')
  expires=$stamp.AddHours(24).ToString('o')
  storageGB=$StorageGB
  storageUsedGB=$StorageUsedGB
  bandwidthGB=$BandwidthGB
  bandwidthUsedGB=$BandwidthUsedGB
  usageBlocked=($ObservedHardStop -ceq 'USD0-usage-blocked')
  hardLimitUSD=0
  sampleLimitBytes=$ReviewedReleaseBytes
  knownHostsSha256=(Get-FileHash -LiteralPath (Join-Path $folder.FullName 'known_hosts')).Hash.ToLowerInvariant()
  sshConfigSha256=(Get-FileHash -LiteralPath (Join-Path $folder.FullName 'ssh_config')).Hash.ToLowerInvariant()
}
if(!$record.usageBlocked){throw 'Expected exact blocked status'}
if(Test-Path -LiteralPath $registry){
    $old=Get-Content -Raw -LiteralPath $registry|ConvertFrom-Json -DateKind String
    if($old.owner -cne $record.owner -or $old.repositoryId -ne $record.repositoryId -or $old.knownHostsSha256 -ne $record.knownHostsSha256 -or $old.sshConfigSha256 -ne $record.sshConfigSha256){throw 'Binding changed. Stop and recheck the key and host fingerprint.'}
    if(!$InspectOnly -and ([datetimeoffset]$old.asOf) -gt $stamp){throw 'Stale measurement'}
}
if(!$InspectOnly){
    $new=$registry+'.'+[guid]::NewGuid().ToString('N')
    [IO.File]::WriteAllText($new,($record | ConvertTo-Json),[Text.UTF8Encoding]::new($false))
    [IO.File]::Move($new,$registry,$true)
}
[ordered]@{recorded=!$InspectOnly;limitUSD=0;expires=$record.expires;automaticTransfer=$false}|ConvertTo-Json
