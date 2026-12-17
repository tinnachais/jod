# Runs as the scheduled task "jod-build" (Interactive logon) because `docker build` over SSH cannot reach
# the Windows credential store. Builds the image and (re)starts the stack, logging to C:\jod\deploy\build.log.
$ErrorActionPreference = 'Continue'
$log = 'C:\jod\deploy\build.log'
Set-Location C:\jod\deploy
"=== $(Get-Date -Format s) build start" | Out-File $log -Encoding utf8
docker compose --progress plain build *>> $log
$b = $LASTEXITCODE
if ($b -eq 0) { docker compose up -d *>> $log; $b = $LASTEXITCODE }
"=== $(Get-Date -Format s) build exit $b" | Out-File $log -Append -Encoding utf8
