# World Building · 1.0.5

本机制作入口是 `node world.mjs`，所有命令在本目录下执行，可从任一带空格或中文的工作区使用。新会话先读 [工作约定](AGENTS.md)、[离线手册](../开始阅读.html) 和 [项目接口](manual/production.html)。

## 已安装的电脑

用 PowerShell 7.5 或更高版本，锁定版本以 [宿主清单](build/host.lock.json) 为准。请保留隐藏的 `.runtime` 和 `node_modules`。检查从不重装。Windows 下后台 Blender 单独使用 `blender/host/sitecustomize.py`，让内置 Python 通过本机 Win32 接口读取系统版本。这样即使可选的 WMI 服务没有响应，后台建模也能继续。只对当前子进程生效，不改系统服务、注册表或全局 Python 设置。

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

### 长片的磁盘占用与断点

```powershell
node world.mjs space
node world.mjs space $run
node world.mjs render $run --seconds 2 --reserve-gib 24
node world.mjs space $run --seconds 96 --reserve-gib 24
```

只读预估命令接受任意正时长。即使短片不足 96 秒，也可以外推 96 秒另写一套全新母版的体积。`plan` 只选最近构建的主网页、同尺寸与同帧率的完整速度采样。多组取已登记帧数最多的一组，避免重复计算开头。不混入旧版或 960 像素预演。`atMean` 用平均大小，`atLargest` 假设每帧都和样本中最大的一帧一样大，两者均按字节向上取整。`afterReserveBytes` 是当前剩余字节减去预留量和整段预估量。负值表示该情形下不足。两个数都是推算，不能保证上界。预估只核对台账中的索引摘要、帧数和字节数，不逐帧打开文件。时长预估不会改变实际导出范围。

`space` 是只读命令。`freeGiB` 取工作卷的即时余量。`registered` 是各任务上次登记的逻辑字节数，排除成品、安装目录和未登记内容。`locked` 只反映锁文件是否存在。`repeatedBytes` 仅表示同一任务内多次出现的相同摘要，独立复建与回滚也需要副本。任何一项都不能单独用作清理依据。

`render` 和 `deliver` 在写入每一张母版 PNG 前查询余量，示例的 24 表示希望该次写入后保留 24 GiB。未指定时使用 `world.json` 的 `output.reserveGiB`，缺省为 0。该值不预分配空间，也不约束台账、缓存、编码文件与其他进程。长片开始前还需为这些文件另计余量。空间不足时保留断点，检查原因后用 `node world.mjs resume $run --reserve-gib 24` 继续，保留量可调整。

新版导出会尝试无损重排 PNG。逐像素比对解码后的 RGBA，只接受完全相同且更小的文件。与有损的交付视频分开核对。每 24 帧原子保存一页姿态和摘要，`frames.json` 记录页索引和体积。`space` 的 `estimateForRemaining` 用已存帧平均字节数乘以未完成帧数，内容复杂度变化会改变结果。中断时先看 `status`，完整的页可复用，个别 PNG 损坏则补拍对应帧，姿态页损坏则重拍该页。可用 `lib/movie.mjs` 的 `readFrameIndex` 读取新旧索引。意外断电遗留的未登记目录、链接或陌生文件需要独立核验，不自动接管。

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

### 让 Blender 手修继续参与构建

默认继续编辑配方即可。需要手修时，先在有效本地构建或核验后的恢复任务中执行一次 `node world.mjs adopt $run --asset actor`，场景用 `--asset scene`。只在本次运行的 `project/assets/edit/` 内编辑已登记的 `keeper.blend` 或 `scene.blend`。保持所有依赖打包，保存前关闭自动追加备份，禁止脚本、新驱动和外部链接。保留稳定名称、枢轴、绑定、动作时长和接触标记。改动作时同步更新项目编舞配方与交互采样。已有工程副本的材质颜色会随源文件保留，网页还会按配方施加实时光照与织物等材质细节。

仅在核对过来源、内容和许可，确认全是可随工程公开的原创改动时使用下列命令重新登记。已有 CC0 资产继续遵守原有记录。不得对用户私有资料或来源不清的文件使用 `--original`。这一步只登记本地新摘要，不授权公开或清理。

```powershell
$file = Join-Path '..\runs' "$run/project/assets/edit/keeper.blend"
$digest = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
node world.mjs adopt $run --asset actor --original --sha256 $digest
node world.mjs bake $run --asset actor
node world.mjs review $run --full
```

重新登记前构建会拒绝已变化的素材。导出在新进程中打开实际保存的模型。场景与角色运行网格用单线程导出，避免倒角、切线与骨骼权重的非确定性。可编辑 Blender 文件本身可能含本次保存的信息。归档按原文件字节核验，独立重建另比 GLB 和实机画面。回到配方前请先将需要保留的改动写回配方或在独立任务恢复原版。

## 交付边界

在 `toolkit` 内运行 `node world.mjs catalog`，对照完整 `THIRD_PARTY.json` 实查本地工具和全部预设依赖。仅比较内容，核验时间单列。清单缺项或与实物不符时会退出。只有维护者已审核改动、锁文件和工作流版本时再运行 `node world.mjs catalog --refresh` 生成更新。内容相同时保留原有清单和时间。作品自己的用料仍通过 `audit --foss` 分开核查。

请参阅 [审片与实测](manual/quality.html)、[归档与回滚](manual/archive.html) 和 [第三方清单](THIRD_PARTY.md)。画质是否达到照片级由实际观看决定。测试命令与配方独立于任何城市成片。

## 复核依据与边界

浏览器从内存读取完整 GLB。封装时对可逆排列的顶点和索引数据分字节重排后压缩，构建会回读并核对 SHA-256。压缩不改变顶点精度。网页把每五个字节写成六字节的 UTF-8 序列，头部记录原始长度。字体和场景数据都在页内，解码器及公开回归配方在 `view/lanes.mjs` 和 `lib/checks.mjs`。模型优化先核验语义与材质，再检查实机画面。发现差异时保留通过的版本，角色可以与场景分别回退。硬件、操作系统、浏览器或驱动变化都需要重测。

临水预设的完整审片会另拍木、石、玻璃、铜件和绢帘的干湿或磨损对照，核对开闭店、跨午夜与接回路径。手指与灯杆、杯、桨、裤面的距离是局部测量。完整 720 秒时钟与正午、夜间的 60 秒路线必须在实际出片设备上独立测量。审查入口见[画面复核](manual/quality.html)。

制作工具锁定 Win32 x64。安装清单把每个文件的相对路径与 SHA-256 写成独立字段。调整预设、着色器或命令后再打包应更新版本并重跑验证。保留上一个通过的版本，以便按对应的公开标签和已确认的提交号回退。

## 正式成品上线前

高性能显卡优先，所有操作 UI 提供简体中文与英文两版。默认入口请求高性能显卡，分别核对实际独立 HTML、托管页面和工作站启动器最终使用的设备。设备偏好与画质选择分开。若发生回退或无法确定显卡型号，如实显示并保留可用操作。不要更改系统全局设置。

从 [player-ui.mjs](templates/player-ui.mjs) 取用本地词表、语言选择和显卡偏好函数。将项目实际控件的译文随网页打包，并在两种语言下独立试玩。模板提供常用文案，具体世界须补齐实际全部状态。下列命令在工具目录运行，只核对模板结构和参数。控件接入、键盘与手势、字体、长句和切换进度须再用[双语与显卡检查表](manual/quality.html#product-ui)复核。

```powershell
node --input-type=module -e "import {checkCopy,strings} from './templates/player-ui.mjs'; console.log(checkCopy(strings))"
```

## 从一次短测找到要改的镜头

先读 [流畅度与画质](manual/realtime.html)。以下示例在 `toolkit` 下执行，`$run` 取已有运行号。新作先搭终稿密度的一段，再扩建。临水预设支持三档，其余预设先测已接入的档位。新预设要补足缺项。

```powershell
node world.mjs pace $run --quick
node world.mjs pace $run --input
node world.mjs pace $run
node world.mjs pace $run --repeat second
node world.mjs pace $run --repeat second --proof-only
```

`--input` 单独生成 `input.html`、`input.json` 和两份逐帧表。使用 4060 在普通低档网页上对照默认刷新与独立不限帧的同一套键鼠操作，记录实际到达的输入、采样空隙与走动距离。约 24 秒的操作检查不替代正午和夜间的 60 秒路线。两边拖动事件数不同时，补做 `node world.mjs pace $run --input --fixed-drag`，再加 `--headed --repeat equal` 可在有窗口时复核。每次拖动 12 点，五次逐点核对总共 60 个坐标，同时检查计划和事件序列。完成后用 `node world.mjs pace $run --read-input latest` 无渲染复算相机方向与回调间隔。可指定同一工程内的 `pace-input-…` 目录短名。更改灵敏度、相机或记录格式后更新 `lib/response.mjs` 并重新实测。

路线测量请打开命令输出的 `work/pace-…/pace.html`，从所在运行目录进入。短测目录以 `pace-quick-` 开头。第一次正式运行后可直接取出对照目录的短名，再做独立复测。再次使用相同名称和输入时会校验和复用已有记录。需要一轮全新测量时必须换名。

```powershell
$state = Get-Content -Raw -LiteralPath "../runs/$run/state.json" | ConvertFrom-Json
$before = Split-Path -Leaf $state.steps.pace.dir
node world.mjs pace $run --repeat verify2 --against $before
```

`--against` 只接同一项目运行中已登记的报告文件夹短名。快速报告与正式报告彼此隔离。同一组回调不可当作复测。两个版本的构图、浏览器或显卡不匹配时，分别报告。只有模型、动作或环境资源变化时，会提示同时检查这些内容。`--proof-only` 对当前构建检查已有的路线记录，重算每次回调和完整滑动秒。缺失、损坏或测量程序已经变更时停止，构建阶段仍会照常核验必要输入。

- 低档以 RTX 4060 Laptop 8 GB 为准。在正午和夜间分别检查独立不限帧吞吐和日常浏览器表现。前者平均与任意完整滑动一秒均至少 60 帧，P95 ≤ 16.7 毫秒。工作流另将任何一次超过 50 毫秒的间隔标成待查，保留该轮记录并重走问题路段。日常体验另查实际键鼠操作与慢帧。
- 中档是常规试玩档。目标稳定 30 帧，争取 60。最高档用于参赛取景与出片，目标稳定 30 帧。两档 P95 约 33.3 毫秒，保留 29.95 帧与 33.4 毫秒的计时容差。核显记录兼容性和实际表现。运行异常、失焦、错误显卡、短测或截图均不能据此给出已达标的结论。
- 快速轮短于完整路线，加速摄影和动作。正式轮 1920×1080，像素比 1，正午和 20:30 各预热 12 秒后原速走至少 60 秒。`pace.json` 保留判定和同口径对照。`pace.md` 说明算法。原始逐帧表、固定图与慢帧复拍放在各自相邻的计算目录。不要仅复制报告文件。
- 衣袖检查另记录 `maxFoldMM` 与 `folds`，逐侧核对衣片自身相交。`movie.json` 的 `chroma.temporal` 除中心像素外还检查前后帧的 3×3 邻域。结合实机动作、原帧与解码帧复查真实闪烁。

若长帧换位置出现，可用 `node world.mjs pace $run --trace --only day --level lite` 查内存回收与帧间隔的重叠。它只生成诊断报告，不能代替不带追踪的计时。`node world.mjs pace $run --input --headed --repeat window` 另开窗口复测键鼠走动，窗口需保持焦点。

支持三档的作品可以在工作站执行 `node play.mjs 作品短名 版本 --lite-fast`，请求独显，进入低档的独立不限帧窗口。会增加耗电和发热，显示器刷新率不变。关闭后不保留设置。直接双击成品无需任何工具。需要验收时追加 `--verify-window`，它会检测实际显卡、画布与离线操作。

修改临水手部动作，先跑 `node world.mjs fingers $run --quick` 和 `node world.mjs fingers $run`，再用 `lining` 与 `check --faults --sequence` 验证衣料、家具和网页。手指专项只更新需要重建的人物资产。快速与完整检查分别按 6 Hz、60 Hz 覆盖全段，另查绑定姿势。`fingers.json` 以秒记录每个相交的采样时刻，按同一只手上较靠近拇指的那根手指归组。仅包含三个顶点的主要权重均属于同一手指的三角形。改用另一套骨架时应重新划分。


更改 GLB 加载、合批或临时数据回收后，在临水预设上先执行 `node world.mjs buffers $run`，查看打印位置的 `buffers.json`。这个命令不会改写完整验收记录。定稿前再运行 `check --faults --sequence`。程序在四次独立离线启动中交替检查两种内存管理方式，包含同一路径复拍。看 `results.json` 的 `bufferLifetime`，核对初始化和五次绘制的数组上传摘要、相机与画面。该诊断会增加计算和内存占用，计时与峰值另测。
## 1.0.5 的启动与人物检查

- 在临水预设上分别执行 `node world.mjs review $run --full` 和三档性能复测。首轮检查请先让浏览器使用全新配置。收集启动分段时间，单列浏览器实际可操作的时刻。冷启动的秒数和行走时的帧率衡量不同问题。
- 前台交互保留完整主画布。着色程序同时编译时，复用空档准备深度批次和远景索引。指节与皮肤各自按原位置、原频率成组计算。排查色差时先单独替换程序，在人物的同一姿态对照眼、嘴、袖口、指甲与逆光处，再评判造型变化。
- `review --full` 的 `index.json` 含 `summary.contacts.sleeves`。`sides` 按左、右排列。`elbowMM` 是提灯人坐姿修正造成的最大肘位移，`elbowAt` 是对应模拟秒数。`wristMM` 与 `wristDegrees` 使用同一帧修正前后的世界坐标和归一化旋转。`growth` 计数只含两人的下颌几何毛束，细短毛茬仍由材质表现。复查抬臂、举杯、交接和起身，并在船夫眨眼前后看眉梢、角膜高光和唇缘。位置一致不能代替穿插检查。
- 用 `node world.mjs compare $run --shot eye --hour 16.75 --time 13` 做源文件对照。`cycles-eye` 步骤的 `reference.json` 记录 `keeperFit`。查看 `patterns` 中衣片的原始网格锚点匹配距离和实际调整顶点数，检查 `bones` 的六个手臂关节。脸部实机网格已细分，源文件保留原控制网格。将同一形变函数分别作用于控制网格和每个表情键。`neutralAgreement` 统计实机当前表情位移与同位置中性位移相差不超过 0.00025 毫米的采样点数，`expressionToNeutralMaxMM` 含表情本身的影响。两者不能当成高模表面误差。每根骨骼比较原点和三条轴上距原点 100 毫米处的标记。偏移大于 0.15 毫米时停止该次对照。衣料与脸部偏移只用于当前帧。离线渲染继续使用原拓扑、材质和绑定。实机增加的毛发、灯光近似与水波仍须分开看。

### 临水服装的复测

```powershell
node world.mjs lining $run --quick
node world.mjs lining $run
```

这是临水茶寮衣片和原动作的专项检查。运行前先 `build`。两条命令分别写入 `lining-quick` 和 `lining` 的 `lining.json`。前者查 16 个关键姿势，后者另以 60 Hz 走完整段。先检查 `agreement` 的双臂标记和 `cuts` 的衣片坐标，再读 `group` 的相交次数与 `coverage` 的可见性。`--quick` 不能替代全程通过。

网页提供 16 组真实的衣片位移和手臂变换。独立读取导出网格的骨骼、相对形态键及动作曲线，用各姿势的权重解出衣片的中性偏移和形态增量。重建每个标记时刻的衣片，每轴偏差需小于 0.001 毫米。额外检查未被独立观察的通道在复演时是否仍满足采样时的依赖关系。以 6 个关节的原点及三条 100 毫米轴端为标记。与网页相差超过 0.15 毫米会中止。

内袖和前臂可能在不外露的地方交叠。每帧按毫米格归并交点，从每格代表点沿 401 个近似均匀方向查遮挡。射线起点外移 0.012 毫米。记录相交帧数、三角对、抽样方向数和外露证据。还查上衣、腰带、领口、两腿、袖口与杯子。杯子采用竖直杯形的近似轮廓，结果用于复查最近时刻。有限采样不会覆盖共面贴合、帧间、全部表面或全部视角。缝线和皮肤接触还需对照实机移动镜头。更换纸样、骨架、杯形或动作后，先复核分区、尺寸、时刻和阈值。

## 1.0.3 的复拍项目

- 比较 `check --faults --sequence` 产生的 `garment.json` 和 `review --full` 的 `index.json`。前者的 `neck` 按肩颈坐标测两条边界的纵向搭接，`neck.facing` 沿上衣领缘的每个顶点和边中点核对内外包覆余量，`neck.facing.front` 另查前开衩处的 209 个样点，后者的 `summary.contacts.pilot.sight` 检查整段航程里的瞳孔朝向。先看仰俯、转头和眨眼，再从斜上方看内衬和袖口。降到轻量档再看一遍侧鬓。几何重叠和视轴夹角无法证明镜头里没有穿帮。
- 用 `review --full --wall -5.7755,2.273,-1.145,2.43,8.773` 检查雨汀的墙面。三档对比木、石、灰墙、金属件与提灯照到的手腕。核实反照率限制只作用于材质，不压暗光源。布面经纬、叠褶、鼻尖、嘴角、眼睑和水中倒影要随运动检查。另换客人看得见的机位，核对窗内外光线。
- 逐帧导出时，`movie.json` 的 `chroma.checked` 应与总帧数相同。`chroma.peaks` 给出差异最大的 24 个候选帧，`firstReversals` 最多记录最早 24 个发生色差反号的帧。按 `frame` 的零起点编号定位。查看每批逐帧清单的 `chroma` 可找出其余帧，再对源 PNG 运行 `isolatedChroma`。每帧最多列出六个色差峰和一个反号峰。检查原片与 H.264，同一区域来回逐帧观察。具体判据见[画面复核](manual/quality.html)。检测仅作定位，任何自动计数都不等于照片级验收。
- 切换版本后另建项目或重新构建，保留原配方、机位和原片。请勿直接重用另一份网页的帧清单。中断后运行 `node world.mjs resume $run`，先复核有效帧，再补渲损坏或遗漏部分。

## 1.0.5 的实机操作

单个成品可以直接打开 `finished/<短名>/<版本>/web/index.html`，无需工具链。普通浏览器的选卡由本机环境决定。在已按锁文件准备好的本工作站，默认优先请求独显，请从 `toolkit` 目录运行下面的命令。示例要求本机已经交付对应版本的茶寮。另一个作品换用实际短名和版本。

```powershell
node play.mjs yuting v1.0.5
node play.mjs yuting v1.0.5 --verify
node play.mjs yuting v1.0.5 --verify-window
```

启动时核验本地开源 Chromium，使用独立会话断网打开成品，不改系统、浏览器或电源设置。启动窗口显示本次实际显卡。场景窗口关闭后退出。程序仅将手动保存的画面写入工作区的 `captures`。`--verify` 在 1920×1080 的无界面浏览器内检查按键行走和导览。`--verify-window` 使用普通窗口，记录窗口实际画布。看到设备名后再判断是否启用了目标显卡。

在新版成品按 P 查看当前设备、实际画布、帧率和 P95，再按 P 收起。临水样例按 G 切换中档与最高档。核显自动进入轻量档时，按 G 显示选档说明。进出轻量档需要重设抗锯齿，会重新加载并回到起点。也可以直接在说明页选档。其他风格按 G 切换高质和流畅。帧率浮层仅在显示时采样，覆盖最近约三秒的连续绘制。暂停、切出标签或手动检查时重新计时，重置后需要重新积累样本。保留每帧几何与渲染通道的正式测试另行执行。

```powershell
node world.mjs benchmark $run --only controls --default-gpu
node world.mjs benchmark $run --only controls
node world.mjs benchmark $run --only controls --level lite
node world.mjs pace $run
node world.mjs benchmark $run --only clock
```

`controls` 面向临水配方。每档重置后锁定天色，预热 3.6 秒，用真实浏览器输入在普通网页完成约 24 秒的行走、转身、变焦、开合窗扇和接回导览。`--default-gpu` 保留浏览器默认选卡，省略时请求高性能显卡。`controls.json` 记录设备、动作时间、实际输入、慢帧、可见性、供电及系统采样，附原始间隔表。相同计划在不同帧率下到达的位置可能不同。普通网页的测量适合诊断操作卡顿。正式帧率验收另用 `routes`，固定摄影轨和时段，不能从短测或浮层推断通过。指标均为浏览器内已绘制帧之间的回调间隔，无法直接测到按键至显示器发光的延迟。核显只作兼容观察，按实际选卡记录。若浏览器隐藏设备名可手动选档。每次复测用新的 `--repeat` 标记。

## 临水样例的渲染设置

当前临水配方把主画面和辅助通道的分辨率分开设置。表内尺寸以像素计，比例按主画面的宽、高分别计算。固定路线三档使用同一 1920 × 1080 画布，普通网页按实际窗口尺寸和像素比 1 渲染。采样数以本机图形接口返回值为准。

| 临水场景的设置 | 轻量 | 中档 | 最高 |
| --- | --- | --- | --- |
| 主画面 | 按窗口原尺寸，单采样 | 原尺寸，中间缓冲单采样，按边缘方向计算覆盖 | 原尺寸，硬件多重采样以当次设备为准 |
| 日月阴影边长 | 1536 | 1536、1024 两级 | 2048、1536 两级 |
| 提灯阴影单面边长 | 192 | 384 | 384 |
| 水面反射 | 544 × 306 | 768 × 432 | 1152 × 648 |
| 湿石反射 | 320 × 180 | 384 × 216 | 640 × 360 |
| 接触遮蔽边长比例 | 31.25% | 50% | 75% |
| 近景与远景 | 保留主角脸和眼。远处按投影误差选细节，简化部分织物和表面着色 | 主画面使用完整索引。阴影、反射和接触遮蔽允许使用误差受限的简化索引 | 保留主画面和辅助通道的完整索引 |

轻量档和中档都保留水面、湿石的实时反射、船与水波。细柳叶、头发、斜边与反光可能比最高档更易闪动。最近可达距离要复看握持、眼神和倒影。换设备后核对按 P 显示的显卡名称与画布，浏览器选卡由系统决定。

主画面与镜面分开保存光照状态。玻璃与双面发片保留背面、正面两次绘制及透明排序，按面复用程序参数。角色移动、开窗、切换时段后仍要核对光照。改 Three.js 版本、模型材质或绘制路径时，先关闭复用做对照，再按相同摄影轨逐帧复查透明件、蒙皮、手灯与水中倒影。相机、模拟时间、可见性、各通道提交数、三角形数和实机画面应逐项对照。不能只看性能数字。

最高和中档共用主要的材质程序。兼容前提不成立时走引擎原有显示路径，可在检查接口阅读 `combined` 和 `quality`。核对 `view/play.ts` 的显示变换、`view/sun.ts` 的材质和分级阴影、`view/contact.ts` 的接触遮蔽、`view/quay.ts` 的缓存与细节索引，以及 `view/river.ts` 的波源和反射尺寸。

## 1.0.1 的复测范围

临水配方的 `check` 会读回动画与场景网格，按每秒 60 次检查手掌和膝盖、衣领与颈侧、肩袖、腰封和桌凳。坐稳时，独立核对左右裤料至承重板的距离。灯杆、茶盏及杯口的握持由局部间距和实际图像复查。测量不覆盖采样间隙、所有边界接触和脚底的实机微调，改换服装、路面、骨架和家具必须同时更新配方。`benchmark` 在每段实测前后读取 Windows 电源状态，未取得读数就登记为 unknown。

工具链单独更新时先运行 `node world.mjs release-kit --dry-run`。命令使用本地测试远端，不读取授权信息。核对版本、包的 SHA-256 与放行范围，先运行 `node world.mjs package`。只有经明确同意发布工作流的维护者才可在 toolkit 中运行 `.\private\with-key.ps1 -Action release-kit -Run <已核对的主分支完整提交号> -Version v1.0.5`。只新增当前版本的发布 ZIP，快进主分支并新建 `toolkit/v1.0.5`，不上传作品、不传输 LFS、不改写旧标签。操作中断时按同样参数重试。成功后通过匿名 HTTPS 在独立目录校验新标签、父提交和受保护文件。作品归档仍使用单独的双分支流程。

旧作复原时，归档的 `release.json` 固定兼容的工作流版本和安装包指纹。若 `sameToolkit` 为 false，先从旧标签中核验并解压对应的 `releases/world-toolkit-vX.Y.Z.zip` 到另一个空目录，按该版的说明验证环境。保留现用版本。不得把新版本导出的字节差异宣称为原版复建通过。

新版人物要求牙弓带有骨骼和顶点颜色。面部动态细分保留表情，`garment.json` 检查唇齿相交和正面投影外露。投影检查只覆盖指定区域，仍须从侧面和抬头角度逐帧查看。皮肤、服装和鞋的 UV 要有非零面积，切线与法线要正交，手性值必须为正负一。纯几何发束和口腔顶点色另验。骨架父级提示要复核，当前适配器要求蒙皮网格及其父级保持静态单位变换，动画走骨骼和表情通道。

单独运行 `node world.mjs variants $run --only quantize` 会实际加载基准与量化候选，并核对五个观察点和茶水最大晃动时的液面。量化通常把几何中心和尺度转移到节点变换，局部坐标不再直接表示米。工具为动态装配、接触面及使用染布或封签坐标的节点保留原始网格和局部变换，复查回读摘要。共享该网格的实例一起保留。自定义程序若直接读取局部顶点作为尺寸，请在导出时给该节点或所属组写入 glTF 的 `extras.metricFrame = true`。需保护的网格放在无蒙皮、无形态键且本身没有动画通道的叶节点下，动画可挂父组。其他顶点按候选精度处理。此试验不更改交付基准。

Windows x64 可用时，`benchmark.json` 的 `adapterSamples` 按约 1.5 秒间隔记录设备温度、引擎 0 和显存频率。使用系统自带的 D3DKMT 只读查询，不安装厂商工具。每次读数发生在发送与接收的 UTC 时间之间，`routeEpochMs` 是测量区间的近似起点。没有读数时报告缺失。多个适配器要和浏览器实际渲染器交叉核对。使用 `--repeat` 和新的运行标记复测，保留原结果，供电状态和单个温度读数不能独立解释性能变化。

### 近景侧移、风和离线文字

```powershell
node world.mjs review $run --full --wall -5.7755,2.273,-1.145,2.43,8.773
```

这组坐标对应临水样例。`--wall` 接收平面中心和 1 至 3 个互不相同的距离，单位米。相机沿 −Z 观察，每帧沿 X 轴移动 3 个参考像素。只对同一时刻、同一距离、同一档位的相邻帧配准比较。视差、遮挡和高光也能产生差值，先看原图再判断。`reviewDefaults.windPairs` 中可定义静物和飘动物的区域，字段见制作手册。`check --faults` 另查木柱和铜箍纹理接缝、挑檐连接、书页装订与杯盘间距。

构建从锁定的 Blender 字体文件只读生成 Quay Sans CJK SC 子集，保留原许可和所用字形。源字库哈希不匹配时拒绝继续。只针对已知的脚本文字、配置和分镜。面向自由输入或动态拼字时将 `output.fullFont` 设为 `true`。完整字体会增加包体。`check --faults` 在同一浏览器进程比较原字体和实际页面内字体的字符像素，不覆盖未出现的任意字形。


### 近景几何与连续播放

临水预设按 42 毫米的槽口和 8 毫米的常规灰缝排石。`check --faults` 会核对优化前后的排水构件、石缝和落叶形状。落叶的正反面与边缘必须封闭，逐片确认承托石板，接触搜索容差为 0.48 毫米。以 0.2 毫米复查相邻叶片和指定五金，属于近距冲突筛查。低机位观察背面、阴影和水线。落叶近场遮光从实际三角面投到各级踏面，依据离地高度近似扩散，复用 2048 × 2048 RG8 图集的空闲区域。它适用于静止叶片，移动落叶需同步重建。改动台阶的原点、进深或高差时同步调整 `view/contact.ts` 的落点和投影范围。

实时时间线验收示例为 `node world.mjs check $run --sequence`。请单独运行，避免同时打开第二个重载场景。`rehearsal-*/live.json` 中的 `timing` 记录观测切点与计划起点的偏差，`slow` 记录最长的十个回调间隔。示例中 96 秒实播每个切点的绝对偏差必须小于 250 毫秒。超限时检查慢帧所在镜头、并发负载与供电，保留两次记录。另按输出帧率核查连续段，两类检查不能互相替代。


### 修衣、校船和复拍

- 临水样例的袖褶沿两块实际 UV 岛展开。`check --faults` 核对两边的展开范围和肘、肩等控制键的次序。改裁片前先核对 `lib/gltf.mjs` 与 `view/sun.ts`，再逐帧看放灯、端茶和收手。
- `review <run> --full` 从实机取回船夫一个划桨周期的骨骼、形态键与改裁后的坐姿。`contacts.pilot.cloth` 在蒙皮网格上复放并检查十组接触，`contacts.pilot.seated` 另查裤料与座板、鞋底与甲板。检查只覆盖选定区域和离散帧，不含袖根共用的缝边及面片共面重叠。换体型或换船要重新校准 `view/tailor.ts` 里的支承面和动作范围。`compare <run> --shot bow --hour 16.75 --time 19.4` 将改裁映射回可编辑模型，坐标偏差超过 0.01 毫米就停止。参考图仍使用 Cycles 光照与原始细分方式。
- `trees.shoots` 核对当前细节层的柳叶根部、枝条连接和风权重。在 CPU 上用同一风函数抽查九个时刻。另看原尺寸的侧光和逆光实机，检查阴影与摆动。
- 多镜头作品在显示首帧前会逐个绘制切入点，并复位摄影机和时间。这会增加启动时间。项目根配置可设 `"preloadCuts": false` 做诊断。改动后同时比较冷启动和实播的最慢帧。
