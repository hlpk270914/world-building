$ErrorActionPreference='Stop'
$p=Join-Path $env:ProgramFiles 'Git'
$node=(Get-Command node.exe).Path
$userland=[ordered]@{
 'node'= $node
 'npm'=(Join-Path (Split-Path -Parent $node) 'node_modules/npm/bin/npm-cli.js')
 'git'=(Join-Path $p 'cmd/git.exe')
 'lfs'=(Join-Path $p 'mingw64/bin/git-lfs.exe')
 'pwsh'=(Get-Command pwsh.exe).Path
 'gcc'=(Get-Command gcc.exe).Path
 'g++'=(Get-Command g++.exe).Path
 'objdump'=(Get-Command objdump.exe).Path
 'nasm'=(Get-Command nasm.exe).Path
 'bash'=(Join-Path $p 'usr/bin/bash.exe')
 'ssh'=(Join-Path $p 'usr/bin/ssh.exe')
 'ssh-add'=(Join-Path $p 'usr/bin/ssh-add.exe')
 'ssh-agent'=(Join-Path $p 'usr/bin/ssh-agent.exe')
 'ssh-keygen'=(Join-Path $p 'usr/bin/ssh-keygen.exe')
 'ssh-keyscan'=(Join-Path $p 'usr/bin/ssh-keyscan.exe')
 'cmake'=(Get-Command cmake.exe).Path
 'ninja'=(Get-Command ninja.exe).Path
 'tar'=(Get-Command tar.exe).Path
 'winpthread'='C:\mingw64\bin\libwinpthread-1.dll'
}
$result=[ordered]@{}
foreach($n in $userland.Keys){$file=$userland[$n];$result[$n]=@{sha256=(Get-FileHash -LiteralPath $file).Hash.ToLowerInvariant();bytes=(Get-Item -LiteralPath $file).Length}}
$result|ConvertTo-Json -Depth 4
