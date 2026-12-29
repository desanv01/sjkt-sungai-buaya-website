[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidateSet('install','uninstall','schedule-status','plan')][string] $Action,
  [Parameter(Mandatory)][string] $Node,
  [Parameter(Mandatory)][string] $Entry
)
$ErrorActionPreference = 'Stop'
$root = (Get-Location).Path
$identity = [System.Security.Principal.WindowsIdentity]::GetCurrent()
$sid = $identity.User.Value
$name = 'SJKTSB-V3-' + $sid
$runner = Join-Path $PSScriptRoot 'watchdog.wsf'
$exe = Join-Path $env:SystemRoot 'System32\wscript.exe'
$arguments = '//B //NoLogo "' + $runner + '" "' + $Node + '" "' + $Entry + '"'
foreach ($file in @($Node,$Entry,$runner,$exe)) {
  if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw 'Missing school command' }
  if ($file -ne $exe -and (!$file.StartsWith($root + '\',[StringComparison]::OrdinalIgnoreCase) -or
      $file.Contains('%') -or $file.Contains('"'))) { throw 'Unexpected school path' }
}
# COM exposes a duration-less five-minute trigger on both Windows PowerShell and pwsh.
$scheduler = New-Object -ComObject 'Schedule.Service'
$scheduler.Connect()
$folder = $scheduler.GetFolder('\')
$definition = $scheduler.NewTask(0)
$description = 'SJK(T) Sungai Buaya V3 private school watchdog'
$definition.RegistrationInfo.Description = $description
$definition.Principal.UserId = $sid
$definition.Principal.LogonType = 3
$definition.Principal.RunLevel = 0
$definition.Settings.Enabled = $true
$definition.Settings.Hidden = $true
$definition.Settings.StartWhenAvailable = $true
$definition.Settings.RunOnlyIfIdle = $false
$definition.Settings.DisallowStartIfOnBatteries = $false
$definition.Settings.StopIfGoingOnBatteries = $false
$definition.Settings.MultipleInstances = 2
$definition.Settings.ExecutionTimeLimit = 'PT0S'
$logon = $definition.Triggers.Create(9)
$logon.UserId = $sid
$logon.Enabled = $true
$cycle = $definition.Triggers.Create(1)
$cycle.StartBoundary = (Get-Date).AddMinutes(5).ToString('yyyy-MM-ddTHH:mm:ss')
$cycle.Repetition.Interval = 'PT5M'
$cycle.Enabled = $true
$run = $definition.Actions.Create(0)
$run.Path = $exe
$run.Arguments = $arguments
$run.WorkingDirectory = $root
function Get-SchoolTask {
  try { $folder.GetTask($name) }
  catch {
    if ($_.Exception.HResult -ne -2147024894 -and $_.Exception.InnerException.HResult -ne -2147024894) { throw }
  }
}
function Test-SchoolIdentity([string]$account) {
  if ($account -eq $sid) { return $true }
  if (!$account) { return $false }
  try {
    $user = New-Object System.Security.Principal.NTAccount($account)
    return $user.Translate([System.Security.Principal.SecurityIdentifier]).Value -eq $sid
  } catch { return $false }
}
function Test-SchoolDefinition($value) {
  if ($value.Actions.Count -ne 1 -or $value.Triggers.Count -ne 2) { return $false }
  $a = $value.Actions.Item(1)
  $logonTrigger = $value.Triggers.Item(1)
  $timeTrigger = $value.Triggers.Item(2)
  if ($logonTrigger.Type -eq 1) {
    $logonTrigger = $value.Triggers.Item(2)
    $timeTrigger = $value.Triggers.Item(1)
  }
  return ($value.RegistrationInfo.Description -eq $description -and
    $value.Actions.Count -eq 1 -and $a.Path -eq $exe -and $a.Arguments -eq $arguments -and
    $a.WorkingDirectory -eq $root -and $value.Principal.LogonType -eq 3 -and $value.Principal.RunLevel -eq 0 -and
    (Test-SchoolIdentity $value.Principal.UserId) -and
    $logonTrigger.Type -eq 9 -and $logonTrigger.Enabled -and (Test-SchoolIdentity $logonTrigger.UserId) -and
    $timeTrigger.Type -eq 1 -and $timeTrigger.Enabled -and !$timeTrigger.EndBoundary -and
    $timeTrigger.Repetition.Interval -eq 'PT5M' -and !$timeTrigger.Repetition.Duration -and
    !$value.Settings.RunOnlyIfIdle -and !$value.Settings.DisallowStartIfOnBatteries -and
    !$value.Settings.StopIfGoingOnBatteries -and $value.Settings.StartWhenAvailable -and
    $value.Settings.ExecutionTimeLimit -eq 'PT0S' -and $value.Settings.Hidden -and
    $value.Settings.MultipleInstances -eq 2)
}
if ($Action -eq 'plan') {
  if (!(Test-SchoolDefinition $definition)) { throw 'Unexpected task definition' }
  Write-Output '{"state":"planned","signIn":true,"intervalMinutes":5,"hidden":true,"limited":true}'
  exit 0
}
$task = Get-SchoolTask
if ($task -and !(Test-SchoolDefinition $task.Definition)) { throw 'Task identity mismatch' }
if ($Action -eq 'install' -and !$task) {
  # TASK_CREATE only. Never replace a same-name task or register for another account.
  $null = $folder.RegisterTaskDefinition($name,$definition,2,$sid,$null,3,$null)
  $task = Get-SchoolTask
  if (!$task -or !(Test-SchoolDefinition $task.Definition)) { throw 'Task verification failed' }
}
if ($Action -eq 'uninstall' -and $task) {
  $folder.DeleteTask($name,0)
  $task = Get-SchoolTask
  if ($task) { throw 'Task removal failed' }
}
if (!$task) { Write-Output '{"state":"absent"}'; exit 0 }
@{
  state = if ($task.Enabled) { 'enabled' } else { 'disabled' }
  signIn = $task.Enabled
  intervalMinutes = 5
  hidden = $task.Definition.Settings.Hidden
  limited = $true
  lastCode = $task.LastTaskResult
  running = $task.State -eq 4
  last = $task.LastRunTime.ToUniversalTime().ToString('o')
  next = $task.NextRunTime.ToUniversalTime().ToString('o')
} | ConvertTo-Json -Compress
