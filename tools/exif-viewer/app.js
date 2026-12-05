/* EXIF 查看器 —— 纯前端、零依赖、file:// 可直接打开 */
(function () {
  'use strict';

  var MAX = 20;
  var SUPPORTED = ['jpg', 'jpeg', 'png', 'webp'];
  var state = { items: [], current: -1, busy: false };
  var $ = function (s) { return document.querySelector(s); };

  var fileInput = $('#fileInput');
  var dropzone = $('#dropzone');
  var thumbList = $('#thumbList');
  var emptyTip = $('#emptyTip');
  var countEl = $('#count');
  var search = $('#exifSearch');
  var exifBody = $('#exifBody');
  var tableMeta = $('#tableMeta');
  var tip = $('#tip');
  var progress = $('#progress');
  var progressBar = $('#progressBar');
  var toastEl = $('#toast');

  var TAG_NAMES = {
    0x010f: '品牌 Make', 0x0110: '型号 Model', 0x0112: '方向 Orientation',
    0x011a: 'X 分辨率', 0x011b: 'Y 分辨率', 0x0128: '分辨率单位',
    0x0131: '软件 Software', 0x0132: '修改时间', 0x013b: '作者 Artist',
    0x8298: '版权 Copyright', 0x829a: '曝光时间', 0x829d: '光圈 FNumber',
    0x8827: 'ISO', 0x9003: '拍摄时间', 0x9004: '数字化时间',
    0x920a: '焦距', 0xa402: '曝光模式', 0xa403: '白平衡',
    0x0001: 'GPS 纬度参考', 0x0002: 'GPS 纬度', 0x0003: 'GPS 经度参考',
    0x0004: 'GPS 经度', 0x0006: 'GPS 海拔', 0x0007: 'GPS 时间戳'
  };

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

  function str(view, offset, len) {
    var s = '';
    for (var i = 0; i < len && offset + i < view.byteLength; i++) {
      s += String.fromCharCode(view.getUint8(offset + i));
    }
    return s;
  }

  function decodeXml(s) {
    return String(s)
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#x([0-9a-fA-F]+);/g, function (_, h) { return String.fromCharCode(parseInt(h, 16)); })
      .replace(/&#(\d+);/g, function (_, d) { return String.fromCharCode(parseInt(d, 10)); })
      .replace(/&amp;/g, '&');
  }

  function normalizeXmp(s) {
    return String(s)
      .replace(/\?\?>/g, '?>')
      .replace(/<\?xpacket[^>]*\?>/gi, '');
  }

  function expandXmp(raw, out, group) {
    if (!raw) return;
    var text = decodeXml(normalizeXmp(raw));
    var name = group || 'XMP';
    out.push({ ifd: name, tag: 0, name: 'XML:com.adobe.xmp', value: text });
    var m = /<([A-Za-z_][\w.-]*:)?AIGC(?:\s[^>]*)?>([\s\S]*?)<\/\1?AIGC>/i.exec(text);
    if (m) {
      try {
        var obj = JSON.parse(m[2].trim());
        Object.keys(obj).forEach(function (k) {
          out.push({ ifd: name, tag: 0, name: 'AIGC.' + k, value: String(obj[k]) });
        });
      } catch (e) { /* 解析失败时保留原文 */ }
    }
  }

  // ---------- 元数据解析（手写 TIFF / PNG / WebP 容器解析，无第三方库） ----------
  function parseTiff(view, start, length) {
    var out = [];
    if (start < 0 || start + 8 > view.byteLength) return out;
    var le = view.getUint16(start, true) === 0x4949;
    if (view.getUint16(start + 2, le) !== 42) return out;
    var u16 = function (o) { return view.getUint16(o, le); };
    var u32 = function (o) { return view.getUint32(o, le); };
    var typeSize = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
    var end = Math.min(start + length, view.byteLength);

    function readValue(pos, type, count) {
      var size = typeSize[type] || 1;
      var total = size * count;
      var p = total <= 4 ? pos : start + u32(pos);
      if (p < 0 || p + total > end) return '';

      if (type === 2) {
        var s = '';
        for (var i = 0; i < count; i++) {
          var c = view.getUint8(p + i);
          if (!c) break;
          s += String.fromCharCode(c);
        }
        return s;
      }
      if (type === 3) return u16(p);
      if (type === 4) return u32(p);
      if (type === 9) return view.getInt32(p, le);
      if (type === 5 || type === 10) {
        var arr = [];
        for (var j = 0; j < count; j++) {
          var o = p + j * 8;
          var num = type === 5 ? u32(o) : view.getInt32(o, le);
          var den = type === 5 ? u32(o + 4) : view.getInt32(o + 4, le);
          arr.push(den ? num / den : 0);
        }
        return count === 1 ? arr[0] : arr;
      }
      return view.getUint8(p);
    }

    function formatValue(val, tag) {
      if (tag === 0x0002 || tag === 0x0004) {
        if (Array.isArray(val) && val.length >= 3) {
          return (val[0] + val[1] / 60 + val[2] / 3600).toFixed(6) + '°';
        }
      }
      if (tag === 0x829a && typeof val === 'number' && val > 0) {
        return '1/' + Math.round(1 / val) + ' s';
      }
      if (tag === 0x829d && typeof val === 'number') return 'f/' + val.toFixed(1);
      if (typeof val === 'number' && val % 1 !== 0) return val.toFixed(4);
      if (Array.isArray(val)) return val.join(', ');
      return String(val);
    }

    function readIfd(rel, ifdName) {
      if (rel <= 0 || rel + 2 > length) return;
      var base = start + rel;
      if (base + 2 > end) return;
      var n = u16(base);
      for (var i = 0; i < n; i++) {
        var e = base + 2 + i * 12;
        if (e + 12 > end) break;
        var tag = u16(e);
        var type = u16(e + 2);
        var count = u32(e + 4);
        var val = readValue(e + 8, type, count);
        out.push({
          ifd: ifdName,
          tag: tag,
          name: TAG_NAMES[tag] || ('0x' + tag.toString(16)),
          value: formatValue(val, tag)
        });
        if (tag === 0x8769) readIfd(u32(e + 8), 'Exif');
        if (tag === 0x8825) readIfd(u32(e + 8), 'GPS');
      }
    }

    readIfd(u32(start + 4), 'IFD0');
    return out;
  }

  function findJpegExif(view) {
    var p = 2;
    while (p + 4 <= view.byteLength) {
      if (view.getUint8(p) !== 0xff) { p++; continue; }
      var m = view.getUint8(p + 1);
      while (m === 0xff && p + 2 < view.byteLength) { p++; m = view.getUint8(p + 1); }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { p += 2; continue; }
      if (m === 0xd9 || m === 0xda) break;
      var len = view.getUint16(p + 2, false);
      if (len < 2 || p + 2 + len > view.byteLength) break;
      if (m === 0xe1 && len >= 8 && str(view, p + 4, 5) === 'Exif\0') {
        return { start: p + 10, length: len - 8 };
      }
      p += 2 + len;
    }
    return null;
  }

  function findJpegXmp(view) {
    var p = 2;
    while (p + 4 <= view.byteLength) {
      if (view.getUint8(p) !== 0xff) { p++; continue; }
      var m = view.getUint8(p + 1);
      while (m === 0xff && p + 2 < view.byteLength) { p++; m = view.getUint8(p + 1); }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { p += 2; continue; }
      if (m === 0xd9 || m === 0xda) break;
      var len = view.getUint16(p + 2, false);
      if (len < 2 || p + 2 + len > view.byteLength) break;
      if (m === 0xe1 && len >= 31 && str(view, p + 4, 28) === 'http://ns.adobe.com/xap/1.0/') {
        return str(view, p + 33, len - 31);
      }
      p += 2 + len;
    }
    return '';
  }

  function parsePng(view) {
    var out = [];
    var p = 8;
    while (p + 12 <= view.byteLength) {
      var len = view.getUint32(p, false);
      if (len > view.byteLength - p - 12) break;
      var type = str(view, p + 4, 4);
      var data = p + 8;
      if (type === 'eXIf') {
        out = out.concat(parseTiff(view, data, len));
      } else if (type === 'tEXt' || type === 'iTXt' || type === 'zTXt') {
        var zero = -1;
        for (var i = 0; i < len; i++) {
          if (view.getUint8(data + i) === 0) { zero = i; break; }
        }
        var key = zero > 0 ? str(view, data, zero) : '文本';
        var val = '';
        if (type === 'tEXt' && zero >= 0) val = str(view, data + zero + 1, len - zero - 1);
        else if (type === 'iTXt' && zero >= 0) {
          var rest = data + zero + 1;
          if (rest + 2 <= view.byteLength && view.getUint8(rest) === 0) {
            var l1 = rest + 2;
            var z2 = -1;
            for (var j = 0; j < 80 && l1 + j < view.byteLength; j++) {
              if (view.getUint8(l1 + j) === 0) { z2 = j; break; }
            }
            if (z2 >= 0) {
              var l2 = l1 + z2 + 1;
              var z3 = -1;
              for (var k = 0; k < 200 && l2 + k < view.byteLength; k++) {
                if (view.getUint8(l2 + k) === 0) { z3 = k; break; }
              }
              var textStart = z3 >= 0 ? l2 + z3 + 1 : l2;
              val = str(view, textStart, Math.max(0, data + len - textStart));
            }
          } else {
            val = '（压缩文本，未解压）';
          }
        } else {
          val = '（压缩文本，未解压）';
        }
        if (key === 'XML:com.adobe.xmp' || /^\s*<\?xml/i.test(val)) expandXmp(val, out, 'PNG');
        else out.push({ ifd: 'PNG', tag: 0, name: key, value: val });
      } else if (type === 'tIME' && len >= 7) {
        out.push({
          ifd: 'PNG', tag: 0, name: '修改时间',
          value: view.getUint16(data, false) + '-' + view.getUint8(data + 2) + '-' + view.getUint8(data + 3) +
            ' ' + view.getUint8(data + 4) + ':' + view.getUint8(data + 5) + ':' + view.getUint8(data + 6)
        });
      }
      p += 12 + len;
    }
    return out;
  }

  function parseWebp(view) {
    if (str(view, 0, 4) !== 'RIFF' || str(view, 8, 4) !== 'WEBP') return [];
    var out = [];
    var p = 12;
    while (p + 8 <= view.byteLength) {
      var type = str(view, p, 4);
      var size = view.getUint32(p + 4, true);
      if (p + 8 + size > view.byteLength) break;
      if (type === 'EXIF') out = out.concat(parseTiff(view, p + 8, size));
      else if (type === 'XMP ') expandXmp(str(view, p + 8, size), out, 'XMP');
      p += 8 + size + (size % 2);
    }
    return out;
  }

  function parseMetadata(buffer, ext) {
    var view = new DataView(buffer);
    if (ext === 'jpg' || ext === 'jpeg') {
      var found = findJpegExif(view);
      var out = found ? parseTiff(view, found.start, found.length) : [];
      expandXmp(findJpegXmp(view), out, 'XMP');
      return out;
    }
    if (ext === 'png') return parsePng(view);
    if (ext === 'webp') return parseWebp(view);
    return [];
  }

  // ---------- 导入 ----------
  function addFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    var room = MAX - state.items.length;
    if (room <= 0) { toast('最多添加 20 个文件'); return; }
    var accepted = files.slice(0, room);

    accepted.forEach(function (f) {
      var ext = extOf(f.name);
      var item = {
        id: 'i' + Date.now() + Math.random().toString(36).slice(2, 7),
        name: f.name, file: f, url: URL.createObjectURL(f), img: new Image(),
        w: 0, h: 0, ready: false, error: '', ext: ext, tags: [], cleanBlob: null, clean: false
      };

      if (SUPPORTED.indexOf(ext) < 0) {
        item.error = '暂不支持解析此格式，已跳过';
      } else {
        item.img.onload = function () {
          item.w = item.img.naturalWidth;
          item.h = item.img.naturalHeight;
        };
        item.img.src = item.url;
        f.arrayBuffer().then(function (buf) {
          item.tags = parseMetadata(buf, ext);
          item.ready = true;
          refresh();
        }).catch(function () {
          item.error = '读取元数据失败，已跳过';
          refresh();
        });
      }

      state.items.push(item);
      if (state.current < 0) state.current = state.items.length - 1;
    });

    if (files.length > room) toast('最多 20 个，超出的 ' + (files.length - room) + ' 个文件已忽略');
    else toast('已添加 ' + accepted.length + ' 个文件');
    refresh();
  }

  function refresh() {
    renderQueue();
    renderTable();
  }

  function renderQueue() {
    thumbList.innerHTML = '';
    countEl.textContent = state.items.length + ' 个';
    emptyTip.style.display = state.items.length ? 'none' : 'block';

    state.items.forEach(function (item, i) {
      var div = document.createElement('div');
      div.className = 'thumb' + (i === state.current ? ' active' : '') + (item.error ? ' bad' : '');
      var badge = item.error ? escapeHtml(item.error) : (item.clean ? '已清理' : (item.tags.length + ' 个标签'));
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

  function renderTable() {
    var item = state.items[state.current];
    if (!item || item.error) {
      tableMeta.textContent = item && item.error ? item.error : '未选择文件';
      exifBody.innerHTML = '<tr><td colspan="3" class="muted">' + (item && item.error ? escapeHtml(item.error) : '请先添加支持的文件') + '</td></tr>';
      return;
    }
    if (!item.ready) {
      tableMeta.textContent = '读取中…';
      exifBody.innerHTML = '<tr><td colspan="3" class="muted">读取中…</td></tr>';
      return;
    }
    var q = search.value.trim().toLowerCase();
    var list = item.tags.filter(function (t) {
      return !q || (t.ifd + ' ' + t.name + ' ' + t.value).toLowerCase().indexOf(q) >= 0;
    });
    tableMeta.textContent = item.name + ' · 共 ' + item.tags.length + ' 个标签' +
      (q ? '，匹配 ' + list.length + ' 个' : '') + (item.clean ? ' · 已清理' : '');
    if (!list.length) {
      exifBody.innerHTML = '<tr><td colspan="3" class="muted">' +
        (q ? '未找到匹配标签' : '此文件中未找到元数据标签') + '</td></tr>';
      return;
    }
    exifBody.innerHTML = list.map(function (t) {
      return '<tr><td>' + escapeHtml(t.ifd) + '</td><td>' + escapeHtml(t.name) + '</td><td>' + escapeHtml(t.value) + '</td></tr>';
    }).join('');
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

  // ---------- 清理与保存 ----------
  function mimeOf(ext) {
    if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
    if (ext === 'png') return 'image/png';
    if (ext === 'webp') return 'image/webp';
    return null;
  }

  async function cleanItem(item) {
    if (!item || !item.ready) throw new Error('此文件无法处理，已跳过');
    var mime = mimeOf(item.ext);
    if (!mime) throw new Error('暂不支持此格式');
    if (!item.w || !item.h) {
      if (item.img.naturalWidth) { item.w = item.img.naturalWidth; item.h = item.img.naturalHeight; }
      else throw new Error('图片尚未加载完成');
    }
    var canvas = document.createElement('canvas');
    canvas.width = item.w;
    canvas.height = item.h;
    var ctx = canvas.getContext('2d');
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, item.w, item.h);
    }
    ctx.drawImage(item.img, 0, 0, item.w, item.h);
    var blob = await new Promise(function (resolve, reject) {
      canvas.toBlob(function (b) { b ? resolve(b) : reject(new Error('导出失败')); }, mime, mime === 'image/png' ? undefined : 0.92);
    });
    item.cleanBlob = blob;
    item.clean = true;
    item.tags = [];
    return blob;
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

  async function removeExif() {
    if (state.busy) return;
    var item = state.items[state.current];
    if (!item) { toast('请先添加文件'); return; }
    state.busy = true;
    tip.textContent = '正在清理…';
    try {
      await cleanItem(item);
      refresh();
      tip.textContent = '已清理：' + item.name;
      toast('已删除元数据');
    } catch (e) {
      tip.textContent = '清理失败：' + e.message;
      toast('清理失败：' + e.message);
    }
    state.busy = false;
  }

  async function removeAll() {
    if (state.busy) return;
    var list = state.items.filter(function (i) { return i.ready; });
    if (!list.length) { toast('没有可处理的文件'); return; }
    state.busy = true;
    try {
      for (var i = 0; i < list.length; i++) {
        tip.textContent = '清理中 ' + (i + 1) + ' / ' + list.length;
        setProgress(i / list.length);
        await sleep(0);
        await cleanItem(list[i]);
      }
      setProgress(1);
      refresh();
      toast('已清理 ' + list.length + ' 个文件');
    } catch (e) {
      toast('清理失败：' + e.message);
    }
    hideProgress();
    state.busy = false;
  }

  async function saveCurrent() {
    if (state.busy) return;
    var item = state.items[state.current];
    if (!item) { toast('请先添加文件'); return; }
    state.busy = true;
    try {
      if (!item.cleanBlob) await cleanItem(item);
      download(item.cleanBlob, 'clean_' + item.name);
      refresh();
      toast('已保存清理后的文件');
    } catch (e) {
      toast('保存失败：' + e.message);
    }
    state.busy = false;
  }

  async function saveAll() {
    if (state.busy) return;
    var list = state.items.filter(function (i) { return i.ready; });
    if (!list.length) { toast('没有可保存的文件'); return; }
    state.busy = true;
    var files = [];
    var used = Object.create(null);
    try {
      for (var i = 0; i < list.length; i++) {
        tip.textContent = '处理中 ' + (i + 1) + ' / ' + list.length;
        setProgress(i / list.length);
        await sleep(0);
        if (!list[i].cleanBlob) await cleanItem(list[i]);
        var name = 'clean_' + list[i].name;
        if (used[name]) {
          var b = baseOf(name), e = extOf(name), n = 2;
          while (used[b + '(' + n + ').' + e]) n++;
          name = b + '(' + n + ').' + e;
        }
        used[name] = true;
        files.push({ name: name, data: new Uint8Array(await list[i].cleanBlob.arrayBuffer()) });
      }
      setProgress(1);
      tip.textContent = '正在打包…';
      await sleep(0);
      download(makeZip(files), 'exif_cleaned_' + new Date().toISOString().slice(0, 10) + '.zip');
      refresh();
      toast('已保存 ' + files.length + ' 个文件');
    } catch (e) {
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

    search.addEventListener('input', renderTable);
    $('#exifSearchClear').addEventListener('click', function () { search.value = ''; renderTable(); });
    $('#btnRemoveExif').addEventListener('click', removeExif);
    $('#btnRemoveAll').addEventListener('click', removeAll);
    $('#btnSave').addEventListener('click', saveCurrent);
    $('#btnSaveAll').addEventListener('click', saveAll);
  }

  bind();
  refresh();
})();
