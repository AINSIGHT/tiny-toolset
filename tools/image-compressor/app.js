/* 图片压缩器 —— 纯前端、零依赖、file:// 可直接打开 */
(function () {
  'use strict';

  var MAX = 20;
  var state = { items: [], current: -1, quality: 80, busy: false };
  var $ = function (s) { return document.querySelector(s); };

  var fileInput = $('#fileInput');
  var dropzone = $('#dropzone');
  var thumbList = $('#thumbList');
  var emptyTip = $('#emptyTip');
  var countEl = $('#count');
  var preview = $('#preview');
  var previewEmpty = $('#previewEmpty');
  var range = $('#qualityRange');
  var number = $('#qualityNum');
  var statName = $('#statName');
  var statSize = $('#statSize');
  var statOut = $('#statOut');
  var beforeSize = $('#beforeSize');
  var afterSize = $('#afterSize');
  var savedPct = $('#savedPct');
  var tip = $('#tip');
  var progress = $('#progress');
  var progressBar = $('#progressBar');
  var toastEl = $('#toast');

  var toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2600);
  }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function baseOf(name) {
    var i = String(name).lastIndexOf('.');
    return i < 0 ? name : name.slice(0, i);
  }

  function extOf(name) {
    var i = String(name).lastIndexOf('.');
    return i < 0 ? '' : name.slice(i + 1).toLowerCase();
  }

  function formatBytes(n) {
    if (!n && n !== 0) return '—';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  }

  function loadQuality() {
    try {
      var q = parseInt(localStorage.getItem('icp_quality'), 10);
      if (q >= 10 && q <= 100) return q;
    } catch (e) { /* 忽略 */ }
    return 80;
  }

  // ---------- 导入 ----------
  function addFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    var room = MAX - state.items.length;
    if (room <= 0) { toast('最多添加 20 张图片'); return; }
    var accepted = files.slice(0, room);

    accepted.forEach(function (f) {
      var ext = extOf(f.name);
      var url = URL.createObjectURL(f);
      var item = {
        id: 'i' + Date.now() + Math.random().toString(36).slice(2, 7),
        name: f.name, file: f, url: url, img: new Image(),
        w: 0, h: 0, ready: false, error: '', kind: 'raster', svgText: ''
      };

      if (ext === 'gif') {
        item.error = 'GIF 动图逐帧优化暂未实现，已跳过';
      } else if (ext === 'svgz') {
        item.error = 'SVGZ 需先解压，请改用 SVG';
      } else if (ext === 'svg') {
        item.kind = 'svg';
        var reader = new FileReader();
        reader.onload = function () {
          item.svgText = String(reader.result || '');
          if (!/<svg[\s>]/i.test(item.svgText)) {
            item.error = '不是有效的 SVG 文件，已跳过';
          } else {
            item.ready = true;
          }
          refresh();
        };
        reader.onerror = function () { item.error = '读取 SVG 失败，已跳过'; refresh(); };
        reader.readAsText(f);
      } else if (['jpg', 'jpeg', 'png', 'webp'].indexOf(ext) >= 0) {
        item.img.onload = function () {
          item.w = item.img.naturalWidth;
          item.h = item.img.naturalHeight;
          if (!item.w || !item.h) item.error = '图片尺寸无效，已跳过';
          else item.ready = true;
          refresh();
        };
        item.img.onerror = function () { item.error = '浏览器无法解码此格式，已跳过'; refresh(); };
        item.img.src = url;
      } else {
        item.error = '暂不支持此格式，已跳过';
      }

      state.items.push(item);
      if (state.current < 0) state.current = state.items.length - 1;
    });

    if (files.length > room) toast('最多 20 张，超出的 ' + (files.length - room) + ' 个文件已忽略');
    else toast('已添加 ' + accepted.length + ' 个文件');
    refresh();
  }

  function refresh() {
    renderQueue();
    renderPreview();
  }

  function renderQueue() {
    thumbList.innerHTML = '';
    countEl.textContent = state.items.length + ' 张';
    emptyTip.style.display = state.items.length ? 'none' : 'block';

    state.items.forEach(function (item, i) {
      var div = document.createElement('div');
      div.className = 'thumb' + (i === state.current ? ' active' : '') + (item.error ? ' bad' : '');
      var badge = item.error ? escapeHtml(item.error) : (item.kind === 'svg' ? 'SVG' : (item.w ? item.w + '×' + item.h : '读取中…'));
      div.innerHTML =
        '<img src="' + item.url + '" alt="">' +
        '<div class="del" title="移除">×</div>' +
        '<div class="tname">' + escapeHtml(item.name) + '</div>' +
        '<div class="badge">' + badge + '</div>';
      div.addEventListener('click', function () { select(i); });
      div.querySelector('.del').addEventListener('click', function (e) {
        e.stopPropagation();
        remove(i);
      });
      thumbList.appendChild(div);
    });
  }

  function select(i) {
    state.current = i;
    refresh();
  }

  function remove(i) {
    var it = state.items[i];
    if (it && it.url.indexOf('blob:') === 0) URL.revokeObjectURL(it.url);
    state.items.splice(i, 1);
    if (state.current >= state.items.length) state.current = state.items.length - 1;
    refresh();
  }

  function clearAll() {
    state.items.forEach(function (i) { if (i.url.indexOf('blob:') === 0) URL.revokeObjectURL(i.url); });
    state.items = [];
    state.current = -1;
    refresh();
  }

  // ---------- 压缩核心 ----------
  function optimizeSvg(text) {
    return text
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<metadata[\s\S]*?<\/metadata>/gi, '')
      .replace(/>\s+</g, '><')
      .trim();
  }

  function toBlob(canvas, mime, q) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (b) {
        if (!b) reject(new Error('导出失败'));
        else resolve({ blob: b, actualMime: b.type || mime });
      }, mime, mime === 'image/png' ? undefined : q);
    });
  }

  function mimeOf(ext) {
    if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
    if (ext === 'png') return 'image/png';
    if (ext === 'webp') return 'image/webp';
    return null;
  }

  async function compressItem(item) {
    if (!item || !item.ready) throw new Error('此文件无法处理，已跳过');
    var ext = extOf(item.name);

    if (item.kind === 'svg') {
      var text = optimizeSvg(item.svgText);
      var blob = new Blob([text], { type: 'image/svg+xml;charset=utf-8' });
      return { blob: blob, name: baseOf(item.name) + '.svg', out: 'SVG', w: 0, h: 0 };
    }

    var mime = mimeOf(ext);
    if (!mime) throw new Error('暂不支持的输出格式：' + ext);
    var W = item.w;
    var H = item.h;
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
    }
    ctx.drawImage(item.img, 0, 0, W, H);
    var out = await toBlob(canvas, mime, state.quality / 100);
    var actualExt = 'png';
    if (out.actualMime === 'image/jpeg') actualExt = 'jpg';
    else if (out.actualMime === 'image/webp') actualExt = 'webp';
    else if (out.actualMime === 'image/png') actualExt = 'png';
    return {
      blob: out.blob,
      name: baseOf(item.name) + '.' + actualExt,
      out: actualExt.toUpperCase(),
      w: W, h: H,
      fallback: actualExt !== ext
    };
  }

  var previewUrl = null;
  async function renderPreview() {
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
    var item = state.items[state.current];
    if (!item || item.error) {
      preview.hidden = true;
      previewEmpty.style.display = 'block';
      previewEmpty.textContent = item && item.error ? item.error : '选择一张图片查看预览';
      statName.textContent = '—';
      statSize.textContent = '—';
      statOut.textContent = '—';
      beforeSize.textContent = '—';
      afterSize.textContent = '—';
      savedPct.textContent = '—';
      return;
    }

    preview.hidden = false;
    previewEmpty.style.display = 'none';
    preview.src = item.url;
    statName.textContent = item.name;
    statSize.textContent = item.kind === 'svg' ? '矢量图' : (item.w + ' × ' + item.h);

    try {
      var out = await compressItem(item);
      previewUrl = URL.createObjectURL(out.blob);
      preview.src = previewUrl;
      statOut.textContent = out.out;
      beforeSize.textContent = formatBytes(item.file.size);
      afterSize.textContent = formatBytes(out.blob.size);
      var delta = item.file.size ? (1 - out.blob.size / item.file.size) * 100 : 0;
      savedPct.textContent = (delta >= 0 ? '减少 ' : '增加 ') + Math.abs(delta).toFixed(1) + '%';
      if (out.fallback) toast('浏览器不支持该编码，已回退为 ' + out.out);
    } catch (e) {
      statOut.textContent = '—';
      afterSize.textContent = '失败';
      savedPct.textContent = e.message;
    }
  }

  function download(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  function setProgress(ratio) {
    progress.classList.remove('hidden');
    progressBar.style.width = Math.round(ratio * 100) + '%';
  }
  function hideProgress() {
    setTimeout(function () { progress.classList.add('hidden'); progressBar.style.width = '0'; }, 600);
  }

  async function saveCurrent() {
    if (state.busy) return;
    var item = state.items[state.current];
    if (!item) { toast('请先添加图片'); return; }
    state.busy = true;
    tip.textContent = '正在生成…';
    try {
      var out = await compressItem(item);
      download(out.blob, out.name);
      tip.textContent = '已保存：' + out.name;
    } catch (e) {
      tip.textContent = '保存失败：' + e.message;
      toast('保存失败：' + e.message);
    }
    state.busy = false;
  }

  async function saveAll() {
    if (state.busy) return;
    var ready = state.items.filter(function (i) { return i.ready; });
    if (!ready.length) { toast('没有可保存的图片'); return; }
    state.busy = true;
    var files = [];
    var used = Object.create(null);
    try {
      for (var i = 0; i < ready.length; i++) {
        tip.textContent = '处理中 ' + (i + 1) + ' / ' + ready.length;
        setProgress(i / ready.length);
        await sleep(0);
        var out = await compressItem(ready[i]);
        var name = out.name;
        if (used[name]) {
          var b = baseOf(name), e = extOf(name), n = 2;
          while (used[b + '(' + n + ').' + e]) n++;
          name = b + '(' + n + ').' + e;
        }
        used[name] = true;
        files.push({ name: name, data: new Uint8Array(await out.blob.arrayBuffer()) });
      }
      setProgress(1);
      tip.textContent = '正在打包…';
      await sleep(0);
      download(makeZip(files), 'compressed_' + new Date().toISOString().slice(0, 10) + '.zip');
      tip.textContent = '已完成，共 ' + files.length + ' 张';
      toast('批量保存完成：' + files.length + ' 张');
    } catch (e) {
      tip.textContent = '保存失败：' + e.message;
      toast('保存失败：' + e.message);
    }
    hideProgress();
    state.busy = false;
  }

  // ---------- ZIP（store 模式，无依赖） ----------
  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var i = 0; i < 256; i++) {
      var c = i;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(u8) {
    var c = 0xffffffff;
    for (var i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function makeZip(files) {
    var enc = new TextEncoder();
    var now = new Date();
    var year = Math.max(1980, now.getFullYear());
    var dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    var dosDate = ((year - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    var locals = [];
    var centrals = [];
    var offset = 0;

    files.forEach(function (f) {
      var nameBytes = enc.encode(f.name);
      var crc = crc32(f.data);
      var size = f.data.length;
      var lh = new Uint8Array(30 + nameBytes.length);
      var dv = new DataView(lh.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true);
      dv.setUint16(6, 0x0800, true);
      dv.setUint16(8, 0, true);
      dv.setUint16(10, dosTime, true);
      dv.setUint16(12, dosDate, true);
      dv.setUint32(14, crc, true);
      dv.setUint32(18, size, true);
      dv.setUint32(22, size, true);
      dv.setUint16(26, nameBytes.length, true);
      dv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);
      locals.push(lh, f.data);

      var ch = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);
      centrals.push(ch);
      offset += lh.length + size;
    });

    var centralSize = centrals.reduce(function (a, b) { return a + b.length; }, 0);
    var eocd = new Uint8Array(22);
    var ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);

    var all = locals.concat(centrals, [eocd]);
    var total = all.reduce(function (a, b) { return a + b.length; }, 0);
    var out = new Uint8Array(total);
    var p = 0;
    all.forEach(function (part) { out.set(part, p); p += part.length; });
    return new Blob([out], { type: 'application/zip' });
  }

  // ---------- 事件 ----------
  function setQuality(q) {
    q = Math.max(10, Math.min(100, parseInt(q, 10) || 80));
    state.quality = q;
    range.value = q;
    number.value = q;
    try { localStorage.setItem('icp_quality', String(q)); } catch (e) { /* 忽略 */ }
  }

  var previewTimer = null;
  function schedulePreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(renderPreview, 220);
  }

  function bind() {
    dropzone.addEventListener('click', function () { fileInput.click(); });
    fileInput.addEventListener('change', function () {
      addFiles(fileInput.files);
      fileInput.value = '';
    });
    $('#btnAdd').addEventListener('click', function () { fileInput.click(); });
    $('#btnClear').addEventListener('click', clearAll);

    ['dragenter', 'dragover'].forEach(function (ev) {
      document.addEventListener(ev, function (e) {
        e.preventDefault();
        dropzone.classList.add('over');
      });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      document.addEventListener(ev, function (e) {
        e.preventDefault();
        dropzone.classList.remove('over');
      });
    });
    document.addEventListener('drop', function (e) {
      if (e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
    });
    document.addEventListener('paste', function (e) {
      var files = e.clipboardData && e.clipboardData.files;
      if (files && files.length) addFiles(files);
    });

    range.addEventListener('input', function () { setQuality(range.value); schedulePreview(); });
    number.addEventListener('input', function () { setQuality(number.value); schedulePreview(); });
    $('#btnApply').addEventListener('click', function () { setQuality(number.value); renderPreview(); });
    $('#btnSaveCurrent').addEventListener('click', saveCurrent);
    $('#btnSaveAll').addEventListener('click', saveAll);
  }

  bind();
  setQuality(loadQuality());
  refresh();
})();
