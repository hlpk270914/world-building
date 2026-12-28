#requires -Version 7.2
# Run once after an owner authorizes a new, public GitHub repository.
[CmdletBinding()]param([Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$')][string]$Repository)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$homeDir=Join-Path $env:LOCALAPPDATA 'WorldBuilding'
$gitTools=Join-Path $env:ProgramFiles 'Git/usr/bin'
if(Test-Path -LiteralPath $homeDir){throw 'Binding exists. Refusing to replace it.'}
$api=Invoke-RestMethod -Uri "https://api.github.com/repos/$Repository" -MaximumRedirection 0 -TimeoutSec 30
if($api.full_name -cne $Repository -or $api.visibility -ne 'public' -or $api.default_branch -ne 'main' -or $api.clone_url -cne "https://github.com/$Repository.git"){throw 'Unexpected GitHub repository'}
$endpoint='ssh.github.com'
$scan=& "$gitTools\ssh-keyscan.exe" -T 12 -t ed25519 -p 443 $endpoint 2>$null
$fp=$scan | & "$gitTools\ssh-keygen.exe" -lf -
if($LASTEXITCODE -or ($fp -split ' ')[1] -cne 'SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU'){throw 'Check host key against the current GitHub documentation'}
$dir=New-Item -ItemType Directory -Path $homeDir
$acl=Get-Acl -LiteralPath $homeDir
$acl.SetAccessRuleProtection($true,$false)
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
$acl.SetOwner($sid)
$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))
Set-Acl -LiteralPath $homeDir -AclObject $acl
if(@((Get-Acl -LiteralPath $homeDir).Access).Count -ne 1){throw 'Private ACL not exclusive'}
$scan | Set-Content -LiteralPath "$homeDir\known_hosts" -Encoding ascii
$phrase=[Convert]::ToBase64String([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
$secure=ConvertTo-SecureString -String $phrase -AsPlainText -Force
$secure | ConvertFrom-SecureString | Set-Content -LiteralPath "$homeDir\unlock.dpapi" -Encoding ascii
$phrase=$null
$secure.Dispose()
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'askpass.ps1') -Destination "$homeDir\askpass.ps1"
$ps=(Get-Process -Id $PID).Path
@('@echo off',('"'+$ps+'" -NoLogo -NoProfile -NonInteractive -File "%~dp0askpass.ps1"')) | Set-Content -LiteralPath "$homeDir\askpass.cmd" -Encoding ascii
$env:SSH_ASKPASS="$homeDir\askpass.cmd"
$env:SSH_ASKPASS_REQUIRE='force'
$env:DISPLAY='local:0'
& "$gitTools\ssh-keygen.exe" -q -t ed25519 -a 64 -f "$homeDir\deploy" -C 'world-building'
if($LASTEXITCODE -or !(Test-Path -LiteralPath "$homeDir\deploy.pub")){throw 'Key creation failed'}
$path=$homeDir.Replace('\','/')
@('Host world-building-origin','  HostName ssh.github.com','  User git','  Port 443','  BatchMode yes','  IdentitiesOnly yes','  StrictHostKeyChecking yes','  HostKeyAlgorithms ssh-ed25519','  UpdateHostKeys no','  ConnectTimeout 20','  ForwardAgent no','  PasswordAuthentication no','  GlobalKnownHostsFile /dev/null',('  UserKnownHostsFile "'+$path+'/known_hosts"'),('  IdentityFile "'+$path+'/deploy"')) | Set-Content -LiteralPath "$homeDir\ssh_config" -Encoding utf8NoBOM
[ordered]@{repository=$Repository;repositoryId=$api.id;read=$api.clone_url;push="git@world-building-origin:$Repository.git";branch='main';assets='assets';bound=[datetime]::UtcNow.ToString('o')} | ConvertTo-Json | Set-Content -LiteralPath "$homeDir\binding.json" -Encoding utf8NoBOM
Write-Output 'Public deploy key only:'
Get-Content -LiteralPath "$homeDir\deploy.pub"
