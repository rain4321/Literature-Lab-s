<#
  注册 Literature Lab 的开机自启任务。

  设计要点（踩过的坑，改之前先读）：
  - 任务只挂 LogonTrigger，绝不加 Repetition / RestartOnFailure：
    任务计划的重启会杀掉旧实例再起新的，每分钟开一个控制台窗口。
  - 任务是「启动器」，run-server.cmd 只负责派发隐藏的守护进程后退出，
    所以任务状态会很快回到 Ready，这是正常的。
  - InteractiveToken 意味着守护进程仍跑在当前用户会话里，但没有控制台窗口。
#>
$ErrorActionPreference = 'Stop'
$proj = Split-Path -Parent $MyInvocation.MyCommand.Path
$taskName = 'LiteratureLab'

$action = New-ScheduledTaskAction -Execute 'cmd.exe' `
  -Argument ('/d /c ""{0}\run-server.cmd""' -f $proj) -WorkingDirectory $proj
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -StartWhenAvailable
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" `
  -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger `
  -Settings $settings -Principal $principal -Force `
  -Description 'Literature Lab local web server (http://127.0.0.1:8787)' | Out-Null

Write-Host "[OK] 已注册计划任务 $taskName（登录时自动启动）"
Start-ScheduledTask -TaskName $taskName
Start-Sleep -Seconds 3
try {
  $h = Invoke-RestMethod -Uri 'http://127.0.0.1:8787/api/health' -TimeoutSec 5
  Write-Host "[OK] 服务已就绪: http://127.0.0.1:8787"
} catch {
  Write-Host "[WARN] 服务暂未响应，查看 .data\server.log"
}
