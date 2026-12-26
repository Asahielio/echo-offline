# 构建 Echo Offline 2.1.0-beta.2

## 可信输入

使用 Apple 芯片 Mac、Xcode Command Line Tools、系统的 Python 3 和压缩工具。构建目录放在不与 iCloud 同步的临时位置。所需归档及校验值见 [dependencies.sha256](src/portable/dependencies.sha256)。

| 文件 | 获取方式 |
| --- | --- |
| go3.zip | [Go 1.27.5 darwin-arm64](https://proxy.golang.org/golang.org/toolchain/@v/v0.0.1-go1.27.5.darwin-arm64.zip) |
| vosk.tgz | [vosk-browser 0.0.8](https://registry.npmjs.org/vosk-browser/-/vosk-browser-0.0.8.tgz) |
| LICENSE | 仓库根目录的 Apache 2.0 许可 |
| model.tar.gz | 先校验 [首版 Android 安装包](https://github.com/Asahielio/echo-offline/releases/tag/v2.1.0-beta.1)，再提取其中的 assets/model.tar.gz。模型为 Vosk small en-us 0.15，沿用原归档，摘要固定 |

构建脚本 prepare.py 会校验原始识别线程与内嵌 WebAssembly 模块的摘要。static-bindings.js 使用固定函数连接 JavaScript 和模型，无需动态执行 JavaScript 字符串。升级 vosk-browser 时请先检查绑定的类型转换、参数数量、内存回收和线程策略，再重新跑完整识别测试。

### 复用当前已签名的 APK 构建桌面版

从项目根目录运行下列命令。脚本下载表中的 Go 及 vosk-browser，核对摘要，核对仓库源码生成的全部站点资源和指定 APK 内的资源逐字节一致，再交叉编译和本地签名。使用全新的临时目录。

```bash
(cd downloads && shasum -a 256 -c SHA256SUMS)
work=$(mktemp -d)
apk="$PWD/downloads/Echo-Android.apk"
cd src
bash portable/bundle-desktop.sh "$work" "$apk"
```

### 在本机重新构建安卓端

需要已审查的 JDK 21、Android SDK Platform 35、Build Tools 35.0.0，以及设置好的 JAVA_HOME 和 ANDROID_SDK_ROOT。将自己的签名目录设为 ECHO_SIGNING_DIR。签名目录应位于仓库之外，包含别名为 echo 的 beta.p12 和仅自己可读的 beta.secret 密码文件。脚本不会自动创建、复制或上传密钥。自行签名的版本不能直接覆盖官方测试包，请使用独立模拟器或独立包名。

把表中四个输入放入全新工作目录，在 src 下执行以下命令。

```bash
bash portable/bootstrap.sh "$work"
python3 -IB portable/prepare.py "$work"
bash portable/android.sh "$work"
```

安卓产物为工作目录里的 Echo.apk。Beta 2 的正式测试包 versionCode 为 215，高于上一版的 210 和此前的候选包。如果要生成全平台文件，可在 bootstrap 后执行 `bash portable/package.sh "$work"`。产物和 SHA256SUMS 写入仓库根目录的 dist。仅分发本次生成并通过校验的包，不要分享整个工作目录。

## 发布与撤回

现有仓库的发布流程绑定版本说明文件。手动触发只生成待验收草稿。main 上对应版本说明的提交会先构建，检查资源一致性和 macOS 启动，再以发布身份回下载草稿的九个文件，逐字节核对。Windows 与安卓测试机只接收本次运行内的已校验安装包和摘要，不授予仓库写权限。中转文件保留一天。所有检查通过、main 仍指向同一次提交后，流程才会以快进提交同步三个桌面包和摘要，最后公开预发布版。版本号、Android versionCode、工作流的版本值与触发路径要一同更新。发布后的版本不覆盖，需要修订请递增版本并保留原安装包。

Android 升级前先备份可导出的文字记录。保留相同签名。回退时不卸载用户应用、不清理学习数据，优先用更高 versionCode 发布包含修复的包。
