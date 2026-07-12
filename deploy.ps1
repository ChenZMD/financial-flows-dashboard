﻿<#
  GitHub 一键部署脚本（Windows / PowerShell 5.1+）
  用法：
    1) 把本脚本与 index.html / global-financial-flows.html / interactive-world-map.html 放在同一文件夹
    2) 以管理员或普通用户打开 PowerShell，执行：
       .\deploy.ps1 -Token "ghp_你的令牌" -RepoName "global-financial-flows-viz"
  脚本会自动：获取用户名 -> 新建公开仓库 -> git 提交并推送 -> 开启 GitHub Pages -> 输出可访问地址
#>
param(
  [Parameter(Mandatory=$true)]  [string]$Token,
  [string]$RepoName = "global-financial-flows-viz",
  [string]$RepoDesc = "全球金融资金流动全景分析 · 实时权威数据源可视化",
  [string]$Branch   = "main"
)

$ErrorActionPreference = "Stop"
$api = "https://api.github.com"
$headers = @{
  Authorization = "Bearer $Token"
  Accept        = "application/vnd.github+json"
  "User-Agent"  = "workbuddy-deploy"
}

Write-Host "`n[1/5] 验证令牌并获取用户名..." -ForegroundColor Cyan
try {
  $me = Invoke-RestMethod -Headers $headers -Uri "$api/user"
  $login = $me.login
  Write-Host "      已登录为: $login" -ForegroundColor Green
} catch {
  Write-Host "      令牌无效或无 network 访问：$_" -ForegroundColor Red
  exit 1
}

Write-Host "[2/5] 创建公开仓库 $RepoName ..." -ForegroundColor Cyan
$repoBody = @{
  name        = $RepoName
  description = $RepoDesc
  private     = $false
  auto_init   = $false
  has_pages   = $true
} | ConvertTo-Json
try {
  $repo = Invoke-RestMethod -Headers $headers -Method Post -Uri "$api/user/repos" -Body $repoBody -ContentType "application/json"
  Write-Host "      仓库已创建: $($repo.html_url)" -ForegroundColor Green
} catch {
  # 已存在则继续
  Write-Host "      创建失败（可能已存在）：$($_.Exception.Message)" -ForegroundColor Yellow
}

Write-Host "[3/5] 初始化并提交本地文件..." -ForegroundColor Cyan
if (-not (Test-Path .git)) { git init -q }
git config user.name  "WorkBuddy" 2>$null
git config user.email "noreply@workbuddy.ai" 2>$null
git add -A
$msg = "deploy: 全球金融资金流动可视化"
if (git status --porcelain) { git commit -q -m $msg } else { Write-Host "      无新改动，跳过提交" }
git branch -M $Branch

Write-Host "[4/5] 推送到 GitHub..." -ForegroundColor Cyan
$remote = "https://$Token@github.com/$login/$RepoName.git"
git remote remove origin 2>$null
git remote add origin $remote
try {
  git push -u origin $Branch 2>&1 | Out-Host

  Write-Host "      推送完成" -ForegroundColor Green
} catch {
  Write-Host "      推送失败：$_" -ForegroundColor Red
  exit 1
}

Write-Host "[5/5] 开启 GitHub Pages..." -ForegroundColor Cyan
$pagesBody = @{ source = @{ branch = $Branch; path = "/" } } | ConvertTo-Json -Depth 3
try {
  Invoke-RestMethod -Headers $headers -Method Post -Uri "$api/repos/$login/$RepoName/pages" -Body $pagesBody -ContentType "application/json" | Out-Null
  Write-Host "      Pages 已开启" -ForegroundColor Green
} catch {
  Write-Host "      自动开启 Pages 失败（可手动开启）：$($_.Exception.Message)" -ForegroundColor Yellow
  Write-Host "      请打开: https://github.com/$login/$RepoName/settings/pages" -ForegroundColor Yellow
}

Start-Sleep -Seconds 2
Write-Host "`n========================================" -ForegroundColor Green
Write-Host " 部署完成！站点地址：" -ForegroundColor Green
Write-Host "   https://$login.github.io/$RepoName/" -ForegroundColor White
Write-Host "   https://$login.github.io/$RepoName/global-financial-flows.html" -ForegroundColor White
Write-Host "   https://$login.github.io/$RepoName/interactive-world-map.html" -ForegroundColor White
Write-Host "========================================" -ForegroundColor Green
Write-Host "`n提示：GitHub Pages 首次构建约需 1 分钟，若 404 请稍后刷新。" -ForegroundColor DarkGray
