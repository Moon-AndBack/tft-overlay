# build-fast.ps1 — 日常测试用的快速打包脚本（Cargo 自定义 fast profile），最终 exe 同样输出到 dist\release\tft-overlay.exe
#
# 与 build-release.ps1 的差异仅在 Cargo 构建一步：
#   - 使用 `cargo build --profile fast`（Cargo.toml 中 [profile.fast] inherits = "release"，关闭 LTO、codegen-units = 16，
#     保留 opt-level 3 / strip / 无 debug_assertions），构建明显更快，且不会弹出 debug 控制台窗口
#   - 产物源：src-tauri\target\fast\tft-overlay.exe
#   - 发版仍请使用 scripts\build-release.ps1（thin LTO + codegen-units = 1，体积更小、运行略快）
#
# 严格顺序（与 release 相同，不可随意调换）：
#   1. 结束正在运行的 tft-overlay.exe（避免覆盖/复制被占用）
#   2. 前端构建（app: npm run build）——Vite emptyOutDir 会清空并重建根 dist/（含 index.html + assets/）
#   3. 确认 dist/ 内没有旧 exe（移除 dist\release 等），避免 Tauri codegen 把旧 exe 嵌入新 exe
#   4. Cargo fast 构建（vcvars64 + cargo build --profile fast），产物 src-tauri\target\fast\tft-overlay.exe
#   5. 复制 exe 到 dist\release\tft-overlay.exe（保留 target\fast 原件）
#
# 用法（在仓库根或任意目录）：
#   pwsh -File scripts\build-fast.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\build-fast.ps1
#
# 可选参数（本机默认值）：
#   -VCVars          vcvars64.bat 路径
#   -VCToolsVersion  Visual Studio 工具集版本

[CmdletBinding()]
param(
    [string]$VCVars = 'C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\VC\Auxiliary\Build\vcvars64.bat',
    [string]$VCToolsVersion = '14.52.37025'
)

# 统一以 UTF-8 输出（重定向/管道捕获时中文不乱码；不支持的控制台忽略失败）
try {
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [Console]::OutputEncoding = $utf8NoBom
    $OutputEncoding = $utf8NoBom
}
catch { }

$ErrorActionPreference = 'Stop'
# PowerShell 7.4+ 下让原生命令的非零退出码不直接抛异常，统一由下方 $LASTEXITCODE 判断（PS 5.1 无此变量，赋值无害）
$PSNativeCommandUseErrorActionPreference = $false

$RepoRoot = Split-Path -Parent $PSScriptRoot
$AppDir = Join-Path $RepoRoot 'app'
$SrcTauriDir = Join-Path $RepoRoot 'src-tauri'
$DistDir = Join-Path $RepoRoot 'dist'
$ReleaseOutDir = Join-Path $DistDir 'release'
$SourceExe = Join-Path $SrcTauriDir 'target\fast\tft-overlay.exe'
$TargetExe = Join-Path $ReleaseOutDir 'tft-overlay.exe'
$ProcessName = 'tft-overlay'

function Write-Step {
    param([string]$Message)
    Write-Host ''
    Write-Host "==> $Message" -ForegroundColor Cyan
}

function Fail {
    param([string]$Message)
    Write-Host ''
    Write-Host "[失败] $Message" -ForegroundColor Red
    exit 1
}

try {
    Write-Host "仓库根目录：$RepoRoot"

    # ------------------------------------------------------------------
    # 1/5 结束正在运行的旧进程（已授权构建前自动结束；不存在则忽略）
    # ------------------------------------------------------------------
    Write-Step '1/5 结束正在运行的 tft-overlay.exe（若有）'
    $running = @(Get-Process -Name $ProcessName -ErrorAction SilentlyContinue)
    if ($running.Count -gt 0) {
        Write-Host "发现 $($running.Count) 个正在运行的 $ProcessName 进程（PID: $($running.Id -join ', ')），正在结束..."
    }
    else {
        Write-Host '未发现正在运行的 tft-overlay.exe'
    }
    # 始终执行 taskkill；进程不存在时 taskkill 返回非零，忽略即可
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    & taskkill.exe /IM "$ProcessName.exe" /F *> $null
    $ErrorActionPreference = $prevEap
    Start-Sleep -Milliseconds 300
    $remaining = @(Get-Process -Name $ProcessName -ErrorAction SilentlyContinue)
    if ($remaining.Count -gt 0) {
        foreach ($proc in $remaining) {
            try { Stop-Process -Id $proc.Id -Force -ErrorAction Stop } catch { }
        }
        Start-Sleep -Milliseconds 500
        $remaining = @(Get-Process -Name $ProcessName -ErrorAction SilentlyContinue)
        if ($remaining.Count -gt 0) {
            Fail "无法结束正在运行的 tft-overlay.exe（PID: $($remaining.Id -join ', ')），请手动关闭后重试。"
        }
    }
    Write-Host '旧进程已清理'

    # ------------------------------------------------------------------
    # 2/5 前端构建（Vite emptyOutDir 清空并重建根 dist/）
    # ------------------------------------------------------------------
    Write-Step '2/5 前端构建：app 目录下执行 npm run build（清空并重建根 dist/）'
    if (-not (Test-Path -LiteralPath (Join-Path $AppDir 'package.json'))) {
        Fail "找不到 $AppDir\package.json，请确认脚本位于仓库根目录下的 scripts\ 目录中。"
    }
    if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
        Fail '未找到 npm，请先安装 Node.js 并确保 npm 在 PATH 中。'
    }
    Push-Location -LiteralPath $AppDir
    try {
        & npm run build
        $npmExit = $LASTEXITCODE
    }
    finally {
        Pop-Location
    }
    if ($npmExit -ne 0) {
        Fail "前端构建失败（npm run build 退出码 $npmExit）。"
    }
    if (-not (Test-Path -LiteralPath (Join-Path $DistDir 'index.html'))) {
        Fail "前端构建后未找到 $DistDir\index.html，前端产物不完整，已终止（未执行 cargo 构建）。"
    }
    Write-Host '前端构建完成，根 dist/ 已更新'

    # ------------------------------------------------------------------
    # 3/5 确保 dist/ 内没有 exe，防止旧 exe 被 Tauri codegen 嵌入新 exe
    # ------------------------------------------------------------------
    Write-Step '3/5 清理 dist/ 内的旧 exe（避免被 Tauri 嵌入新 exe）'
    if (Test-Path -LiteralPath $ReleaseOutDir) {
        Remove-Item -LiteralPath $ReleaseOutDir -Recurse -Force
        Write-Host '已移除旧的 dist\release\'
    }
    $strayExes = @(Get-ChildItem -LiteralPath $DistDir -Filter '*.exe' -Recurse -File -ErrorAction SilentlyContinue)
    foreach ($stray in $strayExes) {
        Remove-Item -LiteralPath $stray.FullName -Force
        Write-Host "已移除 dist 内残留的 exe：$($stray.FullName)"
    }
    if ($strayExes.Count -eq 0 -and -not (Test-Path -LiteralPath $ReleaseOutDir)) {
        Write-Host 'dist/ 内无旧 exe，可直接进行 cargo 构建'
    }

    # ------------------------------------------------------------------
    # 4/5 Cargo fast 构建（vcvars64 + cargo build --profile fast）
    # ------------------------------------------------------------------
    Write-Step '4/5 Cargo fast 构建：vcvars64 + cargo build --profile fast（日常测试用，比 release 快）'
    if (-not (Test-Path -LiteralPath $VCVars)) {
        Fail "找不到 vcvars64.bat：$VCVars（可用 -VCVars 参数指定本机实际路径）。"
    }
    $cmdLine = 'set "VCToolsVersion=' + $VCToolsVersion + '" && call "' + $VCVars + '" >nul && cd /d "' + $SrcTauriDir + '" && cargo build --profile fast'
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    & cmd.exe /c $cmdLine
    $cargoExit = $LASTEXITCODE
    $sw.Stop()
    if ($cargoExit -ne 0) {
        Fail "Cargo fast 构建失败（cmd / cargo 退出码 $cargoExit）。"
    }
    if (-not (Test-Path -LiteralPath $SourceExe)) {
        Fail "Cargo 构建结束但未找到产物：$SourceExe"
    }
    Write-Host ("Cargo fast 构建完成，耗时 {0:N1} 秒" -f $sw.Elapsed.TotalSeconds)

    # ------------------------------------------------------------------
    # 5/5 复制 exe 到 dist\release\（保留 target\fast 原件）
    # ------------------------------------------------------------------
    Write-Step '5/5 复制 exe 到 dist\release\tft-overlay.exe'
    if (-not (Test-Path -LiteralPath $ReleaseOutDir)) {
        New-Item -ItemType Directory -Path $ReleaseOutDir -Force | Out-Null
    }
    Copy-Item -LiteralPath $SourceExe -Destination $TargetExe -Force
    if (-not (Test-Path -LiteralPath $TargetExe)) {
        Fail "复制后未找到目标产物：$TargetExe"
    }

    # ------------------------------------------------------------------
    # 结果摘要
    # ------------------------------------------------------------------
    $outInfo = Get-Item -LiteralPath $TargetExe
    $srcInfo = Get-Item -LiteralPath $SourceExe
    $hash = (Get-FileHash -LiteralPath $TargetExe -Algorithm SHA256).Hash

    Write-Host ''
    Write-Host 'FAST build 完成！（日常测试用快速打包；发版请改用 scripts\build-release.ps1）' -ForegroundColor Green
    Write-Host ("  Cargo 耗时：{0:N1} 秒" -f $sw.Elapsed.TotalSeconds)
    Write-Host ("  产物路径：{0}" -f $outInfo.FullName)
    Write-Host ("  产物大小：{0:N0} 字节（{1:N2} MiB）" -f $outInfo.Length, ($outInfo.Length / 1MB))
    Write-Host ("  构建时间：{0}" -f $outInfo.LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss'))
    Write-Host ("  SHA-256 ：{0}" -f $hash)
    Write-Host ("  原件保留：{0}（{1:N0} 字节）" -f $srcInfo.FullName, $srcInfo.Length)
    exit 0
}
catch {
    Write-Host ''
    Write-Host ("[失败] 构建脚本异常终止：{0}" -f $_.Exception.Message) -ForegroundColor Red
    exit 1
}
