# 构建 Echo Offline 2.1.0-beta.6

## 可信输入

使用 Apple 芯片 Mac、Xcode Command Line Tools、系统的 Python 3 和压缩工具。构建目录放在不与 iCloud 同步的临时位置。所需归档及校验值见 [dependencies.sha256](src/portable/dependencies.sha256)。

| 文件 | 获取方式 |
| --- | --- |
| go3.zip | [Go 1.27.5 darwin-arm64](https://proxy.golang.org/golang.org/toolchain/@v/v0.0.1-go1.27.5.darwin-arm64.zip) |
| LICENSE | 仓库根目录的 Apache 2.0 许可 |
| 离线识别资源 | [SHA-256 清单](src/portable/runtime.sha256) 固定六个文件。可从已验证的本版 APK 提取，也可用下方的原始导出生成 |

英语 [Moonshine Tiny](https://huggingface.co/onnx-community/moonshine-tiny-ONNX/tree/a6da1241cd305dcd64eab1edbd615f2bb9aabb95) 使用固定提交的 8 位量化编码器和合并解码器。音频为 16 kHz、有符号 16 位单声道。Worker 只接收 PCM 和请求号，不接收台词、单词提示或角色名。单线程 [ONNX Runtime Web 1.22.0](https://www.npmjs.com/package/onnxruntime-web/v/1.22.0) 只使用 WASM。模块、词表、模型和示例均从同一设备加载。图、运行时和词表的校验值会在打包时再次核对。许可见 NOTICE。

### 从上游文件生成识别资源

在仓库根目录操作。脚本只读本地文件。把 [npm 官方压缩包](https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.22.0.tgz) 存为 ort.tgz，将上面固定提交的 tokenizer.json、onnx/encoder_model_quantized.onnx、onnx/decoder_model_merged_quantized.onnx 以原文件名平铺到同一个目录。脚本检查归档，按固定编号生成解码词表，校验最终文件。也可以用已验签的发布 APK。

~~~bash
work=$(mktemp -d)
python3 -IB src/portable/assets.py --sources "$HOME/Downloads/echo-inputs" "$work"
# 或者用已有 APK 代替上面一行
# python3 -IB src/portable/assets.py --apk downloads/Echo-Android.apk "$work"
~~~

### 复用当前已签名的 APK 构建桌面版

从项目根目录运行下列命令。脚本下载表中的 Go 工具链并提取 APK 的识别资源，核对摘要，核对仓库源码生成的全部站点资源和指定 APK 内的资源逐字节一致，再交叉编译和本地签名。使用全新的临时目录。

```bash
(cd downloads && shasum -a 256 -c SHA256SUMS)
work=$(mktemp -d)
apk="$PWD/downloads/Echo-Android.apk"
cd src
bash portable/bundle-desktop.sh "$work" "$apk"
```

### 在本机重新构建安卓端

完成上面生成识别资源的步骤，在同一终端下继续。将核对过的 go3.zip 放入工作目录。使用 JDK 21、Android SDK Platform 35 和 Build Tools 35.0.0，设置 JAVA_HOME、ANDROID_SDK_ROOT。ECHO_SIGNING_DIR 指向仓库外的私有目录，包含别名 echo 的 beta.p12 和对应的 beta.secret。请用自己的密钥。个人签名无法覆盖安装公开测试版。勿提交签名目录。

~~~bash
cp LICENSE "$work/"
cd src
bash portable/bootstrap.sh "$work"
python3 -IB portable/prepare.py "$work"
bash portable/android.sh "$work"
~~~

安卓产物为工作目录里的 Echo.apk。Beta 6 的正式测试包 versionCode 为 219。上一版为 218。如果要生成全平台文件，可在 bootstrap 后执行 `bash portable/package.sh "$work"`。产物和 SHA256SUMS 写入仓库根目录的 dist。仅分发本次生成并通过校验的包，不要分享整个工作目录。

## 发布与撤回

现有仓库的发布流程绑定版本说明文件。手动触发只生成待验收草稿。main 上对应版本说明的提交会先构建，检查资源一致性和 macOS 启动，再以发布身份回下载草稿的九个文件，逐字节核对。Windows 与安卓测试机只接收本次运行内的已校验安装包和摘要，不授予仓库写权限。中转文件保留一天。所有检查通过、main 仍指向同一次提交后，流程才会以快进提交同步三个桌面包和摘要，最后公开预发布版。版本号、Android versionCode、工作流的版本值与触发路径要一同更新。发布后的版本不覆盖，需要修订请递增版本并保留原安装包。

Android 升级前先备份可导出的文字记录。保留相同签名。回退时不卸载用户应用、不清理学习数据，优先用更高 versionCode 发布包含修复的包。


## 可选的桌面单句复核

只对听不准的短句使用。应用内和命令行共用 tools/recheck.py。桌面端需要本机已有可信的 Python 虚拟环境、NumPy、[faster-whisper 1.2.1](https://github.com/SYSTRAN/faster-whisper/tree/v1.2.1) 和 CTranslate2 4.8.1。安装包不含这些依赖。安卓无需安装。运行前请先确认电脑还有足够内存。

使用已下载的 Systran/faster-whisper-small 快照 `536b0662742c02347bc0e980a01041f333bce120`。默认读取标准 Hugging Face 缓存，也可用 `--model` 指向仅含 model.bin、config.json、vocabulary.txt 和 tokenizer.json 的目录。工具会核对四个文件的 SHA-256。缺少文件时直接退出。

### 在应用内启用

1. 只用自己信任、保存在本机且他人不可写的 Python 虚拟环境。根目录包含 pyvenv.cfg，Mac 下有 bin/python，Windows 下有 Scripts/python.exe。依赖实际安装在该环境的 site-packages 内。程序以隔离模式启动，不执行 .pth 或用户启动脚本。
2. 在下列位置建立 UTF-8 纯文本文件 venv.txt，只写上述虚拟环境根目录的绝对路径一行，不加引号。也可为 Echo 进程设置环境变量 ECHO_REVIEW_ENV，优先级高于配置文件。
   - macOS 使用 `~/Library/Application Support/EchoEnglish/Review/venv.txt`
   - Windows 使用 `%APPDATA%\EchoEnglish\Review\venv.txt`
3. 应用只找当前用户默认缓存里的上述快照。退出旧版，打开新版，导入短 WAV，点「高精度复核」。成功后原结果保留，可另选词回听。要停用，移除该配置并取消对应的环境变量，内置转写仍可用。

桌面服务只接受来自同一本机页面的请求。通过进程管道传递当前单句音频，不传参考文本。每次最多 15 秒音频，只启动一个单线程 INT8 任务，超时 45 秒。模型按次加载，内存有限时建议只用内置转写。应用不会为你安装依赖、下载模型或调用远端服务。缺环境、版本不符、时间戳不可靠或没听清时，改用原声核对。Windows 的可选环境需另行实测。

### 命令行单独使用

在仓库根目录运行，输入自己的 16 kHz 单声道 PCM16 WAV，时长 0.25 到 15 秒。

```sh
python3 -I tools/recheck.py take.wav
python3 -I tools/recheck.py longer.wav --range 0.65 3.10
```

第二条命令只识别第 0.65 至 3.10 秒。首次为空时才各多听最多 650 毫秒，用词的中点过滤相邻台词。原文件需保留相应余量。英文结果仅输出到当前终端，注意终端的历史和日志。不会写回学习记录。只使用本地 CPU 单线程 INT8，处理完一条即退出。词时间可能偏移，背景音可能被当成台词，请对照原声确认。
