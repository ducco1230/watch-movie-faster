// ==UserScript==
// @name         Video Speed Keys (auto dialogue, VAD)
// @namespace    duc.videospeed
// @version      9.0
// @description  Speeds up videos when nobody is talking and slows down for dialogue (subtitles or AI voice detection). English-learning subtitles. Numpad controls, press 5 for help. UI: English / Vietnamese.
// @description:vi Tự đổi tốc độ: có thoại -> tốc độ thoại, không thoại -> nhanh hơn. Dùng AI Silero VAD, tự lùi về đo âm lượng nếu không tải được. Chế độ: phụ đề rời (gộp tất cả / 1 phụ đề) / AI giọng nói. Numpad: + - | Shift + - | * | / | . | Enter | 0 (đổi chế độ) | 1 (lớp phụ đề riêng, 4 đổi ngôn ngữ). Tự chọn phụ đề tiếng Việt nếu có. Numpad 5: danh sách phím. Numpad 2: học tiếng Anh (sub Anh + nghĩa từ khó), 3 đổi mức lọc.
// @homepageURL  https://github.com/ducco1230/watch-movie-faster
// @supportURL   https://github.com/ducco1230/watch-movie-faster/issues
// @updateURL    https://raw.githubusercontent.com/ducco1230/watch-movie-faster/main/video-speed-buttons.user.js
// @downloadURL  https://raw.githubusercontent.com/ducco1230/watch-movie-faster/main/video-speed-buttons.user.js
// @match        *://*/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // ===== Cài đặt =====
  const STEP = 0.25;          // bước tăng/giảm tốc độ
  const TICK_MS = 100;

  // AI (Silero VAD)
  const USE_VAD = true;       // false: chỉ dùng đo âm lượng
  const VAD_HOLD_MS = 300;    // giữ tốc độ thoại thêm ngần này ms sau sự kiện "speech end" của AI

  // Dự phòng: đo âm lượng
  const THRESH = 105;         // ngưỡng "có tiếng" (0-255)
  const HOLD_MS = 700;

  // Chế độ phụ đề rời
  const SUB_LEAD = 0.6;       // chuyển về tốc độ thoại sớm hơn câu thoại ngần này giây (phim), chỉnh bằng Numpad 7 / 8
  const SUB_TAIL = 0.3;       // giữ tốc độ thoại thêm ngần này giây sau khi hết câu
  const SUB_SKIP_SOUND_DESC = true;  // bỏ qua câu chỉ mô tả âm thanh, vd [tiếng gầm], (nhạc), (MUSIC PLAYING)
  const SUB_SKIP_MUSIC = true;       // bỏ qua dòng lời bài hát có ♪ (hát không tính là thoại)

  // Tự chọn phụ đề khi video có (cần bật "Use native subtitles" nếu trang có tùy chọn đó)
  const AUTO_SUB = true;
  // Ngôn ngữ của bạn / Your language: '' = tự nhận (auto), hoặc 'vi', 'en', 'es', 'fr'...
  // Dùng cho giao diện (vi, còn lại là tiếng Anh), phụ đề ưu tiên và ngôn ngữ dịch từ khó. Shift + Numpad * để đổi nhanh.
  const MY_LANGUAGE = '';
  const browserLang = () => (navigator.language || 'en').split('-')[0].toLowerCase();
  function detectLang() {
    try {
      const saved = localStorage.getItem('vsk_lang');
      if (saved) return saved;
      // người đã dùng bản tiếng Việt trước đây thì giữ tiếng Việt
      if (['vsk_talk', 'vsk_quiet', 'vsk_mode', 'vsk_saved_all'].some(k => localStorage.getItem(k) !== null)) return 'vi';
    } catch (e) {}
    if ((navigator.languages || [navigator.language || '']).some(l => /^vi\b/i.test(l))) return 'vi';
    try { if (/Ho_Chi_Minh|Saigon/.test(Intl.DateTimeFormat().resolvedOptions().timeZone)) return 'vi'; } catch (e) {}
    return browserLang();
  }
  const MY = MY_LANGUAGE || detectLang();
  const L = (vi, en) => (MY === 'vi' ? vi : en);
  const langName = code => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code); } catch (e) { return code; } };

  const LEARN_LABEL = 'VSK học tiếng Anh';
  // Thứ tự ưu tiên phụ đề: ngôn ngữ của bạn, không có thì tiếng Anh.
  // re: khớp với language hoặc tên của phụ đề; name: chữ gõ vào ô tìm kiếm của menu.
  const PREF_EN = { re: /^en\b|english/i, name: 'English' };
  const AUTO_SUB_PREF = MY === 'en' ? [PREF_EN] : [
    MY === 'vi' ? { re: /^vi\b|vietnam|tiếng việt/i, name: 'Vietnamese' }
      : { re: new RegExp('^' + MY + '\\b|' + langName(MY), 'i'), name: langName(MY) },
    PREF_EN,
  ];
  const AUTO_SUB_AVOID = /forced|sdh|hearing/i;         // không chọn các loại này
  const AUTO_SYNC = true;     // tự chạy "Sync subtitle to audio" của trang sau khi có phụ đề
  const AUTO_NATIVE = true;   // tự bật "Use native subtitles" trong menu của trang (tránh lỗi mất phụ đề khi fullscreen)

  let DEBUG = false;          // bật/tắt bằng phím Numpad /

  const ORT_URL = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.js';
  const ORT_BASE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
  const VAD_BASE = 'https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.29/dist/';
  const VAD_URL = VAD_BASE + 'bundle.min.js';

  // ===== Trạng thái lưu =====
  const load = (k, d) => { try { return parseFloat(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  let subLead = load('vsk_lead', SUB_LEAD);
  let talk = load('vsk_talk', 1);     // tốc độ khi có thoại
  let quiet = load('vsk_quiet', 3);   // tốc độ khi không thoại
  let auto = load('vsk_auto', 1) === 1;
  // 'subAll' = gộp mọi phụ đề rời đã tải (câu nào có ở phụ đề nào cũng tính là có thoại)
  // 'subOne' = chỉ 1 phụ đề (đang hiện, hoặc nhiều câu nhất)
  // 'ai'     = AI nhận diện giọng nói
  // Hai chế độ phụ đề tự dùng AI nếu video không có phụ đề rời.
  let mode = 'subAll';
  try { const m = localStorage.getItem('vsk_mode'); if (m === 'ai' || m === 'subOne') mode = m; } catch (e) {}
  let enabled = load('vsk_on', 1) === 1;   // tắt hẳn script: phím Numpad .

  // ===== Thống kê thời gian tiết kiệm (so với xem bình thường 1x) =====
  let savedPage = 0, mediaPage = 0;                     // từ lúc mở trang
  let savedAll = load('vsk_saved_all', 0), mediaAll = load('vsk_media_all', 0);  // tích lũy (theo từng trang web)
  let lastPersist = 0;
  const persist = () => { save('vsk_saved_all', savedAll.toFixed(1)); save('vsk_media_all', mediaAll.toFixed(1)); };
  window.addEventListener('pagehide', persist);

  const fmt = sec => {
    const neg = sec < 0, a = Math.abs(Math.round(sec));
    const h = Math.floor(a / 3600), m = Math.floor((a % 3600) / 60), s = a % 60;
    const hu = L('g', 'h'), mu = L('p', 'm');
    const t = h > 0 ? `${h}${hu} ${String(m).padStart(2, '0')}${mu} ${String(s).padStart(2, '0')}s`
      : m > 0 ? `${m}${mu} ${String(s).padStart(2, '0')}s` : `${s}s`;
    return (neg ? '-' : '') + t;
  };
  const statLine = (label, saved, media) => {
    if (media < 1) return `${label}: ${L('chưa có dữ liệu', 'no data yet')}`;
    const pct = Math.round((saved / media) * 100);
    return L(`${label}: tiết kiệm ${fmt(saved)} (xem ${fmt(media - saved)} thay vì ${fmt(media)}, ${pct}%)`,
      `${label}: saved ${fmt(saved)} (watched ${fmt(media - saved)} instead of ${fmt(media)}, ${pct}%)`);
  };
  const statsText = () => statLine(L('Trang này', 'This page'), savedPage, mediaPage) + '\n' + statLine(L('Tổng cộng', 'Total'), savedAll, mediaAll);

  function track(v, s, now) {
    const t = v.currentTime;
    if (s.lastT !== null) {
      const media = t - s.lastT, real = (now - s.lastNow) / 1000;
      // bỏ qua lúc đang tải (video không chạy) và lúc tua (nhảy xa hơn mức có thể)
      if (media > 0 && media <= real * Math.max(v.playbackRate, 1) * 1.5 + 0.1) {
        const saved = media - real;
        savedPage += saved; mediaPage += media; savedAll += saved; mediaAll += media;
      }
    }
    s.lastT = t; s.lastNow = now;
  }

  const clamp = s => Math.min(16, Math.max(0.25, Math.round(s * 100) / 100));
  const vids = () => [...document.querySelectorAll('video')];
  const log = (...a) => DEBUG && console.log('[VSK]', ...a);

  // ===== Âm thanh: lấy stream từ video =====
  let ctx = null;
  const states = new WeakMap();
  const getState = v => {
    let s = states.get(v);
    if (!s) { s = { cs: null, an: null, buf: null, failed: false, seen: false, playTime: 0, lastVoice: 0, lastT: null, lastNow: 0,
      subScanAt: -1e9, subUse: null, subCounts: null, subInfo: '', subStarts: null, subMaxEnd: null }; states.set(v, s); }
    return s;
  };

  function audioTracks(v, s) {
    try {
      if (!s.cs) s.cs = v.captureStream ? v.captureStream() : v.mozCaptureStream();
      return s.cs.getAudioTracks();
    } catch (e) {
      s.failed = true;
      console.warn('[VSK] Không lấy được âm thanh video này, dùng tốc độ thoại cố định:', e.message);
      return [];
    }
  }

  // dấu hiệu nội dung phụ đề: đổi khi trang tải thêm hoặc dời thời gian (sync)
  function cueSig(t) {
    const c = t.cues;
    return c && c.length ? c.length + ':' + c[0].startTime + ':' + c[c.length - 1].startTime : '0';
  }

  // Độ lệch trang áp dụng khi sync/chỉnh delay. Nếu trang chỉ dời lúc vẽ chữ (dữ liệu cue không đổi)
  // thì script phải tự cộng vào; nếu trang đã sửa thẳng cue thì không cộng nữa.
  let siteOffset = 0, offsetTracks = [];
  const origSig = new WeakMap();
  const remember = t => { if (!origSig.has(t) && cueCount(t)) origSig.set(t, cueSig(t)); };
  const offsetFor = use => (use && use.some(t => offsetTracks.includes(t) && origSig.get(t) === cueSig(t)) ? siteOffset : 0);

  // ===== Chế độ phụ đề rời: đọc thời gian các câu thoại từ textTracks của video =====
  // Câu phụ đề có thật sự là người nói không? Bỏ các phần mô tả như [tiếng gầm], (nhạc), ♪ lời hát ♪,
  // nhãn người nói "TÊN:" ... nếu sau đó không còn chữ nào thì đó không phải thoại.
  function isDialogue(cue) {
    if (typeof cue.text !== 'string') return true;   // không đọc được nội dung -> coi là thoại
    let t = cue.text.replace(/<[^>]*>/g, '').replace(/\{[^}]*\}/g, '');
    if (SUB_SKIP_MUSIC) t = t.split('\n').filter(line => !/[♪♫♬]/.test(line)).join('\n');
    if (SUB_SKIP_SOUND_DESC) {
      t = t.replace(/\[[^\]]*\]|\([^)]*\)|（[^）]*）|【[^】]*】/g, '')
           .replace(/^\s*[A-ZÀ-Ỹ0-9 .'-]{2,}:\s*/gm, '');   // nhãn người nói viết hoa
    }
    return /[\p{L}\p{N}]/u.test(t);
  }

  function refreshSubs(v, s, now) {
    if (now - s.subScanAt < 1000) return;
    s.subScanAt = now;
    const all = subTracks(v);
    all.forEach(remember);
    const nOf = t => (t.cues ? t.cues.length : 0);
    const loaded = all.filter(t => nOf(t) > 0);
    if (!loaded.length) {
      // chưa track nào có cue: nhờ trình duyệt tải vài track ('hidden' tải cue nhưng không hiện chữ)
      all.filter(t => t.mode === 'disabled').slice(0, 3).forEach(t => { try { t.mode = 'hidden'; } catch (e) {} });
      s.subStarts = null; s.subUse = null; s.subInfo = '';
      return;
    }
    let use = loaded;
    if (mode === 'subOne') {
      const showing = loaded.find(t => t.mode === 'showing');
      use = [showing || loaded.reduce((a, b) => (nOf(b) > nOf(a) ? b : a))];
    }
    const same = s.subUse && s.subUse.length === use.length &&
      use.every((t, i) => t === s.subUse[i] && cueSig(t) === s.subCounts[i]);
    if (same) return;

    const allCues = use.flatMap(t => Array.from(t.cues));
    const cues = allCues.filter(isDialogue).sort((a, b) => a.startTime - b.startTime);
    const skipped = allCues.length - cues.length;
    let mx = -Infinity;
    s.subStarts = cues.map(c => c.startTime);
    s.subMaxEnd = cues.map(c => (mx = Math.max(mx, c.endTime)));
    s.subUse = use;
    s.subCounts = use.map(cueSig);
    s.subInfo = use.length === 1
      ? `${use[0].label || use[0].language || '?'}: ${cues.length} ${L('câu thoại', 'lines')}`
      : L(`gộp ${use.length} phụ đề: ${cues.length} câu thoại`, `${use.length} subtitle tracks merged: ${cues.length} lines`);
    if (skipped) s.subInfo += L(`, bỏ ${skipped} câu mô tả âm thanh/hát`, `, ${skipped} sound/song lines skipped`);
    log('phụ đề:', s.subInfo, '| tất cả track:', all.map(t => `${t.label || t.language}(${t.mode},${nOf(t)})`).join(' '));
  }

  // true = đang có thoại, false = không, null = video không có phụ đề rời
  function subVoice(v, s) {
    const starts = s.subStarts;
    if (!starts) return null;
    const T = v.currentTime - offsetFor(s.subUse);   // offset dương = phụ đề hiện muộn hơn
    // lúc đang chạy nhanh, mỗi nhịp kiểm tra đi được nhiều giây phim hơn nên cần báo trước lâu hơn
    const lead = subLead + (TICK_MS / 1000) * Math.max(quiet, talk);
    let lo = 0, hi = starts.length - 1, idx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (starts[mid] <= T + lead) { idx = mid; lo = mid + 1; } else hi = mid - 1;
    }
    if (idx < 0) return false;
    return s.subMaxEnd[idx] + SUB_TAIL >= T;
  }


  // ===== Lớp phụ đề riêng =====
  // Dùng khi trang tự vẽ phụ đề bị trễ/mất lúc đang chạy (pause mới thấy). Đọc thẳng cue từ textTracks,
  // vẽ theo từng khung hình nên không bị lỡ. Phím Numpad 1 bật/tắt, Numpad 4 đổi ngôn ngữ.
  let ovOn = false;
  try { ovOn = localStorage.getItem('vsk_ov') === '1'; } catch (e) {}
  let ovEl = null, ovTrack = null, ovVideo = null, ovKey = '';
  const ovFlipped = new Set();   // track đang 'showing' mà ta đã chuyển sang 'hidden' (để trả lại khi tắt)

  const subTracks = v => [...(v.textTracks || [])].filter(t => (t.kind === 'subtitles' || t.kind === 'captions') && t.label !== LEARN_LABEL);
  const cueCount = t => (t.cues ? t.cues.length : 0);
  const trackName = t => t.label || t.language || '?';

  function ovAdopt(t) {
    ovTrack = t;
    if (t.mode === 'showing') ovFlipped.add(t);
    if (t.mode !== 'hidden') { try { t.mode = 'hidden'; } catch (e) {} }   // tránh hiện chữ 2 lần
    try { localStorage.setItem('vsk_ov_lang', trackName(t)); } catch (e) {}
  }
  function ovRelease() {
    ovFlipped.forEach(t => { try { t.mode = 'showing'; } catch (e) {} });
    ovFlipped.clear();
    ovTrack = null; ovKey = '';
    if (ovEl) ovEl.style.display = 'none';
  }
  function ovPick(v) {
    const tr = subTracks(v);
    if (!tr.length) return null;
    const showing = tr.find(t => t.mode === 'showing');
    if (showing) return showing;
    let want = ''; try { want = localStorage.getItem('vsk_ov_lang') || ''; } catch (e) {}
    const byLabel = want && tr.find(t => trackName(t) === want);
    if (byLabel) return byLabel;
    const loaded = tr.filter(t => cueCount(t) > 0);
    return loaded.length ? loaded.reduce((a, b) => (cueCount(b) > cueCount(a) ? b : a)) : tr[0];
  }

  function ovFrame() {
    requestAnimationFrame(ovFrame);
    if (!ovOn) return;
    const v = vids().filter(x => x.clientWidth > 200)
      .sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
    if (!v) { if (ovEl) ovEl.style.display = 'none'; return; }
    if (ovVideo !== v) { ovVideo = v; ovTrack = null; }
    const tr = subTracks(v);
    if (ovTrack && !tr.includes(ovTrack)) ovTrack = null;
    // người dùng vừa chọn ngôn ngữ khác trong menu của trang -> theo luôn
    const showing = tr.find(t => t.mode === 'showing');
    if (showing && showing !== ovTrack) ovAdopt(showing);
    else if (!ovTrack) { const p = ovPick(v); if (p) ovAdopt(p); }

    if (!ovEl) {
      ovEl = document.createElement('div');
      ovEl.style.cssText = 'position:fixed;z-index:2147483646;transform:translateX(-50%);max-width:80vw;' +
        'padding:4px 14px;border-radius:6px;background:rgba(0,0,0,.65);color:#fff;text-align:center;' +
        'font-family:system-ui,sans-serif;line-height:1.35;white-space:pre-line;pointer-events:none;display:none;';
    }
    const fs = document.fullscreenElement;
    const parent = fs && fs.tagName !== 'VIDEO' ? fs : document.documentElement;
    if (ovEl.parentNode !== parent) parent.appendChild(ovEl);

    const T = v.currentTime, cues = ovTrack && ovTrack.cues, act = [];
    if (cues) for (let i = 0; i < cues.length; i++) { const c = cues[i]; if (c.startTime <= T && T < c.endTime) act.push(c); }
    const key = act.map(c => c.startTime + '|' + c.text).join('\n');
    if (key !== ovKey) {
      ovKey = key;
      ovEl.textContent = '';
      act.forEach(c => {
        const d = document.createElement('div');
        if (c.getCueAsHTML) d.appendChild(c.getCueAsHTML()); else d.textContent = String(c.text || '');
        ovEl.appendChild(d);
      });
    }
    if (!act.length) { ovEl.style.display = 'none'; return; }
    const r = v.getBoundingClientRect();
    ovEl.style.display = 'block';
    ovEl.style.fontSize = Math.max(16, Math.round(r.height * 0.045)) + 'px';
    ovEl.style.left = (r.left + r.width / 2) + 'px';
    ovEl.style.bottom = Math.max(0, window.innerHeight - r.bottom + r.height * 0.07) + 'px';
  }
  requestAnimationFrame(ovFrame);



  // ===== Học tiếng Anh: sub tiếng Anh là chính, dòng trên chỉ dịch các từ khó =====
  // Phím Numpad 2 bật/tắt, Numpad 3 đổi mức lọc. Vẽ bằng phụ đề gốc của trình duyệt.
  var learnOn = false, learnRank = 3000;   // chế độ học cần ngôn ngữ khác tiếng Anh
  try { learnOn = MY !== 'en' && localStorage.getItem('vsk_learn') === '1'; learnRank = parseInt(localStorage.getItem('vsk_learn_rank'), 10) || 3000; } catch (e) {}
  const LEARN_LEVELS = [1500, 3000, 6000];   // từ nằm trong N từ phổ biến nhất thì không dịch
  const LEARN_MAX = 3;                        // tối đa số từ dịch mỗi câu
  const FREQ_URL = 'https://cdn.jsdelivr.net/gh/hermitdave/FrequencyWords@master/content/2018/en/en_50k.txt';
  let freq = null, freqLoading = false, freqRetryAt = 0;
  let dict = {};
  const DICT_KEY = MY === 'vi' ? 'vsk_dict' : 'vsk_dict_' + MY;
  try { dict = JSON.parse(localStorage.getItem(DICT_KEY) || '{}'); } catch (e) {}
  const learnState = new WeakMap();   // video -> { track, src, n, items }

  async function loadFreq() {
    if (freq || freqLoading || Date.now() < freqRetryAt) return;
    freqLoading = true;
    try {
      const r = await fetch(FREQ_URL);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const m = new Map();
      (await r.text()).split('\n').forEach((line, i) => { const w = line.split(' ')[0]; if (w) m.set(w, i + 1); });
      freq = m;
    } catch (e) { freqRetryAt = Date.now() + 60000; console.warn('[VSK] không tải được danh sách từ thông dụng:', e.message); toast(L('Không tải được danh sách từ', 'Could not load the word list'), 2500); }
    freqLoading = false;
  }

  // hạng phổ biến tốt nhất của từ hoặc dạng gốc của nó (walked -> walk, stories -> story)
  function formsOf(w) {
    const forms = [w];
    const add = f => { if (f.length >= 3) forms.push(f); };
    if (w.endsWith('ies')) add(w.slice(0, -3) + 'y');
    if (w.endsWith('es')) add(w.slice(0, -2));
    if (w.endsWith('s')) add(w.slice(0, -1));
    for (const suf of ['ed', 'ing', 'er', 'est', 'ly']) {
      if (!w.endsWith(suf)) continue;
      const b = w.slice(0, -suf.length);
      add(b); add(b + 'e');
      if (b.length > 2 && b[b.length - 1] === b[b.length - 2]) add(b.slice(0, -1));
      if (b.endsWith('i')) add(b.slice(0, -1) + 'y');
    }
    return forms;
  }
  const rankOf = w => Math.min(...formsOf(w).map(f => freq.get(f) || Infinity));

  // từ bạn đã biết: không dịch nữa (Numpad 6)
  let known = new Set();
  try { known = new Set(JSON.parse(localStorage.getItem('vsk_known') || '[]')); } catch (e) {}
  const saveKnown = () => { try { localStorage.setItem('vsk_known', JSON.stringify([...known])); } catch (e) {} };
  const isKnown = w => formsOf(w).some(f => known.has(f));

  const plainText = t => String(t || '').replace(/<[^>]*>/g, '').replace(/\{[^}]*\}/g, '');
  const wordsOf = t => plainText(t).replace(/\[[^\]]*\]|\([^)]*\)|^\s*[A-Z .'-]{2,}:/gm, ' ')
    .replace(/’/g, "'").match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) || [];

  // tên riêng: trong cả phim chỉ thấy viết hoa, không bao giờ viết thường
  function findNames(cues) {
    const upper = new Set(), lower = new Set();
    cues.forEach(c => wordsOf(c.text).forEach(w => (/^[A-Z]/.test(w) ? upper : lower).add(w.toLowerCase().replace(/'s$/, ''))));
    return new Set([...upper].filter(w => !lower.has(w)));
  }

  function hardWords(text, names) {
    const out = [];
    for (const raw of wordsOf(text)) {
      const w = raw.toLowerCase().replace(/'s$/, '');
      if (w.length < 3 || w.includes("'") || out.includes(w)) continue;
      const rank = rankOf(w);
      if (rank <= learnRank || isKnown(w)) continue;
      // viết hoa giữa chừng + không phải từ thường gặp, hoặc luôn viết hoa -> coi là tên riêng
      if (names.has(w) && (rank > 15000 || !new RegExp('(^|[.!?…"\\n-]\\s*)' + raw).test(plainText(text)))) continue;
      out.push(w);
    }
    return out.sort((a, b) => rankOf(b) - rankOf(a)).slice(0, LEARN_MAX);
  }

  // Dịch: ưu tiên bộ dịch có sẵn của Chrome (chạy trên máy), không có thì dùng Google Dịch
  let translator = null, translatorTried = false;
  async function initTranslator() {
    if (translator || translatorTried) return;
    translatorTried = true;
    try {
      if (window.Translator) translator = await window.Translator.create({ sourceLanguage: 'en', targetLanguage: MY });
    } catch (e) { log('Translator của Chrome chưa dùng được:', e.message); translatorTried = false; translator = null; }
  }
  async function translateWord(w) {
    if (translator) return (await translator.translate(w)).trim();
    const r = await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=' + encodeURIComponent(MY) + '&dt=t&q=' + encodeURIComponent(w));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return String((await r.json())[0][0][0]).trim();
  }

  const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  function paint(item) {
    const gloss = item.words.filter(w => dict[w] && dict[w].toLowerCase() !== w).map(w => esc(w + ': ' + dict[w])).join('  ·  ');
    const text = (gloss ? '<c.vskg>' + gloss + '</c>\n' : '') + item.en;
    if (item.cue.text !== text) item.cue.text = text;
  }

  let translating = false;
  async function translatePending(v, st) {
    if (translating) return;
    translating = true;
    try {
      await initTranslator();
      const need = [];   // từ chưa có nghĩa, ưu tiên các câu sắp tới
      const order = st.items.filter(i => i.cue.endTime >= v.currentTime).concat(st.items.filter(i => i.cue.endTime < v.currentTime));
      for (const it of order) for (const w of it.words) if (!(w in dict) && !need.includes(w)) need.push(w);
      for (const w of need.slice(0, 15)) dict[w] = await translateWord(w);
      if (need.length) { try { localStorage.setItem(DICT_KEY, JSON.stringify(dict)); } catch (e) {} }
      st.items.forEach(paint);
    } catch (e) { log('lỗi dịch:', e.message); }
    translating = false;
  }

  function addStyle() {
    if (document.getElementById('vsk-learn-style')) return;
    const el = document.createElement('style');
    el.id = 'vsk-learn-style';
    el.textContent = 'video::cue(.vskg){color:#ffd54a;font-size:75%;}';
    document.head.appendChild(el);
  }

  function clearTrack(t) {
    const m = t.mode;
    if (m === 'disabled') t.mode = 'hidden';
    Array.from(t.cues || []).forEach(c => t.removeCue(c));
  }

  function learnTick() {
    for (const v of vids()) {
      let st = learnState.get(v);
      if (!learnOn || !enabled) {
        if (st && st.src) {   // tắt: trả lại phụ đề gốc
          clearTrack(st.track); st.track.mode = 'disabled';
          try { st.src.mode = 'showing'; } catch (e) {}
          st.src = null; st.items = [];
        }
        continue;
      }
      if (v.clientWidth <= 200) continue;
      if (!freq) { loadFreq(); continue; }
      const cand = subTracks(v).filter(t => matchLang(t, PREF_EN.re) && cueCount(t) > 0);
      if (!cand.length) continue;   // chưa tải sub tiếng Anh: autoMenu sẽ chọn trong menu trang
      // ưu tiên bản đang hiện (bạn vừa chọn), không thì giữ bản đang dùng
      const src = cand.find(t => t.mode === 'showing') || (st && cand.includes(st.src) ? st.src : cand[0]);
      if (!st) { st = { track: v.addTextTrack('subtitles', LEARN_LABEL, 'en'), src: null, n: 0, rank: 0, items: [] }; learnState.set(v, st); }
      if (st.src !== src || st.n !== cueSig(src) || st.rank !== learnRank) {
        addStyle();
        clearTrack(st.track);
        const cues = Array.from(src.cues);
        const names = findNames(cues);
        st.items = cues.map(c => {
          const cue = new VTTCue(c.startTime, c.endTime, String(c.text));
          st.track.addCue(cue);
          return { cue, en: String(c.text), words: hardWords(c.text, names) };
        });
        st.src = src; st.n = cueSig(src); st.rank = learnRank;
        st.items.forEach(paint);
      }
      if (st.track.mode !== 'showing') st.track.mode = 'showing';
      subTracks(v).forEach(t => { if (t.mode === 'showing') t.mode = 'hidden'; });   // chỉ hiện 1 phụ đề
      translatePending(v, st);
    }
  }
  setInterval(learnTick, 500);

  // ===== Tự chọn phụ đề (tiếng Việt, không có thì tiếng Anh) =====
  // Trang hay đặt lại phụ đề về 'hidden' ngay sau khi ta chọn, nên giữ lựa chọn trong 30 giây đầu.
  // Nếu bạn tự chọn ngôn ngữ khác trong khoảng đó thì script lùi ra.
  const AUTO_SUB_WINDOW_MS = 30000;
  const matchLang = (t, re) => (re.test(t.language || '') || re.test(t.label || '')) && !AUTO_SUB_AVOID.test(t.label || '');
  // ngôn ngữ ưu tiên cao nhất mà video có (idx 0 = tiếng Việt, 1 = tiếng Anh ...)
  function findPref(tracks) {
    for (let i = 0; i < AUTO_SUB_PREF.length; i++) {
      const cand = tracks.filter(t => matchLang(t, AUTO_SUB_PREF[i].re));
      if (cand.length) return { idx: i, p: AUTO_SUB_PREF[i], cand };
    }
    return null;
  }

  function autoSub() {
    if (!AUTO_SUB || !enabled || learnOn) return;
    const now = performance.now();
    for (const v of vids()) {
      const s = getState(v);
      const tr = subTracks(v);
      let cand = [];
      for (const pr of AUTO_SUB_PREF) {   // ngôn ngữ ưu tiên đầu tiên mà đã có nội dung
        cand = tr.filter(t => matchLang(t, pr.re) && cueCount(t) > 0);
        if (cand.length) break;
      }
      if (!cand.length) continue;           // track còn rỗng: để autoMenu bấm menu của trang
      const pick = cand.reduce((a, b) => (cueCount(b) > cueCount(a) ? b : a));
      if (s.autoSubTrack !== pick) { s.autoSubTrack = pick; s.autoSubSince = now; s.autoSubDone = false; s.autoSubApplied = false; }
      if (s.autoSubDone) continue;
      if (now - s.autoSubSince > AUTO_SUB_WINDOW_MS || ovOn) { s.autoSubDone = true; continue; }
      const other = tr.find(t => t !== pick && t.mode === 'showing');
      if (s.autoSubApplied && other) { s.autoSubDone = true; continue; }   // bạn đã chọn ngôn ngữ khác
      if (pick.mode === 'showing') continue;
      if (other) { try { other.mode = 'disabled'; } catch (e) {} }          // lần đầu: thay phụ đề mặc định của trang
      try { pick.mode = 'showing'; } catch (e) {}
      if (!s.autoSubApplied) { toast(L('Phụ đề: ', 'Subtitles: ') + trackName(pick), 1500); log('tự chọn phụ đề', trackName(pick)); }
      s.autoSubApplied = true;
    }
  }
  setInterval(autoSub, 1000);

  // ===== Tự bấm menu phụ đề của trang (trang chỉ tải phụ đề khi bạn chọn ngôn ngữ trong menu) =====
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function waitFor(fn, ms = 3000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { const r = fn(); if (r) return r; await sleep(100); }
    return null;
  }
  const menuRows = () => [...document.querySelectorAll('.menu-link')];
  const rowTitle = r => ((r.querySelector('.menu-link-title') || r).textContent || '').trim();
  const subBtn = () => document.querySelector('button[aria-label="Subtitles"]');
  const nativeEl = () => [...document.querySelectorAll('*')].find(e => !e.children.length && /use native subtitles/i.test(e.textContent));
  const customizeEl = () => [...document.querySelectorAll('*')]
    .find(e => !e.children.length && /^customize$/i.test(e.textContent.trim()));
  const menuIsOpen = () => menuRows().length > 0 || !!nativeEl();
  let menuBusy = false;
  const menuTries = new WeakMap();

  const nativeToggle = () => document.querySelector('button[aria-label="Toggle native subtitles"]');
  async function ensureNative(btn) {
    let tg = nativeToggle();
    if (!tg) {
      if (!menuIsOpen()) btn.click();
      let cust = await waitFor(customizeEl, 1000);
      for (let i = 0; i < 3 && !cust; i++) {       // menu đang ở trang con thì bấm quay lại
        const back = document.querySelector('.menu-back-btn');
        if (!back) break;
        back.click(); await sleep(400); cust = customizeEl();
      }
      if (!cust) { log('không thấy nút Customize'); return false; }
      cust.click();
      tg = await waitFor(nativeToggle, 2000);
      if (!tg) { log('không thấy công tắc native subtitles'); return false; }
    }
    if (!tg.classList.contains('on')) { tg.click(); await sleep(300); }
    log('native subtitles:', tg.classList.contains('on') ? 'bật' : 'chưa bật');
    return tg.classList.contains('on');
  }

  const menuStable = new WeakMap();
  const nativeDone = new WeakSet();   // video đã bật native
  async function nativeStep(v, btn) {
    if (!AUTO_NATIVE || nativeDone.has(v)) return true;
    let ok = false;
    try { ok = await ensureNative(btn); } catch (e) { log('lỗi bật native', e); }
    if (ok) nativeDone.add(v);
    return ok;
  }
  async function autoMenu(v) {
    const btn = subBtn();
    if (!btn) return 'wait';
    const tracks = subTracks(v);
    const EN = PREF_EN;
    if (tracks.some(t => cueCount(t) > 0 && (!learnOn || matchLang(t, EN.re)))) {   // đã có phụ đề cần dùng
      if (!AUTO_NATIVE || nativeDone.has(v)) return true;
      if (menuIsOpen()) return 'wait';              // bạn đang mở menu: để lần sau
      const ok = await nativeStep(v, btn);          // trang tự nhớ phụ đề thì vẫn phải bật native
      if (menuIsOpen()) btn.click();
      return ok;
    }
    // danh sách track có thể còn được trang thêm dần: chờ số lượng ổn định trước khi chọn
    const st = menuStable.get(v) || { n: -1, same: 0 };
    if (st.n === tracks.length) st.same++; else { st.n = tracks.length; st.same = 0; }
    menuStable.set(v, st);
    const found = learnOn ? (tracks.some(t => matchLang(t, EN.re)) ? { idx: 1, p: EN } : null) : findPref(tracks);
    if (!found) return tracks.length && st.same >= 2 ? false : 'wait';
    if (found.idx > 0 && st.same < 2) return 'wait';    // chưa chắc có tiếng Việt thật hay chưa tải xong
    const re = found.p.re, loadedTrack = () => subTracks(v).find(t => cueCount(t) > 0 && matchLang(t, re));

    if (!menuIsOpen()) btn.click();
    if (!await waitFor(() => menuRows().length, 3000)) return false;

    let row = menuRows().find(r => re.test(rowTitle(r)));
    const back = document.querySelector('.menu-back-btn');
    if (!row && back) { back.click(); await sleep(400); row = menuRows().find(r => re.test(rowTitle(r))); }   // menu đang ở trang con
    if (!row) {   // danh sách dài/ẩn: thử gõ vào ô tìm kiếm của menu
      const inp = document.querySelector('input[placeholder*="earch" i], input[type=search]');
      if (inp) {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(inp, found.p.name);
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        row = await waitFor(() => menuRows().find(r => re.test(rowTitle(r))), 2500);
      }
    }
    if (!row) { console.warn('[VSK] không thấy dòng ' + found.p.name + ' trong menu phụ đề'); if (menuIsOpen()) btn.click(); return false; }

    const before = menuRows().map(rowTitle).join('|');
    row.click();
    await waitFor(() => loadedTrack() || menuRows().map(rowTitle).join('|') !== before, 2500);
    if (!loadedTrack()) {   // sang màn hình chọn bản phụ đề
      const skip = /^(off|upload|sync|back)/i;
      let rows = menuRows().filter(r => !skip.test(rowTitle(r)));
      const clean = rows.filter(r => !AUTO_SUB_AVOID.test(rowTitle(r)));   // bỏ bản forced/SDH
      if (clean.length) rows = clean;
      const item = rows.find(r => re.test(rowTitle(r))) || rows[0];
      if (item) item.click();
      await waitFor(loadedTrack, item ? 3000 : 100);
      if (!loadedTrack()) {
        // các dòng không phải .menu-link: tìm theo chữ hiển thị, ưu tiên dòng có tên ngôn ngữ (vd "Vietnamese (TEPES)")
        const leaf = [...document.querySelectorAll('body *')]
          .filter(e => { const t = e.textContent.trim(); return !e.children.length && re.test(t) && t.toLowerCase() !== found.p.name.toLowerCase() && !AUTO_SUB_AVOID.test(t); })
          .sort((a, b) => (b.offsetParent !== null) - (a.offsetParent !== null))[0];   // ưu tiên phần tử đang hiện
        if (leaf) { (leaf.closest('button,[role=button],a,li') || leaf).click(); log('bấm theo chữ:', leaf.textContent.trim()); }
        await waitFor(loadedTrack, 5000);
      }
    }
    const got = loadedTrack();
    if (got) toast(L('Phụ đề: ', 'Subtitles: ') + trackName(got), 1500);
    const nativeOk = await nativeStep(v, btn);
    if (menuIsOpen()) btn.click();   // đóng menu
    return !!got && nativeOk;
  }

  setInterval(async () => {
    if (!AUTO_SUB || !enabled || menuBusy) return;
    const v = vids().find(x => x.clientWidth > 200 && x.readyState > 0);
    if (!v || !subBtn()) return;
    const n = menuTries.get(v) || 0;
    if (n >= 3) return;
    menuBusy = true;
    try {
      const done = await autoMenu(v);
      if (done === 'wait') { /* chưa đến lúc, không tính là lần thử */ }
      else if (done) menuTries.set(v, 99); else menuTries.set(v, n + 1);
    } catch (e) { menuTries.set(v, n + 1); console.warn('[VSK] autoMenu:', e.message || e); }
    menuBusy = false;
  }, 2000);


  // ===== Tự sync phụ đề theo âm thanh (tính năng có sẵn của trang) =====
  let syncing = false;                 // trong lúc sync giữ video ở 1x
  const synced = new WeakSet();        // track phụ đề đã sync
  const leafByText = re => [...document.querySelectorAll('body *')].find(e => !e.children.length && re.test(e.textContent.trim()));
  const clickable = e => e && (e.closest('button,[role=button],a,.menu-link') || e);
  // nút có cả biểu tượng lẫn chữ nên tìm theo chữ của cả nút
  const startBtn = () => [...document.querySelectorAll('button,[role=button]')].find(b => /^start sync$/i.test(b.textContent.replace(/\s+/g, ' ').trim()))
    || clickable(leafByText(/^start sync$/i));
  const syncTries = new WeakMap();
  const offsetText = () => {
    const l = leafByText(/^subtitle offset$/i);
    return l && l.parentElement ? l.parentElement.textContent.replace(/subtitle offset/i, '').trim() : '';
  };

  // đọc độ lệch đang hiển thị trong menu (cả khi bạn tự sync / kéo Subtitle delay)
  function readOffset(v) {
    const slider = document.querySelector('input.menu-range[min="-20"]');
    const n = parseFloat(slider ? slider.value : offsetText().replace(/[^0-9.+-]/g, ''));
    if (!Number.isFinite(n)) return;
    const tracks = subTracks(v).filter(t => cueCount(t) > 0);
    tracks.forEach(remember);
    offsetTracks = tracks;
    if (n !== siteOffset) { siteOffset = n; log('độ lệch phụ đề:', n); }
  }
  setInterval(() => {
    if (!document.querySelector('.menu-back-btn')) return;
    const v = vids().find(x => x.clientWidth > 200);
    if (v) readOffset(v);
  }, 500);

  async function autoSync(track) {
    const btn = subBtn();
    if (!btn || menuIsOpen()) return false;        // bạn đang mở menu: để lần sau
    btn.click();
    if (!await waitFor(menuIsOpen, 3000)) return false;
    const entry = () => leafByText(/^sync subtitles? to audio$/i);
    for (let i = 0; i < 3 && !entry(); i++) {      // menu đang ở trang con thì bấm quay lại
      const back = document.querySelector('.menu-back-btn');
      if (!back) break;
      back.click(); await sleep(400);
    }
    const e = await waitFor(entry, 2000);
    if (!e) { log('không thấy mục Sync'); if (menuIsOpen()) btn.click(); return false; }
    clickable(e).click();
    const start = await waitFor(startBtn, 3000);
    if (!start) { log('không thấy nút Start sync'); if (menuIsOpen()) btn.click(); return false; }
    remember(track);
    const before = offsetText(), sig = cueSig(track), t0 = Date.now();
    syncing = true;
    try {
      toast(L('Đang sync phụ đề...', 'Syncing subtitles...'), 2500);
      const sb = start;
      sb.click();
      await sleep(3000);
      // xong khi: offset/thời gian phụ đề đổi, hoặc nút Start sync bấm lại được
      await waitFor(() => offsetText() !== before || cueSig(track) !== sig ||
        (Date.now() - t0 > 20000 && startBtn() && !startBtn().disabled), 60000);
      await sleep(1000);
      const v = vids().find(x => x.clientWidth > 200);
      if (v) readOffset(v);
      toast(L('Sync phụ đề xong', 'Subtitle sync done') + (offsetText() ? ': ' + offsetText().replace(/\s+/g, '') : ''), 2500);
    } finally {
      syncing = false;
      if (document.querySelector('.menu-back-btn') || menuIsOpen() || startBtn()) btn.click();   // đóng menu
    }
    return true;
  }

  setInterval(async () => {
    if (!AUTO_SYNC || !enabled || menuBusy) return;
    const v = vids().find(x => x.clientWidth > 200 && !x.paused && x.currentTime > 3);
    if (!v || !subBtn()) return;
    const loaded = subTracks(v).filter(t => cueCount(t) > 0);
    const track = loaded.find(t => t.mode === 'showing') || (learnOn && loaded.find(t => matchLang(t, PREF_EN.re))) || loaded[0];
    if (!track || synced.has(track)) return;
    menuBusy = true;
    try {
      if (await autoSync(track)) synced.add(track);
      else { const n = (syncTries.get(track) || 0) + 1; syncTries.set(track, n); if (n >= 3) synced.add(track); }   // không mở lại menu mãi
    }
    catch (e) { synced.add(track); console.warn('[VSK] autoSync:', e.message || e); }
    menuBusy = false;
  }, 2000);

  // ===== Engine 1: AI Silero VAD =====
  const VAD = { status: 'idle', video: null, speaking: false, lastVoice: 0, lastFrame: 0, prob: 0 };

  const loadScript = src => new Promise((res, rej) => {
    const el = document.createElement('script');
    el.src = src;
    el.onload = res;
    el.onerror = () => rej(new Error('không tải được ' + src));
    document.head.appendChild(el);
  });

  async function startVAD(v, tracks) {
    VAD.status = 'loading';
    VAD.video = v;
    try {
      if (!window.ort) await loadScript(ORT_URL);
      if (!window.vad) await loadScript(VAD_URL);
      const stream = new MediaStream(tracks);
      const myvad = await window.vad.MicVAD.new({
        getStream: async () => stream,
        pauseStream: async () => {},          // không dừng track của video
        resumeStream: async () => stream,
        baseAssetPath: VAD_BASE,
        onnxWASMBasePath: ORT_BASE,
        onFrameProcessed: p => {
          VAD.lastFrame = performance.now();
          VAD.prob = p.isSpeech;
        },
        // bám đúng các sự kiện bạn thấy trong log
        onSpeechStart: () => { VAD.speaking = true; },
        onVADMisfire: () => { VAD.speaking = false; VAD.lastVoice = performance.now(); },
        onSpeechEnd: () => { VAD.speaking = false; VAD.lastVoice = performance.now(); },
      });
      myvad.start();
      VAD.status = 'ready';
      console.log('[VSK] AI VAD sẵn sàng');
    } catch (e) {
      VAD.status = 'failed';
      console.warn('[VSK] VAD lỗi, dùng đo âm lượng thay thế:', e.message || e);
    }
  }

  // ===== Engine 2: đo âm lượng (dự phòng) =====
  function initAnalyser(s, tracks) {
    try {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      const src = ctx.createMediaStreamSource(new MediaStream(tracks));
      s.an = ctx.createAnalyser();
      s.an.fftSize = 1024;
      s.an.smoothingTimeConstant = 0.3;
      src.connect(s.an); // không nối ra destination -> không ảnh hưởng âm thanh
      s.buf = new Uint8Array(s.an.frequencyBinCount);
      return true;
    } catch (e) {
      s.failed = true;
      console.warn('[VSK] Không phân tích được âm thanh:', e.message);
      return false;
    }
  }

  function volumeVoice(s, now) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    s.an.getByteFrequencyData(s.buf);
    const binHz = ctx.sampleRate / s.an.fftSize;
    const lo = Math.floor(300 / binHz), hi = Math.ceil(3400 / binHz);
    let sum = 0, any = false;
    for (let i = 0; i < s.buf.length; i++) if (s.buf[i] > 0) { any = true; break; }
    for (let i = lo; i <= hi; i++) sum += s.buf[i];
    const level = sum / (hi - lo + 1);

    if (any) s.seen = true;
    else if (!s.seen && s.playTime > 10) {   // 10s đầu toàn số 0 -> bị chặn (DRM/CORS)
      s.failed = true;
      console.warn('[VSK] Video không cho đọc âm thanh (DRM/CORS), dùng tốc độ thoại cố định.');
      return null;
    }
    if (level >= THRESH) s.lastVoice = now;
    log('level', level.toFixed(1));
    return now - s.lastVoice < HOLD_MS;
  }

  // true = có thoại, false = không, null = chưa biết
  function hasVoice(v, s, now) {
    if (s.failed) return null;
    const tracks = audioTracks(v, s);
    if (!tracks.length) return null;

    if (USE_VAD && VAD.status === 'idle') startVAD(v, tracks);

    // ưu tiên AI nếu đang có dữ liệu
    if (VAD.status === 'ready' && VAD.video === v && now - VAD.lastFrame < 1500) {
      log('vad', VAD.speaking ? 'NÓI' : 'im', 'prob', VAD.prob.toFixed(2));
      return VAD.speaking || now - VAD.lastVoice < VAD_HOLD_MS;
    }

    // dự phòng: đo âm lượng
    if (!s.an && !initAnalyser(s, tracks)) return null;
    return volumeVoice(s, now);
  }

  // ===== Vòng lặp chính =====
  function tick() {
    if (!enabled) return;
    const now = performance.now();
    if (now - lastPersist > 5000) { lastPersist = now; persist(); }
    for (const v of vids()) {
      let target = talk;
      const playingBig = !v.paused && !v.ended && v.clientWidth > 200;
      if (playingBig) {
        const s = getState(v);
        track(v, s, now);
        if (auto) {
          s.playTime += TICK_MS / 1000;
          let voice = null;
          if (mode !== 'ai') {
            refreshSubs(v, s, now);
            voice = subVoice(v, s);
          }
          if (voice === null) voice = hasVoice(v, s, now);   // không có phụ đề rời -> dùng AI
          if (voice === false) target = quiet;
        }
      } else {
        const s = states.get(v);
        if (s) s.lastT = null;
      }
      if (syncing) target = 1;
      if (v.playbackRate !== target) { v.playbackRate = target; log('speed', target); }
    }
  }
  setInterval(tick, TICK_MS);

  // ===== Thông báo mờ khi đổi tốc độ =====
  let toastEl = null, toastTimer = null;
  function toast(text, ms = 1200) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.style.cssText =
        'position:fixed;top:12%;left:50%;transform:translateX(-50%);z-index:2147483647;' +
        'padding:8px 18px;border-radius:10px;background:rgba(0,0,0,.55);color:#fff;' +
        'font:600 22px/1.3 system-ui,sans-serif;pointer-events:none;opacity:0;transition:opacity .35s;white-space:pre-line;text-align:center;';
    }
    // vào đúng phần tử đang fullscreen để vẫn thấy được
    const fs = document.fullscreenElement;
    const parent = fs && fs.tagName !== 'VIDEO' ? fs : document.documentElement;
    if (toastEl.parentNode !== parent) parent.appendChild(toastEl);

    toastEl.textContent = text;
    toastEl.style.opacity = '0.75';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.style.opacity = '0'; }, ms);
  }

  // ===== Bảng phím tắt (Numpad 5) =====
  let helpEl = null;
  function toggleHelp() {
    if (helpEl && helpEl.isConnected) { helpEl.remove(); return; }
    const onOff = b => (b ? L('BẬT', 'ON') : L('TẮT', 'OFF'));
    const modes = { subAll: L('phụ đề, gộp', 'subs, merged'), subOne: L('phụ đề, 1 bản', 'subs, one'), ai: 'AI' };
    helpEl = document.createElement('div');
    helpEl.style.cssText = 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);z-index:2147483647;' +
      'max-height:92vh;overflow:auto;padding:14px 22px;border-radius:12px;background:rgba(0,0,0,.85);color:#fff;' +
      'font:500 16px/1.6 system-ui,sans-serif;white-space:pre;text-align:left;pointer-events:none;';
    helpEl.textContent = L([
      'PHÍM TẮT (bàn phím số)          bấm 5 để đóng',
      '',
      `+ / -          tốc độ khi có thoại  (${talk}x)`,
      `Shift + / -    tốc độ khi không thoại  (${quiet}x)`,
      `*              tự nhận diện thoại  (${onOff(auto)})`,
      `0              cách nhận diện  (${modes[mode]})`,
      `7 / 8          vào thoại muộn / sớm hơn  (sớm ${subLead}s)`,
      `.              bật/tắt toàn bộ script  (${onOff(enabled)})`,
      '',
      `2              học tiếng Anh  (${onOff(learnOn)})`,
      `3              mức lọc từ khó  (${learnRank})`,
      `6              đánh dấu từ đã biết  (${known.size} từ)`,
      `1              lớp phụ đề riêng  (${onOff(ovOn)})`,
      '4              đổi ngôn ngữ lớp phụ đề riêng',
      '',
      '9              xem phụ đề script đang đọc',
      'Enter          xem thời gian tiết kiệm',
      'Shift Enter    xóa thống kê',
      '/              debug',
      `Shift + *      ngôn ngữ / language`,
    ], [
      'SHORTCUTS (numpad)              press 5 to close',
      '',
      `+ / -          speed during dialogue  (${talk}x)`,
      `Shift + / -    speed without dialogue  (${quiet}x)`,
      `*              dialogue detection  (${onOff(auto)})`,
      `0              detection method  (${modes[mode]})`,
      `7 / 8          slow down later / earlier  (${subLead}s early)`,
      `.              whole script on/off  (${onOff(enabled)})`,
      '',
      `2              English learning mode  (${onOff(learnOn)})`,
      `3              word difficulty filter  (${learnRank})`,
      `6              mark known words  (${known.size})`,
      `1              overlay subtitles  (${onOff(ovOn)})`,
      '4              change overlay language',
      '',
      '9              show the subtitle the script reads',
      'Enter          time saved',
      'Shift Enter    reset stats',
      '/              debug',
      'Shift + *      ngôn ngữ / language',
    ]).join('\n');
    const fs = document.fullscreenElement;
    (fs && fs.tagName !== 'VIDEO' ? fs : document.documentElement).appendChild(helpEl);
  }

  // ===== Chọn từ đã biết (Numpad 6) =====
  let picker = null;   // { words, video, resume }
  const knownList = [];   // thứ tự vừa đánh dấu, để hoàn tác
  function pickerText() {
    return L('Đã biết từ nào?\n', 'Which word do you know?\n') + picker.words.map((w, i) => `${i + 1}  ${w}: ${dict[w] || '…'}`).join('\n') +
      (knownList.length ? `\n0  ${L('hoàn tác', 'undo')} "${knownList[knownList.length - 1]}"` : '') + L('\n6  đóng', '\n6  close');
  }
  function refreshLearn(v) {
    const st = learnState.get(v);
    if (st) st.rank = -1;   // dựng lại phụ đề
    learnTick();
  }
  function closePicker() {
    if (!picker) return;
    const p = picker; picker = null;
    if (toastEl) toastEl.style.opacity = '0';
    if (p.resume) p.video.play().catch(() => {});
  }
  function openPicker() {
    const v = vids().find(x => x.clientWidth > 200);
    const st = v && learnState.get(v);
    if (!learnOn || !st || !st.items.length) { toast(L('Bật chế độ học (phím 2) trước', 'Turn on learning mode first (key 2)'), 2000); return; }
    // câu đang hiện, hoặc câu có từ khó gần nhất trong 10 giây vừa qua
    const T = v.currentTime;
    const it = st.items.filter(i => i.words.length && i.cue.startTime <= T && i.cue.endTime > T - 10)
      .sort((a, b) => b.cue.startTime - a.cue.startTime)[0];
    if (!it && !knownList.length) { toast(L('Không có từ nào vừa dịch', 'No recently translated words'), 1500); return; }
    picker = { words: it ? it.words.slice() : [], video: v, resume: !v.paused };
    v.pause();
    toast(pickerText(), 600000);
  }
  // trả về true nếu phím đã được bảng chọn xử lý
  function pickerKey(code) {
    const n = /^Numpad([0-3])$/.exec(code);
    if (code === 'Numpad6') { closePicker(); return true; }
    if (!n) { closePicker(); return false; }
    const i = Number(n[1]), v = picker.video;
    if (i === 0) {
      const w = knownList.pop();
      if (w) { known.delete(w); saveKnown(); refreshLearn(v); closePicker(); toast(L('Sẽ dịch lại: ', 'Will translate again: ') + w, 1500); }
      return true;
    }
    const w = picker.words[i - 1];
    if (!w) return true;
    known.add(w); knownList.push(w); saveKnown();
    picker.words.splice(i - 1, 1);
    refreshLearn(v);
    if (picker.words.length) toast(pickerText(), 600000);
    else { closePicker(); toast(L('Đã nhớ: ', 'Marked as known: ') + w, 1500); }
    return true;
  }

  // ===== Phím =====
  const resume = () => ctx && ctx.state === 'suspended' && ctx.resume().catch(() => {});
  document.addEventListener('click', resume, true);

  document.addEventListener('keydown', e => {
    const t = e.target;
    if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (!vids().length) return;
    resume();

    if (picker && !/^Shift|^NumLock/.test(e.code) && pickerKey(e.code)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.code === 'Numpad6' && enabled) {
      openPicker();
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.code === 'Numpad5') {
      toggleHelp();
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (helpEl && helpEl.isConnected) helpEl.remove();   // bấm phím khác thì đóng bảng
    if (e.code === 'NumpadDecimal') {
      enabled = !enabled;
      save('vsk_on', enabled ? 1 : 0);
      if (!enabled) vids().forEach(v => { v.playbackRate = 1; });
      console.log('[VSK]', enabled ? 'BẬT' : 'TẮT (xem bình thường, 1x)');
      toast(enabled ? L('Tốc độ tự động: BẬT', 'Auto speed: ON') : L('Tốc độ tự động: TẮT (1x)', 'Auto speed: OFF (1x)'));
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.code === 'Numpad1' || e.code === 'Numpad4') {   // lớp phụ đề riêng (chạy được cả khi script đang tắt)
      const v = vids().find(x => x.clientWidth > 200);
      if (e.code === 'Numpad4') {
        const tr = v ? subTracks(v).filter(t => cueCount(t) > 0) : [];
        if (!tr.length) toast(L('Chưa có phụ đề rời nào đã tải', 'No subtitle track loaded yet'), 2000);
        else {
          ovOn = true; try { localStorage.setItem('vsk_ov', '1'); } catch (err) {}
          ovAdopt(tr[(tr.indexOf(ovTrack) + 1) % tr.length]);
          toast(L('Phụ đề riêng: ', 'Overlay subtitles: ') + trackName(ovTrack), 2000);
        }
      } else {
        ovOn = !ovOn;
        try { localStorage.setItem('vsk_ov', ovOn ? '1' : '0'); } catch (err) {}
        if (!ovOn) { ovRelease(); toast(L('Phụ đề riêng: TẮT', 'Overlay subtitles: OFF')); }
        else {
          ovTrack = null;
          const p = v && ovPick(v);
          if (p) ovAdopt(p);
          toast(L('Phụ đề riêng: BẬT\n', 'Overlay subtitles: ON\n') + (p ? trackName(p) : L('(chưa thấy phụ đề rời)', '(no subtitle track found)')), 2500);
        }
      }
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (!enabled) return;   // đang tắt: bỏ qua các phím còn lại

    if (e.code === 'Numpad2' || e.code === 'Numpad3') {   // học tiếng Anh: 2 bật/tắt, 3 đổi mức lọc
      if (e.code === 'Numpad3') {
        learnRank = LEARN_LEVELS[(LEARN_LEVELS.indexOf(learnRank) + 1) % LEARN_LEVELS.length];
        try { localStorage.setItem('vsk_learn_rank', learnRank); } catch (err) {}
        toast(L('Chỉ dịch từ ngoài ' + learnRank + ' từ phổ biến nhất', 'Only translating words outside the top ' + learnRank), 2500);
      } else if (MY === 'en') {
        toast("Learning mode needs your own language.\nSet MY_LANGUAGE at the top of the script (e.g. 'es').", 4000);
      } else {
        learnOn = !learnOn;
        try { localStorage.setItem('vsk_learn', learnOn ? '1' : '0'); } catch (err) {}
        if (learnOn) { initTranslator(); loadFreq(); if (ovOn) { ovOn = false; ovRelease(); } }
        vids().forEach(v => menuTries.delete(v));   // cho phép chọn lại phụ đề trong menu trang
        toast(learnOn ? L('Học tiếng Anh: BẬT', 'Learning mode: ON') : L('Học tiếng Anh: TẮT', 'Learning mode: OFF'), 2000);
      }
      learnTick();
      e.preventDefault();
      e.stopPropagation();
      return;
    }
if (e.code === 'Numpad9') {   // xem script đang đọc phụ đề thế nào
      const v = vids().find(x => x.clientWidth > 200);
      let msg = L('Chế độ AI (không dựa vào phụ đề)', 'AI mode (not using subtitles)');
      if (v && mode !== 'ai') {
        const s = getState(v);
        s.subScanAt = -1e9;
        refreshSubs(v, s, performance.now());
        const off = offsetFor(s.subUse), T = v.currentTime - off;
        const cue = (s.subUse || []).flatMap(t => Array.from(t.cues || [])).find(c => c.startTime <= T && T < c.endTime);
        msg = s.subStarts
          ? L('Lệch đang cộng: ' + off + 's (trang báo ' + siteOffset + 's)\nScript thấy lúc này: ', 'Offset applied: ' + off + 's (site says ' + siteOffset + 's)\nScript sees now: ') + (cue ? String(cue.text).replace(/<[^>]*>/g, '') : L('(không có thoại)', '(no dialogue)'))
          : L('Không đọc được phụ đề, đang dùng AI', 'Cannot read subtitles, using AI');
      }
      toast(msg, 4000);
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.code === 'Numpad7' || e.code === 'Numpad8') {   // chỉnh độ báo trước câu thoại (chế độ phụ đề)
      subLead = Math.min(3, Math.max(0.1, Math.round((subLead + (e.code === 'Numpad8' ? 0.2 : -0.2)) * 10) / 10));
      save('vsk_lead', subLead);
      toast(L('Về tốc độ thoại sớm ', 'Slow down early by ') + subLead + 's' + (mode === 'ai' ? L('\n(chỉ có tác dụng ở chế độ phụ đề)', '\n(subtitle mode only)') : ''), 1800);
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.code === 'NumpadAdd' || e.code === 'NumpadSubtract') {
      const d = e.code === 'NumpadAdd' ? STEP : -STEP;
      if (e.shiftKey) { quiet = clamp(quiet + d); save('vsk_quiet', quiet); toast(L('Không thoại: ', 'No dialogue: ') + quiet + 'x'); }
      else { talk = clamp(talk + d); save('vsk_talk', talk); toast(L('Thoại: ', 'Dialogue: ') + talk + 'x'); }
    } else if (e.code === 'NumpadMultiply' && e.shiftKey) {   // đổi ngôn ngữ / switch language
      const next = MY === 'vi' ? (browserLang() === 'vi' ? 'en' : browserLang()) : 'vi';
      try { localStorage.setItem('vsk_lang', next); } catch (err) {}
      toast(next === 'vi' ? 'Đã chuyển sang tiếng Việt\nTải lại trang để áp dụng' : 'Language: ' + langName(next) + '\nReload the page to apply', 3000);
    } else if (e.code === 'NumpadMultiply') {
      auto = !auto; save('vsk_auto', auto ? 1 : 0);
      toast(auto ? L('Tự nhận diện thoại: BẬT', 'Dialogue detection: ON') : L('Tự nhận diện thoại: TẮT (cố định ', 'Dialogue detection: OFF (fixed ') + talk + 'x)');
    } else if (e.code === 'Numpad0') {
      const order = ['subAll', 'subOne', 'ai'];
      const names = { subAll: L('phụ đề rời, gộp tất cả', 'subtitles, all tracks merged'), subOne: L('phụ đề rời, chỉ 1 phụ đề', 'subtitles, one track'), ai: L('AI nhận diện giọng nói', 'AI voice detection') };
      mode = order[(order.indexOf(mode) + 1) % order.length];
      try { localStorage.setItem('vsk_mode', mode); } catch (err) {}
      let msg = L('Chế độ: ', 'Mode: ') + names[mode];
      const v = vids().find(x => x.clientWidth > 200);
      if (mode !== 'ai' && v) {
        const s = getState(v);
        s.subScanAt = -1e9; s.subUse = null;
        refreshSubs(v, s, performance.now());
        msg += s.subStarts ? '\n' + s.subInfo : L('\n(không thấy phụ đề rời, tạm dùng AI)', '\n(no subtitle track, using AI)');
      }
      toast(msg, 3000);
    } else if (e.code === 'NumpadEnter') {
      if (e.shiftKey) {
        savedPage = mediaPage = savedAll = mediaAll = 0;
        persist();
        toast(L('Đã xóa thống kê thời gian tiết kiệm', 'Time-saved stats cleared'));
      } else {
        toast(statsText(), 4500);
      }
    } else if (e.code === 'NumpadDivide') {
      DEBUG = !DEBUG;
      console.log('[VSK] debug', DEBUG ? 'BẬT' : 'TẮT', '| engine:', VAD.status);
    } else return;

    e.preventDefault();
    e.stopPropagation();
    log({ talk, quiet, auto });
    tick();
  }, true);
})();
