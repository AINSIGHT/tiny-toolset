# EXIF 查看器

在浏览器本地查看、搜索、删除图片元数据，然后保存清理后的文件。**纯前端、零依赖，双击 `index.html` 即可使用。**

- 入口：`tools/exif-viewer/index.html`
- 版本：v0.1.0
- 参考：exifviewer.com/zh/

## 功能

- 一次最多 20 个文件，支持点击选择、拖放、`Ctrl+V` 粘贴
- 可搜索的标签表格：按分组、标签名、值过滤（如 GPS、相机、时间）
- 单个删除、批量删除，单张保存、批量打包 ZIP（自研 store 模式，无第三方库）
- 删除后队列显示「已清理」，标签表清空
- 解析来自文件字节本身：JPEG APP1 Exif 与 XMP、PNG `eXIf` / `tEXt` / `iTXt` / `zTXt` / `tIME`、WebP `EXIF` / `XMP` 块
- XMP 容错：修正异常的 `??>`、去掉 xpacket 处理指令、解码 `&quot;` 等 XML 实体
- 自动把 XMP 里的 `TC260:AIGC`（AIGC 标识）拆成 `AIGC.Label` / `AIGC.ContentProducer` / `AIGC.ProduceID` 等可搜索字段，同时保留原始 XMP 文本

## 明确回退（严格零依赖）

| 情况 | 行为 |
|---|---|
| HEIC / HEIF / GIF / AVIF / MP4 / MOV / PDF | 队列标红并提示「暂不支持解析此格式，已跳过」 |
| JPEG 无 Exif 段 / PNG 无 eXIf / WebP 无 EXIF 块 | 显示「此文件中未找到元数据标签」 |
| PNG `zTXt` 压缩文本 | 显示为「（压缩文本，未解压）」，不假装读到内容 |
| WebP / JPG 编码不被浏览器支持 | 回退为 PNG 并提示 |

> 为保证朝向与色彩正确，清理通过浏览器解码后重新编码实现；像素数据会被重新压缩，不是字节级无损裁剪。方向、色彩表现、尺寸、透明度会保留，GPS / 设备 / 时间 / 缩略图 / 软件标签会被删除。

## 实现要点

- 手写 TIFF/Exif IFD 解析（含 ExifIFD 与 GPSIFD 指针），无 `piexif` / `exifreader` 等依赖
- 手写 JPEG APP1 XMP 标识 `http://ns.adobe.com/xap/1.0/` 识别；PNG iTXt 关键词 `XML:com.adobe.xmp` 走同一套 XMP 展开逻辑
- GPS 有理数 DMS 转换为十进制度数；曝光时间显示为 `1/n s`，光圈显示为 `f/x`
- 所有逻辑在 `app.js` 的 IIFE 内，普通 `<script>` 引入，`file://` 下可用
- ZIP 为 store 模式（CRC32 + local header + central directory + EOCD），UTF-8 文件名
- 样式只消费 `assets/css/theme.css` 的设计令牌，不在工具内定义 `:root`

## 验证

- `node --check tools/exif-viewer/app.js`
- 双击 `index.html` 可独立运行；首页分类/搜索能找到该工具
- 用手机照片验证品牌、型号、GPS、拍摄时间等标签可读；搜索 `GPS` 能过滤
- 用带 `XML:com.adobe.xmp` 的 PNG 验证：`??>` 显示为 `?>`、`&quot;` 显示为正常引号，并能搜到 `AIGC.ContentProducer` / `doubao`
- 删除后保存，用本工具重新打开验证标签为空
- HEIC / PDF 应标红并明确提示不支持
- ZIP 可用 Python `zipfile` 校验完整性
