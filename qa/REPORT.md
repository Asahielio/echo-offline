# Echo Offline 兼容性与本地识别验收

## 2.1.0-beta.2 发布前验证

[215 候选包验证](https://github.com/Asahielio/echo-offline/actions/runs/51891830784)中，两种 Windows 架构及 Android 15 的 48 段朗读均有输出，共 592 个参考词、58 次词级编辑，词错误率 9.80%。这次验收同时发现 Android 12 的旧版 WebView 91 无法启动识别，阻止了当轮发布。[Android 12 同机对照](https://github.com/Asahielio/echo-offline/actions/runs/51897368778/job/160455189243)中，WebView 91 下仍能自评、保存和回听。只更新系统 WebView 及其配套库后，原签名包在 WebView 120 下完成转写，旧记录和回听入口保留。公开下载复测结果以主分支的[验收报告](https://github.com/Asahielio/echo-offline/blob/main/qa/REPORT.md)为准。

## 2.1.0-beta.1 基线

2026-12-26 从 GitHub Release 匿名下载，校验 SHA-256 后运行。[Windows 原始运行记录](https://github.com/Asahielio/echo-offline/actions/runs/51874573011)包含两种架构和四个安装包的匿名下载检查。

| 运行环境 | 首句 | 后续中位数 | 后续 P95 | 实时率 | 内存采样峰值 |
|---|---:|---:|---:|---:|---:|
| Windows Server 2025 x64，Edge 159 | 3.97 s | 2.12 s | 3.69 s | 0.472 | 800 MiB |
| Windows 11 ARM64，Edge 159 | 3.41 s | 1.97 s | 3.32 s | 0.432 | 845 MiB |
| 本机 Android 15 ARM64 模拟器，WebView 124 | 4.75 s | 3.75 s | 7.01 s | 0.885 | 399 MiB |

三组都返回 48 段非空结果，整句完全匹配 20 段。592 个参考词中共 58 次词级编辑，WER 为 9.80%。安卓已进行过一次短预热，表中首句仅指本轮模型启动。原版首次未缓存的短测首句曾用 12.45 秒。

在本机模拟器上复现了 Android 15 系统栏遮挡和首次权限对话框中断跟读。主机有明显内存压力，未同时启动本机 Windows 虚拟机。另一次参数实验遇到首句超时，随后中止了本机重负载对比。该次中断不作为崩溃计数或性能样本。

## 读懂数字

- 选取 [LibriSpeech test-clean](https://www.openslr.org/12) 中 40 位朗读者的 40 句短句和 8 句长句，总计 229.975 秒。[样本说明和授权](fixtures/README.md)。未将字幕、参考答案或提示词送入模型。
- 基准由应用的 localSpeech 直接接收 16 kHz 单声道 PCM，计入模型启动与识别耗时。WAV 或 FLAC 读取、实时说话和等停顿的时间另计。首句之后的 47 段按最近秩计算 P95。实时率等于识别总秒数除以音频总秒数，越小越快。
- 每句先转小写、移除标点并保留词内撇号，独立计算插入、删除和替换次数，最后除以总参考词数。WER 不等于发音评分。样本是安静的英语朗读，不能推断嘈杂剧集、口音、蓝牙耳机或真实麦克风的表现。
- Windows 数字是测试用独立浏览器进程树加 Echo 进程工作集之和，包含共享页重复计数，不含自动打开的默认浏览器。CPU 取浏览器进程累计 CPU 时间差除以墙钟时间。安卓采样应用与独立 WebView 渲染进程的 PSS 之和。两种平台内存口径不可横向排名，采样也可能漏掉瞬时峰值。
- 桌面 EXE 是免安装程序。测试从启动 EXE 到本机网页，页面操作在全新临时浏览器配置中执行。Android 使用系统包管理器安装，测试原始签名包的用户界面。托管模拟器做批量识别时使用仅更换了签名的临时副本和同签名测试组件。临时密钥与测试组件均不随软件发布。
- 模拟输入用于验证停顿、识别和回听链路。未替用户关闭安全保护，未模拟 Windows SmartScreen、人手操作安卓浏览器下载提示或实体麦克风。安卓真机、实体 Windows 笔记本的温升与续航、Intel Mac 运行结果仍需单独测试。iOS 不在本轮范围内。

## 复测入口

[公开下载验收流程](../.github/workflows/verify-public.yml)检查校验值并按架构启动实际包。[发布流程](../.github/workflows/release.yml)在草稿阶段检查安装包，再同步已验收的文件。离线测试集仅用于测试，不在安装包中。使用 `python3 -IB qa/fixtures.py qa/fixtures/test-clean-48.zip voices` 可展开固定样本，评分入口为 `python3 -IB qa/score.py 本轮日志 voices`。
