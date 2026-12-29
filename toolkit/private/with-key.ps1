#requires -Version 7.2
# Scope the agent to one trusted CLI operation. No global git/ssh changes.
[CmdletBinding()]param([ValidateSet('check','publish','continue','release-kit')][string]$Action='check',[string]$Run,[string]$Version)
$ErrorActionPreference='Stop'
$priv=Join-Path $env:LOCALAPPDATA 'WorldBuilding'
$binding=Get-Content -LiteralPath "$priv\binding.json" -Raw | ConvertFrom-Json
$ssh=Join-Path $env:ProgramFiles 'Git/usr/bin'
if(-not (Get-Acl -LiteralPath $priv).AreAccessRulesProtected -or @((Get-Acl -LiteralPath $priv).Access).Count -ne 1){throw 'Review private ACL'}
if((Get-FileHash -LiteralPath "$priv\askpass.ps1").Hash -ne (Get-FileHash -LiteralPath "$PSScriptRoot\askpass.ps1").Hash){throw 'Askpass helper changed'}
$lines=& "$ssh\ssh-agent.exe" -s
if($LASTEXITCODE){throw 'agent unavailable'}
foreach($line in $lines){
  if($line -match '^SSH_AUTH_SOCK=([^;]+);'){$env:SSH_AUTH_SOCK=$Matches[1]}
  if($line -match '^SSH_AGENT_PID=(\d+);'){$env:SSH_AGENT_PID=$Matches[1]}
}
if(-not ($lines -match '^SSH_AGENT_PID=\d+;') -or -not ($lines -match '^SSH_AUTH_SOCK=')){throw 'agent startup failed'}
try{
  $env:SSH_ASKPASS="$priv\askpass.cmd"
  $env:SSH_ASKPASS_REQUIRE='force'
  $env:DISPLAY='local:0'
  & "$ssh\ssh-add.exe" -q -t 1800 "$priv\deploy"
  if($LASTEXITCODE){throw 'Cannot unlock dedicated key'}
  Remove-Item Env:SSH_ASKPASS,Env:SSH_ASKPASS_REQUIRE
  $env:GIT_SSH_COMMAND='"'+$ssh.Replace('\','/')+'/ssh.exe" -F "'+$priv.Replace('\','/')+'/ssh_config"'
  $env:GIT_SSH_VARIANT='ssh'
  $env:GIT_TERMINAL_PROMPT='0'
  $env:GIT_CONFIG_NOSYSTEM='1'
  $env:GIT_CONFIG_GLOBAL='NUL'
  if($Action -eq 'check'){
    if($binding.repository -notmatch '^[A-Za-z0-9-]+/[A-Za-z0-9_.-]+$' -or $binding.push -cne "git@world-building-origin:$($binding.repository).git"){throw 'Invalid destination'}
    $reply=(& "$ssh\ssh.exe" -F "$priv\ssh_config" -T world-building-origin 2>&1 | Out-String)
    if(-not $reply.Contains("Hi $($binding.repository)!")){throw 'Not authenticated as this repository deploy key'}
    & git -c credential.helper= ls-remote $binding.push HEAD refs/heads/main refs/heads/assets
    if($LASTEXITCODE){throw 'SSH remote unavailable'}
    Write-Output 'Verified repository-specific SSH'
  }else{
    & node "$PSScriptRoot\..\world.mjs" $Action $Run --approved $Version
    if($LASTEXITCODE){exit $LASTEXITCODE}
  }
}finally{& "$ssh\ssh-agent.exe" -k | Out-Null}
