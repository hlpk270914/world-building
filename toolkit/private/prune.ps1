#requires -Version 7.2
# This helper accepts a single run ID. It never accepts a path to delete.
[CmdletBinding()]param(
 [Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{12}$')][string]$Id,
 [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{64}$')][string]$PlanHash,
 [switch]$Apply
)
$ErrorActionPreference='Stop'
$base=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$runs=Join-Path $base 'runs'
$reg=Join-Path $runs '.owners'
$ticket=Join-Path $reg "$Id.prune.json"
$ledger=Join-Path $reg "$Id.json"
$guard=$ledger+'.lock'
function Confirm-OrdinaryItem([string]$Path,[bool]$IsDir){
  $o=Get-Item -LiteralPath $Path -Force -ErrorAction Stop
  if($o.PSIsContainer -ne $IsDir -or ($o.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $o.LinkType -or $o.FullName -ine [IO.Path]::GetFullPath($Path)){throw 'Link, alias or type changed'}
  return $o
}
function Get-VerifiedHash([string]$Path){
  $stream=[IO.File]::Open($Path,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
  try{return [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($stream)).ToLowerInvariant()}finally{$stream.Dispose()}
}
foreach($parent in @($base,$runs,$reg)){[void](Confirm-OrdinaryItem $parent $true)}
foreach($f in @($ticket,$guard,$ledger)){[void](Confirm-OrdinaryItem $f $false)}
if((Get-VerifiedHash $ticket) -cne $PlanHash){throw 'Plan changed'}
$plan=Get-Content -LiteralPath $ticket -Raw | ConvertFrom-Json -AsHashtable -DateKind String
if($plan.rid -cne $Id -or $plan.slug -cnotmatch '^[a-z][a-z0-9-]{1,40}$' -or $plan.slug -match '^(con|nul|prn|aux|com\d|lpt\d)$'){throw 'Invalid run'}
if($plan.ledger -cne (Get-VerifiedHash $ledger)){throw 'Ledger changed'}
$lock=Get-Content -LiteralPath $guard -Raw|ConvertFrom-Json
if($lock.rid -cne $Id -or $lock.op -cne 'prune' -or -not (Get-Process -Id $lock.pid -ErrorAction Stop)){throw 'Unowned cleanup lock'}
$owner=Get-Content -LiteralPath $ledger -Raw | ConvertFrom-Json -AsHashtable -DateKind String
if($owner.rid -cne $Id -or $owner.slug -cne $plan.slug -or $owner.status -ne 'ok'){throw 'Blocked ownership'}
$folder=Join-Path $runs $plan.slug
$target=Join-Path $folder $Id
[void](Confirm-OrdinaryItem $folder $true)
$all=[Collections.Generic.List[string]]::new()
$dirs=[Collections.Generic.List[string]]::new()
function Test-Contents([string]$p){
 [void](Confirm-OrdinaryItem $p $true)
 foreach($item in Get-ChildItem -LiteralPath $p -Force){
  $f=$item.FullName
  $name=[IO.Path]::GetRelativePath($target,$f).Replace('\','/')
  if(-not $f.StartsWith($target+'\',[StringComparison]::OrdinalIgnoreCase) -or $name.Contains(':') -or $name -match '(^|/)\.{1,2}(/|$)' -or -not $owner.files.Contains($name)){throw 'Unknown item or path outside task'}
  $entry=$owner.files[$name]
  $actual=Confirm-OrdinaryItem $f ([bool]$entry.dir)
  if($actual.PSIsContainer){Test-Contents $f;$dirs.Add($f)}
  else{
   if($actual.Length -ne $entry.size -or (Get-VerifiedHash $f) -cne $entry.sha256){throw ('Content changed '+$name)}
   $all.Add($f)
  }
 }
}
if(Test-Path -LiteralPath $target){Test-Contents $target}
if(-not $plan.resuming -and $all.Count+$dirs.Count -ne $owner.files.Count){throw 'Incomplete run'}
if(-not $Apply){Write-Output "Preflight $($all.Count) files and $($dirs.Count) directories";return}
if(-not $plan.verified -or (Get-VerifiedHash $ticket) -cne $PlanHash -or (Get-VerifiedHash $ledger) -cne $plan.ledger){throw 'Invalid freeze'}
$bytes=[long]0
foreach($p in $all){
  $f=Confirm-OrdinaryItem $p $false
  $name=[IO.Path]::GetRelativePath($target,$p).Replace('\','/')
  $expected=$owner.files[$name]
  $here=$f.DirectoryName
  while($here.Length -ge $target.Length){[void](Confirm-OrdinaryItem $here $true);$here=[IO.Path]::GetDirectoryName($here)}
  if((Get-VerifiedHash $p) -cne $expected.sha256 -or $f.Length -ne $expected.size){throw ('Late change '+$name)}
  Remove-Item -LiteralPath $p -Force -ErrorAction Stop
  $bytes+=$expected.size
}
if(Test-Path -LiteralPath $target){$dirs.Add($target)}
foreach($p in $dirs){
 [void](Confirm-OrdinaryItem $p $true)
 if($p -ine $target -and -not $p.StartsWith($target+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Unexpected directory'}
 if(Get-ChildItem -LiteralPath $p -Force){throw 'Concurrent change during cleanup'}
 # Atomic empty-directory removal. Never descend into a late addition.
 [IO.Directory]::Delete($p,$false)
}
if((Test-Path -LiteralPath $target) -or (Get-VerifiedHash $ledger) -cne $plan.ledger -or (Get-VerifiedHash $ticket) -cne $PlanHash){throw 'Incomplete transaction'}
Remove-Item -LiteralPath $ledger -Force -ErrorAction Stop
Remove-Item -LiteralPath $ticket -Force -ErrorAction Stop
[ordered]@{files=$all.Count;directories=$dirs.Count;bytes=$bytes}|ConvertTo-Json -Compress
