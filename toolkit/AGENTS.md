# 3D 世界制作约定

长期约束为免费开源限定、零新增费用、素材可公开再分发、内容不得暗减、定稿才收尾。适用于新作、续作及后续任务书。旧版申请额外费用条款失效。Windows、现有驱动、当前 Codex 会话及明确指定的 GitHub 公开归档属于已有环境。只用项目内已核验的开源 Chromium 检查样片。禁止计量服务、闭源制作软件、云 GPU、代投或社交发布。

先读本文件、README.md、接口说明、依赖锁、当前项目和已验证检查点。不要重装、抢占写锁、接管仓库、替换私钥或更改全局配置。工作区根目录由 toolkit 的父目录确定。inputs 是只读原件。runs 按项目和唯一运行号隔离。finished 的每个版本仅含 web、tour.mp4、cover.png，不得覆盖。跨会话先恢复明确版本，再修改项目内配方。新题材用空白预设，禁止从历史作品默继承。

每轮锁定种子、机位、曝光和动作相位，从源头修改后复拍并补看新视角。当前会话亲看整帧、原生局部、连续动作、真实交互和最终编码。证据缺失时写“待视觉复核”。不降分辨率、不砍内容、不用模糊或离线帧蒙混。单独报告工具链、照片级、离线、公开恢复与清理，小样结论不外推到正式世界。

归档前只列脱敏白名单和风险。没有版本定稿与指定公开范围，不得上传或清理。LFS 必须有实核的零超额硬限制及余量，不能改账单。只用专属密钥，禁止全局凭据兜底。先验证标签与已冻结提交，再做全新远端回读和复建，最后核对完整台账，拒绝联接、硬链接、陌生文件和并发改动。凭据、内部日志、原件、缓存与账号资料永不进入公开包。

## 常用入口

在 toolkit 内运行以下 PowerShell 命令。只选当前需要的步骤。新项目用 blank，按需求在项目内另写模型、动作和意图。仅做临水样例复查时才显式换用 quay。已存在的运行使用原编号继续，先取 status。

```powershell
.\bootstrap.ps1 -VerifyOnly
$run = node world.mjs new lake-house --style blank --seed 37011
node world.mjs doctor $run
node world.mjs audit --foss $run
node world.mjs build $run
node world.mjs preview $run --seconds 120
node world.mjs review $run --shot hero --hour 16.75 --time 3
node world.mjs edit $run --exposure 1.11
node world.mjs review $run --shot hero --hour 16.75 --time 3
node world.mjs status $run
node world.mjs space $run
```

长片开始前用 `space` 看卷余量和各任务上次登记的占用。用相同版本的短片先试渲，再以 `node world.mjs space $run --seconds 96 --reserve-gib 24` 预估新一整段的母版体积，按实际总时长替换 96。两种推算都不能代替持续检查实际空间。按需求为逐帧写入设置 `--reserve-gib`。预估还应留出编码、浏览器和归档空间。使用台账定位重复文件，严禁按统计量自动删除。

检查 work 中新旧目录及状态文件。仅改灯光时，场景与网格的检查点必须保留。必要时用 `node world.mjs resume $run` 从校验通过的检查点续作。禁止将上个项目的工件、录音、参数或输入带入新作品。

## 判定和交付

- 从 `manual/production.html` 读取三时钟、程序化建模与交互接口。`templates/sequence.json` 只演示 96 秒十个镜头与 18 秒连续段。固定起点时间以秒为准，逐帧检查连续段动作和摄影。任务书 02 的美术、人物、地点、内容和验收都留给新项目。
- 一次审片依次做灰模、`review $run --full`、源资产与实机同机位 `compare`、候选锁定后新选两处 `roam`，复查雨后、正午、夜景和低角度。记录问题所在帧、位置、复拍和回退结果。看图以当前对话中的原尺寸图和连续解码图为准。严禁仅凭自动检查判照片级。
- 临水样例先做单项 `node world.mjs variants $run --only meshopt`，再做 `node world.mjs variants $run`。核对离线解码失败时的实际回退原因、固定图与资源折返，检查 `variants.dir` 下的 `matrix.json` 和原图。不得按体积自动切换成候选。
- 临水预设运行 `node world.mjs check $run --faults --sequence`。极小 relay 另做 `--faults --manual`。在基准机单独跑 `benchmark $run --only routes` 和 `benchmark $run --only clock`，避开其他重负载。写清帧间隔口径、资源估算、冷启动、实测和未测项。小景性能不代替正式作品复测。
- 生成本地成品用 `node world.mjs deliver $run --version v1.0.0`，版本号按实际工程指定。先验证离线交互、整片播放、编码与成品文件范围，再判画质。定稿后先跑 `node world.mjs archive $run --dry-run --version v1.0.0`，核对来源、文件、免费硬上限与公开范围。未明确授权时不得进入 `finalize`。
- 经用户同意并核对后才可用 `node world.mjs finalize $run --approved v1.0.0` 归档并清理。使用 `node world.mjs restore lunar-relay --version v1.0.0` 取回已登记的极小样例，其他作品替换为指定短名和版本。无受信回执的机器必须独立确认完整主提交并传 `--pin`，核对工具版本后再执行取回的工程。详见 `manual/archive.html`。

临水预设还需检查 garment.json 的手腿、腰带、肩领、坐姿与道具结果。静态几何、可编辑动作及实机脚底有不同检查范围。记录插电、使用电池或读数缺失，切换供电时分开报告。工具链升级只在获得公开授权时使用 README 中的 release-kit 流程，不影响已有作品标签与素材分支。

临水样例还需核对动作采样点、每指握持间隙、座面与四肢。新版人像还查唇齿覆盖与相交、骨架下的网格坐标系、UV 和切线。遇到帧率骤降，按时间戳核对慢帧、供电、显卡频率与温度。保留复跑前后的数据，禁止只报最好结果，证据不足不要推断降频原因。实机完整复核会比较主衣料的线性颜色和桨入水、拖痕、落水口三组波源开关。只看事件表无法证明波纹确实写入着色器。修改 Blender 模型时按 README 的 adopt 流程单独登记原创变化，不能把生成器输出悄悄拷回覆盖手修。

临水复拍可执行 `node world.mjs review $run --full --wall -5.7755,2.273,-1.145,2.43,8.773`。检查侧移时同一墙面和投影的稳定性，另看 `reviewDefaults.windPairs` 指定的静物与飘动物。换场景后重新测量目标平面和区域。改动柱、托臂或账簿须复核源导出和优化网格的贴合、曲面和穿线孔。`check --faults` 会在断网浏览器中比较内嵌字体与源字的覆盖像素。若新文字由外部输入或运行时拼码产生，在项目的 `output` 里启用 `fullFont`，并复测字形和网页体积。


临水样例改动石阶和落叶后，从排水槽口低机位检查错缝、槽底落差、叶底阴影与邻近五金，同时核对导出前后的检测记录。`check --sequence` 会实际播放时间线，测试期间独占渲染负载，复核 `live.json` 的切点误差和最长帧。任何超限都先保留原始结果，再隔离负载复跑。


临水样例还需按实际袖片与肩肘动作检查折痕。复核船夫座板、鞋底和一个完整桨周期的十组接触，检查 Cycles 的 pilotPanels 与实机改裁相符。核对柳枝叶柄同摆，保留逆光及满风实机画面。多镜头预载会影响冷启动，复查首帧耗时与最长切镜间隔。抽样检验的范围见 README。
