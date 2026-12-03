# 吞噬黑洞 · Unity 老城区原型

用团结编辑器 1.11.2（2022.3.62t19）打开。从仓库根目录运行 `node tools/export-unity-town.cjs` 生成地图和音效。打开 `unity/`，等资源导入后选择 **BlackHole → Open Old Town**。将 Game 视图设为 390 × 844 或 9:16，按 Play。按住鼠标拖动，也可用 WASD 或方向键。

地图位置、网格、可吞尺寸、路线和脚本机关从现有 Cocos 工程导出，文件写入 `Assets/Resources/Generated/`。美术采用暖色斜照、柔和接触阴影、低对比度路面颗粒、分层洞口与近地裁切。可见模型按共用网格提交，着色和阴影用简单的自定义着色器。

在有图形设备的编辑器中构建时会自动导出地图 PNG，也可手动运行 **BlackHole → Export Map PNGs**。图片写入仓库的 `map-previews/unity/`。目前已接入老城区，`town.png` 沿用现版俯视图的区域名、机关和吞噬门槛图例，`town-game.png` 使用团结版实际材质和开局镜头渲染全图，沿用 390 × 844 设计视口的像素比例。标注图沿用仓库现有的 Node 24、Python、Pillow 和 NumPy。

Windows 上可以运行 `powershell -ExecutionPolicy Bypass -File tools/test-unity-town.ps1`，将 C# 与 Cocos 对照到结算，另验收吞锁开门、暂停和重开。脚本也接受 `-SourceRoot` 来选择需要对照的 Cocos 工作目录。

微信体验构建需启用团结 Mini Game 微信子平台并安装微信转换 SDK。中文界面可在场景的 `TownGame` 组件配置项目获得授权的中文字体。Windows 编辑器预览可以使用系统字体。发布前需要真机确认字体、包体、存档桥接、触控与帧时间。
