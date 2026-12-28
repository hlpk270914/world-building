#requires -Version 7.5
# Install only missing, locked components. No global settings or lifecycle scripts.
[CmdletBinding()]param([switch]$VerifyOnly,[string]$OfflineSources)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
if(-not $IsWindows -or -not [Environment]::Is64BitOperatingSystem){throw 'Windows x64 required'}
$kit=$PSScriptRoot
$root=Split-Path -Parent $kit
$dest=Join-Path $kit '.runtime'
$locks=@{}
foreach($name in 'tools','materials','sources'){
 $locks[$name]=Get-Content -LiteralPath (Join-Path $kit "$name.lock.json") -Raw | ConvertFrom-Json -AsHashtable -DateKind String
}
$tools=$locks.tools
function Confirm-Path([string]$Where){
 $full=[IO.Path]::GetFullPath($Where)
 if(-not $full.StartsWith($root+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Outside project'}
 while($full.Length -ge $root.Length){
   if(Test-Path -LiteralPath $full){
     $p=Get-Item -LiteralPath $full -Force
     if(($p.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $p.LinkType){throw 'Alias refused'}
   }
   $full=[IO.Path]::GetDirectoryName($full)
 }
}
function Get-Digest([string]$Path){return (Get-FileHash -Algorithm SHA256 -LiteralPath $Path).Hash.ToLowerInvariant()}
function Confirm-Download([string]$File,$Item){
 Confirm-Path $File
 if((Get-Item -LiteralPath $File).Length -ne $Item.bytes -or (Get-Digest $File) -cne $Item.sha256){throw 'Locked source mismatch'}
}
function Get-LockedSource([string]$Name,$Record){
 if($Name -match '[:\\]' -or $Name.Split('/') -contains '..'){throw 'Bad relative name'}
 $path=Join-Path $cache $Name
 Confirm-Path $path
 if(-not (Test-Path -LiteralPath $path)){
   [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($path))
   $url=if($Record.download){$Record.download}else{$Record.url}
   if($url -notmatch '^https://(download\.blender\.org|dl\.polyhaven\.org|github\.com|codeload\.github\.com|files\.makehumancommunity\.org|repo\.msys2\.org)/'){throw 'Unapproved upstream'}
   if($OfflineSources){Copy-Item -LiteralPath (Join-Path $OfflineSources $Name) -Destination $path}
   else{Invoke-WebRequest -Uri $url -OutFile $path -ConnectionTimeoutSeconds 45 -MaximumRetryCount 3 -RetryIntervalSec 4}
 }
 Confirm-Download $path $Record
 return $path
}
function Install-Tree([string]$Source,[string]$Target){
 Confirm-Path $Source;Confirm-Path $Target
 $from=[IO.Path]::GetFullPath($Source)
 $to=[IO.Path]::GetFullPath($Target)
 if(-not $from.StartsWith($cache+'\') -or -not $to.StartsWith($kit+'\') -or (Test-Path -LiteralPath $to)){throw 'Invalid or occupied installation destination'}
 [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($to))
 [IO.Directory]::Move($from,$to)
}
function Expand-LockedFile([string]$Archive,[string]$Folder){
 if(Test-Path -LiteralPath $Folder){throw 'Expected empty directory'}
 Confirm-Path $Folder
 [IO.Compression.ZipFile]::ExtractToDirectory($Archive,$Folder)
}
function Confirm-Workspace(){
 Push-Location $kit
 try{
   & node --input-type=module -e "import {productionAudit} from './lib/audit.mjs';import {obj} from './lib/job.mjs';const x=productionAudit({style:'quay',cast:true,textures:[...new Set(obj('materials.lock.json').filter(t=>!t.entry).map(t=>t.name.split('-')[0]))]},{deep:true});console.log('Verified',x.tools.length,'executables,',x.npm.filter(t=>t.installed).length,'dependencies and',x.materials.length,'inputs')"
   if($LASTEXITCODE){throw 'Installation differs from reviewed manifest'}
 }finally{Pop-Location}
}
foreach($p in @($kit,$dest,(Join-Path $root 'runs'),(Join-Path $kit 'node_modules'))){Confirm-Path $p}
$ready=Test-Path -LiteralPath (Join-Path $kit 'node_modules')
foreach($name in @($tools.Keys)+@('materials','mpfb')){
 $target=Join-Path $dest $name
 Confirm-Path $target
 if(-not (Test-Path -LiteralPath $target)){$ready=$false}
}
if($VerifyOnly -or $ready){Confirm-Workspace;return}
if((& node -v) -notmatch '^v24\.' -or (& npm.cmd --version) -ne '11.12.1'){throw 'Use Node 24 and npm 11.12.1'}
$cache=Join-Path $root ('runs\setup\'+[guid]::NewGuid().ToString('N'))
Confirm-Path $cache
[void][IO.Directory]::CreateDirectory($cache)
[void][IO.Directory]::CreateDirectory($dest)
Write-Output "Staging $cache"
$env:TEMP=$cache;$env:TMP=$cache;$env:TMPDIR=$cache
foreach($name in 'blender','chromium','gitleaks'){
 $target=Join-Path $dest $name
 if(Test-Path -LiteralPath $target){continue}
 $item=$tools[$name]
 $file=Get-LockedSource "$name.zip" $item
 $out=Join-Path $cache $name
 Expand-LockedFile $file $out
 $exe=Join-Path $out $item.exe
 if($item.executable -cne (Get-Digest $exe)){throw 'Unexpected executable'}
 if($name -eq 'chromium'){
    $omit=Join-Path (Split-Path -Parent $exe) 'd3dcompiler_47.dll'
    if(Test-Path -LiteralPath $omit){
      Confirm-Path $omit
      if(-not [IO.Path]::GetFullPath($omit).StartsWith($out+'\')){throw 'Layout mismatch'}
      Move-Item -LiteralPath $omit -Destination (Join-Path $cache 'unused-d3dcompiler_47.dll')
    }
 }
 $proof=@{download=$item.url;sha256=$item.sha256;executable=$item.executable;retrieved=[datetime]::UtcNow.ToString('o')}
 $proof|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $out 'origin.json') -Encoding utf8NoBOM
 Install-Tree $out $target
}
if(-not (Test-Path -LiteralPath "$dest\mpfb")){
 $item=$locks.sources['mpfb.zip']
 $zip=Get-LockedSource 'mpfb.zip' $item
 Expand-LockedFile $zip "$cache\mpfb-src"
 $upstream=Join-Path $cache ('mpfb-src\mpfb2-'+$item.version)
 $out=Join-Path $cache 'mpfb'
 [void][IO.Directory]::CreateDirectory($out)
 foreach($n in @('LICENSE.md','LICENSE.CODE.md','LICENSE.ASSETS.md')){Copy-Item -LiteralPath (Join-Path $upstream $n) -Destination $out}
 Copy-Item -LiteralPath "$upstream\src\mpfb" -Destination "$out\mpfb" -Recurse
 Install-Tree $out "$dest\mpfb"
}
if(-not (Test-Path -LiteralPath "$dest\materials")){
 $out=Join-Path $cache 'materials'
 $collection=Get-LockedSource 'cc0.zip' $locks.sources['cc0.zip']
 $zip=[IO.Compression.ZipFile]::OpenRead($collection)
 try{
  foreach($item in $locks.materials){
    if($item.license -cne 'CC0-1.0'){throw 'Only reviewed CC0 inputs'}
    $file=Join-Path $out $item.name
    Confirm-Path $file
    if(-not [IO.Path]::GetFullPath($file).StartsWith($out+'\')){throw 'Invalid material path'}
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($file))
    if($item.entry){
       $entry=$zip.GetEntry($item.entry)
       if($null -eq $entry){throw ('No such asset '+$item.entry)}
       [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,$file)
    }else{
       $download=Get-LockedSource ('images/'+$item.name) $item
       Copy-Item -LiteralPath $download -Destination $file
    }
    Confirm-Download $file $item
  }
 }finally{$zip.Dispose()}
 Install-Tree $out "$dest\materials"
}
if(-not (Test-Path -LiteralPath "$dest\codecs")){
 foreach($name in @('x264.zip','ffmpeg.zip','zlib.zip','make.zst','pkgconf.zst')){
    $file=Get-LockedSource $name $locks.sources[$name]
    if($name.EndsWith('.zip')){[IO.Compression.ZipFile]::ExtractToDirectory($file,$cache)}
    else{
       $p=if($name -eq 'make.zst'){'usr/bin/make.exe'}else{'usr/bin'}
       & tar.exe -xf $file -C $cache $p
       if($LASTEXITCODE){throw 'Build tool extraction failed'}
    }
 }
 $script=Join-Path $kit 'build/cpu-codecs.sh'
 $bash=Join-Path $env:ProgramFiles 'Git/bin/bash.exe'
 Push-Location $cache
 try{
  foreach($part in @('x264','zlib','ffmpeg')){
    & $bash --noprofile --norc ($script.Replace('\','/')) $part
    if($LASTEXITCODE){throw ("CPU build failed "+$part)}
  }
 }finally{Pop-Location}
 $out=Join-Path $cache 'codecs'
 [void][IO.Directory]::CreateDirectory($out)
 foreach($file in @('ffmpeg.exe','ffprobe.exe')){Copy-Item -LiteralPath "$cache\FFmpeg-n9.1\$file" -Destination $out}
 Copy-Item -LiteralPath 'C:\mingw64\bin\libwinpthread-1.dll' -Destination $out
 $proof=@{script=Get-Digest $script;sources=Get-Digest "$kit\sources.lock.json";executable=Get-Digest "$out\ffmpeg.exe";ffprobe=Get-Digest "$out\ffprobe.exe";pthreads=Get-Digest "$out\libwinpthread-1.dll"}
 if($proof.pthreads -ne $tools.codecs.pthreads){throw 'Use the locked WinLibs runtime'}
 $proof|ConvertTo-Json|Set-Content -LiteralPath "$out\origin.json" -Encoding utf8NoBOM
 Install-Tree $out "$dest\codecs"
}
if(-not (Test-Path -LiteralPath "$dest\basisu")){
 $file=Get-LockedSource 'basisu.zip' $locks.sources['basisu.zip']
 $script=Join-Path $kit 'build/cpu-textures.ps1'
 & $script -Source $cache
 $upstream=Join-Path $cache ('basis_universal-'+$locks.sources['basisu.zip'].version)
 $out=Join-Path $cache 'basisu'
 [void][IO.Directory]::CreateDirectory($out)
 Copy-Item -LiteralPath "$upstream\bin\basisu.exe" -Destination $out
 $proof=@{script=Get-Digest $script;sha256=$tools.basisu.sha256;executable=Get-Digest "$out\basisu.exe";retrieved=[datetime]::UtcNow.ToString('o')}
 $proof|ConvertTo-Json|Set-Content -LiteralPath "$out\origin.json" -Encoding utf8NoBOM
 Install-Tree $out "$dest\basisu"
}
if(-not (Test-Path -LiteralPath "$kit\node_modules")){
 $node=Join-Path $cache 'packages'
 [void][IO.Directory]::CreateDirectory($node)
 foreach($n in @('package.json','package-lock.json')){Copy-Item -LiteralPath (Join-Path $kit $n) -Destination $node}
 $npmCache=Join-Path $cache 'npm'
 $options=@('ci','--ignore-scripts','--no-audit','--no-fund','--no-update-notifier','--registry=https://registry.npmjs.org','--cache',$npmCache)
 if($OfflineSources){
    Copy-Item -LiteralPath (Join-Path $OfflineSources 'npm') -Destination $npmCache -Recurse
    $options+='--offline'
 }
 Push-Location $node
 try{
    & npm.cmd @options
    if($LASTEXITCODE){throw 'npm failed'}
 }finally{Pop-Location}
 Install-Tree "$node\node_modules" "$kit\node_modules"
}
Confirm-Workspace
Write-Output 'Installed. Preserve the locked runtime. Remove only verified installation staging files after validation.'
