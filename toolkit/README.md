# World Building · 1.0.0

本机制作入口是 `node world.mjs`，所有命令在本目录下执行，可从任一带空格或中文的工作区使用。新会话先读 [工作约定](AGENTS.md)、[离线手册](../开始阅读.html) 和 [项目接口](manual/production.html)。

## 已安装的电脑

用 PowerShell 7.5 或更高版本，锁定版本以 [宿主清单](build/host.lock.json) 为准。请保留隐藏的 `.runtime` 和 `node_modules`。检查从不重装。

```powershell
.\bootstrap.ps1 -VerifyOnly
node world.mjs help
```

可先建项目，再用 `node world.mjs doctor $run` 读取设备和开源浏览器实际渲染器。若不传运行号，doctor 会另建一次独立设备检查。

## 首次配置另一台制作电脑

工作流压缩包内含源码、构建配方、手册和锁，不含预编译宿主、第三方数据、应用安装包或任何私人配置。仅阅读手册、开启已交付 HTML 或观看导览时，无需制作环境。安装前先校验压缩包与宿主清单，核对下载许可、来源与版本。请在 Windows x64、可用的本地硬件驱动和可写项目盘上运行。

1. 从受信的公开发行来源准备 `build/host.lock.json` 列出的开源宿主。当前目标为 PowerShell 7.7、Node 24.15 与 npm 11.12.1、Git for Windows 2.47.1 及配套 Bash、OpenSSH、Git LFS、WinLibs GCC 14.2、NASM、CMake 与 Ninja。按 [核查脚本](build/check-host.ps1) 核实命令路径和编译器的标准安装位置，尤其是 Git Bash 和 WinLibs 的 mingw64。脚本不会擅自修改 PATH 或系统配置。
2. 在本目录运行 `.\bootstrap.ps1`。只获取缺项，按字节数与摘要核查。构建 CPU 编码器与 Basis Universal 需要编译宿主。npm 使用锁和禁用生命周期脚本的干净目录。已有工具版本不符时停下，另建隔离目录处理，禁止把未知文件直接加入可信清单。
3. 需要离线安装时可用 `.\bootstrap.ps1 -OfflineSources <目录>`。目录要含与 [下载锁](sources.lock.json)、[工具锁](tools.lock.json)、[素材锁](materials.lock.json) 指定的完整归档、`images` 素材树与 `npm` 缓存。安装缓存本身不在发布包中。准备完制作环境后，核心制作与审片均可在断网下进行。
4. 重跑 `.\bootstrap.ps1 -VerifyOnly` 和 `node node_modules/typescript/bin/tsc -p .`。更换版本时单独保留上版工具目录和锁，重新审计二进制、许可和所有回归，比较同种子画面后再切换。禁止把新下载摘要当成独立的信任依据。

## 四种常用工作

### 1 · 新建一件作品

```powershell
$run = node world.mjs new lake-window --style blank --seed 37011
node world.mjs doctor $run
node world.mjs audit --foss $run
node world.mjs build $run
node world.mjs preview $run --seconds 300
```

`$run` 是命令返回的独立运行号，如 `lake-window/xxxxxxxxxxxx`。保留它。新题材使用 blank，先填意图和尺度。复查样例可显式选择 rain、lamp、quay 或 relay。预览网址仅供本机，在终端按 Ctrl+C 或等待指定秒数停止。

### 2 · 看图修改

```powershell
node world.mjs review $run --shot hero --hour 16.75 --time 3
node world.mjs edit $run --exposure 1.11
node world.mjs review $run --shot hero --hour 16.75 --time 3
node world.mjs status $run
node world.mjs compare $run --shot hero --time 3 --hour 16.75 --bypass meshopt
```

先核对场景和几何检查点仍相同，再看新旧原尺寸截图。检查位置见 `status` 的步骤目录与当前运行的 `state.json`。修改几何回到 `project/model.py`，镜头、气候和画质回到 `project/world.json`，动作回到 `project/choreography.json`，分镜回到 `project/story.json`。接续中断使用 `node world.mjs resume $run`。若上次是归档命令，必须明确重新进入该阶段。

仅对明确选择 `quay` 的临水样例，追加下列对照。先锁好构建，再填入本次新选的漫游坐标。`variants` 分别保留基准、单项候选、缺少解码器时的回退及分区折返结果。`--only` 可选 `codecs`、`geometry`、`lod` 或一个候选名。全套检查后查看当前状态的 `variants.dir` 对应目录。

```powershell
node world.mjs review $run --gray
node world.mjs variants $run
node world.mjs check $run --sequence --faults
```

### 3 · 交付与定稿

```powershell
node world.mjs review $run --full
node world.mjs benchmark $run
node world.mjs deliver $run --version v1.0.0
node world.mjs archive $run --dry-run --version v1.0.0
```

交付只写本地，不上传。首次绑定、用户定稿、发布文件清单、许可、零超额硬限制、当期可用额度均经核对后，才可单独运行下行命令。**命令完成真实发布、回读、复建和验证后会清理该次运行。**

```powershell
node world.mjs finalize $run --approved v1.0.0
```

### 4 · 恢复旧作

```powershell
node world.mjs restore lunar-relay --version v1.0.0
```

从输出记下新的运行号，核对 `sameToolkit` 和两个提交。若没有本机受信回执，必须使用来自可信记录的 `--pin` 完整主提交。公开回读仍需核对仓库与 LFS 额度。兼容时先复拍，再执行 `node world.mjs adopt <新运行号> --asset scene` 切换到核验后的可编辑模型，或保持原配方继续修改。版本不同时先在隔离副本审查对应工具链。不要运行未确认的远端代码。

## 交付边界

在 `toolkit` 内运行 `node world.mjs catalog`，对照完整 `THIRD_PARTY.json` 实查本地工具和全部预设依赖。仅比较内容，核验时间单列。清单缺项或与实物不符时会退出。只有维护者已审核改动、锁文件和工作流版本时再运行 `node world.mjs catalog --refresh` 生成更新。内容相同时保留原有清单和时间。作品自己的用料仍通过 `audit --foss` 分开核查。

请参阅 [审片与实测](manual/quality.html)、[归档与回滚](manual/archive.html) 和 [第三方清单](THIRD_PARTY.md)。画质是否达到照片级由实际观看决定。测试命令与配方独立于任何城市成片。

## 复核依据与边界

浏览器从内存读取完整 GLB。封装时对可逆排列的顶点和索引数据分字节重排后压缩，构建会回读并核对 SHA-256。压缩不改变顶点精度。网页以两个安全的可打印字符封装 13 位二进制，开头记录补齐的位数。字体和场景数据都在页内，解码器及公开回归配方在 `view/lanes.mjs` 和 `lib/checks.mjs`。模型优化先核验语义与材质，再检查实机画面。发现差异时保留通过的版本，角色可以与场景分别回退。硬件、操作系统、浏览器或驱动变化都需要重测。

临水预设的完整审片会另拍木、石、玻璃、铜件和绢帘的干湿或磨损对照，核对开闭店、跨午夜与接回路径。手指与灯杆、杯、桨、裤面的距离是局部测量。完整 720 秒时钟与正午、夜间的 60 秒路线必须在实际出片设备上独立测量。审查入口见[画面复核](manual/quality.html)。

制作工具锁定 Win32 x64。安装清单把每个文件的相对路径与 SHA-256 写成独立字段。调整预设、着色器或命令后再打包应更新版本并重跑验证。保留上一个通过的版本，以便按对应的公开标签和已确认的提交号回退。
