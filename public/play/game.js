/* Guilty by Default — 3인 플레이 게임 (v4: 시나리오 대본집 기반). 내용은 script.json, 디자인은 ds.css + game.css.
 * 마우스가 기본: 클릭 = 선택·다음 (Enter/Space 도 다음), Esc = 설정.  ?zone=1(전시장) = 90초 무입력 시 처음으로,  ?test=1 = 통계 제외 */
(function () {
'use strict';
var SC = null, CH = [];
var Q = location.search, KIOSK = /[?&](kiosk|zone)=1/.test(Q), TEST = /[?&]test=1/.test(Q);
var backEl = document.getElementById('back'), cv = document.getElementById('canvas'), uiEl = document.getElementById('ui'), root = document.documentElement;
var S = { ci: 0, c1: 0, c2: 0 }, run = 0;
var STEPS = ['오프닝', '도입', '선택 1', '결과', '마주침', '선택 2', '엔딩'];
var played = {}, reached = {};
try { localStorage.removeItem('gbd_end'); localStorage.removeItem('gbd_played'); } catch (e) {} /* 예전 버전이 남긴 기록 정리 */
function save() { /* 관람객 간에 기록이 이어지지 않도록 저장하지 않는다 */ }

/* ---------- 화면 맞춤 ---------- */
function fit() {
  var W = root.clientWidth || innerWidth, H = root.clientHeight || innerHeight, s = Math.min(W / 1600, H / 900);
  var t = 'translate(' + Math.round((W - 1600 * s) / 2) + 'px,' + Math.round((H - 900 * s) / 2) + 'px) scale(' + s + ')';
  cv.style.transform = t; if (uiEl) uiEl.style.transform = t; if (hudEl) hudEl.style.transform = t;
}
addEventListener('resize', fit); addEventListener('load', fit); if (window.visualViewport) visualViewport.addEventListener('resize', fit); fit();

/* ---------- 도우미 ---------- */
function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
var ghost = el('div', ''); ghost.id = 'ghost'; backEl.parentNode.insertBefore(ghost, backEl); /* 장면이 바뀌는 동안 이전 배경을 뒤에 남겨 두는 층 (번쩍임 방지) */
/* 그라데이션·딤은 컷마다 새로 만들지 않고 한 번만 만든 층의 투명도만 서서히 바꾼다 (깜빡임 방지) */
var fxEl = el('div', ''); fxEl.id = 'fx'; fxEl.innerHTML = '<div class="layer shade dn"></div><div class="layer shade up"></div><div class="layer scrim dim"></div>'; backEl.parentNode.insertBefore(fxEl, backEl.nextSibling);
function fxSet(shade, scrim, tall) { fxEl.setAttribute('data-shade', shade || ''); fxEl.setAttribute('data-scrim', scrim ? '1' : ''); fxEl.setAttribute('data-tall', tall ? '1' : ''); }
/* 좌측 위 인물 사진도 컷마다 새로 그리지 않고, 인물이 같으면 그대로 둔다 */
var hudEl = el('div', ''); hudEl.id = 'hudl'; cv.parentNode.insertBefore(hudEl, cv.nextSibling); fit();
var hudWant = null, hudKey = null, hudQ = false;
function setHud(c) { hudWant = c; if (hudQ) return; hudQ = true; Promise.resolve().then(function () { hudQ = false; applyHud(); }); }
function applyHud() {
  var c = hudWant; if (!c || !c.portrait) { hudEl.classList.remove('on'); return; }
  if (hudKey !== c.portrait) { hudKey = c.portrait; hudEl.innerHTML = ''; var a = avatarEl(c.portrait); if (a) hudEl.appendChild(a); }
  hudEl.classList.add('on');
}
/* 배경 전환 규칙: #ghost 는 '지금 눈에 보이는 마지막 그림'만 들고 있다.
   새 그림이 다 뜨면 비우고, 다음 컷에 그림이 없으면 서서히 지운다. 낡은 타이머는 BG.tok 으로 무효화해서
   이미 지나간 그림이 다시 나타나거나 새 그림이 갑자기 사라지는 일이 없게 한다. */
var BG = { tok: 0, fading: false };
function ghostClear() { BG.tok++; BG.fading = false; ghost.innerHTML = ''; ghost.style.transition = 'none'; ghost.style.opacity = '1'; }
function scene(name) {
  var prev = backEl.querySelector('.bgimg');
  if (prev) { /* 지금 보이는 그림을 ghost 로 넘겨 받는다 (페이드 도중이면 그 투명도 그대로) */
    var o = parseFloat(getComputedStyle(prev).opacity); if (isNaN(o)) o = 1;
    if (o >= 1 || BG.fading) ghostClear(); else BG.tok++;
    var g = prev.cloneNode(); g.removeAttribute('style'); g.className = 'bgimg'; g.style.opacity = o; ghost.style.transition = 'none'; ghost.style.opacity = '1'; ghost.appendChild(g);
    if (o < 1) { void g.offsetWidth; g.style.transition = 'opacity .25s ease'; g.style.opacity = '1'; }
  } else if (backEl.classList.contains('ph')) ghostClear(); /* 자리표시 컷이 덮고 있던 옛 그림이 되살아나지 않게 */
  else if (!BG.fading) BG.tok++;
  root.setAttribute('data-scene', name); cv.innerHTML = ''; backEl.innerHTML = ''; backEl.className = ''; fxSet('', false); setHud(null);
}
var CAV = { el: null, src: '' }; /* 말하는 사람 프로필(고정 자리) */
var PRE = {}; /* 미리 불러 디코딩해 둔 이미지 (큰 PNG 때문에 전환이 툭 끊기거나 늦게 뜨는 것 방지) */
function pre(src) { if (!src) return Promise.resolve(false); if (PRE[src]) return PRE[src].p; var im = new Image(), o = { im: im }; o.p = new Promise(function (ok) { im.onload = function () { (im.decode ? im.decode() : Promise.resolve()).catch(function () {}).then(function () { ok(true); }); }; im.onerror = function () { ok(false); }; }); im.src = src; PRE[src] = o; return o.p; }
var WARM = -1;
function warm(c) { /* 이 인물의 컷 이미지를 앞에서부터 하나씩 미리 받아 둔다 */
  if (!c) return; var list = [], add = function (a) { (a || []).forEach(function (x) { if (x && x.src) list.push(x.src); }); };
  add(c.intro); (c.after1 || []).forEach(add); add(c.mid); add(c.endings); [].concat(c.intro || [], c.mid || [], c.endings || []).forEach(function (x) { if (x && x.cross && x.cross.src) list.push(x.cross.src); });
  list.reduce(function (p, u) { return p.then(function () { return pre(u); }); }, Promise.resolve());
}
/* ---------- 로딩 화면: 컷 앞에 '이 컷 앞에 로딩 화면'을 켜 두면, 거기서 다음 로딩 지점 전까지의 이미지를 미리 받는다 ---------- */
function segUrls(arr, k) {
  var u = [];
  for (var j = k; j < arr.length; j++) {
    var x = arr[j]; if (j > k && x.loadBefore) break;
    (x.src ? [x.src] : imgCands(x.id, '')).forEach(function (s) { u.push(s); });
    if (x.cross && x.cross.src) u.push(x.cross.src);
    if (x.profile && x.profile.img) u.push(x.profile.img);
  }
  return u.filter(function (s, i) { return s && u.indexOf(s) === i; });
}
function loadScreen(urls, my) {
  return new Promise(function (res) {
    var L = SC.loading || {}, org = SC.org || {}, tips = (L.tips || []).filter(function (t) { return t && String(t).trim(); });
    if (!tips.length && org.text) tips = [org.text];
    var min = L.min >= 0 && L.min !== '' && L.min != null ? +L.min : 1500;
    scene('load');
    if (L.img) { var li = new Image(); li.className = 'bgimg'; li.onload = function () { if (root.getAttribute('data-scene') === 'load' && backEl.isConnected) showBg(li); }; li.src = L.img; }
    fxSet('', false); /* 딤 없음 */
    var box = el('div', 'loading', '<div class="lfill"></div><div class="ltip"><div class="lh"></div><p class="lt"></p></div><div class="lbar"><i></i></div><div class="lpct">0%</div>');
    cv.appendChild(box);
    var bar = box.querySelector('.lbar i'), fill = box.querySelector('.lfill'), pct = box.querySelector('.lpct'), lh = box.querySelector('.lh'), lt = box.querySelector('.lt'), ti = 0, timer = 0, done = 0, total = urls.length;
    if (L.title && String(L.title).trim()) { lh.textContent = L.title; lh.className = 'lh big'; } else lh.textContent = org.title || ''; /* 제목을 적으면 크게, 비우면 단체 이름이 작게 */
    function tip() { if (!tips.length) return; lt.style.opacity = '0'; setTimeout(function () { if (!box.isConnected) return; lt.textContent = tips[ti++ % tips.length]; lt.style.opacity = '1'; }, ti ? 350 : 0); }
    tip(); if (tips.length > 1) timer = setInterval(function () { if (!box.isConnected) clearInterval(timer); else tip(); }, 5000);
    /* 로딩바: 이미지 받은 비율과 '최소 표시 시간' 경과 비율 중 느린 쪽을 따라 부드럽게 차올라, 다 받고 시간이 다 찬 순간 100%가 된다 */
    var t0 = Date.now(), cur = 0, raf = 0, fin = false;
    function goal() { var t = min > 0 ? Math.min(1, (Date.now() - t0) / min) : 1, d = total ? done / total : 1; return Math.min(t, d); }
    function prog() { if (!box.isConnected) return; cur += (goal() - cur) * 0.2; if (fin) cur = 1; bar.style.width = (cur * 100).toFixed(2) + '%'; pct.textContent = Math.round(cur * 100) + '%'; if (!fin) raf = requestAnimationFrame(prog); }
    prog();
    var jobs = urls.map(function (u) { return Promise.race([pre(u), new Promise(function (r) { setTimeout(r, 20000); })]).then(function () { done++; }); });
    var minP = new Promise(function (r) { setTimeout(r, min); });
    Promise.all([Promise.all(jobs), minP]).then(function () { clearInterval(timer); fin = true; cancelAnimationFrame(raf); bar.style.width = '100%'; pct.textContent = '100%';
      setTimeout(function () { /* 다 받으면 자동으로 넘어가지 않고, 플레이어가 클릭하면 다음으로 */
        if (!box.isConnected) return;
        pct.textContent = ''; box.appendChild(el('div', 'lgo', '클릭해서 계속<i></i>'));
        var tap = el('div', 'ltap'); box.appendChild(tap); tap.addEventListener('click', function () { tap.remove(); res(); });
      }, 250);
    });
  });
}
var BACKFN = null, CANBACK = false, LI = 0, prevBtn = null;
var prevT = 0;
function setPrev(on, back, now) { /* 컷이 바뀌는 사이에 잠깐 꺼졌다 켜지며 깜빡이지 않도록, 끄는 건 늦추고 곧 다시 켜지면 취소한다 */
  if (!prevBtn) return; clearTimeout(prevT);
  if (on) { prevBtn.classList.add('on'); prevBtn.classList.toggle('nob', !back); return; }
  if (now) { prevBtn.classList.remove('on'); return; }
  prevT = setTimeout(function () { prevBtn.classList.remove('on'); }, 1600);
}
async function runArr(arr, step, my) { /* 대사 컷을 차례로 보여 준다. 이전 버튼을 누르면 앞 대사·앞 컷으로 돌아간다 */
  var shown = [], loaded = {};
  for (var k = 0; k < arr.length; k++) {
    if (my !== run) return;
    if (arr[k].loadBefore && !loaded[k]) { loaded[k] = 1; await loadScreen(segUrls(arr, k), my); if (my !== run) return; }
    CANBACK = shown.length > 0;
    var r = await cut(Object.assign({ step: step }, arr[k]), my);
    if (r === 'skip') continue;
    if (r === 'back') { if (shown.length) k = shown.pop() - 1; else k--; continue; }
    shown.push(k);
  }
}
function showBg(im) { /* 새 배경을 이전 배경 위에서 서서히 나타나게 */
  im.style.opacity = '0'; backEl.insertBefore(im, backEl.firstChild); void im.offsetWidth;
  im.style.transition = 'opacity .7s ease'; im.style.opacity = '1'; /* 이미지 전환의 페이드는 항상 켜 둔다 */
  var t = BG.tok; setTimeout(function () { if (BG.tok === t && im.parentNode) { im.dataset.done = '1'; ghostClear(); } }, 760);
}
function fadeOutGhost() { /* 다음 컷에 이미지가 없으면 이전 이미지가 서서히 사라진다 */
  if (!ghost.firstChild) return; var t = ++BG.tok; BG.fading = true; void ghost.offsetWidth; ghost.style.transition = 'opacity .7s ease'; ghost.style.opacity = '0';
  setTimeout(function () { if (BG.tok === t) ghostClear(); }, 780);
}
function coverGhost() { /* 이미지 없는 화면이 위에서 서서히 덮이는 동안 이전 그림은 뒤에 둔다 */
  if (!ghost.firstChild) return false; var t = BG.tok; setTimeout(function () { if (BG.tok === t) ghostClear(); }, 780); return true;
}
var PH = !/[?&]ph=0/.test(Q); /* 이미지가 없는 컷은 컷 번호·스토리보드 설명을 보여 준다 (?ph=0 이면 숨김) */

/* ---------- 소리 · 설정 ---------- */
var VOL = { v: 0.7, mute: false };
try { var sv = JSON.parse(localStorage.getItem('gbd_vol') || 'null'); if (sv && typeof sv.v === 'number') { VOL.v = Math.max(0, Math.min(1, sv.v)); VOL.mute = !!sv.mute; } } catch (e) {}
function saveVol() { try { localStorage.setItem('gbd_vol', JSON.stringify(VOL)); } catch (e) {} }
var AU = { bgm: null, ctx: null };
function gain() { return VOL.mute ? 0 : VOL.v; }
function applyVol() { if (AU.bgm) AU.bgm.volume = gain(); }
function startBgm() { /* script.json 의 audio.bgm 경로가 있을 때만. 브라우저 규칙상 첫 클릭 뒤에 시작 */
  var src = SC && SC.audio && SC.audio.bgm; if (!src || AU.bgm) return;
  var a = new Audio(src); a.loop = true; a.volume = gain(); a.onerror = function () { AU.bgm = null; }; AU.bgm = a; a.play().catch(function () {});
}
function sfx(src) { if (!src || gain() === 0) return; try { var a = new Audio(src); a.volume = gain(); a.play().catch(function () {}); } catch (e) {} }
function beep() { /* 설정에서 음량을 맞출 때 확인용으로 짧게 울리는 소리 */
  try { var C = window.AudioContext || window.webkitAudioContext; if (!C || gain() === 0) return; AU.ctx = AU.ctx || new C(); var o = AU.ctx.createOscillator(), g = AU.ctx.createGain(); o.type = 'sine'; o.frequency.value = 523; g.gain.value = gain() * 0.25; o.connect(g); g.connect(AU.ctx.destination); o.start(); o.stop(AU.ctx.currentTime + 0.18); } catch (e) {}
}
var setOpen = false, panel = null, setDim = null;
var ICON_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6"/><path d="M18 6.5a8 8 0 0 1 0 11"/></svg>';
var ICON_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';
function openSettings() {
  if (setOpen) return; setOpen = true;
  var inGame = root.getAttribute('data-scene') !== 'title';
  panel = el('div', 'setp', '<div class="card" role="dialog" aria-label="설정"><h3>설정</h3>' +
    '<div class="srow"><button class="smute" id="smute" aria-label="소리 켜기/끄기"></button><input id="svol" type="range" min="0" max="100" step="5" aria-label="음량"><output id="sout"></output></div>' +
    (!KIOSK ? '<div class="srow one"><button class="sbtn" id="sweb">웹사이트로 돌아가기</button></div>' : '') + /* 웹 방문자 전용 (전시장 ?zone=1 에는 없음) */
    (inGame ? '<div class="srow one"><button class="sbtn" id="shome">처음 화면으로</button></div>' : '') +
    '<div class="sfoot"><span class="snote">F로 전체 화면' + '</span><button class="sbtn primary" id="sclose">닫기</button></div></div>');
  setDim = el('div', 'setdim'); document.body.appendChild(setDim); setDim.addEventListener('click', closeSettings); /* 화면 전체(레터박스 포함)를 덮는 딤 */
  uiEl.appendChild(panel);
  var rv = panel.querySelector('#svol'), ro = panel.querySelector('#sout'), rm = panel.querySelector('#smute');
  function draw() { rv.value = VOL.mute ? 0 : Math.round(VOL.v * 100); ro.textContent = VOL.mute ? '꺼짐' : rv.value; rm.innerHTML = VOL.mute ? ICON_OFF : ICON_ON; rv.style.opacity = VOL.mute ? 0.4 : 1; }
  rv.oninput = function () { VOL.v = rv.value / 100; VOL.mute = VOL.v === 0; applyVol(); saveVol(); draw(); };
  rv.onchange = function () { beep(); };
  rm.onclick = function () { VOL.mute = !VOL.mute; if (!VOL.mute && VOL.v === 0) VOL.v = 0.7; applyVol(); saveVol(); draw(); if (!VOL.mute) beep(); };
  var w = panel.querySelector('#sweb'); if (w) w.onclick = function () { location.href = '../index.html'; };
  var h = panel.querySelector('#shome'); if (h) h.onclick = function () { restart(); };
  panel.querySelector('#sclose').onclick = closeSettings;
  panel.addEventListener('click', function (e) { if (e.target === panel) closeSettings(); });
  draw();
}
function closeSettings() { if (!setOpen) return; setOpen = false; if (panel) panel.remove(); panel = null; if (setDim) setDim.remove(); setDim = null; }
(function () {
  var g = el('button', '', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>');
  g.id = 'gear'; g.setAttribute('aria-label', '설정'); g.onclick = function () { setOpen ? closeSettings() : openSettings(); };
  if (uiEl) uiEl.appendChild(g);
  prevBtn = el('div', '', '<button type="button" class="pv"><i></i>이전</button><button type="button" class="nx2">다음<i></i></button>'); prevBtn.id = 'prevbtn';
  prevBtn.querySelector('.pv').onclick = function (e) { e.stopPropagation(); if (BACKFN) BACKFN(); };
  prevBtn.querySelector('.nx2').onclick = function (e) { e.stopPropagation(); if (onNext) onNext(); };
  if (uiEl) uiEl.appendChild(prevBtn);
})();

/* 커서: 기본 커서는 숨기고, play/cursor.svg(또는 .png)·cursor-hover.svg(또는 .png) 를 두면 그 그림을 쓴다.
   파일이 없으면 작은 점으로 대신한다. 핫스팟(그림에서 '찍히는 점')은 CSS 변수 --cur-x / --cur-y (기본: 그림의 왼쪽 위) */
(function () {
  if (!window.matchMedia || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  var cur = document.createElement('div'); cur.id = 'cur'; document.body.appendChild(cur);
  var imgs = { n: '', h: '' };
  function probe(key, names) { (function next(i) { if (i >= names.length) return; var im = new Image(); im.onload = function () { imgs[key] = names[i]; paint(); }; im.onerror = function () { next(i + 1); }; im.src = names[i]; })(0); }
  var hov = false, vis = false;
  function paint() { var u = (hov && imgs.h) || imgs.n; cur.style.backgroundImage = u ? 'url("' + u + '")' : ''; cur.classList.toggle('dot', !u); cur.classList.toggle('hov', hov); }
  paint(); probe('n', ['cursor.svg', 'cursor.png']); probe('h', ['cursor-hover.svg', 'cursor-hover.png']);
  document.addEventListener('mousemove', function (e) {
    cur.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)';
    if (!vis) { vis = true; cur.classList.add('on'); }
    var t = e.target, h = !!(t && t.closest && t.closest('button, .tap, .opt, .cs-card, #gear, input, a, [role="button"]'));
    if (h !== hov) { hov = h; paint(); }
  }, { passive: true });
  document.addEventListener('mouseleave', function () { vis = false; cur.classList.remove('on'); });
  document.addEventListener('mouseenter', function () { vis = true; cur.classList.add('on'); });
  document.documentElement.classList.add('nocur');
})();

/* 입력: 선택 대기 / 다음 대기 */
var onNext = null, idleT = 0;
var IDLE_MS = (/[?&]idle=(\d+)/.exec(Q) ? +/[?&]idle=(\d+)/.exec(Q)[1] * 1000 : 90000), idleBox = null, idleCt = 0;
function restart() { /* 처음으로: 페이지를 새로 불러오지 않고 상태만 초기화한다 (전체 화면이 풀리지 않게). 모든 인물이 다시 선택지에 나타남 */
  run++; played = {}; reached = {}; S = { ci: 0, c1: 0, c2: 0 }; onNext = null;
  closeSettings(); idleClose(); clearTimeout(idleT);
  if (AU.bgm) { try { AU.bgm.pause(); } catch (e) {} AU.bgm = null; }
  boot(); poke();
}
function idleClose() { clearInterval(idleCt); if (idleBox) { idleBox.remove(); idleBox = null; } }
function idlePrompt() { /* 전시장: 무입력이 이어지면 화면을 어둡게 하고 5초 카운트다운, 그래도 반응이 없으면 처음 화면으로 */
  if (root.getAttribute('data-scene') === 'title') return poke();
  idleClose(); var n = 5;
  idleBox = el('div', 'idle'); var inner = el('div', 'idlein', '<div class="it">아직 거기 계시나요?</div><div class="in">' + n + '</div><div class="ih">화면을 누르면 계속할 수 있어요</div>');
  inner.style.transform = uiEl.style.transform; idleBox.appendChild(inner); document.body.appendChild(idleBox);
  idleCt = setInterval(function () { n--; if (n <= 0) { clearInterval(idleCt); restart(); return; } var c = idleBox && idleBox.querySelector('.in'); if (c) c.textContent = n; }, 1000);
}
function poke() {
  if (!KIOSK) return; clearTimeout(idleT); idleClose();
  idleT = setTimeout(idlePrompt, IDLE_MS);
}
document.addEventListener('keydown', function (e) {
  poke();
  if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) { /* F = 전체 화면 켜기/끄기 (웹·전시장 공통) */
    e.preventDefault();
    if (document.fullscreenElement) { if (document.exitFullscreen) document.exitFullscreen(); }
    else if (root.requestFullscreen) { try { var p = root.requestFullscreen(); if (p && p.catch) p.catch(function () {}); } catch (x) {} }
    return;
  }
  if (e.key === 'Escape') { e.preventDefault(); setOpen ? closeSettings() : openSettings(); return; }
  if (setOpen) return;
  if ((e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') && onNext) { e.preventDefault(); onNext(); }
  if (e.key === 'ArrowLeft' && BACKFN) { e.preventDefault(); BACKFN(); }
});
function goFull() { if (document.fullscreenElement || !root.requestFullscreen) return; try { var p = root.requestFullscreen(); if (p && p.catch) p.catch(function () {}); } catch (x) {} }
document.addEventListener('pointerdown', function () { poke(); if (KIOSK) goFull(); }); /* 전시장: 화면을 클릭하면 전체 화면으로 (브라우저는 클릭·키 입력 뒤에만 허용) */

/* ---------- 서버 기록 ---------- */
function postJson(url, o) { return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) }); }
function prog(step, ans) { try { postJson('/api/progress', { step: step, ans: ans == null ? undefined : String(ans) }).catch(function () {}); } catch (e) {} }
function qGet() { try { return JSON.parse(localStorage.getItem('gbd_q') || '[]'); } catch (e) { return []; } }
function qSet(a) { try { localStorage.setItem('gbd_q', JSON.stringify(a)); } catch (e) {} }
function flush() { var q = qGet(); if (!q.length) return; qSet([]); q.forEach(function (p) { postJson('/api/play', p).catch(function () { qSet(qGet().concat([p])); }); }); }
function report(p) { postJson('/api/play', p).then(function (r) { if (!r.ok && r.status !== 200) throw 0; }).catch(function () { qSet(qGet().concat([p])); }); }
flush();

/* ---------- 장면 요소 ---------- */
var IMG_PREFIX = { A: 'SY' }; /* 컷 A-S<n> → media/SY_S<n>.webp. 다른 인물은 이름이 정해지면 여기에 추가 (예: B: 'RS') */
function imgCands(id, src) {
  var c = src ? [src] : [], m = /^([A-Z])-S(\d+)$/.exec(id || '');
  if (m && IMG_PREFIX[m[1]]) { var base = 'media/' + IMG_PREFIX[m[1]] + '_S' + m[2]; c.push(base + '.webp', base + '.png'); }
  ['webp', 'png', 'jpg'].forEach(function (e) { c.push('scenes/' + id + '.' + e); });
  return c;
}
function bg(id, desc, src) { /* 배경은 화면 전체(#back, cover)에 깔고, 안내 칩만 1600x900 안에 둔다 */
  var b = el('div', 'layer bg'); cv.appendChild(b);
  function none() { if (!PH) { fadeOutGhost(); return; } backEl.className = 'ph' + (coverGhost() ? ' fadein' : ''); b.classList.add('ph'); b.innerHTML = '<span class="id">' + esc(id || '') + '</span><div class="ds">' + esc(desc || '') + '</div>'; }
  if (!id) { none(); return b; }
  var c = imgCands(id, src), i = 0, im = new Image(); im.className = 'bgimg';
  b.ready = new Promise(function (ok) {
    im.onload = function () { (im.decode ? im.decode() : Promise.resolve()).catch(function () {}).then(function () { if (b.isConnected) showBg(im); ok(); }); }; /* 다 불러오고 디코딩한 뒤에 페이드 */
    im.onerror = function () { if (!b.isConnected) return ok(); if (++i < c.length) im.src = c[i]; else { none(); ok(); } };
  });
  im.src = c[0];
  return b;
}
function avatarEl(src) { /* 둥근 프로필 사진. 파일이 없으면 만들지 않는다 (자리표시 없음) */
  if (!src) return null; var d = el('span', 'av'), im = new Image(); im.alt = ''; im.onerror = function () { d.dataset.bad = '1'; d.remove(); }; im.src = src; /* 사진은 대사가 뜨기 전에 미리 받아 두므로(아래 pre) 대사·이름과 같은 순간에 보인다 */ d.appendChild(im); return d;
}
function speakerImg(ln) { /* 말한 사람의 사진: 줄의 img → 인물의 cast[이름] → 주인공 본인의 portrait */
  var c = CH[S.ci], who = ln.who || ''; if (ln.img) return ln.img; if (!c || !who || ln.kind === 'hook') return '';
  var base = who.replace(/\s*\(.*\)\s*$/, '').trim(), cast = c.cast || {};
  if (cast[who]) return cast[who]; if (cast[base]) return cast[base];
  return (who === c.name || base === c.name) ? (c.portrait || '') : '';
}
function hud(step) { /* 좌측 위: 인물 사진(타원)만. 이름은 표시하지 않는다 */
  var c = step > 0 ? CH[S.ci] : null; if (!c) return;
  var av = avatarEl(c.portrait); if (!av) return; var h = el('div', 'hud'); h.appendChild(av); cv.appendChild(h);
}
function frame(img, cls) { return '<div class="frame ' + (cls || '') + '">' + (img ? '<img src="' + esc(img) + '" alt="">' : '<span class="nop">PROFILE</span>') + '</div>'; }
function showCard(html) { var d = el('div', 'pcard', html); cv.appendChild(d); return d; }
/* 한 컷: 배경 + 자막 줄들. 클릭/Enter 로 넘김. 줄마다 ms>0 이면 그 시간 뒤 자동으로 넘어감
 * 컷 옵션: mark={id,name}(엔딩 이름표) · top(자막 위쪽) · scene · sfx */
function match(w) { /* 조건 {c1:[0,2], c2:[1]} : 고른 선택이 목록에 있어야 통과 (칸이 없으면 상관없음) */
  if (!w) return true; var ok = true;
  ['c1', 'c2'].forEach(function (k) { if (w[k] && w[k].length && w[k].indexOf(S[k]) < 0) ok = false; });
  return ok;
}
function resolveLines(arr) { /* 조건에 안 맞는 줄은 빼고, 맞는 ‘다른 대사’가 있으면 그 줄을 바꿔 끼운다 */
  var out = [];
  (arr || []).forEach(function (ln) {
    if (!match(ln.when)) return;
    var r = ln, alts = ln.alts || [];
    for (var i = 0; i < alts.length; i++) if (match(alts[i].when)) { r = Object.assign({}, ln, { who: alts[i].who != null && alts[i].who !== '' ? alts[i].who : ln.who, text: alts[i].text != null ? alts[i].text : ln.text, kind: alts[i].kind != null && alts[i].kind !== '' ? alts[i].kind : ln.kind }); break; }
    out.push(r);
  });
  return out;
}
function crossfx(x, b, my) { /* 이미지 A(컷 이미지) 위에 이미지 B 를 깜빡이며 얹는다. 간격이 점점 짧아져 빨라진다 */
  var A = backEl.querySelector('.bgimg'); if (!A || !x || !x.src) return;
  var B = new Image(); B.className = 'bgimg xb'; B.style.opacity = '0'; B.src = x.src; backEl.appendChild(B);
  var t = Math.max(40, +x.start || 700), e = Math.max(30, +x.end || 70), dur = Math.max(500, +x.dur || 5000), on = false, el_ = 0, soft = !!x.soft;
  function alive() { return my === run && b.isConnected && B.parentNode === backEl; }
  function finish() {
    if (!alive()) return; B.style.transition = '';
    if (x.endOn === 'B') { B.style.opacity = '1'; B.className = 'bgimg'; if (A.parentNode) A.remove(); } else { B.remove(); }
  }
  function step() {
    if (!alive()) return; on = !on; B.style.transition = soft ? 'opacity ' + Math.round(t * 0.7) + 'ms linear' : 'none'; B.style.opacity = on ? '1' : '0';
    el_ += t; t = Math.max(e, t * 0.88);
    if (el_ >= dur) { setTimeout(function () { if (alive()) { if (x.endOn === 'B' && !on) { B.style.transition = 'none'; B.style.opacity = '1'; } if (x.endOn !== 'B' && on) { B.style.transition = 'none'; B.style.opacity = '0'; } finish(); } }, Math.round(t)); return; }
    setTimeout(step, Math.round(t));
  }
  setTimeout(step, Math.round(t));
}
async function cut(o, my) { var r = await cut0(o, my); setPrev(false); return r; }
async function cut0(o, my) {
  if (my !== run) return;
  LI = 0;
  if (!match(o.when)) return 'skip'; /* 컷 전체 조건 */
  var lines = resolveLines(o.lines);
  if ((o.lines || []).length && !lines.length && !o.profile && !o.mark && !o.card) return 'skip'; /* 대사가 전부 조건에 안 맞으면 컷을 건너뜀 */
  scene(o.scene || 'cine'); var bgl = bg(o.id, o.desc, o.src); var shaded = false, fxMode = o.top ? 'up' : 'dn';
  if (o.step > 0) setHud(CH[S.ci]); /* 인물을 고른 뒤에는 좌측 위 프로필을 늘 보여 준다 */
  if (lines.length && !(+o.lead) && !(+lines[0].delay > 0) && !o.profile) { fxSet(fxMode); shaded = true; } /* 바로 자막이 뜨는 컷: 앞 컷의 그라데이션을 그대로 이어 간다 */
  if (o.mark) cv.appendChild(el('div', 'endmark', '<div class="id">' + esc(o.mark.id) + '</div><h2>' + esc(o.mark.name) + '</h2>'));
  if (bgl.ready) { await Promise.race([Promise.all([bgl.ready, o.cross && o.cross.src ? pre(o.cross.src) : 0]), new Promise(function (r) { setTimeout(r, 5000); })]); if (my !== run) return; } /* 이미지가 뜬 다음에 대사·연출 시작 */
  if (o.cross && o.cross.src) crossfx(o.cross, bgl, my); /* 이미지 A·B 교차 연출 */
  if (WARM !== S.ci) { WARM = S.ci; warm(CH[S.ci]); }
  var tap = el('div', 'tap'); cv.appendChild(tap);
  var hit = el('div', 'hit', '▼'); cv.appendChild(hit);
  tap.addEventListener('click', function () { if (onNext) onNext(); });
  function hold(ms, showHit) { return new Promise(function (res) { var t = ms ? setTimeout(go, ms) : 0; function go() { clearTimeout(t); hit.classList.remove('on'); onNext = null; BACKFN = null; res(); } if (showHit) hit.classList.add('on'); onNext = go; BACKFN = function () { clearTimeout(t); hit.classList.remove('on'); onNext = null; BACKFN = null; res('back'); }; setPrev(true, CANBACK || LI > 0); }); }
  if (o.sfx) sfx(o.sfx);
  if (o.lead && (await hold(o.lead, false)) === 'back') return 'back';
  if (o.profile) { var p = o.profile, d = showCard(frame(p.img, 'sm') + '<div class="pn">' + esc(p.name) + '</div><div class="pr">' + esc(p.role) + '</div>'); var pr = await hold(0, true); d.remove(); if (pr === 'back') return 'back'; }
  for (var i = 0; i < lines.length; i++) {
    if (my !== run) return;
    LI = i; var ln = lines[i], old = cv.querySelector('.cap'); hit.classList.remove('on'); cv.appendChild(hit); /* ▶를 지우지 않고 잠시 빼 둔다 */ if (old) old.remove();
    if (+ln.delay > 0 && (await hold(+ln.delay, false)) === 'back') { if (i > 0) { i -= 2; continue; } return 'back'; } /* 이 줄이 뜨기 전에 이미지만 보여 주는 시간 (누르면 건너뜀) */
    if (my !== run) return;
    if (!shaded) { shaded = true; fxSet(fxMode); }
    var mono = ln.kind === 'nar' && !!ln.who; /* 독백: 인물이 속으로 하는 말 — 사진·이름 없이 */ var psrc = mono ? '' : speakerImg(ln); if (psrc) { await Promise.race([pre(psrc), new Promise(function (r) { setTimeout(r, 1500); })]); if (my !== run) return; } /* 프로필 사진이 준비된 뒤에 이름·대사와 함께 띄운다 */
    var cap = el('div', 'cap ' + (ln.kind || '') + (mono ? ' mono' : '') + (o.right ? ' right' : '') + (o.top ? ' top' : '') + (i === 0 ? ' first' : '')), nm = el('span', 'nm'), tx = el('span', 'tx'), body = el('div', 'body');
    var src = mono ? '' : speakerImg(ln), cav = cv.querySelector('.cav'); /* 프로필은 대사 줄 수와 상관없이 고정된 자리에 두고, 같은 사람이면 그대로 둔다 */
    if (!src) { if (cav) cav.remove(); cav = null; }
    else {
      if (cav && cav.dataset.src !== src) { cav.remove(); cav = null; }
      if (!cav) { if (CAV.el && CAV.src === src && !CAV.el.dataset.bad) cav = CAV.el; else { cav = avatarEl(src); CAV.el = cav; CAV.src = src; } if (cav) { cav.classList.add('cav'); cav.dataset.src = src; cv.appendChild(cav); } }
      if (cav) { cav.classList.toggle('right', !!o.right); cav.classList.toggle('top', !!o.top); }
      if (cav && cap.classList.contains('first')) { cav.classList.remove('first'); void cav.offsetWidth; cav.classList.add('first'); }
    }
    if (cav) cap.classList.add('hasav');
    nm.textContent = (ln.kind === 'hook' || mono) ? '' : (ln.who || ''); tx.textContent = ln.text; /* 타이핑 없이 바로 */
    body.appendChild(nm); body.appendChild(tx); cap.appendChild(body); cv.appendChild(cap);
    hit.className = 'hit nx'; hit.textContent = '';
    var lm = /^([\s\S]*?)(\S+)\s*$/.exec(ln.text || ''); /* 마지막 낱말과 ▶를 한 덩어리로 묶어, ▶만 다음 줄로 떨어지지 않게 */
    if (lm) { tx.textContent = lm[1]; var nw = el('span', 'nw'); nw.textContent = lm[2]; nw.appendChild(hit); tx.appendChild(nw); } else tx.appendChild(hit); /* 다음 표시: 글 끝, 오른쪽을 향한 삼각형 */
    if ((await hold(+ln.ms || 0, true)) === 'back') { if (i > 0) { i -= 2; continue; } return 'back'; }
  }
  if (!lines.length && !o.profile && (await hold(0, true)) === 'back') return 'back';
}
/* 선택: 카드 N장 (마우스 클릭) */
function choose(o, my) { setPrev(false, false, true); BACKFN = null; /* 선택: 앞 컷의 이미지를 어둡게 깔고, 자막 자리에 선택지를 위에서 아래로 나열 (글자만, 호버하면 심볼 로고 + 버건디) */
  return new Promise(function (res) {
    if (my !== run) return;
    var pv = backEl.querySelector('.bgimg'), pvSrc = pv ? pv.getAttribute('src') : '';
    scene('cine');
    if (pvSrc) { var im = new Image(); im.className = 'bgimg'; im.onload = function () { if (root.getAttribute('data-scene') === 'cine' && backEl.isConnected) showBg(im); }; im.src = pvSrc; }
    fxSet('dn', false, true); if (o.step > 0) setHud(CH[S.ci]);
    var box = el('div', 'choice game');
    var nth = /C2$/.test(o.id || '') ? 2 : 1;
    box.innerHTML = '<div class="cg-hd"><span class="cg-step">선택 <b>' + nth + '</b> / 2</span><span class="cg-pips"><i class="' + (nth >= 1 ? 'on' : '') + '"></i><i class="' + (nth >= 2 ? 'on' : '') + '"></i></span></div><h2 class="q">' + esc(o.q) + '</h2>';
    var row = el('div', 'opts'), done = false;
    function pick(i) { if (done) return; done = true; onNext = null; row.classList.add('picked'); row.children[i].classList.add('chosen');
      if (nth === 2) { /* 마지막 분기: 안내 문구 없이, 화면이 짙은 색으로 가라앉은 뒤 곧바로 엔딩 */
        box.classList.add('end'); var bo = document.createElement('div'); bo.id = 'bo'; document.body.appendChild(bo); void bo.offsetWidth; bo.classList.add('on');
        setTimeout(function () { res(i); }, 2100); return; }
      box.classList.add('fb'); setTimeout(function () { res(i); }, 2600); }
    o.options.forEach(function (op, i) {
      var b = el('button', 'opt', '<span class="mk" aria-hidden="true"></span><span class="say">' + esc(op.label || op.say || '') + '</span>'); b.addEventListener('click', function () { pick(i); }); row.appendChild(b);
    });
    box.appendChild(row); if (nth !== 2) box.appendChild(el('div', 'cg-fb', '이 선택은 기억될 것입니다.')); cv.appendChild(box);
  });
}

function liftBo() { var b = document.getElementById('bo'); if (!b) return; setTimeout(function () { b.classList.remove('on'); setTimeout(function () { b.remove(); }, 1300); }, 500); }
function dropBo() { var b = document.getElementById('bo'); if (b) b.remove(); }
/* ---------- 흐름 ---------- */
function titleScreen() { /* 첫 화면: 오프닝 이미지 + 플레이 / 설정 */
  scene('title'); prog('title');
  var im = new Image(); im.className = 'bgimg'; im.onload = function () { if (root.getAttribute('data-scene') === 'title') showBg(im); }; im.onerror = function () { backEl.className = 'ph'; }; im.src = 'media/s0_delivered.png';
  fxSet('dn');
  var box = el('div', 'title', '<div class="ttl"><h1>So Who’s<br>Responsible?</h1><p>그래서, 누가 책임질건데?</p></div><div class="btns"></div>');
  var row = box.querySelector('.btns');
  cv.appendChild(box);
  return new Promise(function (res) {
    var p = el('button', 'tbtn', '플레이'), s = el('button', 'tbtn', '설정');
    function go() { startBgm(); res(); }
    p.onclick = go; s.onclick = openSettings;
    row.appendChild(p); row.appendChild(s);
  });
}
async function openingSeq(my) {
  prog('p0');
  await runArr(SC.opening, 0, my);
}
async function guideScreen(my) { /* 로딩 뒤 처음 한 번만: 게임 방식을 짧게 알려 준다 */
  scene('1'); prog('guide');
  var g = el('div', 'guide', '<p class="g1">지금부터 한 사람의 삶, 그 한 조각을 겪게 됩니다.</p><p class="g2">당신의 선택에 따라 그의 운명이 달라집니다.</p><p class="g3">따라갈 사람을 눌러 고르세요.</p><span class="g4">화면을 누르면 계속됩니다</span>');
  var t = el('button', 'tap'); t.setAttribute('aria-label', '계속'); g.appendChild(t); cv.appendChild(g);
  var shownAll = false; setTimeout(function () { shownAll = true; }, 6300); /* 모든 문구가 다 올라온 뒤에야 넘어간다. 그 전에 누르면 문구가 바로 전부 나타난다 */
  await new Promise(function (res) { t.onclick = function () { if (!shownAll) { shownAll = true; g.classList.add('all'); return; } t.onclick = null; g.classList.add('out'); setTimeout(res, 600); }; });
}
async function selectScreen() { dropBo(); /* 세 사람이 화면을 가득 채우는 세로 패널. 눌러서 고르면 그 패널이 천천히 넓어지고, 한 번 더 누르면 이름이 나타난 뒤 시작 */
  S = { ci: 0, c1: 0, c2: 0 }; scene('1'); prog('sel');
  var wall = el('div', 'wall'); if (coverGhost()) wall.style.animation = 'fadein .7s ease both'; backEl.appendChild(wall);
  var box = el('div', 'sel cs'); box.innerHTML = '<h1>당신은 누구입니까?</h1>';
  var row = el('div', 'cs-row'); box.appendChild(row); cv.appendChild(box);
  function sentence(s) { return esc(String(s || '').replace(/\s*\n\s*/g, ' ').trim()); }
  var cards = [], cur = -1, going = false;
  return new Promise(function (res) {
    function pick(i) {
      if (going) return;
      if (cur !== i) { cur = i; row.classList.add('has'); cards.forEach(function (b) { b.classList.toggle('on', b.__i === i); }); return; }
      going = true; cards.forEach(function (b) { if (b.__i === i) b.classList.add('named'); });
      setTimeout(function () { box.classList.add('leaving'); }, 1500);
      setTimeout(function () { res(i); }, 2200);
    }
    CH.forEach(function (c, i) {
      if (played[i]) return; /* 이미 플레이한 인물은 보여주지 않는다 */
      var pic = c.portrait ? '<img src="' + esc(c.portrait) + '" alt="">' : '';
      var b = el('button', 'cs-card', pic + '<span class="cs-sh"></span><span class="cs-tx"><span class="cs-kw">' + esc(c.kw || '') + '</span><span class="cs-rl">' + esc(c.role || c.name) + '</span><span class="cs-nm">' + esc(c.name) + '</span><span class="cs-pr">' + sentence(c.prem) + '</span><span class="cs-hint">한 번 더 누르면 시작합니다</span></span>');
      b.__i = i; cards.push(b); b.addEventListener('click', function () { pick(i); }); row.appendChild(b);
    });
  });
}
async function play(ci) {
  var my = ++run; S = { ci: ci, c1: -1, c2: -1 }; var c = CH[ci], k; /* 아직 고르지 않은 선택은 -1 */
  prog('p1', ci);
  await runArr(c.intro, 1, my);
  prog('c1', ci);
  S.c1 = await choose({ step: 2, id: c.key + '-C1', desc: c.c1.q, kicker: c.c1.kicker, q: c.c1.q, options: c.c1.options }, my);
  prog('p3', ci);
  var a1 = c.after1[S.c1];
  await runArr(a1, 3, my);
  prog('p4', ci);
  await runArr(c.mid, 4, my);
  prog('c2', ci);
  S.c2 = await choose({ step: 5, id: c.key + '-C2', desc: c.c2.q, kicker: c.c2.kicker, q: c.c2.q, options: c.c2.options }, my);
  var e = c.endings[c.map[S.c1][S.c2]];
  if (my !== run) return;
  played[ci] = true; reached[e.id] = true; save(); prog('end', e.id);
  report({ sid: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), src: KIOSK ? 'kiosk' : 'browser', test: TEST, ch: ci, c1: S.c1, c2: S.c2, ending: e.id });
  if (e.loadBefore) { await loadScreen(segUrls([e], 0), my); if (my !== run) return; }
  liftBo(); /* 가라앉았던 화면이 엔딩 장면으로 천천히 밝아진다 */
  await cut(Object.assign({}, e, { scene: 'turn', mark: { id: (/-(\d+)$/.exec(e.id || '') ? 'Ending ' + /-(\d+)$/.exec(e.id)[1] : e.id), name: e.name } }), my);
  if (my !== run) return;
  finalScreen(c, ci);
}
function finalScreen(c, ci) {
  var pv = backEl.querySelector('.bgimg'), pvSrc = pv ? pv.getAttribute('src') : ''; /* 방금 본 엔딩 이미지를 어둡게 깔아 둔다 */
  scene('turn');
  if (pvSrc) { var bim = new Image(); bim.className = 'bgimg'; bim.onload = function () { if (root.getAttribute('data-scene') === 'turn' && backEl.isConnected) showBg(bim); }; bim.src = pvSrc; }
  fxSet('', true);
  var f = el('div', 'final', '<div class="big">누구를 위한 책임이었나요?</div><div class="more">이 캐릭터에는 다른 엔딩이 ' + (c.endings.length - 1) + '개 더 있습니다</div><div class="sil"></div><div class="btns"></div><div class="lower"></div>');
  var sil = f.querySelector('.sil');
  c.endings.forEach(function (e, n) { /* 다른 엔딩이 있다는 암시: 아직 못 본 엔딩은 흐린 실루엣으로만 */
    var seen = !!reached[e.id], t = el('div', 'tile' + (seen ? ' seen' : ''), (e.src ? '<img src="' + esc(e.src) + '" alt="">' : '') + '<span>' + (seen ? '' : '?') + '</span>');
    sil.appendChild(t);
  });
  var btns = f.querySelector('.btns'), lower = f.querySelector('.lower');
  var left = CH.some(function (_, i) { return !played[i]; });
  function home() { restart(); } /* 새로 불러오면 모든 인물이 다시 선택지에 나타난다 */
  var a = el('button', 'btn primary', '다시 하기'); a.onclick = function () { played = {}; start(); }; btns.appendChild(a); /* 인물 선택 창으로 (모든 인물이 다시 보인다) */
  var h = el('button', 'btn primary', '처음으로'); h.onclick = home; btns.appendChild(h);
  cv.appendChild(f); poke();
}
var SELLOADED = false;
async function start() {
  var my = ++run;
  if (!SELLOADED) { /* 인물 선택 화면 앞 로딩: 선택 화면 인물 사진 + 각 인물의 도입 컷 이미지를 미리 받는다 */
    SELLOADED = true;
    var u = []; CH.forEach(function (c) { if (c.portrait) u.push(c.portrait); segUrls(c.intro || [], 0).forEach(function (s) { u.push(s); }); });
    u = u.filter(function (s, i) { return s && u.indexOf(s) === i; });
    await loadScreen(u, my); if (my !== run) return;
    await guideScreen(my); if (my !== run) return; /* 다시 하기에서는 나오지 않는다 */
  }
  var ci = await selectScreen(); await play(ci);
}
async function boot() { var my = ++run; await titleScreen(); if (my !== run) return; await openingSeq(my); if (my !== run) return; await start(); }
function load() {
  return fetch('script.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.json(); })
    .catch(function () { return fetch('script.default.json').then(function (r) { return r.json(); }); });
}
if (location.protocol === 'file:') { cv.innerHTML = '<div style="position:absolute;inset:0;display:grid;place-items:center;text-align:center;font-size:34px;line-height:1.6;color:#FAF4EF;padding:0 120px">파일을 직접 열면 실행되지 않아요.<br>터미널에서 npm run dev 후<br>http://localhost:3000 으로 열어 주세요.</div>'; root.setAttribute('data-scene', 'turn'); } else load().then(function (j) {
  SC = j; CH = SC.chars; CH.forEach(function (c, i) { c.n = i + 1; [c.portrait].concat(Object.keys(c.cast || {}).map(function (k) { return c.cast[k]; })).forEach(function (u) { if (u) new Image().src = u; }); }); /* 사진 미리 불러오기 */
  poke(); boot();
});
window.addEventListener('beforeunload', function () { if (AU.bgm) AU.bgm.pause(); });
})();
