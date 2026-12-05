/* 图片格式转换器 —— 纯前端、零依赖、file:// 可直接打开 */
(function () {
  'use strict';

  var MAX = 20;
  var FORMATS = [
    { ext: 'jpg', mime: 'image/jpeg', label: 'JPG' },
    { ext: 'png', mime: 'image/png', label: 'PNG' },
    { ext: 'webp', mime: 'image/webp', label: 'WebP' },
    { ext: 'avif', mime: 'image/avif', label: 'AVIF' }
  ];

  var state = { items: [], current: -1, format: 'jpg', busy: false };
  var $ = function (s) { return document.querySelector(s); };

  var fileInput = $('#fileInput');
  var dropzone = $('#dropzone');
  var thumbList = $('#thumbList');
  var emptyTip = $('#emptyTip');
  var countEl = $('#count');
  var preview = $('#preview');
  var previewEmpty = $('#previewEmpty');
  var statName = $('#statName');
  var statSize = $('#statSize');
  var statOrigin = $('#statOrigin');
  var statOut = $('#statOut');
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

  function fmtOf(ext) {
    for (var i = 0; i < FORMATS.length; i++) if (FORMATS[i].ext === ext) return FORMATS[i];
    return null;
  }

  function loadFormat() {
    try {
      var f = localStorage.getItem('ic_format');
      if (fmtOf(f)) return f;
    } catch (e) { /* 忽略 */ }
    return 'jpg';
  }

  // ---------- 导入 ----------
  function addFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    var room = MAX - state.items.length;
    if (room <= 0) { toast('最多添加 20 张图片'); return; }

    var accepted = files.slice(0, room);
    accepted.forEach(function (f) {
      var url = URL.createObjectURL(f);
      var item = {
        id: 'i' + Date.now() + Math.random().toString(36).slice(2, 7),
        name: f.name, file: f, url: url, img: new Image(),
        w: 0, h: 0, ready: false, error: ''
      };
      item.img.onload = function () {
        item.w = item.img.naturalWidth;
        item.h = item.img.naturalHeight;
        if (!item.w || !item.h) {
          item.error = '图片尺寸无效，已跳过';
        } else {
          item.ready = true;
        }
        renderQueue();
        renderPreview();
      };
      item.img.onerror = function () {
        item.error = '浏览器无法解码此格式，已跳过';
        renderQueue();
        renderPreview();
      };
      item.img.src = url;
      state.items.push(item);
      if (state.current < 0) state.current = state.items.length - 1;
    });

    if (files.length > room) toast('最多 20 张，超出的 ' + (files.length - room) + ' 个文件已忽略');
    else toast('已添加 ' + accepted.length + ' 个文件');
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
      var badge = item.error ? escapeHtml(item.error) : (item.w ? item.w + '×' + item.h : '读取中…');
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
    renderQueue();
    renderPreview();
  }

  function remove(i) {
    var it = state.items[i];
    if (it) URL.revokeObjectURL(it.url);
    state.items.splice(i, 1);
    if (state.current >= state.items.length) state.current = state.items.length - 1;
    renderQueue();
    renderPreview();
  }

  function clearAll() {
    state.items.forEach(function (i) { URL.revokeObjectURL(i.url); });
    state.items = [];
    state.current = -1;
    renderQueue();
    renderPreview();
  }

  function renderPreview() {
    var item = state.items[state.current];
    if (!item || item.error) {
      preview.hidden = true;
      previewEmpty.style.display = 'block';
      previewEmpty.textContent = item && item.error ? item.error : '选择一张图片查看预览';
      statName.textContent = '—';
      statSize.textContent = '—';
      statOrigin.textContent = '—';
      return;
    }
    preview.hidden = false;
    previewEmpty.style.display = 'none';
    preview.src = item.url;
    statName.textContent = item.name;
    statSize.textContent = item.w + ' × ' + item.h;
    statOrigin.textContent = formatBytes(item.file.size);
  }

  // ---------- 编码与导出 ----------
  function encode(canvas, ext) {
    var fmt = fmtOf(ext);
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (!blob) { reject(new Error('导出失败')); return; }
        var actual = ext;
        var wanted = fmt.mime;
        if (blob.type && blob.type !== wanted) {
          for (var i = 0; i < FORMATS.length; i++) {
            if (FORMATS[i].mime === blob.type) { actual = FORMATS[i].ext; break; }
          }
          if (actual === ext) actual = 'png';
        }
        resolve({ blob: blob, ext: actual, fallback: actual !== ext });
      }, fmt.mime, ext === 'jpg' || ext === 'webp' ? 0.92 : undefined);
    });
  }

  async function renderItem(item) {
    if (!item || !item.ready) throw new Error('此图片无法解码，已跳过');
    var W = item.w;
    var H = item.h;
    var c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    var ctx = c.getContext('2d');
    if (state.format === 'jpg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
    }
    ctx.drawImage(item.img, 0, 0, W, H);
    var out = await encode(c, state.format);
    return { blob: out.blob, name: baseOf(item.name) + '.' + out.ext, fallback: out.fallback, ext: out.ext };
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

  function reportFallback(fallbacks) {
    if (!fallbacks.length) return;
    var names = [];
    fallbacks.forEach(function (f) { if (names.indexOf(f) < 0) names.push(f); });
    toast('浏览器不支持 ' + names.join('、') + ' 导出，已回退为 PNG');
  }

  async function exportCurrent() {
    if (state.busy) return;
    var item = state.items[state.current];
    if (!item) { toast('请先添加图片'); return; }
    state.busy = true;
    tip.textContent = '正在生成…';
    try {
      var out = await renderItem(item);
      download(out.blob, out.name);
      tip.textContent = '已导出：' + out.name;
      reportFallback(out.fallback ? [state.format.toUpperCase()] : []);
    } catch (e) {
      tip.textContent = '导出失败：' + e.message;
      toast('导出失败：' + e.message);
    }
    state.busy = false;
  }

  async function exportAll() {
    if (state.busy) return;
    var ready = state.items.filter(function (i) { return i.ready; });
    if (!ready.length) { toast('没有可导出的图片'); return; }
    state.busy = true;
    var files = [];
    var used = Object.create(null);
    var fallbacks = [];
    try {
      for (var i = 0; i < ready.length; i++) {
        tip.textContent = '处理中 ' + (i + 1) + ' / ' + ready.length;
        setProgress(i / ready.length);
        await sleep(0);
        var out = await renderItem(ready[i]);
        if (out.fallback) fallbacks.push(state.format.toUpperCase());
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
      download(makeZip(files), 'converted_' + new Date().toISOString().slice(0, 10) + '.zip');
      tip.textContent = '已完成，共 ' + files.length + ' 张';
      toast('批量导出完成：' + files.length + ' 张');
      reportFallback(fallbacks);
    } catch (e) {
      tip.textContent = '导出失败：' + e.message;
      toast('导出失败：' + e.message);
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
  function setFormat(ext) {
    if (!fmtOf(ext)) return;
    state.format = ext;
    document.querySelectorAll('#formatSeg button').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.fmt === ext);
    });
    statOut.textContent = fmtOf(ext).label;
    try { localStorage.setItem('ic_format', ext); } catch (e) { /* 忽略 */ }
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

    document.querySelectorAll('#formatSeg button').forEach(function (b) {
      b.addEventListener('click', function () { setFormat(b.dataset.fmt); });
    });
    $('#btnConvert').addEventListener('click', exportCurrent);
    $('#btnConvertAll').addEventListener('click', exportAll);
  }

  bind();
  setFormat(loadFormat());
  renderQueue();
  renderPreview();
})();
