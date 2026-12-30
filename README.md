# 汀岸 · World Building

Windows x64 本地 3D 制作工具与可重放配方。使用 Blender、Three.js、Chromium 和 FFmpeg 生成可双击的互动网页、H.264 导览与封面。

**请从 [开始阅读.html](开始阅读.html) 进入离线手册。** 如果使用 GitHub，请先在 main 分支的 `releases` 目录取得对应版本的工作流压缩包，完整解压。该目录只存在于发布仓库。锁定源代码与安装配方一起提供，运行环境需按 [安装和核验](toolkit/README.md) 准备。

## 从空白开始

```powershell
Set-Location -LiteralPath .\toolkit
.\bootstrap.ps1 -VerifyOnly
$run = node world.mjs new reed-bank --style blank --seed 308
node world.mjs build $run
node world.mjs preview $run --seconds 120
```

输入用 `inputs`、每次制作写入 `runs`，成品在 `finished`。这三个目录与本机工具、个人配置、运行日志一起排除在工作流压缩包之外。发布快照只包括经过核准的工程。素材分支独立，不要合并进源码分支。

## 在工作站打开成品

正式成品默认优先请求高性能显卡。已配置的工作站优先从独显入口启动。可运行 `node toolkit/play.mjs yuting v1.0.5` 请求使用独显，将示例换成实际已交付的作品短名和版本。新版网页按 P 查看设备与帧率，临水网页默认先按设备选择档位。按 G 切换中档与最高档，在“说明”里选择轻量档。进出轻量档会重新加载网页。

正式项目的全部操作 UI 提供简体中文与英文两版。随成品离线切换，检查按键、读条、提示、报错和恢复。直接双击独立 HTML 时仍会请求高性能显卡，浏览器可能选择其他设备。按 [正式成品检查表](toolkit/manual/quality.html#product-ui) 核对实际选卡与双语操作。

## 同步检查流畅度与画质

在 `toolkit` 内先执行 `node world.mjs pace $run --quick` 查看原生截图和最慢一秒，完成后运行 `node world.mjs pace $run`，按[流畅度与画质](toolkit/manual/realtime.html)复跑、对比并检查人物、材质、光影与交互。低档检查 4060 上的 60 帧，中档用于日常试玩，最高档用于参赛近景。核显单列兼容表现。

## 版本定位

- 生产工具与命令说明见 [toolkit](toolkit/README.md)，互动、镜头、营业事件和复演见 [创作接口](toolkit/manual/production.html)。
- [许可清单](toolkit/THIRD_PARTY.md) 与 [机器清单](toolkit/THIRD_PARTY.json) 区分已安装、条件可选、依赖源及随包分发范围。
- 只对已定稿、允许公开、费用硬限制已确认且压缩包可验证的版本执行 [发布与恢复](toolkit/manual/archive.html)。使用最近一次受信的提交回执，不以远端当前分支代替历史版本。

这里提供的是独立小景和接口。大型世界、人群、镜头和最终画面需按项目重新验收。
