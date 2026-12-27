# 在离线签名之前发布桌面版和网页版

正常流程见[安卓签名说明](../android/README.md)。安卓正式包使用同一个发布证书。模拟器临时签名只用于隔离测试，不能用于发布或验证覆盖升级。

## 分阶段发布

只有在需要先发布两个 ZIP 时，才把 `.github/release.json` 的 `platforms` 设成 `["web", "windows"]`。保留成功的主分支构建的 `source`、`tag`、`run`，用该次安卓构建日志记录的 SHA-256 设置 `unsigned_apk_sha256`，移除上次签名字段。同步更新下载链接和中英文发布说明。

发布程序对照构建输入与两个 ZIP 的网页资源，只上传两个 ZIP 和校验清单。发布后回读校验。原生检查会运行 Windows 冒烟测试，明确跳过尚无安装包的安卓升级测试。

## 续发同一次构建的安卓包

1. 用原有 Windows 签名账户和本机签名脚本处理**相同构建**的安卓产物。核对安装包与签名库的摘要。不要重新初始化证书。只可上传签名后的公开 APK 文件。
2. 在同一标签下保留原来的 `source`、`tag` 和 `run`。移除 `platforms` 与 `unsigned_apk_sha256`。填入 `signed_apk_blob`、`signed_apk_sha256` 并设置 `add_android` 为布尔值 `true`。同步更新下载链接和发布说明。
3. 发布程序会验证证书、包名、版本、文件内容、标签指向及已发布 ZIP 的逐字节一致性。它会拒绝替换不同的 APK，保留两个 ZIP，更新校验清单与发布说明。若原发布已锁定，不要修改已有标签，应使用新版本。
4. 发布后查看原生检查结果，确认旧版覆盖升级、切换附点长音和返回常规读谱。发布下个新版本时去掉 `add_android`。

## Release integrity

The portable phase publishes only the two ZIPs and their checksums. Android is added only after offline signing, verification against the original build, and comparison of the existing release assets. The emulator test identity is disposable. It cannot validate an in-place production upgrade.
