<#
  取消开机自启：删除计划任务并停止守护进程。
  不会动浏览器里的分析记录（那些在 IndexedDB 里）。
#>
$ErrorActionPreference = 'Continue'
$taskName = 'LiteratureLab'

Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process |
  Where-Object {
    $_.Name -eq 'node.exe' -and (
      $_.CommandLine -like '*literature-lab\supervise.mjs*' -or
      $_.CommandLine -like '*literature-lab\server.mjs*'
    )
  } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

Write-Host "[OK] 已取消开机自启并停止服务；分析记录未受影响。"
Write-Host "     需要时双击 start.cmd 可再次启动，或运行 install-autostart.cmd 恢复自启。"
