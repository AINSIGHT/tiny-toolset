# 图片压缩器

在本地压缩 JPG / PNG / WebP / SVG，实时对比压缩前后体积，导出时自动剥离 EXIF / GPS / 相机信息。**纯前端、零依赖，双击 `index.html` 即可使用。**

- 入口：`tools/image-compressor/index.html`
- 版本：v0.1.0
- 参考：imagecompressor.com/zh/

## 功能

- 一次最多 20 张，支持点击选择、拖放、`Ctrl+V` 粘贴
- 质量滑块 10–100（默认 80），数值框与滑块双向同步，可点「应用」立即刷新
- 实时显示压缩前/后体积与减少百分比
- 导出时统一重新编码，自动剥离元数据
- 逐张保存，或批量打包为 ZIP（自研 store 模式，无第三方库）
- SVG：移除注释、metadata 与标签间多余空白
- 质量偏好保存在浏览器本地

## 明确回退（严格零依赖）

| 情况 | 行为 |
|---|---|
| GIF 动图 | 逐帧减色板优化需要动画帧处理能力，本版本未实现；队列标红并跳过，不生成静态帧冒充优化结果 |
| SVGZ | 需先解压，提示改用 `.svg` |
| PNG | 无损重编码，质量滑块对 PNG 无效；原站 PNG8 减色板（最多 256 色）未实现，照片类 PNG 建议用格式转换器转 WebP |
| HEIC / TIFF / ICO 等 | 超出本工具支持范围，标红跳过 |
| 浏览器不支持 WebP 编码 | 回退为 PNG 并提示 |

> 压缩后体积可能反而变大（尤其 PNG 或小图），界面会如实显示“增加 x%”。不会为了好看而伪造数据。

## 实现要点

- 所有逻辑在 `app.js` 的 IIFE 内，普通 `<script>` 引入，`file://` 下可用
- Canvas 2D 按原始分辨率重绘；JPG 先填白底；`canvas.toBlob()` 的实际 MIME 用于判定回退
- 元数据剥离来自重编码本身，不依赖任何 EXIF 库
- ZIP 为 store 模式（CRC32 + local header + central directory + EOCD），UTF-8 文件名
- 样式只消费 `assets/css/theme.css` 的设计令牌，不在工具内定义 `:root`

## 验证

- `node --check tools/image-compressor/app.js`
- 双击 `index.html` 可独立运行；首页分类/搜索能找到该工具
- 用一张大于 100KB 的 JPG 验证质量变化与体积对比；PNG 验证透明度保留
- GIF / SVGZ 应标红并给出明确提示
- ZIP 可用 Python `zipfile` 校验完整性
