# 第三方工具与素材

版本 1.0.0 的 [机器可读清单](THIRD_PARTY.json) 列出宿主工具、下载锁、编译输入、JavaScript 包、人物部件、表面贴图与可选转码组件。条目以这一版 Windows x64 的实际组合为准。软件、资产与观察照片分别处理。可离线浏览 [来源与用途](manual/sources.html)。

## 检查范围

| 位置 | 内容 |
| --- | --- |
| [宿主](build/host.lock.json) · [检查入口](build/check-host.ps1) | 19 项命令、编译器和运行时组件，包括 Git 自带的 OpenSSH 各程序。路径在本机解析，锁定发布页、版本、许可和摘要。 |
| [工具](tools.lock.json) · [来源](sources.lock.json) | 6 个执行目标和 8 份归档。保留本机构建说明，编译结果另有本地来源记录。 |
| [运行树](build/runtime.lock.json) | 核验程序、模块、数据、扩展、WASM 和安装后的包树。安装包散列与解压后的单文件散列分开。 |
| [依赖](package-lock.json) | 120 个依赖路径，其中 50 项是该平台的实际安装项。下载以锁中的 SRI 为准，包内文件另有树摘要。其余含跨平台条件依赖，未声称在本机全部加载。 |
| [素材](materials.lock.json) · [元数据](build/metadata.lock.json) | 预设所需的 43 个开放源文件。按文件登记发布者、作者、许可、出处和版本摘要。原始图像元数据按字节哈希准入。 |
| [运行许可](notices/) | KTX 路线随包附相关许可。Three.js 主库、Meshopt 另由已核验的安装目录读取实际许可，保存到对应离线网页及旁边的 THIRD_PARTY.txt。 |

## 实际组合

- Blender 5.2.6 LTS 的 bpy、Cycles CPU 和随附的 glTF 导出器，在隔离首选项中运行。MPFB 的代码和核心资产分别登记。只向指定预设提供 CC0 部件，工具包不含扩展安装包。原创成衣、绑定修整、动作、场景和程序纹理可见于 blender 与 presets。
- TypeScript、Three.js r188、Vite、glTF Transform、Khronos Validator 和 Playwright Core。Windows 实测浏览器选用 ungoogled-chromium 公开构建。主路径 WebGL 2，不调用云计算。宿主系统的驱动、图形栈和系统文字显示属于既有环境，包中没有复制系统字体或专有 SDK。
- [CPU 编码构建](build/cpu-codecs.sh) 采用 FFmpeg、x264、zlib，另有原生 AAC。只分发源代码适配与构建配方。未将 GPL 编码器可执行文件放入播放器或源码 ZIP。
- [CPU 纹理构建](build/cpu-textures.ps1) 单独编译 Basis Universal，关闭 OpenCL。未引入 KTX-Software 的可选解码部件。可选 KTX2 导出使用 Three.js 自带的 KTX2Loader、转码脚本和 WASM。加载器经 [构建钩子](lib/build.mjs) 内嵌。[胶合层](lib/basis-wrapper.mjs) 限定到核对过的版本，在不放宽脚本策略的情况下运行。变动在可重放源码中标明，原版依赖树不改写。只有对应候选需要这些二进制。
- 播放器的界面、茶签和楹联使用随 Blender 发行的 Noto Sans CJK SC Regular，2.004，Adobe，OFL-1.1。构建器保留源 WOFF2，按项目用字生成改名的 Quay Sans CJK SC 子集，保留在用字形、字形号、字距与字体替换规则，清除未选轮廓。子集沿用 OFL-1.1，网页内嵌许可、改动与版权信息。需要动态换字时可指定原字体。源和许可的摘要见 THIRD_PARTY.json 的 fonts，成品字体摘要见构建报告。横匾四字另用本项目原创笔画与浮雕。
- 日常导览拟音在本机按物理事件合成，不含外来配乐、录音或广告音轨。实拍参考只用于观察，不提取人物身份、像素或声音，也不复制进网页。所采用的开放材质逐件另行登记。

## 复核与更新

运行 `.\bootstrap.ps1 -VerifyOnly`，再对自己的项目运行 `node world.mjs audit --foss <运行号>`。以各条目的 `terms`、`source`、`digest` 或 `sha256` 核验。上游自带授权、版权通知及单项源码义务继续有效。本包没有把所有依赖改授同一许可。若另行分发制作工具或其修改版本，需要按对应许可同时提供所需通知与对应源码等内容。

引入新工具前先检查许可、费用、来源、可选插件和传递依赖，再在独立目录构建。未知条目先拒用，手工审查后才能更新清单。使用原版锁及对应标签回退。
