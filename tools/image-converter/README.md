# 图片格式转换器

批量把图片转换为 JPG / PNG / WebP / AVIF。**纯前端、零依赖，双击 `index.html` 即可使用，图片不会上传到任何服务器。**

- 入口：`tools/image-converter/index.html`
- 版本：v0.1.0
- 参考：imageconverter.com/zh/

## 功能

- 一次最多 20 张，支持点击选择、拖放、`Ctrl+V` 粘贴
- 输入支持 HEIC / HEIF / JPG / PNG / WebP / GIF / BMP / TIFF / AVIF / ICO（能否解码取决于浏览器）
- 输出 JPG / PNG / WebP / AVIF，默认 JPG；上次选择会记住
- JPG 导出前自动填白底，避免透明区变黑；PNG / WebP 保留透明
- 逐张导出，或批量导出为 ZIP（自研 store 模式，无第三方库）
- 缩略图队列、逐张切换、移除、清空、处理进度与错误提示
- 内置格式科普说明与相邻工具入口

## 明确回退（严格零依赖）

| 情况 | 行为 |
|---|---|
| 浏览器无法解码 HEIC / TIFF / ICO 等输入 | 该图片在队列中标红并跳过，不会静默生成错误文件 |
| 浏览器不支持 AVIF（或 WebP）编码 | 自动回退为 PNG，并在提示区明确说明 |
| GIF 动图 | 浏览器 Canvas 只能取静态帧；本工具按静态图处理 |
| 超过 20 张 | 超出部分忽略并提示 |

> 如果要真正支持 HEIC / AVIF 全格式编解码，需要引入 WASM 解码库；本工具按仓库约定坚持零依赖，因此选择明确回退。

## 实现要点

- 所有逻辑在 `app.js` 的 IIFE 内，普通 `<script>` 引入，`file://` 下可用
- Canvas 2D 按原始分辨率离屏重绘；JPG / WebP 质量固定 0.92
- `canvas.toBlob()` 返回的实际 MIME 与目标不一致时判定为回退，并映射回对应扩展名
- ZIP 为 store 模式（CRC32 + local header + central directory + EOCD），UTF-8 文件名
- 样式只消费 `assets/css/theme.css` 的设计令牌，不在工具内定义 `:root`

## 验证

- `node --check tools/image-converter/app.js`
- 双击 `index.html` 可独立运行；首页分类/搜索能找到该工具
- 用 JPG / PNG / WebP 样图验证四种输出；不支持的 HEIC 给出明确提示
- ZIP 可用 Python `zipfile` 校验完整性
