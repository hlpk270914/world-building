#requires -Version 7.2
[CmdletBinding()]param([Parameter(Mandatory)][string]$Source)
$ErrorActionPreference='Stop'
$base=(Resolve-Path -LiteralPath $Source).Path
$src=Join-Path $base 'basis_universal-323239a6a5ffa57d6570cfc403be99156e33a8b0'
$archive=Join-Path $base 'basisu.zip'
if ((Get-FileHash -LiteralPath $archive).Hash -ne 'B259EFAFC9264DC693B0F7168AAD71557CF448B41FBB992222C49DC4154890ED'){throw 'Changed Basis Universal source'}
$zip=[IO.Compression.ZipFile]::OpenRead($archive)
try{
 foreach($entry in $zip.Entries){
  if($entry.FullName -notmatch '^basis_universal-323239a6a5ffa57d6570cfc403be99156e33a8b0/(?:(?:zstd|encoder|transcoder)/[^\s]+\.(?:cpp|c|h|hpp|inl|inc)|zstd/LICENSE|example/example.cpp|[a-zA-Z0-9._-]*\.(?:h|cpp|c)|LICENSE|CMakeLists.txt)$'){continue}
  $file=[IO.Path]::GetFullPath((Join-Path $base $entry.FullName))
  if(-not $file.StartsWith($src+'\')){throw 'Invalid source path'}
  [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($file))
  if(Test-Path -LiteralPath $file){
    $inputStream=$entry.Open()
    try{$expected=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($inputStream))}finally{$inputStream.Dispose()}
    if((Get-FileHash -LiteralPath $file).Hash -cne $expected){throw 'Changed source'}
  }else{[IO.Compression.ZipFileExtensions]::ExtractToFile($entry,$file)}
 }
}finally{$zip.Dispose()}
$build=Join-Path $base 'uastc'
& cmake -S $src -B $build -G Ninja '-DCMAKE_C_COMPILER=gcc' '-DCMAKE_CXX_COMPILER=g++' '-DCMAKE_BUILD_TYPE=Release' '-DOPENCL=OFF' '-DBUILD_X64=ON' '-DSSE=ON' '-DSTATIC=ON' '-DZSTD=ON' '-DCMAKE_EXE_LINKER_FLAGS=-Wl,--no-insert-timestamp'
if($LASTEXITCODE){throw 'basisu configure failed'}
& cmake --build $build --target basisu --parallel 6
if($LASTEXITCODE){throw 'basisu build failed'}
$exe=Join-Path $src 'bin/basisu.exe'
& $exe -version
if($LASTEXITCODE){throw 'basisu check failed'}
