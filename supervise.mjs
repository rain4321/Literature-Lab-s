// Literature Lab 守护进程
//
// 为什么需要它：
//   计划任务在交互式会话里启动 cmd.exe 一定会开一个控制台窗口；而「每分钟重启任务」
//   会把旧实例杀掉再起新的 —— 结果就是桌面上不断弹出黑窗口。
//   这里改成：计划任务只在登录时跑一次，由本脚本用 windowsHide（CREATE_NO_WINDOW）
//   拉起真正常驻的守护进程，它没有控制台，自然没有窗口；崩溃由它自己重启。
//
// 日志只由本脚本持有：cmd 的 `>>` 重定向会独占文件，Node 再打开会 EBUSY（踩过）。
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const DIR = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT || 8787)
const LOG_DIR = path.join(DIR, '.data')
const LOG = path.join(LOG_DIR, 'server.log')
const NODE = process.execPath
const IS_SUPERVISOR = process.env.LITLAB_SUPERVISOR === '1'

// 守护进程模式下 stdout 已经是日志文件（由启动器传下来的句柄），直接写 fd 1
let logFd = 1
if (!IS_SUPERVISOR) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true })
    logFd = fs.openSync(LOG, 'a')
  } catch {
    logFd = -1
  }
}

const stamp = () => {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const out = (msg) => {
  const line = `${msg}\n`
  if (logFd >= 0) {
    try {
      fs.writeSync(logFd, line)
      return
    } catch {
      /* 落到 stdout */
    }
  }
  process.stdout.write(line)
}

async function healthy() {
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 1500)
    const res = await fetch(`http://127.0.0.1:${PORT}/api/health`, { signal: ctrl.signal })
    clearTimeout(timer)
    if (!res.ok) return false
    const body = await res.json()
    return body?.ok === true
  } catch {
    return false
  }
}

function rotateLog() {
  try {
    if (fs.statSync(LOG).size > 4 * 1024 * 1024) fs.renameSync(LOG, `${LOG}.1`)
  } catch {
    /* 没有日志文件就算了 */
  }
}

if (!IS_SUPERVISOR) {
  // 启动器：只负责「确保有一个隐藏的守护进程在跑」，随后立刻退出。
  // 这里不再 sleep 等"另一个实例启动中"——那样会让登录时的控制台窗口多停留几秒；
  // 并发派发是安全的：server.mjs 用 SO_EXCLUSIVEADDRUSE 独占端口，多出来的实例
  // 拿到 EADDRINUSE 会 exit 3，对应的守护进程随之退出。
  if (await healthy()) {
    out(`[${stamp()}] 服务已在运行，跳过启动`)
    process.exit(0)
  }
  rotateLog()
  const child = spawn(NODE, [path.join(DIR, 'supervise.mjs')], {
    cwd: DIR,
    detached: true,
    windowsHide: true, // CREATE_NO_WINDOW：子进程没有控制台
    stdio: logFd >= 0 ? ['ignore', logFd, logFd] : 'ignore',
    env: { ...process.env, LITLAB_SUPERVISOR: '1' },
  })
  child.unref()
  out(`[${stamp()}] 已派发守护进程 pid=${child.pid}，启动器退出`)
  process.exit(0)
}

// 守护进程：循环维持 server.mjs 存活
let failures = 0
for (;;) {
  out(`[${stamp()}] supervisor: 启动服务`)
  const code = await new Promise((resolve) => {
    // windowsHide 必须给：守护进程本身没有控制台，子进程若不加这个标志，
    // Windows 会为它新分配一个控制台 —— 桌面上就又出现黑窗口了。
    const child = spawn(NODE, [path.join(DIR, 'server.mjs')], {
      cwd: DIR,
      stdio: 'inherit',
      windowsHide: true,
    })
    child.on('error', (err) => {
      out(`[${stamp()}] supervisor: 无法启动 server.mjs: ${err.message}`)
      resolve(-1)
    })
    child.on('exit', (c) => resolve(c ?? 0))
  })

  // 3 = 端口已被另一个健康实例占用，说明别处在服务，本守护进程收工
  if (code === 3) {
    out(`[${stamp()}] supervisor: 端口已被占用，退出`)
    process.exit(0)
  }
  if (await healthy()) {
    out(`[${stamp()}] supervisor: 服务仍健康（外部实例），退出`)
    process.exit(0)
  }

  failures += 1
  const wait = Math.min(30000, 2000 * failures)
  out(`[${stamp()}] supervisor: 服务退出（code ${code}），${wait / 1000}s 后重启（第 ${failures} 次）`)
  await sleep(wait)
}
