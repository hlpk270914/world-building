# Only called by the dedicated SSH_ASKPASS wrapper. Never run interactively.
$ErrorActionPreference='Stop'
if($env:SSH_ASKPASS_REQUIRE -ne 'force' -or $env:SSH_ASKPASS -ne "$PSScriptRoot\askpass.cmd" -or $PSScriptRoot -ne "$env:LOCALAPPDATA\WorldBuilding" -or -not [Console]::IsOutputRedirected){exit 2}
$secure=Get-Content -LiteralPath "$PSScriptRoot\unlock.dpapi" | ConvertTo-SecureString
try{[Console]::Out.WriteLine([Net.NetworkCredential]::new('',$secure).Password)}finally{$secure.Dispose()}
