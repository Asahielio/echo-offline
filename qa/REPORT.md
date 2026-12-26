# Echo Offline 2.1.0 Beta 2 兼容性与本地识别验收

[新版 Beta 3 的识别与播放对照](BETA3.md)

[公开下载](https://github.com/Asahielio/echo-offline/releases/tag/v2.1.0-beta.2) · [安装和使用](../INSTALL.md) · [发布时的代码与校验值](https://github.com/Asahielio/echo-offline/tree/v2.1.0-beta.2)

2026-12-26，构建 215。下面的数据来自 GitHub 公开下载的文件。另有发布前的故障复现和对照，单独标注。测试以一个人离线跟读为目标。

**结果概览**　两种 Windows 架构和六个安卓环境的 48 段安静朗读词错误率均为 9.80%。加噪对照为 16.05%。四组两小时测试分别完成了 400 次保存，均可再次打开记录并回听。Android 12 的旧版 WebView 91 需要更新才能转写。

## 使用建议

- **Windows** 选与电脑匹配的 x64 或 ARM64 程序。启动后保留控制台。建议使用 Edge，关闭重复标签和高负载应用。需要保留记录时，继续使用相同的浏览器配置和本机地址。
- **Android** 先用内置示例验证。Android 12 的 WebView 91 可以听读、回听和自评，但无法转写。遇到识别启动失败，先勾选保存录音，点自评并在记录中确认，再从官方渠道更新 Android System WebView。无需清空数据。Android 9 至 11 满足最低安装要求，本轮未实测。
- **算力紧张** 在设置里选「手动分析」，只对需要核对的录音做识别。只想听原声、回听和自评时选「省电」。自动识别会在空闲约 30 秒后释放模型，下次识别可能需要重新加载。
- **识别质量** 安静短句适合辅助校对。噪声、连读、专名和否定词容易影响判断。保留并回听原录音，勿将整句匹配率用作发音分数。

## 从公开下载到练习记录

[发布前的 16 项检查](https://github.com/Asahielio/echo-offline/actions/runs/51898834272)通过后，重新打开公开页面，匿名下载四个安装包、校验清单、安装说明及三份授权文件。四个安装包逐字节比对发布标签的备用下载，SHA-256 全部相符。另核验了两种 Windows PE 架构、Mac 通用二进制与本地签名、Android 原签名和 22 个内置资源。发布流程在 Apple 芯片上做过[基本运行验证](https://github.com/Asahielio/echo-offline/actions/runs/51898834272/job/160457259504)，未在 Intel Mac 启动应用。

- Windows 免安装程序从公开地址下载后无参数启动，确认本机服务可访问，再用独立浏览器配置操作页面。Edge 159 使用 48 段语音。另在 x64 系统用 Chrome 159、在 ARM64 系统用 x64 程序分别跑 4 段冒烟测试。练习、回听、文本导出、重复启动、服务中断恢复和同浏览器配置的升级均经过检查。升级保留了笔记和用户选择保存的录音，音频逐字节一致。
- Android 安装未经修改的发布 APK，依次测试免授权听原声、0.8 倍速、授权、静音停止、系统文件选择器导入 WAV、本地转写、自评与重启查记录。六个环境均显示同一句英文转写。签名包日志覆盖 [12](https://github.com/Asahielio/echo-offline/actions/runs/51900941606/job/160464013184)、[12L](https://github.com/Asahielio/echo-offline/actions/runs/51900941606/job/160464013316)、[13](https://github.com/Asahielio/echo-offline/actions/runs/51900941606/job/160464013437)、[14](https://github.com/Asahielio/echo-offline/actions/runs/51900941606/job/160464013467)、[15](https://github.com/Asahielio/echo-offline/actions/runs/51900941606/job/160464013435) 和 [16](https://github.com/Asahielio/echo-offline/actions/runs/51900941606/job/160464013374)。Android 15 还验证了从 Beta 1 覆盖升级，Android 16 验证了拒绝麦克风后重新授权。
- 在同一台隔离的 Android 12 模拟器上，先用旧版 WebView 91 保存录音和自评，再仅更新系统 WebView 和配套共享库。原应用未重新安装。WebView 120 下能够识别，重启后有两条记录，原录音的回听入口仍在。测试用组件来自另一份官方 Google APIs 镜像，在隔离环境校验过包名、版本与签名，不随应用分发。这里只给出实测组合，无法据此划定 WebView 的精确最低版本。
- [匿名校验和回归检查](https://github.com/Asahielio/echo-offline/actions/runs/51900941606/job/160464013140)覆盖 20 个有效与 20 个无效 WAV 输入、音量与采样率、存储失败及重试、双击保护、取消识别、空闲释放和迟到的后台事件。

## 离线识别与资源占用

固定样本共 48 段，40 位朗读者，592 个参考词，音频总长 229.975 秒。每个表格链接指向该行的原始日志。首句包括本轮模型启动，后续统计排除首句。CPU 平均核数只计算识别区间，1.00 表示平均使用一个逻辑核心。Windows 和 Android 的内存统计方式不同，见下文。

| 环境及验证日志 | 首句 | 后续中位数 | 后续 P95 | 实时率 | CPU 平均核数 | 内存采样峰值 |
|---|---:|---:|---:|---:|---:|---:|
| [Windows Server 2025 x64 · Edge 159](https://github.com/Asahielio/echo-offline/actions/runs/51900941606/job/160464013113) | 3.11 s | 1.88 s | 3.05 s | 0.408 | 1.02 | 859 MiB |
| [Windows 11 ARM64 · Edge 159](https://github.com/Asahielio/echo-offline/actions/runs/51900941606/job/160464013194) | 3.31 s | 1.95 s | 3.30 s | 0.430 | 1.02 | 861 MiB |
| [Android 12 · WebView 120](https://github.com/Asahielio/echo-offline/actions/runs/51902139798/job/160470514658) | 4.22 s | 1.73 s | 2.89 s | 0.387 | 0.98 | 411 MiB |
| [Android 12L · WebView 120](https://github.com/Asahielio/echo-offline/actions/runs/51900941606/job/160464013310) | 7.89 s | 2.68 s | 4.29 s | 0.605 | 0.97 | 402 MiB |
| [Android 13 · WebView 109](https://github.com/Asahielio/echo-offline/actions/runs/51900941606/job/160464013170) | 10.22 s | 2.42 s | 3.88 s | 0.548 | 0.96 | 409 MiB |
| [Android 14 · WebView 113](https://github.com/Asahielio/echo-offline/actions/runs/51900941606/job/160464013243) | 4.66 s | 1.67 s | 2.86 s | 0.379 | 0.98 | 404 MiB |
| [Android 15 · WebView 124](https://github.com/Asahielio/echo-offline/actions/runs/51900941606/job/160464013073) | 4.04 s | 1.65 s | 2.91 s | 0.379 | 0.99 | 400 MiB |
| [Android 16 · WebView 133](https://github.com/Asahielio/echo-offline/actions/runs/51902139798/job/160470516697) | 12.26 s | 2.41 s | 3.93 s | 0.579 | 0.90 | 454 MiB |

在这组设备上，八个环境的 48 段均返回非空结果，词错误率均为 9.80%。Windows 两个原生架构的后续单句中位数为 1.88–1.95 秒。Android 模拟器加载模型的首句为 4.04–12.26 秒，后续中位数为 1.65–2.68 秒。首次启动明显较慢。测试机速度、系统版本和 WebView 同时变化，不能只凭表中数字给系统版本排名。

两台 Windows 机器上，单独统计 Echo 服务进程时的采样峰值为 56–57 MiB，主要开销在浏览器与识别模型。两次自动释放均确认识别线程已退出。浏览器仍会保留页面和缓存，不会立刻将全部工作集交还系统。

**影片实测**　十组播放包含两种 Windows 原生架构、Chrome、ARM 上运行 x64 程序和六个安卓环境。普通逐句暂停在 2.014–2.025 秒。角色接话暂停在 2.413–2.431 秒，均早于 2.500 秒的下一个人声。继续播放时以 0.8 倍速停在 5.313–5.329 秒。使用短片和带说话人标注的 VTT 验证，未使用用户剧集或真人声纹。

### 噪声对照

[Windows x64](https://github.com/Asahielio/echo-offline/actions/runs/51900941606/job/160464013113) 与 [Android 15](https://github.com/Asahielio/echo-offline/actions/runs/51900941606/job/160464013073) 都用相同的 48 段输入复测，单独加入固定种子的均匀噪声，目标信噪比为 15 dB。两组结果一致。

| 输入 | 非空结果 | 词级编辑 | 词错误率 | 完全一致 | 短句 / 长句完全一致 |
|---|---:|---:|---:|---:|---:|
| 安静朗读 | 48 / 48 | 58 | 9.80% | 20 / 48 | 19 / 40 · 1 / 8 |
| 人工加噪 | 48 / 48 | 95 | 16.05% | 11 / 48 | 10 / 40 · 1 / 8 |

加噪后词错误率增加 6.25 个百分点。和上个版本相比，安静朗读的词错误率持平。本次重点改善了能否正常录音、识别、保存和恢复。人工加噪不代表多人抢话、背景音乐、回声或真实剧集环境。

## 两小时单人使用

每组使用全新练习库，按实际时间做 40 轮。每轮播放 10 句内置示范，用相同的示范 WAV 触发导入和转写，检查回听已开始，点自评保存，随后等模型自动释放。每轮选择其中 5 句保留录音。重复使用固定句子可以检查保存上限和资源回收，不能将 400 次转写视为 400 个独立语音样本。转写非空不等于内容完全正确。长测没有连续占用实体麦克风。

| 环境及日志 | 时长 | 保存 / 有转写 | 模型释放 | 前五轮空闲中位数 | 末五轮空闲中位数 | 采样峰值 | 全程平均核数 |
|---|---:|---:|---:|---:|---:|---:|---:|
| [Windows Server 2025 x64](https://github.com/Asahielio/echo-offline/actions/runs/51900941606/job/160464012886) | 120.1 分钟 | 400 / 400 | 40 次 | 233.0 MiB | 214.0 MiB | 895.0 MiB | 0.103 |
| [Windows 11 ARM64](https://github.com/Asahielio/echo-offline/actions/runs/51900941606/job/160464013098) | 120.1 分钟 | 400 / 400 | 40 次 | 189.0 MiB | 199.0 MiB | 961.0 MiB | 0.103 |
| [Android 15 · 2.42 GiB](https://github.com/Asahielio/echo-offline/actions/runs/51900941606/job/160464013051) | 120.1 分钟 | 400 / 400 | 40 次 | 145.8 MiB | 153.0 MiB | 398.4 MiB | 0.151 |
| [Android 15 · 1.93 GiB](https://github.com/Asahielio/echo-offline/actions/runs/51914471365/job/160509901334) | 120.1 分钟 | 400 / 400 | 40 次 | 121.0 MiB | 124.7 MiB | 366.9 MiB | 0.135 |

每组都完成了 400 次听原声、识别、启动回听和保存，40 次按预期释放模型。每句最多保留最近 3 份录音，最后留下 5 × 3 = 15 份。Windows 刷新页面、Android 重启应用后验证 400 条记录、15 份录音和一次成功回听。Windows 长测使用启动参数跳过自动拉起默认浏览器，使用独立 Edge 会话。关闭会话后，x64 与 ARM64 的本机服务分别在 180 秒和 185 秒后退出，端口释放。

全程 CPU 统计包含听读和停顿，低于前表的连续识别区间。Windows 用独立 Edge 进程的累计 CPU 变化，内存加计 Echo 服务。Android 用应用和独立渲染进程的累计 CPU 时间与 PSS。间隔采样可能漏掉短时峰值。首尾各取 5 轮的末次空闲采样中位数。小幅波动不能单独证明或排除内存泄漏。

### 安卓可见内存与小屏

第一次 Android 15 长测请求 2048 MiB，模拟器内核实际报告 2,532,420 KiB，约 2.42 GiB。按内核实测值记录。[Android 模拟器的内存下限逻辑](https://android.googlesource.com/platform/external/qemu/+/emu-master-dev/android/android-emu/android/main-common.c#1250)会在部分系统映像上调高请求值。后续用模拟器的低内存选项，启动后先核对屏幕、密度与内核可见总内存，再执行测试。

另一组 [720 × 1600 安卓测试](https://github.com/Asahielio/echo-offline/actions/runs/51914471365)实测密度为 320 dpi，竖屏网页视口为 360 × 712，旋转后为 736 × 312。系统可见内存约 1.93 GiB。[原签名包覆盖升级](https://github.com/Asahielio/echo-offline/actions/runs/51914471365/job/160509902037)保留了旧记录，导入和转写成功。在另一台同配置的[识别测试机](https://github.com/Asahielio/echo-offline/actions/runs/51914471365/job/160509933935)上，48 段全部有转写，词错误率 9.80%，首句 3.44 秒，后续中位数 1.70 秒，P95 为 2.74 秒，CPU 平均 0.98 核，应用和渲染进程的 PSS 合计采样峰值 389.6 MiB。另一次两小时长测的采样峰值为 366.9 MiB，两次负载不同。

[首次小屏长测](https://github.com/Asahielio/echo-offline/actions/runs/51914471365/job/160507041353)发现干净模拟器仍然存在 Wi-Fi 默认路由，测试在安装 Echo 前停止。重新创建的模拟器通过离线条件检查后才开始计时。四组长测合计约八小时、1,600 次保存和 160 次模型释放。结果不覆盖实机热量、电池消耗、外接耳机或持续录音。

## 安卓故障复现与修复依据

### 安卓首次使用和升级

1. 使用全新模拟器，开启飞行模式，禁用移动数据和 Wi-Fi，确认没有通过 Wi-Fi、蜂窝网络或以太网的默认路由。安装前检查 APK、签名证书和权限清单。主程序只有录音及修改音频设置权限，测试程序不在发行包内。
2. 在原签名包里打开示例，不授权麦克风先播放一次，再切换到 0.8 倍速播放。测试首次允许、无声自动停止和拒绝后的提示。用系统文件选择器导入安装包自带第三句的 WAV，检查识别结果包括 leave 或 notebook，再自评、彻底退出并重新打开记录。
3. 覆盖安装另用 Android 15。从上个公开版本写入一条自评，重启核对数量，保留数据安装新版。完成第二条练习后须能查到两条记录，且原自评类型未变。未在个人设备上执行降级或清空应用数据。
4. 安装在另一台模拟器的测试副本只更换签名。用同签名测试程序验证 48 段识别、音频流、保存及释放。另起进程模拟渲染器被终止，确认等待期间不会循环重启，点恢复后可看到已保存的笔记和回听入口。恢复测试单独执行，避免把人为造成的退出计作正常使用崩溃。
5. 影片测试使用仓库内的 [6 秒双人对白和角色字幕](fixtures/README.md)。检查画面实际前进，在 2.020 秒附近停住，选择角色后在 2.420 秒附近暂停，且不越过第二个人的起音 2.500 秒。点开目标句后按 0.8 倍速播放到 5.320 秒。每次暂停后再观察 650 毫秒，检查没有自动跳到下一句。想练特定人物，请提供带名字的字幕。未对演员做声纹识别。

### 记录按钮与旧版 WebView

先前保存动作在错误处理范围外生成记录编号。某些旧环境缺少该接口，出错后页面仍然处于保存中。现在通过浏览器已有的随机字节接口生成本地编号，准备或写入失败时保留录音并解锁重试。[保存回归用例](save.cjs)覆盖缺少新接口、编号生成失败、写入失败和重复点击。

[Android 12 原签名包日志](https://github.com/Asahielio/echo-offline/actions/runs/51888561366/job/160424354148)表明 WebView 91 可以播放、调整倍速、完成麦克风授权并选择录音，但旧版识别线程动态创建函数时被拒绝。[相同环境的隔离对照](https://github.com/Asahielio/echo-offline/actions/runs/51888561366/job/160424354141)显示，页面创建的两种线程都可以运行微型 WebAssembly 模块，动态函数均被阻止。构建 215 已改为静态接口，但在 [WebView 91 的实测](https://github.com/Asahielio/echo-offline/actions/runs/51891830784/job/160435977326)中，模型初始化仍然失败。应用保留了明确的失败提示、回听与自评。本次未将这组失败算进识别成功的环境。

参考 [Emscripten 对动态执行与静态绑定的说明](https://emscripten.org/docs/tools_reference/settings_reference.html#dynamic-execution) 和 [CSP 对脚本与 WebAssembly 的区分](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src)。工程固定了浏览器识别库版本，用[静态函数](../src/portable/static-bindings.js)处理参数、返回值和释放。构建时检查原始线程脚本与内嵌 WebAssembly 摘要，模型和识别器字节码不变。[单元检查](bindings.cjs)禁用了动态执行。对照中使用过的临时加载上下文没有带入发行包。

### 测性能时也要检查测试工具

Android 14 的一次故障伴随渲染进程异常退出。[禁用内存采样的对照](https://github.com/Asahielio/echo-offline/actions/runs/51882411594/job/160404639922)能完成两次播放。[改为仅读本地内存统计的对照](https://github.com/Asahielio/echo-offline/actions/runs/51882831534)与无采样组均通过。现有数据提示采样方式会影响复现，无法仅凭这组结果确定具体的原生崩溃根因。依据 [Android 14 源码](https://github.com/aosp-mirror/platform_frameworks_base/blob/android-14.0.0_r1/services/core/java/com/android/server/am/ActivityManagerService.java#L10896)，使用 `dumpsys meminfo --local`，避免主动向被测渲染器发起内存转储回调。

另一次 Android 14 运行记录显示依赖进程退出，系统回收了依赖它的进程。[原始退出记录](https://github.com/Asahielio/echo-offline/actions/runs/51885208253/job/160413679216)和[新模拟器复测](https://github.com/Asahielio/echo-offline/actions/runs/51885208253/job/160415839020)分别保留。根据 [Android 的退出分类](https://developer.android.com/reference/android/app/ApplicationExitInfo#REASON_DEPENDENCY_DIED)，正常签名测试同时检查依赖退出、崩溃和无响应记录。单轮复测通过不能证明所有设备永远不会遇到同一问题。

### 公开下载后的两项补测

首次公开下载复测中，[Android 12 的测试脚本下载](https://github.com/Asahielio/echo-offline/actions/runs/51900941606/job/160464013299)遇到 HTTP 503，安装包已通过校验。[Android 16 的 48 段识别](https://github.com/Asahielio/echo-offline/actions/runs/51900941606/job/160464013392)完成后，性能统计读到进程退出时留下的表头，没能形成完整报告。这两项当时均未计为通过。

现在按时间、进程号、内存和 CPU 时间筛除并报告不完整采样。若有效样本不足，或进程在测量中更换，就报错停止统计。[回归用例](test_samples.py)检查退出边界、不可用的区间、进程变化及长测统计。Android 12 的首次补测在准备临时系统组件时中断。表中的 Android 12 和 16 来自[补测成功记录](https://github.com/Asahielio/echo-offline/actions/runs/51902139798)，两项使用与原测试相同的发布文件。随后还单独重试了原流程中的两项失败任务，[原公开下载流程的 18 项均已通过](https://github.com/Asahielio/echo-offline/actions/runs/51900941606)。

## 录音通道和识别参数的对照实验

旧版的两个故障先后发生。系统弹出首次授权对话框时，页面收到暂停回调，取消了正在等待的录音。修正生命周期后，部分 WebView 仍报 `NotReadableError`。

[录音输入对照日志](https://github.com/Asahielio/echo-offline/actions/runs/51878389332/job/160391704221)记录了第二个故障。Android 15 的原生 AudioRecord 每次成功读取 1024 帧。只声明录音权限时，WebView 的降噪、关闭处理、默认三种方式都无法启动。补充[音频设置权限](https://developer.android.com/reference/android/Manifest.permission#MODIFY_AUDIO_SETTINGS)后，三种方式都成功打开。那轮首页自动化未通过，日志只用于输入对照。发布包使用原签名，仍由用户决定是否授权录音，不申请联网权限。不授权也能选择本地短 WAV。

在同一台托管 Android 15 模拟器上做过[识别参数对照](https://github.com/Asahielio/echo-offline/actions/runs/51877020773/job/160387234603)。只在测试进程中调整搜索参数，没有替换模型文件。

| max-active / beam / lattice-beam | 词错误数 | WER | 后续中位数 | 后续 P95 | 峰值 PSS |
|---|---:|---:|---:|---:|---:|
| 3000 / 10 / 2，保留 | 58 | 9.80% | 1.903 s | 3.415 s | 407.3 MiB |
| 1350 / 8 / 1.8，试验 | 59 | 9.97% | 1.883 s | 3.251 s | 405.2 MiB |

收窄搜索只节省约 2 MiB，中位数相差 20 ms，增加一次词级编辑。两轮有先后顺序、缓存不同，差值不足以证明稳定提速。保留原参数。对低内存设备，优先使用「设置 → 识别方式 → 手动分析」，只在要看转写时点「本地识别」。只想听读和回听时可选「省电」。

长句有更多词，一个词误识别就会影响整句结果。练习时先复听低把握词、否定词和专名，避免用整句匹配判定发音好坏。

## 2.1.0-beta.1 基线

2026-12-26 从 GitHub Release 匿名下载，校验 SHA-256 后运行。[Windows 原始运行记录](https://github.com/Asahielio/echo-offline/actions/runs/51874573011)包含两种架构和四个安装包的匿名下载检查。

| 运行环境 | 首句 | 后续中位数 | 后续 P95 | 实时率 | 内存采样峰值 |
|---|---:|---:|---:|---:|---:|
| Windows Server 2025 x64，Edge 159 | 3.97 s | 2.12 s | 3.69 s | 0.472 | 800 MiB |
| Windows 11 ARM64，Edge 159 | 3.41 s | 1.97 s | 3.32 s | 0.432 | 845 MiB |
| 本机 Android 15 ARM64 模拟器，WebView 124 | 4.75 s | 3.75 s | 7.01 s | 0.885 | 399 MiB |

三组都返回 48 段非空结果，整句完全匹配 20 段。592 个参考词中共 58 次词级编辑，WER 为 9.80%。安卓已进行过一次短预热，表中首句仅指本轮模型启动。原版首次未缓存的短测首句曾用 12.45 秒。

在本机模拟器上复现了 Android 15 系统栏遮挡和首次权限对话框中断跟读。主机有明显内存压力，未同时启动本机 Windows 虚拟机。另一次参数实验遇到首句超时，随后中止了本机重负载对比。该次中断不作为崩溃计数或性能样本。

## 统计方法与局限

- 选取 [LibriSpeech test-clean](https://www.openslr.org/12) 中 40 位朗读者的 40 句短句和 8 句长句，总计 229.975 秒。[样本说明和授权](fixtures/README.md)。未将字幕、参考答案或提示词送入模型。
- 基准由应用的 localSpeech 直接接收 16 kHz 单声道 PCM，计入模型启动与识别耗时。WAV 或 FLAC 读取、实时说话和等停顿的时间另计。首句之后的 47 段按最近秩计算 P95。实时率等于识别总秒数除以音频总秒数，越小越快。
- 每句先转小写、移除标点并保留词内撇号，独立计算插入、删除和替换次数，最后除以总参考词数。WER 不等于发音评分。样本是安静的英语朗读，不能推断嘈杂剧集、口音、蓝牙耳机或真实麦克风的表现。
- Windows 的内存数字是测试用独立浏览器进程树加 Echo 进程工作集之和，包含共享页重复计数，不含自动打开的默认浏览器。CPU 取浏览器进程累计 CPU 时间差除以墙钟时间。安卓采样应用与独立 WebView 渲染进程的 PSS 之和。两种平台内存口径不可横向排名，采样也可能漏掉瞬时峰值。
- 桌面 EXE 是免安装程序。测试从启动 EXE 到本机网页，页面操作在全新临时浏览器配置中执行。Android 使用系统包管理器安装，测试原始签名包的用户界面。托管模拟器做批量识别时使用仅更换了签名的临时副本和同签名测试组件。临时密钥与测试组件均不随软件发布。
- 模拟输入用于验证停顿、识别和回听链路。未替用户关闭安全保护，未模拟 Windows SmartScreen、人手操作安卓浏览器下载提示或实体麦克风。安卓真机、实体 Windows 笔记本的温升与续航、Intel Mac 运行结果仍需单独测试。iOS 不在本轮范围内。

## 复测入口

[公开下载验收流程](../.github/workflows/verify-public.yml)检查校验值并按架构启动实际包。[发布流程](../.github/workflows/release.yml)在草稿阶段检查安装包，再同步已验收的文件。离线测试集仅用于测试，不在安装包中。在仓库根目录运行 `python3 -IB qa/test_samples.py` 可以离线检查统计逻辑。使用 `python3 -IB qa/fixtures.py qa/fixtures/test-clean-48.zip voices` 可展开固定样本，评分入口为 `python3 -IB qa/score.py 本轮日志 voices`。
