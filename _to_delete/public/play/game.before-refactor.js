/* Guilty by Default — 3인 플레이 게임 (v4: 시나리오 대본집 기반). 내용은 script.json, 디자인은 ds.css + game.css.
 * 마우스가 기본: 클릭 = 선택·다음 (Enter/Space 도 다음), Esc = 설정.  ?zone=1(전시장) = 90초 무입력 시 처음으로,  ?test=1 = 통계 제외 */
(function () {
'use strict';
/* ---------- 일시정지: 설정을 열면 컷신(타자·대기·자동 넘김)의 시간이 멈추고, 닫으면 남은 시간부터 이어진다 ---------- */
(function () {
  var oST = window.setTimeout.bind(window), oCT = window.clearTimeout.bind(window), T = {}, nid = 1e9, paused = false;
  window.setTimeout = function (fn, ms) {
    if (paused || typeof fn !== 'function') return oST.apply(window, arguments); /* 멈춘 동안 새로 만드는 타이머(설정 화면 자체)는 그대로 */
    var a = Array.prototype.slice.call(arguments, 2), id = ++nid, r = { rem: +ms || 0, t0: performance.now(), h: 0 };
    r.run = function () { delete T[id]; fn.apply(null, a); }; r.h = oST(r.run, r.rem); T[id] = r; return id;
  };
  window.clearTimeout = function (id) { if (id >= 1e9) { var r = T[id]; if (r) { if (r.h) oCT(r.h); delete T[id]; } return; } oCT(id); };
  /* 처음으로(restart) 때 이전 세션이 남긴 모든 예약 작업을 한꺼번에 끊기 위해, 타이머·반복·애니메이션 프레임·오디오를 추적한다 */
  var oSI = window.setInterval.bind(window), oCI = window.clearInterval.bind(window), oRAF = window.requestAnimationFrame.bind(window), oCAF = window.cancelAnimationFrame.bind(window), IV = {}, RF = {}, AUS = [], OA = window.Audio;
  window.setInterval = function (fn, ms) { var id = oSI.apply(window, arguments); IV[id] = 1; return id; };
  window.clearInterval = function (id) { delete IV[id]; return oCI(id); };
  window.requestAnimationFrame = function (fn) { var id = oRAF(function (t) { delete RF[id]; fn(t); }); RF[id] = 1; return id; };
  window.cancelAnimationFrame = function (id) { delete RF[id]; return oCAF(id); };
  window.Audio = function (src) { var a = arguments.length ? new OA(src) : new OA(); AUS.push(a); if (AUS.length > 60) AUS.splice(0, AUS.length - 60); return a; }; window.Audio.prototype = OA.prototype;
  window.__gbdKillAll = function () {
    paused = false;
    Object.keys(T).forEach(function (k) { var r = T[k]; if (r && r.h) oCT(r.h); delete T[k]; });
    Object.keys(IV).forEach(function (k) { oCI(+k); delete IV[k]; });
    Object.keys(RF).forEach(function (k) { oCAF(+k); delete RF[k]; });
    AUS.forEach(function (a) { try { a.pause(); a.removeAttribute('src'); a.load(); } catch (e) {} }); AUS.length = 0;
  };
  window.__gbdPause = function (on) {
    if (on === paused) return; paused = on; var now = performance.now();
    Object.keys(T).forEach(function (k) { var r = T[k]; if (on) { if (r.h) { oCT(r.h); r.h = 0; r.rem = Math.max(0, r.rem - (now - r.t0)); } } else { r.t0 = now; r.h = oST(r.run, r.rem); } });
  };
})();
/* ---------- 언어 (ko / en): 웹사이트와 같은 localStorage 'gbd-lang' 을 쓴다. ?lang=en 으로도 지정 가능. 영어 문구는 lang-en.js (초안 번역) ---------- */
var LANG = 'ko'; try { var _lq = /[?&]lang=(ko|en)/.exec(location.search); LANG = _lq ? _lq[1] : 'ko'; /* 기본은 한국어. 웹사이트가 영어일 때는 play 링크에 ?lang=en 이 붙는다 */ } catch (e) {}
var EN = window.GBD_EN || {};
function setLang(l) { try { var cp = { fs: !!document.fullscreenElement, ts: Date.now() }; if (window.__gbdCP) { var q0 = window.__gbdCP(); for (var k0 in q0) cp[k0] = q0[k0]; } sessionStorage.setItem('gbd_resume', JSON.stringify(cp)); } catch (e) {} var u = location.href.replace(/([?&])lang=(ko|en)&?/, '$1').replace(/[?&]$/, ''); u += (u.indexOf('?') < 0 ? '?' : '&') + 'lang=' + l; location.href = u; }
function trData(o) { /* 불러온 대본의 문장을 영어로 바꾼다 (이름·키·화자는 로직에 쓰이므로 그대로 두고 화면에서만 바꾼다) */
  if (typeof o === 'string') return EN[o] || o;
  if (Array.isArray(o)) { for (var i = 0; i < o.length; i++) o[i] = trData(o[i]); return o; }
  if (o && typeof o === 'object') { var isCh = 'portrait' in o; Object.keys(o).forEach(function (kk) { if (kk === 'who' || kk === 'key' || kk === 'cast' || (isCh && (kk === 'name' || kk === 'role'))) return; o[kk] = trData(o[kk]); }); }
  return o;
}
if (LANG === 'en') (function () { /* 화면에 뜬 고정 문구(버튼·이름표 등)를 영어로 */
  try { document.documentElement.lang = 'en'; } catch (e) {}
  function tr(n) {
    if (n.nodeType === 3) { var v = n.nodeValue, t = v.trim(); if (t && EN[t]) n.nodeValue = v.replace(t, function () { return EN[t]; }); return; }
    if (n.nodeType !== 1) return;
    ['aria-label', 'title'].forEach(function (a) { var x = n.getAttribute && n.getAttribute(a); if (x && EN[x]) n.setAttribute(a, EN[x]); });
    var cs = n.childNodes, br = false, ok = cs.length > 1; for (var i = 0; i < cs.length; i++) { if (cs[i].nodeName === 'BR') br = true; else if (cs[i].nodeType !== 3) ok = false; }
    if (ok && br) { var key = Array.prototype.map.call(cs, function (c) { return c.nodeName === 'BR' ? '\n' : c.nodeValue; }).join(''); if (EN[key]) { n.innerHTML = EN[key].replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>'); return; } }
    for (var j = 0; j < cs.length; j++) tr(cs[j]);
  }
  new MutationObserver(function (ms) { ms.forEach(function (m) { if (m.type === 'childList') Array.prototype.forEach.call(m.addedNodes, tr); else tr(m.target); }); }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['aria-label', 'title'] });
  tr(document.body);
})();
var SC = null, CH = [];
var Q = location.search, KIOSK = /[?&](kiosk|zone)=1/.test(Q), TEST = /[?&]test=1/.test(Q);
var backEl = document.getElementById('back'), cv = document.getElementById('canvas'), uiEl = document.getElementById('ui'), root = document.documentElement;
var S = { ci: 0, c1: 0, c2: 0 }, run = 0;
var STEPS = ['오프닝', '도입', '선택 1', '결과', '마주침', '선택 2', '엔딩'];
var played = {}, reached = {};
function isTrue(e) { return /true/i.test((e && e.id) || ''); }
function endKey(c, e) { return (c.key || '') + '/' + e.id; } /* 진엔딩은 id 가 모두 같아서 인물 키를 붙여 구분 */
function endLabel(c, e) { /* 진엔딩은 True Ending, 나머지는 순서대로 Ending 1~4 */
  if (isTrue(e)) return 'True Ending'; var n = 0; for (var i = 0; i < c.endings.length; i++) { if (!isTrue(c.endings[i])) n++; if (c.endings[i] === e) break; } return 'Ending ' + n;
}
try { localStorage.removeItem('gbd_end'); localStorage.removeItem('gbd_played'); } catch (e) {} /* 예전 버전이 남긴 기록 정리 */
function save() { /* 관람객 간에 기록이 이어지지 않도록 저장하지 않는다 */ }

/* ---------- 화면 맞춤 ---------- */
function fit() {
  var fl = root.classList.contains('fakeland'), W = fl ? innerHeight : (root.clientWidth || innerWidth), H = fl ? innerWidth : (root.clientHeight || innerHeight), s = Math.min(W / 1600, H / 900);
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
  if (hudKey !== c.portrait) { hudKey = c.portrait; hudEl.innerHTML = ''; var a = avatarEl(c.portrait); if (a) { a.classList.add('hudclick'); a.setAttribute('role', 'button'); a.setAttribute('aria-label', '프로필 보기'); a.addEventListener('click', function (e) { e.stopPropagation(); openProfile(hudWant); }); hudEl.appendChild(a); } }
  hudEl.classList.add('on');
}
/* 배경 전환 규칙: #ghost 는 '지금 눈에 보이는 마지막 그림'만 들고 있다.
   새 그림이 다 뜨면 비우고, 다음 컷에 그림이 없으면 서서히 지운다. 낡은 타이머는 BG.tok 으로 무효화해서
   이미 지나간 그림이 다시 나타나거나 새 그림이 갑자기 사라지는 일이 없게 한다. */
var BG = { tok: 0, fading: false };
function ghostClear() { BG.tok++; BG.fading = false; ghost.innerHTML = ''; ghost.style.transition = 'none'; ghost.style.opacity = '1'; }
function scene(name) {
  smsHide(); clearInterval(PHI); if (PHL) { root.removeAttribute('data-itemlock'); PHL = false; } document.querySelectorAll('.pmod').forEach(function (x) { x.remove(); }); document.querySelectorAll('.pcol').forEach(function (x) { x.classList.add('out'); setTimeout(function () { x.remove(); }, 800); });
  var wasPage = backEl.classList.contains('pmode'); if (wasPage) ghostClear(); /* 컷 페이지에서 넘어갈 때는 앞 그림을 통째로 깔지 않는다 */
  var prev = wasPage ? null : backEl.querySelector('.bgimg');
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
var BACKFN = null, CANBACK = false, LI = 0, prevBtn = null, SKIP = false, skipBtn = null, SEEN = false;
try { SEEN = /[?&]skip=1/.test(location.search); } catch (e) {} /* 같은 방문 안에서 ‘다시하기/처음으로’를 누른 뒤에만 true */ /* 한 번 끝까지 해 본 사람(또는 ?skip=1)에게만 건너뛰기 버튼이 보인다 */
var skipT = 0;
function placeSkip() { /* 건너뛰기를 대화 기록 바로 왼쪽에, '대화 기록 ↔ 화면을 눌러 다음'과 같은 글자 간격(약 40px)으로 맞춘다 (언어마다 대화 기록 글자 길이가 달라 계산) */
  var lg = document.getElementById('logbtn'); if (!skipBtn || !lg || !lg.offsetParent) return;
  skipBtn.style.right = (uiEl.offsetWidth - (lg.offsetLeft - 4)) + 'px';
}
var SKIPHINT = false; /* 다시하기에서 건너뛰기가 처음 생길 때 한 번 안내한다 */
function skipHint() {
  if (SKIPHINT || !skipBtn || !uiEl) return; SKIPHINT = true; var en = LANG === 'en';
  setTimeout(function () { if (!skipBtn.classList.contains('on')) { SKIPHINT = false; return; }
    var d = el('div', 'skh', '<div class="skh-t"><span>' + (en ? 'Skip is now available' : '건너뛰기가 생겼어요') + '</span></div>');
    var tt = d.querySelector('.skh-t'), W = uiEl.offsetWidth, H = uiEl.offsetHeight, r = skipBtn.getBoundingClientRect(), u = uiEl.getBoundingClientRect(), k = u.width ? W / u.width : 1;
    var x = (r.left - u.left) * k, y = (r.top - u.top) * k, w = r.width * k; tt.style.right = Math.max(24, W - (x + w / 2) - 120) + 'px'; tt.style.bottom = (H - y + 10) + 'px';
    uiEl.appendChild(d); skipBtn.classList.add('hl'); window.__gbdPause(true); root.setAttribute('data-paused', '1'); void d.offsetWidth; d.classList.add('on');
    function close(e) { if (e) { e.stopPropagation(); e.preventDefault(); } d.removeEventListener('pointerdown', close); d.classList.remove('on'); skipBtn.classList.remove('hl'); window.__gbdPause(false); root.removeAttribute('data-paused'); setTimeout(function () { d.remove(); }, 400); }
    d.addEventListener('pointerdown', close); }, 420);
}
function skipOn(on) { if (skipBtn) skipBtn.classList.toggle('on', !!on && SEEN); if (!on) SKIP = false; clearInterval(skipT); if (on && SEEN) { placeSkip(); skipT = setInterval(placeSkip, 100); skipHint(); } }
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
    if (my !== run) return; if (SKIP) break;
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
var VOL = { b: 0.7, s: 0.7, mb: false, ms: false }; /* b: 배경음악, s: 효과음 (각각 음량·끄기) */
function _cl(x) { return Math.max(0, Math.min(1, x)); }
try { var sv = JSON.parse(localStorage.getItem('gbd_vol') || 'null'); if (sv) { if (typeof sv.v === 'number') { VOL.b = VOL.s = _cl(sv.v); VOL.mb = VOL.ms = !!sv.mute; } if (typeof sv.b === 'number') VOL.b = _cl(sv.b); if (typeof sv.s === 'number') VOL.s = _cl(sv.s); if (sv.mb != null) VOL.mb = !!sv.mb; if (sv.ms != null) VOL.ms = !!sv.ms; } } catch (e) {}
function saveVol() { try { localStorage.setItem('gbd_vol', JSON.stringify(VOL)); } catch (e) {} }
var AU = { bgm: null, ctx: null };
function gain() { return VOL.mb ? 0 : VOL.b; } /* 배경음악 */
function sfxVol() { return VOL.ms ? 0 : Math.min(1, VOL.s * SFX_K); } /* 효과음 */
var BGM_K = 0.3, SFX_K = 1.25; /* 배경음은 설정 볼륨의 30%, 효과음은 1.25배(최대 1) */
function applyVol() { if (AU.bgm) AU.bgm.volume = gain() * BGM_K; }
var CLICK_SRC = 'media/click.mp3';
document.addEventListener('click', function (e) { /* 효과음은 '버튼'을 눌렀을 때만: 대사 넘기기·로딩·인물 카드 선택·이전/다음은 제외. 화면 탭(빈 곳)이 어쩌다 다른 요소에 맞아도 소리가 나지 않게 허용 목록 방식 */ var t = e.target; if (!t || !t.closest) return; var b = t.closest('button, [role="button"]'); if (!b || b.closest('#prevbtn, .tap, .ltap, .lgo') || (b.classList.contains('cs-card'))) return; if (root && root.getAttribute('data-scene') === 'load') return; var src = (SC && SC.audio && SC.audio.click) || CLICK_SRC; if (sfxVol() === 0) return; try { var a = new Audio(src); a.volume = Math.min(1, sfxVol()); a.play().catch(function () {}); } catch (e2) {} }, true);
var BGM_WANT = '', BGM_T = 0;
var BGM_ARM = false;
function bgmRetry() { /* 브라우저가 소리를 막았을 때(새로고침 직후 등): 첫 클릭·키 입력에서 다시 시작 */
  if (BGM_ARM) return; BGM_ARM = true;
  function go() { BGM_ARM = false; document.removeEventListener('pointerdown', go, true); document.removeEventListener('keydown', go, true); if (BGM_WANT && !(AU.bgm && !AU.bgm.paused)) { var w = BGM_WANT; AU.bgm = null; BGM_WANT = ''; setBgm(w); } }
  document.addEventListener('pointerdown', go, true); document.addEventListener('keydown', go, true);
}
function setBgm(src) { /* 오프닝/인물별 BGM 교체: 이전 곡은 서서히 줄고 새 곡이 서서히 커진다. 경로가 비어 있으면 아무것도 바꾸지 않는다 */
  src = src || ''; BGM_WANT = src; if (!src) return; if (AU.bgm && AU.bgm.__src === src) return;
  var old = AU.bgm, a = new Audio(src); a.loop = true; a.volume = 0; a.__src = src; a.onerror = function () { if (AU.bgm === a) AU.bgm = old; };
  AU.bgm = a; var pl = a.play(); if (pl && pl.catch) pl.catch(function (er) { AU.bgm = old; if (!er || er.name === 'NotAllowedError') bgmRetry(); });
  clearInterval(BGM_T); var k = 0; BGM_T = setInterval(function () { k++; var f = Math.min(1, k / 24); a.volume = gain() * BGM_K * f; if (old) old.volume = gain() * BGM_K * (1 - f); if (f >= 1) { clearInterval(BGM_T); if (old) { old.pause(); } } }, 50);
}
function startBgm() { setBgm(SC && SC.audio && (SC.audio.opening || SC.audio.bgm)); }
function startBgmOld() { /* script.json 의 audio.bgm 경로가 있을 때만. 브라우저 규칙상 첫 클릭 뒤에 시작 */
  var src = SC && SC.audio && SC.audio.bgm; if (!src || AU.bgm) return;
  var a = new Audio(src); a.loop = true; a.volume = gain() * BGM_K; a.onerror = function () { AU.bgm = null; }; AU.bgm = a; a.play().catch(function () {});
}
/* 타자기 소리: 파일 없이 코드로 낸다. 종류는 설정에서 고를 수 있고(기본 '똑'), 음량 설정을 따른다 */
var TK = { buf: null, last: 0, style: 'tok', voice: null, perSpeaker: true };
try { if (localStorage.getItem('gbd_tkv') === '0') TK.perSpeaker = false; } catch (e) {}
/* 화자별 타자 소리(테스트): 나레이션·독백은 설정에서 고른 소리 그대로, 이름이 있는 화자는 소리 종류와 높낮이가 사람마다 다르다 */
var VOICES = { '서연': { st: 'blip', p: 1.2 }, '유족': { st: 'blip', p: 1.2 }, '루소': { st: 'tok', p: 0.78 }, '피자 가게 사장': { st: 'tok', p: 0.78 }, '엠마': { st: 'pen', p: 0.85 }, '로보틱스 CEO': { st: 'pen', p: 0.85 }, '길티 바이 디폴트': { st: 'key', p: 1 }, '변호사': { st: 'tok', p: 1.12 }, '아버지': { st: 'tok', p: 0.62 }, '수석 엔지니어': { st: 'blip', p: 0.85 }, '???': { st: 'tok', p: 1.12 } }; /* ???는 변호사와 같은 인물이라 같은 소리. 이야기 내내 반복해 나오는 인물은 이름이 달라도(유족/서연, 피자 가게 사장/루소, 로보틱스 CEO/엠마) 항상 같은 소리 */
function voiceFor(who, kind) {
  if (!TK.perSpeaker) return null;
  if (kind === 'ai') return { st: 'key', p: 1.35 };
  if (!who || kind === 'nar' || kind === 'hook') return null;
  if (VOICES[who]) return VOICES[who];
  var h = 0; for (var i = 0; i < who.length; i++) h = (h * 31 + who.charCodeAt(i)) >>> 0; /* 처음 보는 화자도 이름마다 일정한 소리 */
  return { st: ['tok', 'blip', 'pen', 'key'][h % 4], p: 0.75 + (h % 7) * 0.1 };
}
try { var tks = localStorage.getItem('gbd_tk'); if (tks) TK.style = tks; } catch (e) {}
var TK_NAMES = { tok: '똑', key: '딸깍', pen: '사각', blip: '뾰', off: '끔' };
function tick(force) {
  var g0 = sfxVol(), st = TK.style, pv = 1; if (!g0 || st === 'off') return; if (TK.voice) { st = TK.voice.st; pv = TK.voice.p; } var now = performance.now(); if (!force && now - TK.last < 38) return; TK.last = now;
  try {
    var C = window.AudioContext || window.webkitAudioContext; if (!C) return; AU.ctx = AU.ctx || new C(); var c = AU.ctx, t0 = c.currentTime; if (c.state === 'suspended') c.resume();
    function noise(len) { var b = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate), d = b.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2); var n = c.createBufferSource(); n.buffer = b; return n; }
    function env(v, a, dec) { var g = c.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v * g0, t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + dec); g.connect(c.destination); return g; }
    if (st === 'tok') { var o = c.createOscillator(); o.type = 'sine'; var f0 = (210 + Math.random() * 40) * pv; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f0 * 0.55, t0 + 0.05); o.connect(env(0.32, 0.004, 0.06)); o.start(t0); o.stop(t0 + 0.08); }
    else if (st === 'key') { var n = noise(0.02), hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = (2200 + Math.random() * 800) * pv; n.connect(hp); hp.connect(env(0.16, 0.002, 0.02)); n.start(t0); var o2 = c.createOscillator(); o2.type = 'sine'; o2.frequency.value = (120 + Math.random() * 20) * pv; o2.connect(env(0.22, 0.003, 0.05)); o2.start(t0); o2.stop(t0 + 0.07); }
    else if (st === 'pen') { var n2 = noise(0.05), bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = (4200 + Math.random() * 2200) * pv; bp.Q.value = 0.9; n2.connect(bp); bp.connect(env(0.2, 0.006, 0.045)); n2.start(t0); }
    else { var o3 = c.createOscillator(); o3.type = 'triangle'; o3.frequency.value = [660, 740, 830, 880][Math.floor(Math.random() * 4)] * pv; o3.connect(env(0.1, 0.004, 0.05)); o3.start(t0); o3.stop(t0 + 0.07); }
  } catch (e) {}
}
/* 쿵: 파일 없이 낮은 울림 + 짧은 충격음을 코드로 낸다. 대사(line)에 fx:'thud' 를 달면 그 줄이 시작될 때 나오고 화면이 한 번 흔들린다 */
/* 전화벨: 두 음이 섞인 벨소리를 빠르게 끊어 떨리게(약 20Hz) 하고, '띠리리링 — 띠리리링' 두 번 울린다 */
function phone() {
  var g0 = sfxVol(); if (!g0) return;
  try {
    var C = window.AudioContext || window.webkitAudioContext; if (!C) return; AU.ctx = AU.ctx || new C(); var c = AU.ctx, t = c.currentTime; if (c.state === 'suspended') c.resume();
    var lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200; var out = c.createGain(); out.gain.value = 0; lp.connect(out); out.connect(c.destination);
    var tr = c.createGain(); tr.gain.value = 0.5; tr.connect(lp); /* 떨림: 0~1 사이를 오가는 신호 */
    var lfo = c.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 20; var ld = c.createGain(); ld.gain.value = 0.5; lfo.connect(ld); ld.connect(tr.gain); lfo.start(t);
    [1400, 1760].forEach(function (f) { var o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(tr); o.start(t); o.stop(t + 3.2); });
    for (var k = 0; k < 2; k++) { var a = t + 0.02 + k * 1.5; out.gain.setValueAtTime(0.0001, a); out.gain.linearRampToValueAtTime(0.2 * g0, a + 0.03); out.gain.setValueAtTime(0.2 * g0, a + 0.85); out.gain.linearRampToValueAtTime(0.0001, a + 0.9); }
    lfo.stop(t + 3.2);
  } catch (e) {}
}
/* 전화기 컷(모달형): 화면이 어두워지고 가운데에 벨 울리는 전화기가 뜬다. 전화기를 누르면 모달이 닫히며, 왼쪽 전화기·오른쪽 주방이 콜라주로 들어온다 */
var PHI = 0, PHL = false;
function phoneModal() {
  document.querySelectorAll('.pmod').forEach(function (x) { x.remove(); }); var en = LANG === 'en';
  var m = el('div', 'pmod', '<button class="pm-btn" type="button" aria-label="' + (en ? 'Answer the phone' : '전화 받기') + '"></button><i class="pm-w"></i><i class="pm-w w2"></i><i class="pm-w w3"></i><span class="pm-t">' + (en ? 'Tap the phone to answer' : '전화기를 눌러 받아 보세요') + '</span>');
  cv.appendChild(m); void m.offsetWidth; requestAnimationFrame(function () { requestAnimationFrame(function () { m.classList.add('in'); }); });
}
function phoneHold(hit) {
  return new Promise(function (res) {
    hit.classList.remove('on'); var m = cv.querySelector('.pmod'); if (!m) { phoneModal(); m = cv.querySelector('.pmod'); }
    root.setAttribute('data-itemlock', '1'); PHL = true; clearInterval(PHI); PHI = setInterval(phone, 3600);
    function done(v) { if (m.__d) return; m.__d = 1; clearInterval(PHI); if (PHL) { root.removeAttribute('data-itemlock'); PHL = false; } m.classList.remove('in'); m.classList.add('go'); setTimeout(function () { m.remove(); }, 600); onNext = null; BACKFN = null; res(v); }
    m.querySelector('.pm-btn').addEventListener('click', function (e) { e.stopPropagation(); done(''); });
    onNext = null; BACKFN = function () { done('back'); }; setPrev(true, CANBACK || LI > 0);
  });
}
/* 문자 알림: 화면 위에 알림 배너가 내려오고 '띠링' 소리가 난다. 대사(line)에 fx:'sms' 를 달면 그 줄은 자막 대신 배너로 보인다 */
var SMS = null;
function smsPing() {
  var g0 = sfxVol(); if (!g0) return;
  try {
    var C = window.AudioContext || window.webkitAudioContext; if (!C) return; AU.ctx = AU.ctx || new C(); var c = AU.ctx, t = c.currentTime + 0.01; if (c.state === 'suspended') c.resume();
    var lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200; lp.connect(c.destination);
    [[1318.5, 0, 0.5], [1760, 0.12, 1.0]].forEach(function (n) { /* 높은 두 음: 미 → 라, 뒤 음이 더 길게 울린다 */
      [[1, 1], [2, 0.18], [3.01, 0.06]].forEach(function (h) { var o = c.createOscillator(), e = c.createGain(); o.type = 'sine'; o.frequency.value = n[0] * h[0]; var a = t + n[1], pk = 0.2 * g0 * h[1]; e.gain.setValueAtTime(0.0001, a); e.gain.linearRampToValueAtTime(pk, a + 0.006); e.gain.exponentialRampToValueAtTime(0.0001, a + n[2]); o.connect(e); e.connect(lp); o.start(a); o.stop(a + n[2] + 0.05); });
    });
  } catch (e) {}
}
function smsHide() { if (!SMS) return; var d = SMS; SMS = null; d.classList.remove('in'); d.classList.add('out'); setTimeout(function () { d.remove(); }, 520); }
function smsShow(ln) {
  smsHide(); var msg = String(ln.text || '').replace(/^[\s“"‘']+|[\s”"’']+$/g, '');
  var ICO = ln.icon === 'pizza' ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.2 7.4Q12 2.2 20.8 7.4L12 22z" fill="currentColor"/><path d="M3.2 7.4Q12 2.2 20.8 7.4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><g fill="var(--burgundy)"><circle cx="9.4" cy="9.8" r="1.5"/><circle cx="14.6" cy="9.4" r="1.4"/><circle cx="12" cy="14.2" r="1.5"/><circle cx="11.6" cy="18" r=".8"/></g></svg>' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5H11l-4.2 3.2V17H4A1.5 1.5 0 0 1 2.5 15.5V7A1.5 1.5 0 0 1 4 5.5z" fill="currentColor"/></svg>';
  var d = el('div', 'sms' + (ln.big ? ' big' : ''), '<div class="sms-ic">' + ICO + '</div><div class="sms-bd"><div class="sms-hd"><span class="sms-ap"></span><span>' + (LANG === 'en' ? 'now' : '지금') + '</span></div><div class="sms-nm"></div><div class="sms-tx"></div></div>');
  d.querySelector('.sms-ap').textContent = ln.app || (LANG === 'en' ? 'Messages' : '메시지'); d.querySelector('.sms-nm').textContent = ln.who || ''; d.querySelector('.sms-tx').textContent = msg;
  cv.appendChild(d); SMS = d; void d.offsetWidth; d.classList.add('in'); smsPing();
}
function thud() {
  var g0 = sfxVol(); if (!g0) return;
  try {
    var C = window.AudioContext || window.webkitAudioContext; if (!C) return; AU.ctx = AU.ctx || new C(); var c = AU.ctx, t = c.currentTime; if (c.state === 'suspended') c.resume();
    var rnd = function (a, b) { return a + Math.random() * (b - a); };
    /* 방 울림: 짧게 감쇠하는 잡음으로 만든 공간(리버브) — 기계적인 순음이 아니라 둔탁한 문을 닫는 소리처럼 */
    if (!TK.room) { var L = Math.floor(c.sampleRate * 1.6), ir = c.createBuffer(2, L, c.sampleRate); for (var ch = 0; ch < 2; ch++) { var d = ir.getChannelData(ch); for (var i = 0; i < L; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / L, 3.2); } TK.room = c.createConvolver(); TK.room.buffer = ir; var w = c.createGain(); w.gain.value = 0.55; var rl = c.createBiquadFilter(); rl.type = 'lowpass'; rl.frequency.value = 900; TK.room.connect(rl); rl.connect(w); w.connect(c.destination); }
    function env(v, a, dec, dest) { var g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v * g0, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); g.connect(c.destination); if (dest) g.connect(TK.room); return g; }
    function noise(len, pw) { var b = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate), d = b.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, pw); var n = c.createBufferSource(); n.buffer = b; return n; }
    /* 1) 낮은 몸통: 순음 대신 약간 찌그러뜨린(waveshaper) 저음, 빠르게 떨어진다 */
    var o = c.createOscillator(); o.type = 'triangle'; var f0 = rnd(82, 96); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.45, t + 0.38);
    var sh = c.createWaveShaper(), cv2 = new Float32Array(256); for (var k = 0; k < 256; k++) { var x = k / 128 - 1; cv2[k] = Math.tanh(x * 2.2); } sh.curve = cv2;
    var blp = c.createBiquadFilter(); blp.type = 'lowpass'; blp.frequency.value = 480; o.connect(sh); sh.connect(blp); blp.connect(env(1.1, 0.008, 0.6, true)); o.start(t); o.stop(t + 0.6);
    /* 2) 나무·문이 부딪히는 '턱' 소리: 중저음 잡음, 아주 짧게 */
    var n = noise(0.14, 2.6), bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = rnd(170, 230); bp.Q.value = 0.8; n.connect(bp); bp.connect(env(1.7, 0.004, 0.14, true)); n.start(t);
    /* 3) 위쪽 충격의 질감: 매우 약한 고음 잡음 */
    var n2 = noise(0.05, 3), hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1200; n2.connect(hp); hp.connect(env(0.045, 0.002, 0.03, false)); n2.start(t);
  } catch (e) {}
}
function shake() { cv.classList.remove('shake'); void cv.offsetWidth; cv.classList.add('shake'); setTimeout(function () { cv.classList.remove('shake'); }, 700); }
/* 화면 전환·등장 소리(전부 코드로 만든 부드러운 소리): air = 바람 같은 스윕(up 들어올 때 / down 나갈 때), pop = 카드가 하나씩 뜰 때(n 이 클수록 음이 올라감), swell = 고른 인물이 화면을 채울 때 */
function ui(kind, n) {
  var g0 = sfxVol(); if (!g0) return;
  try {
    var C = window.AudioContext || window.webkitAudioContext; if (!C) return; AU.ctx = AU.ctx || new C(); var c = AU.ctx, t = c.currentTime; if (c.state === 'suspended') c.resume();
    function noise(len) { var b = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate), d = b.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; var s = c.createBufferSource(); s.buffer = b; return s; }
    function g(v, a, dec) { var x = c.createGain(); x.gain.setValueAtTime(0.0001, t); x.gain.exponentialRampToValueAtTime(v * g0, t + a); x.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); x.connect(c.destination); return x; }
    if (kind === 'air') {
      var up = n !== 'down', nz = noise(1.3), bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.8; bp.frequency.setValueAtTime(up ? 320 : 1500, t); bp.frequency.exponentialRampToValueAtTime(up ? 1500 : 280, t + 0.9);
      nz.connect(bp); bp.connect(g(0.16, up ? 0.5 : 0.18, up ? 0.5 : 0.8)); nz.start(t); nz.stop(t + 1.3);
    } else if (kind === 'pop') {
      var o = c.createOscillator(); o.type = 'sine'; var f = [392, 466, 554][n || 0] || 440; o.frequency.setValueAtTime(f * 0.82, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05); o.connect(g(0.22, 0.01, 0.28)); o.start(t); o.stop(t + 0.4);
      var o2 = c.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2; o2.connect(g(0.05, 0.01, 0.18)); o2.start(t); o2.stop(t + 0.3);
    } else if (kind === 'hover') { /* 카드 위에 올릴 때: 아주 작고 부드러운 숨결 같은 소리 */
      var hf = [330, 392, 440][n || 0] || 392, oh = c.createOscillator(); oh.type = 'sine'; oh.frequency.setValueAtTime(hf, t); oh.frequency.exponentialRampToValueAtTime(hf * 1.04, t + 0.18); oh.connect(g(0.07, 0.04, 0.2)); oh.start(t); oh.stop(t + 0.3);
      var nh = noise(0.25), hp = c.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 2400; hp.Q.value = 1.2; nh.connect(hp); hp.connect(g(0.025, 0.03, 0.14)); nh.start(t); nh.stop(t + 0.25);
    } else if (kind === 'pick') { /* 카드를 처음 골랐을 때: 은은한 두 음 */
      var pf = [392, 466, 554][n || 0] || 440;
      [[pf, 0], [pf * 1.5, 0.09]].forEach(function (q) { var op = c.createOscillator(); op.type = 'sine'; op.frequency.value = q[0]; var gg = c.createGain(); gg.gain.setValueAtTime(0.0001, t + q[1]); gg.gain.exponentialRampToValueAtTime(0.12 * g0, t + q[1] + 0.03); gg.gain.exponentialRampToValueAtTime(0.0001, t + q[1] + 0.7); op.connect(gg); gg.connect(c.destination); op.start(t + q[1]); op.stop(t + q[1] + 0.8); });
    } else if (kind === 'bloom') { /* 선택창이 열릴 때: 낮은 화음이 번지듯 */
      [196, 294, 392].forEach(function (f0, k) { var ob = c.createOscillator(); ob.type = 'sine'; ob.frequency.value = f0; var gb = c.createGain(); gb.gain.setValueAtTime(0.0001, t + k * 0.12); gb.gain.exponentialRampToValueAtTime(0.09 * g0, t + k * 0.12 + 0.7); gb.gain.exponentialRampToValueAtTime(0.0001, t + k * 0.12 + 2.2); ob.connect(gb); gb.connect(c.destination); ob.start(t + k * 0.12); ob.stop(t + k * 0.12 + 2.3); });
    } else if (kind === 'ending') { /* 엔딩: 낮고 넓게 부풀었다 가라앉는 '우웅~' 하는 울림. 진엔딩은 화음이 더 높고 밝다 */
      var tr = n === 'tru', roots = tr ? [98, 147, 196, 294, 392] : [82.4, 123.5, 164.8, 247], dur = tr ? 9.5 : 6, pk = tr ? 3.2 : 2.2;
      var lp2 = c.createBiquadFilter(); lp2.type = 'lowpass'; lp2.Q.value = 0.6; lp2.frequency.setValueAtTime(260, t); lp2.frequency.exponentialRampToValueAtTime(tr ? 1700 : 1000, t + pk); lp2.frequency.exponentialRampToValueAtTime(300, t + dur);
      var mg = c.createGain(); mg.gain.setValueAtTime(0.0001, t); mg.gain.exponentialRampToValueAtTime(0.34 * g0, t + pk); mg.gain.exponentialRampToValueAtTime(0.0001, t + dur); lp2.connect(mg); mg.connect(c.destination);
      roots.forEach(function (f0, k) { [-6, 6].forEach(function (dt) { var ov = c.createOscillator(); ov.type = k < 2 ? 'sawtooth' : 'triangle'; ov.frequency.value = f0; ov.detune.value = dt; var gv = c.createGain(); gv.gain.value = (k < 2 ? 0.14 : 0.07) / (1 + k * 0.25); ov.connect(gv); gv.connect(lp2); ov.start(t); ov.stop(t + dur + 0.1); }); });
      var sb = c.createOscillator(); sb.type = 'sine'; sb.frequency.value = roots[0] / 2; var sg = c.createGain(); sg.gain.setValueAtTime(0.0001, t); sg.gain.exponentialRampToValueAtTime(0.16 * g0, t + pk); sg.gain.exponentialRampToValueAtTime(0.0001, t + dur); sb.connect(sg); sg.connect(c.destination); sb.start(t); sb.stop(t + dur + 0.1);
      if (tr) { /* 진엔딩: 더 웅장하게 — 깊은 북 한 번, 넓게 겹치는 합창 같은 화음(느린 떨림), 공간 울림, 위로 반짝이는 여운 */
        var IR = c.createBuffer(2, Math.floor(c.sampleRate * 3.4), c.sampleRate); for (var ch2 = 0; ch2 < 2; ch2++) { var dd = IR.getChannelData(ch2); for (var q2 = 0; q2 < dd.length; q2++) dd[q2] = (Math.random() * 2 - 1) * Math.pow(1 - q2 / dd.length, 2.6); }
        var rv = c.createConvolver(); rv.buffer = IR; var rg = c.createGain(); rg.gain.value = 0.55; rv.connect(rg); rg.connect(c.destination);
        var dr = c.createOscillator(); dr.type = 'sine'; dr.frequency.setValueAtTime(92, t); dr.frequency.exponentialRampToValueAtTime(42, t + 0.9); var dg = c.createGain(); dg.gain.setValueAtTime(0.0001, t); dg.gain.exponentialRampToValueAtTime(0.5 * g0, t + 0.02); dg.gain.exponentialRampToValueAtTime(0.0001, t + 2.4); dr.connect(dg); dg.connect(c.destination); dg.connect(rv); dr.start(t); dr.stop(t + 2.5);
        [392, 523.25, 659.25, 783.99].forEach(function (f1, k1) { [-9, 0, 9].forEach(function (dt1) { var oc = c.createOscillator(); oc.type = 'triangle'; oc.frequency.value = f1; oc.detune.value = dt1; var lf = c.createOscillator(), lg = c.createGain(); lf.frequency.value = 4.5 + k1 * 0.3; lg.gain.value = 4; lf.connect(lg); lg.connect(oc.detune); lf.start(t); lf.stop(t + dur + 0.2); var gc = c.createGain(); gc.gain.setValueAtTime(0.0001, t + 0.9 + k1 * 0.25); gc.gain.exponentialRampToValueAtTime(0.055 * g0, t + 0.9 + k1 * 0.25 + 2.4); gc.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.6); oc.connect(gc); gc.connect(c.destination); gc.connect(rv); oc.start(t + 0.9 + k1 * 0.25); oc.stop(t + dur + 0.7); }); });
        [1046.5, 1318.5, 1568, 2093].forEach(function (f2, k2) { var os = c.createOscillator(); os.type = 'sine'; os.frequency.value = f2; var gs = c.createGain(), ts = t + 2.8 + k2 * 0.42; gs.gain.setValueAtTime(0.0001, ts); gs.gain.exponentialRampToValueAtTime(0.05 * g0, ts + 0.05); gs.gain.exponentialRampToValueAtTime(0.0001, ts + 1.9); os.connect(gs); gs.connect(c.destination); gs.connect(rv); os.start(ts); os.stop(ts + 2); });
      }
    } else if (kind === 'swell') {
      var o3 = c.createOscillator(); o3.type = 'sine'; o3.frequency.setValueAtTime(110, t); o3.frequency.exponentialRampToValueAtTime(196, t + 1.4); o3.connect(g(0.2, 0.9, 1.1)); o3.start(t); o3.stop(t + 2.2);
      var nz2 = noise(2), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(300, t); lp.frequency.exponentialRampToValueAtTime(1800, t + 1.4); nz2.connect(lp); lp.connect(g(0.1, 0.9, 1.0)); nz2.start(t); nz2.stop(t + 2);
    }
  } catch (e) {}
}
function sfx(src) { if (!src || sfxVol() === 0) return; try { var a = new Audio(src); a.volume = sfxVol(); a.play().catch(function () {}); } catch (e) {} }
var PSMP = {}; /* media/sfx/paper-draw.mp3 · paper-unfold.mp3 · paper-flap.mp3 가 있으면 합성음 대신 그 파일을 쓴다 */
['draw', 'unfold', 'flap'].forEach(function (k) { try { fetch('media/sfx/paper-' + k + '.mp3', { method: 'HEAD' }).then(function (r) { if (r.ok && /audio/.test(r.headers.get('content-type') || '')) PSMP[k] = 'media/sfx/paper-' + k + '.mp3'; }).catch(function () {}); } catch (e) {} });
function paperSfx(kind) { /* 종이 소리(합성): 모래·비닐처럼 들리지 않게 연속 잡음을 줄이고, 바삭한 짧은 마찰음(크링클)과 낮은 팔락임을 섞는다 */
  if (PSMP[kind]) { sfx(PSMP[kind]); return; }
  try { var g0 = sfxVol(); if (!g0) return; var C = window.AudioContext || window.webkitAudioContext; if (!C) return; var cx = AU.ctx = AU.ctx || new C(); if (cx.state === 'suspended') cx.resume();
    var T = cx.currentTime + 0.01;
    function hit(t, dur, ft, f0, f1, q, amp, atk) { var n = Math.max(8, Math.floor(cx.sampleRate * dur)), buf = cx.createBuffer(1, n, cx.sampleRate), d = buf.getChannelData(0); for (var i = 0; i < n; i++) { var x = i / n, e = x < atk ? x / atk : Math.pow(1 - (x - atk) / (1 - atk), 2); d[i] = (Math.random() * 2 - 1) * e; } var sn = cx.createBufferSource(); sn.buffer = buf; var f = cx.createBiquadFilter(); f.type = ft; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); var g = cx.createGain(); g.gain.value = Math.min(1, g0 * amp * 2.2); sn.connect(f); f.connect(g); g.connect(cx.destination); sn.start(t); }
    function thump(t, f0, f1, dur, amp) { var o = cx.createOscillator(), g = cx.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(Math.min(1, g0 * amp), t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(cx.destination); o.start(t); o.stop(t + dur + 0.02); }
    function crinkle(t0, span, n, amp) { for (var k = 0; k < n; k++) { var tt = t0 + Math.random() * span, fq = 1800 + Math.random() * 4200; hit(tt, 0.004 + Math.random() * 0.01, 'bandpass', fq, fq * 0.8, 1.1, amp * (0.4 + Math.random() * 0.6), 0.05); } }
    if (kind === 'draw') { hit(T, .38, 'lowpass', 700, 2400, .7, .22, .45); thump(T + .3, 150, 80, .12, .25); }
    else if (kind === 'flap') { thump(T, 170, 70, .14, .5); hit(T, .09, 'lowpass', 1700, 700, .8, .5, .08); hit(T + .1, .07, 'lowpass', 1500, 700, .8, .3, .08); }
    else { hit(T, .5, 'lowpass', 600, 2000, .7, .16, .5); thump(T + .55, 130, 70, .14, .22); }
  } catch (e) {} }
var setOpen = false, panel = null, setDim = null;
var ICON_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6"/><path d="M18 6.5a8 8 0 0 1 0 11"/></svg>';
var ICON_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';
function openSettings() {
  if (setOpen) return; setOpen = true;
  var inGame = root.getAttribute('data-scene') !== 'title';
  if (inGame) { window.__gbdPause(true); root.setAttribute('data-paused', '1'); } /* 컷신 일시정지 */
  var ko = LANG !== 'en';
  panel = el('div', 'setp', '<div class="card" role="dialog" aria-label="설정"><div class="sh"><h2>설정</h2></div>' +
    '<div class="sr vrow" data-k="b"><span class="sl">배경음악</span><div class="sc"><button class="smute" type="button" aria-label="배경음악 켜기/끄기"></button><div class="vol" role="slider" aria-label="배경음악 음량"><div class="vt"><i class="vf"></i><b class="vh"></b></div></div><output></output></div></div>' +
    '<div class="sr vrow" data-k="s"><span class="sl">효과음</span><div class="sc"><button class="smute" type="button" aria-label="효과음 켜기/끄기"></button><div class="vol" role="slider" aria-label="효과음 음량"><div class="vt"><i class="vf"></i><b class="vh"></b></div></div><output></output></div></div>' +
    '<div class="sr"><span class="sl">언어</span><div class="sc"><div class="dd" id="sdd"><button class="ddb" type="button" aria-haspopup="listbox"><span class="ddv"></span><svg viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1.5l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button><div class="ddl" role="listbox"><button type="button" role="option" data-lg="ko">한국어</button><button type="button" role="option" data-lg="en">English</button></div></div></div></div>' +
        '<div class="sfoot"><span class="snote">F로 전체 화면</span>' + (inGame ? '<button class="shome" id="shome" type="button">처음 화면으로</button>' : '') + '<button class="sx" id="sclose" type="button">' + (inGame ? '계속하기' : '닫기') + '</button></div></div>');
  setDim = el('div', 'setdim'); document.body.appendChild(setDim); setDim.addEventListener('click', closeSettings); /* 화면 전체(레터박스 포함)를 덮는 딤 */
  uiEl.appendChild(panel);
  panel.querySelectorAll('.vrow').forEach(function (row) { /* 배경음악·효과음 각각의 슬라이더: 움직이는 즉시 반영된다 (확인음 없음) */
    var k = row.getAttribute('data-k'), mk = k === 'b' ? 'mb' : 'ms', vol = row.querySelector('.vol'), ro = row.querySelector('output'), rm = row.querySelector('.smute'), vf = vol.querySelector('.vf'), vh = vol.querySelector('.vh');
    function draw() { var off = VOL[mk], pc = off ? 0 : Math.round(VOL[k] * 100); ro.textContent = off ? (ko ? '꺼짐' : 'Off') : pc; rm.innerHTML = off ? ICON_OFF : ICON_ON; vf.style.width = pc + '%'; vh.style.left = pc + '%'; vol.style.opacity = off ? 0.45 : 1; vol.setAttribute('aria-valuenow', pc); }
    function setFrom(e) { var r = vol.querySelector('.vt').getBoundingClientRect(); var x = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))); VOL[k] = Math.round(x * 20) / 20; VOL[mk] = VOL[k] === 0; applyVol(); saveVol(); draw(); }
    vol.addEventListener('pointerdown', function (e) { e.preventDefault(); vol.setPointerCapture(e.pointerId); vol.classList.add('drag'); setFrom(e); vol.onpointermove = setFrom; });
    vol.addEventListener('pointerup', function () { vol.classList.remove('drag'); vol.onpointermove = null; });
    rm.onclick = function () { VOL[mk] = !VOL[mk]; if (!VOL[mk] && VOL[k] === 0) VOL[k] = 0.7; applyVol(); saveVol(); draw(); };
    draw();
  });
  var dd = panel.querySelector('#sdd'), ddv = dd.querySelector('.ddv'); ddv.textContent = LANG === 'en' ? 'English' : '한국어';
  dd.querySelector('.ddb').onclick = function (e) { e.stopPropagation(); dd.classList.toggle('open'); };
  dd.querySelectorAll('.ddl button').forEach(function (b) { b.classList.toggle('on', b.dataset.lg === LANG); b.onclick = function (e) { e.stopPropagation(); if (b.dataset.lg !== LANG) setLang(b.dataset.lg); else dd.classList.remove('open'); }; });
  panel.addEventListener('click', function () { dd.classList.remove('open'); });
  var h = panel.querySelector('#shome'); if (h) h.onclick = function () { restart(); };
  panel.querySelector('#sclose').onclick = closeSettings;
  panel.addEventListener('click', function (e) { if (e.target === panel) closeSettings(); });
}
function closeSettings() { if (!setOpen) return; setOpen = false; window.__gbdPause(false); root.removeAttribute('data-paused'); if (panel) panel.remove(); panel = null; if (setDim) setDim.remove(); setDim = null; }
(function () {
  var g = el('button', '', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>');
  g.id = 'gear'; g.setAttribute('aria-label', '설정'); g.onclick = function () { setOpen ? closeSettings() : openSettings(); };
  if (uiEl) uiEl.appendChild(g);
  prevBtn = el('div', '', '<button type="button" class="pv"><i></i>이전</button><button type="button" class="nx2">화면을 눌러 다음<i></i></button>'); prevBtn.id = 'prevbtn';
  var lastBack = 0;
  function doBack() { var t = Date.now(); if (t - lastBack < 500) return; lastBack = t; if (BACKFN) BACKFN(); } /* 연타·키 반복으로 한꺼번에 여러 칸 넘어가지 않게 */
  prevBtn.querySelector('.pv').onclick = function (e) { e.stopPropagation(); doBack(); };
  window.__doBack = doBack;
  Array.prototype.forEach.call(prevBtn.querySelectorAll('button'), function (bt) { bt.tabIndex = -1; bt.addEventListener('mousedown', function (e) { e.preventDefault(); }); }); /* 눌러도 포커스가 남지 않게 → 스페이스·엔터가 버튼과 화면 넘김에 동시에 먹지 않는다 */
  prevBtn.querySelector('.nx2').onclick = function (e) { e.stopPropagation(); if (root.getAttribute('data-op') === '1' || root.hasAttribute('data-itemlock')) return; if (onNext) onNext(); };
  skipBtn = el('button', '', '건너뛰기'); skipBtn.id = 'skipbtn'; skipBtn.type = 'button'; skipBtn.onclick = function (e) { e.stopPropagation(); SKIP = true; if (onNext) onNext(); }; if (uiEl) uiEl.appendChild(skipBtn);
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
  function nativeCur() { /* 커서는 브라우저(OS)가 직접 그리게 한다: 자바스크립트로 따라다니게 하면 화면이 무거울 때 뒤처져서 튄다 */
    var R = document.documentElement; if (!imgs.n) return; var cs = getComputedStyle(cur), cx = parseFloat(cs.getPropertyValue('--cur-x')) || 0, cy = parseFloat(cs.getPropertyValue('--cur-y')) || 0;
    R.style.setProperty('--cn', 'url("' + imgs.n + '")'); R.style.setProperty('--cnx', cx); R.style.setProperty('--cny', cy); R.style.setProperty('--ch', 'url("' + (imgs.h || imgs.n) + '")'); R.style.setProperty('--chx', cx); R.style.setProperty('--chy', cy);
  }
  function paint() { nativeCur(); var u = (hov && imgs.h) || imgs.n; cur.style.backgroundImage = u ? 'url("' + u + '")' : ''; cur.classList.toggle('dot', !u); cur.classList.toggle('hov', hov); }
  paint(); probe('n', ['cursor.svg', 'cursor.png']); probe('h', ['cursor-hover.svg', 'cursor-hover.png']);
  var CUR_SPEED = false; /* 속도에 따라 커서 크기 변화: 커서가 튄다는 제보로 잠시 꺼 둠 (true 로 바꾸면 켜짐) */
  var mx = 0, my = 0, px = 0, py = 0, pt = 0, vs = 0, csc = 1, lastMove = 0, running = false; /* 속도는 프레임마다 재서 부드럽게 평균 낸다(이벤트 간격이 들쭉날쭉해도 튀지 않게) */
  function loop(t) { var dt = Math.max(8, t - (pt || t - 16)); pt = t; var v = Math.hypot(mx - px, my - py) / dt; px = mx; py = my; vs += (v - vs) * 0.22; var tgt = 1 + Math.min(0.7, Math.max(0, vs - 0.8) * 0.2); csc += (tgt - csc) * 0.1; cur.style.setProperty('--cs', csc.toFixed(3)); if (t - lastMove < 250 || Math.abs(csc - 1) > 0.004) requestAnimationFrame(loop); else { running = false; pt = 0; vs = 0; cur.style.setProperty('--cs', 1); } }
  document.addEventListener('mousemove', function (e) {
    if (CUR_SPEED && !running) { px = mx || e.clientX; py = my || e.clientY; running = true; pt = 0; requestAnimationFrame(loop); } mx = e.clientX; my = e.clientY; lastMove = performance.now(); /* 빠르게 움직일수록 살짝 커진다 */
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
function restart() { SEEN = true; SKIPHINT = false; /* 처음으로: 페이지를 새로 불러오지 않고 상태만 초기화한다 (전체 화면이 풀리지 않게). 모든 인물이 다시 선택지에 나타남 */
  run++; PLAYING = false; played = {}; reached = {}; S = { ci: 0, c1: 0, c2: 0 }; onNext = null;
  if (window.__gbdKillAll) window.__gbdKillAll(); /* 이전 세션의 타이머·반복·애니메이션·소리를 전부 끊는다: 멈춰 있던 컷 진행이 다시 깨어나 화면을 그리는 일이 없게 */
  try { if (AU.ctx) { AU.ctx.close(); AU.ctx = null; } } catch (e) {} /* 예약된 효과음(전화벨·알림음 등) 정리 */
  [].slice.call(document.body.children).forEach(function (n) { if (n !== backEl && n !== cv && n !== uiEl && n.tagName !== 'SCRIPT' && n.tagName !== 'LINK' && n.tagName !== 'STYLE') n.remove(); }); /* body 에 직접 붙은 오버레이(알림·팝업 등) 제거 */
  [].slice.call(uiEl.children).forEach(function (n) { if (['gear', 'logbtn', 'prevbtn', 'skipbtn'].indexOf(n.id) < 0) n.remove(); }); uiEl.className = ''; /* 설정·기록·이전·건너뛰기 버튼은 남기고 나머지(말풍선·팝업 등)만 제거 */ backEl.removeAttribute('style'); fit(); /* cv / uiEl keep their inline style: it holds the screen-fit scale. fit() re-applies it */ /* 인라인 스타일·클래스 잔여물 제거 (이전 장면의 위치·확대·투명도) */
  [].slice.call(root.attributes).forEach(function (a) { if (a.name.indexOf('data-') === 0 && a.name !== 'data-scene' && a.name !== 'data-lang') root.removeAttribute(a.name); }); 
  closeSettings(); idleClose(); clearTimeout(idleT);
  ghostClear(); backEl.innerHTML = ''; backEl.className = ''; cv.innerHTML = ''; /* 직전 장면 그림(ghost 포함)이 처음 화면 뒤에 남아 겹쳐 보이지 않게 */
  skipOn(false); setHud(null); document.querySelectorAll('.skh, .idle, .pmod, .sms').forEach(function (x) { x.remove(); }); ['data-itemlock', 'data-paused', 'data-nolog', 'data-op'].forEach(function (k) { root.removeAttribute(k); }); /* 처음으로 돌아올 때 이전 장면의 건너뛰기 버튼·프로필·알림 등이 남아 겹치지 않게 정리 */
  if (AU.bgm) { try { AU.bgm.pause(); } catch (e) {} AU.bgm = null; }
  boot(); poke();
  try { var cur = (document.querySelector('script[src*="game.js"]').getAttribute('src').match(/v=([^&]+)/) || [])[1]; /* 오래 켜 둔 화면이 옛 디자인·옛 코드로 남지 않게: 서버의 최신 버전과 다르면 한 번 새로 불러온다 */
    if (cur) fetch('index.html', { cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (t) { var m = t.match(/game\.js\?v=([^"'&]+)/); if (m && m[1] !== cur) { try { sessionStorage.setItem('gbd_resume', JSON.stringify({ fs: !!document.fullscreenElement, ts: Date.now(), ph: 'title' })); } catch (e) {} location.reload(); } }).catch(function () {}); } catch (e) {}
}
function idleClose() { clearInterval(idleCt); if (idleBox) { idleBox.remove(); idleBox = null; } }
function idlePrompt() { /* 전시장: 무입력이 이어지면 화면을 어둡게 하고 5초 카운트다운, 그래도 반응이 없으면 처음 화면으로 */
  if (root.getAttribute('data-scene') === 'title') return poke();
  idleClose(); var n = 5;
  idleBox = el('div', 'idle'); var inner = el('div', 'idlein', '<div class="it">아직 거기 계시나요?</div><div class="ring"><svg viewBox="0 0 200 200" aria-hidden="true"><circle class="rb" cx="100" cy="100" r="92"/><circle class="rf" cx="100" cy="100" r="92" pathLength="1"/></svg><div class="in">' + n + '</div></div>');
  inner.style.transform = uiEl.style.transform; idleBox.appendChild(inner); document.body.appendChild(idleBox);
  idleCt = setInterval(function () { n--; if (n <= 0) { clearInterval(idleCt); restart(); return; } var c = idleBox && idleBox.querySelector('.in'); if (c) { c.textContent = n; c.classList.remove('t'); void c.offsetWidth; c.classList.add('t'); } }, 1000);
}
function poke() {
  if (!KIOSK) return; clearTimeout(idleT); idleClose();
  idleT = setTimeout(idlePrompt, IDLE_MS);
}
/* 키보드 입력은 모두 막는다: 키보드 오류가 잦아서, 마우스·터치로만 진행한다 (입력칸 제외) */
['keydown', 'keyup', 'keypress'].forEach(function (ev) {
  document.addEventListener(ev, function (e) {
    var t = e.target && e.target.nodeType === 1 ? e.target : null; if (t && t.closest && t.closest('input, textarea, select, [contenteditable]')) return;
    if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'f' || e.key === 'F' || e.key === 'Escape')) return; /* F(전체 화면)와 Esc(설정)만 살린다 */
    if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && (e.key === 'r' || e.key === 'R'))) return; /* 새로고침(F5, Ctrl/Cmd+R, 강력 새로고침)은 브라우저에 맡긴다 */
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
});
document.addEventListener('keydown', function (e) {
  poke();
  if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) { /* F = 전체 화면 켜기/끄기 (웹·전시장 공통) */
    e.preventDefault();
    if (document.fullscreenElement) { if (document.exitFullscreen) document.exitFullscreen(); }
    else if (root.requestFullscreen) { try { var p = root.requestFullscreen(); if (p && p.catch) p.catch(function () {}); } catch (x) {} }
    return;
  }
  if (e.key === 'Escape') { if (document.querySelector('guilty-desk')) return; e.preventDefault(); setOpen ? closeSettings() : openSettings(); }
});
function goFull() { if (document.fullscreenElement || !root.requestFullscreen) return; try { var p = root.requestFullscreen(); if (p && p.catch) p.catch(function () {}); } catch (x) {} }
/* 모바일: 플레이를 누르면 전체 화면 + 가로 고정을 시도하고, 그래도 폰이 세로로 서 있으면 화면 전체를 90° 돌려 가로로 보여 준다 (html.fakeland) */
var TOUCH = false, ROTON = false, rotEl = null; try { TOUCH = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 || Math.min(innerWidth, innerHeight) <= 560 || /[?&]land=1/.test(location.search); } catch (e) {} /* 터치 기기이거나 화면이 좁으면 모바일로 본다 (?land=1 로 강제 가능) */
function rotChk() { var port = innerHeight > innerWidth; var on = ROTON && TOUCH && port; if (root.classList.contains('fakeland') !== on) { root.classList.toggle('fakeland', on); fit(); } }
function mobileLand() {
  if (!TOUCH || ROTON) return; ROTON = true;
  goFull(); try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(function () {}); } catch (e) {}
  rotChk();
}
addEventListener('resize', rotChk); addEventListener('orientationchange', function () { setTimeout(function () { rotChk(); fit(); }, 200); });
document.addEventListener('pointerdown', function () { poke(); if (KIOSK) goFull(); }); /* 전시장: 화면을 클릭하면 전체 화면으로 (브라우저는 클릭·키 입력 뒤에만 허용) */

/* ---------- 서버 기록 ---------- */
var CLK = 0, CLKP = 0; document.addEventListener('pointerdown', function () { CLKP = CLK; CLK = Date.now(); }, true); /* 최근 두 번의 누른 시각 (연타 판별용) */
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
  if (!src) return null; var d = el('span', 'av'), im = new Image(); im.alt = ''; im.onerror = function () { d.dataset.bad = '1'; d.remove(); }; im.onload = function () { d.classList.add('ld'); }; /* 사진이 다 받아진 뒤에만 보이게: 배경색이 먼저 번쩍이지 않도록 */ im.src = src; if (im.complete && im.naturalWidth) d.classList.add('ld'); /* 사진은 대사가 뜨기 전에 미리 받아 두므로(아래 pre) 대사·이름과 같은 순간에 보인다 */ d.appendChild(im); return d;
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
/* ---------- 만화식 컷 페이지: 한 장면 안(또는 이어지는 여러 컷에 걸쳐) 컷이 하나씩 펼쳐진다.
   새 컷이 들어오면 기존 컷이 같은 곡선으로 줄어들며 자리를 내줘서, 어느 순간에 멈춰도 컷들이 빈틈없이 짜여 있다.
   컷 데이터: pageKey(같은 값이면 앞 컷의 페이지를 이어 감) + panels[{id, cx, cy, zoom, from(l/r/t/b/f), rects:{대사번호:[x,y,w,h]}, on:[대사번호]}] ---------- */
var PG = { key: null, layer: null, map: {}, act: null };
function pagePrep(o, bgl, keep) { /* 컷이 시작되는 즉시 페이지(층)와 어두운 배경을 깔아, 새 그림이 통째로 비치거나 앞 컷이 비는 순간이 없게 한다 */
  var layer; if (keep && PG.layer) layer = PG.layer; else { layer = el('div', 'pnl'); PG.map = {}; PG.act = null; }
  cv.insertBefore(layer, bgl.nextSibling); if (!o.pageEnd) backEl.classList.add('pmode'); /* pageEnd: 컷들이 접혀 사라지며 이 컷의 배경이 드러난다 */
  PG.key = o.pageEnd ? null : (o.pageKey || null); PG.layer = o.pageEnd ? null : layer; PG.cur = layer; if (o.pageEnd) setTimeout(function () { layer.remove(); }, 4500);
}
function mkPanels(o, bgl, keep) {
  var bi = backEl.querySelector('.bgimg'); if (!o.panels || !o.panels.length || (!bi && !o.pageEnd)) { PG.key = null; PG.layer = null; return null; }
  var src = bi ? (bi.currentSrc || bi.src) : '', layer = PG.cur;
  var COL = { l: function (r) { return [r[0], r[1], 0, r[3]]; }, r: function (r) { return [r[0] + r[2], r[1], 0, r[3]]; }, t: function (r) { return [r[0], r[1], r[2], 0]; }, b: function (r) { return [r[0], r[1] + r[3], r[2], 0]; }, br: function (r) { return [r[0] + r[2], r[1] + r[3], 0, 0]; }, f: function (r) { return r; } }; /* br: 오른쪽 아래 모서리에서 대각선으로 자라난다 */
  function put(d, r) { d.style.left = r[0] + 'px'; d.style.top = r[1] + 'px'; d.style.width = r[2] + 'px'; d.style.height = r[3] + 'px'; }
  var specs = o.panels.map(function (p) { var ks = Object.keys(p.rects || {}).map(Number).sort(function (a, b) { return a - b; }); return { p: p, ks: ks }; });
  var WIPE = { l: 'inset(0 100% 0 0)', r: 'inset(0 0 0 100%)', t: 'inset(0 0 100% 0)', b: 'inset(100% 0 0 0)', br: 'inset(100% 0 0 100%)', f: 'inset(0)' };
  function img(d, p, withWipe) { /* 컷 안에 그림을 채운다: 빈 칸이면 가장자리에서 와이프로 드러난다 */
    var fx = p.cx == null ? .5 : p.cx, fy = p.cy == null ? .5 : p.cy, f = p.from || 'f', z = p.zoom || 1, bd = el('div', 'bd');
    var hs = 0; String(p.id).split('').forEach(function (ch) { hs = (hs * 7 + ch.charCodeAt(0)) >>> 0; });
    var pan = p.pan || [((hs % 3) - 1) * 2.2, (((hs >> 2) % 3) - 1) * 1.4], zi = !!p.zin, z1 = z * 1.12; /* 이미지 안에서 천천히 줌/패닝: zin=true 면 줌인, 아니면 줌아웃. pan=[x%,y%] 로 방향 지정 */
    var T0 = zi ? 'scale(' + z + ') translate(0%,0%)' : 'scale(' + z1 + ') translate(' + (-pan[0]) + '%,' + (-pan[1]) + '%)', T1 = zi ? 'scale(' + z1 + ') translate(' + pan[0] + '%,' + pan[1] + '%)' : 'scale(' + z + ') translate(0%,0%)';
    bd.style.cssText = 'background-image:url("' + src + '");background-position:' + fx * 100 + '% ' + fy * 100 + '%;transform-origin:' + fx * 100 + '% ' + fy * 100 + '%;transform:' + T0;
    if (withWipe) { bd.style.clipPath = WIPE[f] || WIPE.f; if (f === 'f') bd.style.opacity = 0; }
    d.appendChild(bd); d.classList.remove('empty'); d._shown = true;
    if (withWipe) { void bd.offsetWidth; requestAnimationFrame(function () { requestAnimationFrame(function () { bd.style.clipPath = 'inset(0)'; bd.style.opacity = 1; bd.style.transform = T1; }); }); }
    else requestAnimationFrame(function () { requestAnimationFrame(function () { bd.style.transform = T1; }); });
  }
  return function (i) {
    var made = null, changed = false;
    specs.forEach(function (sp) {
      var p = sp.p, d = PG.map[p.id], k = -1; sp.ks.forEach(function (q) { if (q <= i) k = q; });
      if (!d && p.slot) { d = el('div', 'pnc empty'); put(d, p.slot); layer.appendChild(d); PG.map[p.id] = d; } /* 빈 칸: 페이지 짜임은 처음부터 정해져 있다 */
      if (!d && k >= 0) { /* 새 컷: 가장자리에서 펼쳐진다 */
        var r0 = p.rects[k], f = p.from || 'f'; d = el('div', 'pnc'); put(d, r0); var SL = { l: [-(r0[0] + r0[2]), 0], r: [1600 - r0[0], 0], br: [1600 - r0[0], 0], t: [0, -(r0[1] + r0[3])], b: [0, 900 - r0[1]], f: [0, 0] }[f] || [0, 0]; /* 슬라이드 인: 최종 크기 그대로 화면 가장자리에서 밀려 들어온다 */
        d.style.transform = 'translate(' + SL[0] + 'px,' + SL[1] + 'px)'; if (f === 'f') d.style.opacity = 0; layer.appendChild(d); PG.map[p.id] = d; img(d, p, false); made = d; changed = true;
        if (f === 'f' && PG.leaving) { d.style.transitionDelay = '.55s'; setTimeout(function () { d.style.transitionDelay = ''; }, 2400); } /* 앞 페이지가 거의 사라진 뒤에 새 페이지가 나온다 */
        void d.offsetWidth; requestAnimationFrame(function () { requestAnimationFrame(function () { d.style.transform = 'translate(0,0)'; d.style.opacity = 1; }); }); d._k = k + ':' + o.src + o.id; return;
      }
      if (!d) return;
      if (k >= 0 && d._k !== k + ':' + o.src + o.id) { put(d, p.rects[k]); changed = true; d._k = k + ':' + o.src + o.id; }
      if (p.show != null && i >= p.show && !d._shown) { img(d, p, true); made = d; changed = true; }
    });
    if (made) PG.act = made;
    var act = PG.act; specs.forEach(function (sp) { if (sp.p.on && sp.p.on.indexOf(i) >= 0 && PG.map[sp.p.id]) act = PG.map[sp.p.id]; });
    Object.keys(PG.map).forEach(function (id) { PG.map[id].classList.toggle('dim', PG.map[id] !== act && !PG.map[id].classList.contains('empty')); });
    return changed;
  };
}
/* ---------- 자막 위치 편집: 대사마다 자막 상자의 위치·너비를 정할 수 있다.
   주소 끝에 ?edit=1 을 붙이면 편집 모드: 자막 상자를 끌어 옮기고, 오른쪽 손잡이로 너비를 조절, 더블클릭하면 기본 위치로 되돌린다.
   위치는 컷 안(컷에 들어간 자막) 또는 화면 기준의 % 로 script.json 의 그 대사(pos:{l,t,w})에 저장된다. ---------- */
var CAPEDIT = /[?&]edit=1/.test(Q), CAPPOS = {}, capSaveT = 0;
try { CAPPOS = JSON.parse(localStorage.getItem('gbd_cappos') || '{}') || {}; } catch (e) {}
function capKey(o, ln) { return (o.src || o.id || '') + '|' + (ln.who || '') + '|' + String(ln.text || '').slice(0, 16); }
function capApply(cap, pos) { cap.classList.add('placed'); cap.style.left = pos.l + '%'; cap.style.top = pos.t + '%'; cap.style.width = pos.w + '%'; cap.style.right = 'auto'; cap.style.bottom = 'auto'; }
function capSave(o, ln, pos) {
  var base = (o.lines || []).filter(function (l) { return l === ln || (l.text === ln.text && (l.who || '') === (ln.who || '')); })[0] || ln;
  if (pos) { base.pos = pos; CAPPOS[capKey(o, ln)] = pos; } else { delete base.pos; delete CAPPOS[capKey(o, ln)]; }
  try { localStorage.setItem('gbd_cappos', JSON.stringify(CAPPOS)); } catch (e) {}
  var bd = document.getElementById('capbadge'); if (bd) bd.textContent = '저장 중…';
  clearTimeout(capSaveT); capSaveT = setTimeout(function () {
    var copy = JSON.parse(JSON.stringify(SC)); (copy.chars || []).forEach(function (c) { delete c.n; });
    fetch('/api/script', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(copy) }).then(function (r) { if (bd) bd.textContent = r.ok ? '저장됨 (script.json)' : '서버 저장 실패 — 이 브라우저에만 임시 저장됨'; }).catch(function () { if (bd) bd.textContent = '서버 저장 실패 — 이 브라우저에만 임시 저장됨'; });
  }, 500);
}
function capEditInit(cap, o, ln) {
  if (!CAPEDIT) return; cap.classList.add('editable'); document.body.classList.add('capedit');
  if (!document.getElementById('capbadge')) { var b = el('div', 'capbadge'); b.id = 'capbadge'; b.textContent = '자막 위치 편집: 끌어서 이동 · 오른쪽 손잡이로 너비 · 더블클릭=기본 위치'; document.body.appendChild(b); }
  var rz = el('i', 'rz'); cap.appendChild(rz);
  function metrics() { var h = cap.parentNode.getBoundingClientRect(), c = cap.getBoundingClientRect(); return { h: h, c: c, l: (c.left - h.left) / h.width * 100, t: (c.top - h.top) / h.height * 100, w: c.width / h.width * 100 }; }
  function drag(ev, mode) {
    ev.preventDefault(); ev.stopPropagation(); var m = metrics(), x0 = ev.clientX, y0 = ev.clientY, pos = { l: m.l, t: m.t, w: m.w }; capApply(cap, pos);
    function mv(e) { var dx = (e.clientX - x0) / m.h.width * 100, dy = (e.clientY - y0) / m.h.height * 100; if (mode === 'move') { pos.l = Math.round((m.l + dx) * 10) / 10; pos.t = Math.round((m.t + dy) * 10) / 10; } else { pos.w = Math.max(12, Math.round((m.w + dx) * 10) / 10); } capApply(cap, pos); }
    function up() { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); capSave(o, ln, { l: pos.l, t: pos.t, w: pos.w }); }
    addEventListener('mousemove', mv); addEventListener('mouseup', up);
  }
  cap.addEventListener('mousedown', function (e) { if (e.target === rz) return; drag(e, 'move'); });
  rz.addEventListener('mousedown', function (e) { drag(e, 'size'); });
  cap.addEventListener('dblclick', function (e) { e.stopPropagation(); cap.classList.remove('placed'); cap.style.left = cap.style.top = cap.style.width = cap.style.right = cap.style.bottom = ''; capSave(o, ln, null); });
}
async function cut0(o, my) {
  if (my !== run) return;
  LI = 0; var CAPBY = {};
  if (o.pageCap && root.getAttribute('data-op') === '1') cv.querySelectorAll('.pcs').forEach(function (p) { p.className = 'pcs-old'; setTimeout(function () { p.remove(); }, 450); }); /* 다음 신으로 넘어가면 앞 신의 말풍선은 지운다 */
  if (!match(o.when)) return 'skip'; /* 컷 전체 조건 */
  var lines = resolveLines(o.lines);
  if ((o.lines || []).length && !lines.length && !o.profile && !o.mark && !o.card) return 'skip'; /* 대사가 전부 조건에 안 맞으면 컷을 건너뜀 */
  var pgKeep = !!(o.pageKey && PG.key === o.pageKey && PG.layer);
  var oldLayer = (!pgKeep && PG.cur && PG.cur.isConnected) ? PG.cur : null; /* 페이지가 바뀌면 앞 페이지는 뚝 끊기지 않고 서서히 사라진다 */
  scene(o.scene || 'cine'); var bgl = bg(o.id, o.desc, o.src); if (o.panels && o.panels.length) pagePrep(o, bgl, pgKeep); else { PG.key = null; PG.layer = null; PG.cur = null; }
  if (oldLayer) { oldLayer.classList.add('leaving'); cv.appendChild(oldLayer); void oldLayer.offsetWidth; requestAnimationFrame(function () { requestAnimationFrame(function () { oldLayer.style.opacity = 0; }); }); PG.leaving = true; setTimeout(function () { oldLayer.remove(); PG.leaving = false; }, 750); } var shaded = false, fxMode = o.top ? 'up' : 'dn';
  if (o.step > 0) setHud(CH[S.ci]); /* 인물을 고른 뒤에는 좌측 위 프로필을 늘 보여 준다 */
  if (lines.length && !(+o.lead) && !(+lines[0].delay > 0) && !o.profile && !o.mark) { fxSet(fxMode); shaded = true; } /* 바로 자막이 뜨는 컷: 앞 컷의 그라데이션을 그대로 이어 간다 */
  var pnlEarly = o.pageEnd ? mkPanels(o, bgl, pgKeep) : null; if (pnlEarly) pnlEarly(0); /* 페이지를 닫는 컷은 그림을 기다리지 않고 바로 접는다 */
  if (bgl.ready) { await Promise.race([Promise.all([bgl.ready, o.cross && o.cross.src ? pre(o.cross.src) : 0]), new Promise(function (r) { setTimeout(r, 5000); })]); if (my !== run) return; } /* 이미지가 뜬 다음에 대사·연출 시작 */
  var pnlStep = pnlEarly || mkPanels(o, bgl, pgKeep);
  if (o.cross && o.cross.src) crossfx(o.cross, bgl, my); /* 이미지 A·B 교차 연출 */
  if (o.mark) { /* 엔딩: 이미지와 엔딩 이름이 먼저 뜨고, 그다음에 이야기가 이어진다 */
    fxSet('', true); root.setAttribute('data-title', '1'); if (o.mark.tru) { var bl = el('div', 'trbloom'); cv.appendChild(bl); setTimeout(function () { bl.remove(); }, 6200); } /* 진엔딩: 따뜻한 빛이 번졌다 가라앉는다 */
    setTimeout(function () { ui('ending', o.mark.tru ? 'tru' : ''); }, 200); var mk = el('div', 'endmark intro' + (o.mark.tru ? ' tru' : ''), '<div class="id">' + esc(o.mark.id) + '</div><h2>' + esc(o.mark.name) + '</h2>'); cv.appendChild(mk);
    await new Promise(function (r) { var t = setTimeout(fin, o.mark.tru ? 4600 : 3600); function fin() { clearTimeout(t); onNext = null; BACKFN = null; r(); } onNext = fin; BACKFN = fin; }); if (my !== run) return; /* 누르면 건너뜀 */
    root.removeAttribute('data-title'); mk.classList.add('out'); await new Promise(function (r) { setTimeout(r, 900); }); mk.remove(); if (my !== run) return;
  }
  if (WARM !== S.ci) { WARM = S.ci; warm(CH[S.ci]); }
  var tap = el('div', 'tap'); cv.appendChild(tap);
  var hit = el('div', 'hit', '▼'); cv.appendChild(hit);
  tap.addEventListener('click', function () { if (root.getAttribute('data-op') === '1' || root.hasAttribute('data-itemlock')) return; /* 오프닝은 꾹 눌러 빨리 감기만 */ if (onNext) onNext(); });
  function typeText(tx, full, ms) { if (SKIP) return Promise.resolve('skip'); /* 가운데에서부터 한 글자씩: 줄바꿈 위치를 먼저 재 두고, 줄마다 가운데 정렬된 채 양옆으로 넓어진다. 누르면 그 줄이 곧바로 완성되고, 한 번 더 눌러야 넘어간다 */
    return new Promise(function (res) {
      var lines = [], tn = tx.firstChild;
      try { var prev = null, st = 0, rg = document.createRange(); for (var i = 0; i < full.length; i++) { rg.setStart(tn, i); rg.setEnd(tn, i + 1); var rc = rg.getClientRects()[0]; if (!rc) continue; if (prev !== null && rc.top > prev + 6) { lines.push(full.slice(st, i)); st = i; } prev = rc.top; } lines.push(full.slice(st)); } catch (e) { lines = [full]; }
      lines = lines.map(function (l) { return l.replace(/\s+$/, '').replace(/^[ \t]+/, ''); });
      if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return res('done');
      tx.textContent = ''; var els = lines.map(function (l) { var d = el('div', 'ln'); tx.appendChild(d); return d; });
      var seq = []; lines.forEach(function (l, k) { Array.from(l).forEach(function (ch) { seq.push([k, ch]); }); });
      var n = 0, t = 0, fin = false, got = lines.map(function () { return ''; });
      function end(v) { if (fin) return; fin = true; clearTimeout(t); onNext = null; BACKFN = null; res(v); }
      function step() { if (fin) return; if (n >= seq.length) return end('done'); var q = seq[n++]; got[q[0]] += q[1]; els[q[0]].textContent = got[q[0]]; if (q[1] !== ' ' && q[1] !== '\n') tick(); t = setTimeout(step, /[.!?…]/.test(q[1]) ? ms * 6 : /[,，]/.test(q[1]) ? ms * 3 : q[1] === ' ' ? 0 : ms); }
      onNext = function () { end('skip'); }; BACKFN = function () { end('back'); }; setPrev(true, CANBACK || LI > 0);
      step();
    });
  }
  function hold(ms, showHit) { if (SKIP) return Promise.resolve(); return new Promise(function (res) { var t = ms ? setTimeout(go, ms) : 0; function go() { clearTimeout(t); hit.classList.remove('on'); onNext = null; BACKFN = null; res(); } if (showHit) hit.classList.add('on'); onNext = go; BACKFN = function () { clearTimeout(t); hit.classList.remove('on'); onNext = null; BACKFN = null; res('back'); }; setPrev(true, CANBACK || LI > 0); }); }
  if (o.sfx) sfx(o.sfx);
  if (o.lead && (await hold(o.lead, false)) === 'back') return 'back';
  if (o.profile) { var p = o.profile, d = showCard(frame(p.img, 'sm') + '<div class="pn">' + esc(p.name) + '</div><div class="pr">' + esc(p.role) + '</div>'); var pr = await hold(0, true); d.remove(); if (pr === 'back') return 'back'; }
  async function showItem(it) { /* 아이템: 화면이 어두워지고 아이템이 나타나며, 옆에 이름과 설명이 뜬다. 누르면 닫힌다 */
    var md = it.model === 'desk', m3 = it.model === 'envelope'; if (md) { try { await import('./media/desk/desk-experience.js?v=en'); } catch (e) { md = false; } } if (m3) { try { await import('./media/envelope/envelope-experience.js'); } catch (e) { m3 = false; } } /* 3D 봉투(테스트): 끌어서 돌리고, 눌러서 열어 볼 수 있다 */
    var realH = (KIOSK || it.real === false) ? '' : '<div class="itm-real"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 2.5h7l3 3v12H5z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M8 10h5M8 13h5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg><span>전시에서는 이 서류들을 실물로 직접 볼 수 있어요.</span></div>';
    var ipic = m3 ? '<envelope-opening class="itm-3d" asset-base="media/envelope/assets/"></envelope-opening>' : it.img ? '<img src="' + esc(it.img) + '" alt="">' : '<svg viewBox="0 0 240 190" role="img" aria-label="' + esc(it.name || '') + '"><rect class="i1" x="22" y="64" width="196" height="112" rx="4"/><rect class="i2" x="48" y="26" width="144" height="86" rx="3"/><circle class="i3" cx="120" cy="69" r="26"/><text x="120" y="78" text-anchor="middle" class="i4">₩</text><path class="i5" d="M22 64 L120 134 L218 64 L218 176 L22 176 Z"/><path class="i6" d="M22 64 L120 134 L218 64"/></svg>';
    var idv = el('div', 'itm', '<div class="itm-dim"></div><div class="itm-in"><div class="itm-pic">' + ipic + '</div><div class="itm-tx">' + (it.tag == null ? '<div class="itm-k">획득</div>' : it.tag ? '<div class="itm-k">' + esc(it.tag) + '</div>' : '') + '<div class="itm-nm">' + esc(it.name || '') + '</div><p>' + esc(it.desc || '').replace(/\n/g, '<br>') + '</p>' + (it.real && !md ? realH : '') + (m3 ? '<div class="itm-h">봉투를 눌러 열어 보세요<br>끌어서 돌려 보고, 바깥을 누르면 다음으로</div>' : '') + '</div></div>'); if (m3) idv.classList.add('m3'); if (md) { idv.classList.add('desk'); idv.innerHTML = '<div class="itm-dim"></div>'; var dk = document.createElement('guilty-desk'); dk.className = 'itm-desk'; dk.setAttribute('asset-base', 'media/desk/assets/'); dk.options = { pixelRatioCap: 1.6 }; idv.appendChild(dk); idv.appendChild(el('div', 'itm-dh', '봉투를 눌러 열어 보세요')); idv.appendChild(el('div', 'itm-tx itm-dtx', '<div class="itm-nm">' + esc(it.name || '') + '</div><p>' + esc(it.desc || '').replace(/\n/g, '<br>') + '</p>' + realH)); var gl = el('div', 'itm-glint'); idv.appendChild(gl);
    root.setAttribute('data-itemlock', '1'); var gT0 = performance.now(), pst = 'idle'; idv.addEventListener('pointerdown', function (e) { gT0 = performance.now(); gl.classList.remove('on'); var d5 = dk.desk; var dc5 = d5 && d5.items && d5.items.document; if (idv.__opened && dc5 && dc5.overSheet && dc5.overSheet(e.clientX, e.clientY)) paperSfx('flap'); /* 종이를 눌렀을 때만 (봉투는 소리 없음) */ }); /* 2초 동안 누르지 않으면 인장이 반짝여 알려 준다 / 서류를 누르면 펄럭 소리 */
    (function () { /* 열기 전에는 인장이 은은하게 반짝여 눌러야 할 곳을 알려 준다 / 열면 안내가 사라지고, 다 열리면 서류가 왼쪽으로 옮겨 가며 우측에 설명이 뜬다 */
      function tick() { if (!idv.isConnected) return; var d3 = dk.desk, dd = d3 && d3.items && d3.items.document;
        if (dd && dd.state !== pst) { if (pst === 'idle' && dd.state === 'playing') paperSfx('draw'); if (dd.state === 'done') paperSfx('unfold'); pst = dd.state; } if (dd && dd.state === 'done') { idv.classList.add('opened'); root.removeAttribute('data-itemlock'); } idv.__opened = idv.classList.contains('opened');
        if (dd && (d3.active || dd.state !== 'idle')) { idv.classList.add('started'); gl.classList.remove('on'); }
        else if (dd && dd.sealGroup && d3.camera && performance.now() - gT0 < 2000) { gl.classList.remove('on'); }
        else if (dd && dd.sealGroup && d3.camera) { var v = dd.sealGroup.position.clone(); dd.sealGroup.getWorldPosition(v); v.project(d3.camera); var gs = Math.round(dk.offsetHeight * 0.097); gl.style.width = gl.style.height = gs + 'px'; gl.style.margin = (-gs / 2) + 'px 0 0 ' + (-gs / 2) + 'px'; gl.style.left = ((v.x + 1) / 2 * dk.offsetWidth) + 'px'; gl.style.top = ((1 - v.y) / 2 * dk.offsetHeight) + 'px'; gl.classList.add('on'); }
        requestAnimationFrame(tick); }
      requestAnimationFrame(tick); })(); /* 화면에 붙은 뒤부터 시작 */ var nxl = document.querySelector('#prevbtn .nx2'), nxt = nxl && nxl.firstChild; if (nxt && nxt.nodeType === 3) { idv.__rest = function () { root.removeAttribute('data-itemlock'); nxt.nodeValue = '화면을 눌러 다음'; }; } } cv.appendChild(idv); ui('swell'); idv.addEventListener('click', function (e) { if (md) { var d4 = dk && dk.desk; if (!idv.__opened) return; /* 열기 전에는 바깥을 눌러도 넘어가지 않는다 */ if (d4 && d4._pick && d4._pick(e.clientX, e.clientY)) return; } /* 봉투·서류 위가 아니면 어디를 눌러도 다음으로 */ if (m3 && e.target.closest && e.target.closest('envelope-opening')) return; if (onNext) onNext(); }); /* 아이템 화면 어디를 눌러도 다음으로 */
    await new Promise(function (r) { setTimeout(r, 1900); }); if (my !== run) { if (idv.__rest) idv.__rest(); idv.remove(); return 'gone'; }
    var ir = await hold(0, true); if (idv.__rest) idv.__rest(); idv.classList.add('out'); await new Promise(function (r) { setTimeout(r, 520); }); idv.remove(); return ir === 'back' ? 'back' : ''; /* 아이템이 완전히 사라진 뒤에 다음 대사가 타자로 나온다 */
  }
  if (o.item) { var ir0 = await showItem(o.item); if (ir0 === 'back') return 'back'; if (ir0 === 'gone') return; }
  for (var i = 0; i < lines.length; i++) {
    if (my !== run) return; if (SKIP) return 'skip';
    var pgChanged = pnlStep ? pnlStep(i) : false;
    LI = i; var ln = lines[i], comic = !!(o.pageCap && root.getAttribute('data-op') === '1'), old = comic ? null : cv.querySelector('.cap'); hit.classList.remove('on'); cv.appendChild(hit); /* ▶를 지우지 않고 잠시 빼 둔다 */ if (old) old.remove();
    if (comic) { Object.keys(CAPBY).forEach(function (k) { if (+k > i && CAPBY[k]) { CAPBY[k].classList.add('pre'); CAPBY[k].querySelector('.tx').textContent = ''; } }); } /* 만화식: 앞 대사의 말풍선은 남기고, 되돌아갈 때만 지운다 */
    if (+ln.delay > 0 && (await hold(+ln.delay, false)) === 'back') { if (i > 0) { i -= 2; continue; } return 'back'; } /* 이 줄이 뜨기 전에 이미지만 보여 주는 시간 (누르면 건너뜀) */
    if (my !== run) return;
    if (pgChanged && o.pageCap && (await hold(comic ? 650 : 1100, false)) === 'back') { if (i > 0) { i -= 2; continue; } return 'back'; } /* 컷이 펼쳐지는 동안 기다렸다가 자막 */
    if (my !== run) return;
    if (!shaded) { shaded = true; fxSet(fxMode); }
    var mono = ln.kind === 'nar' && !!ln.who; /* 독백: 인물이 속으로 하는 말 — 사진·이름 없이 */ var psrc = ''; if (psrc) { await Promise.race([pre(psrc), new Promise(function (r) { setTimeout(r, 1500); })]); if (my !== run) return; } /* 프로필 사진이 준비된 뒤에 이름·대사와 함께 띄운다 */
    var cap, nm, tx, body, pre = comic && CAPBY[i];
    function mkCap(l, i2) { var m2 = l.kind === 'nar' && !!l.who, c = el('div', 'cap ' + (l.kind || '') + (m2 ? ' mono' : '') + (o.right ? ' right' : '') + (o.top ? ' top' : '') + (o.capBox ? ' box' : '') + (i2 === 0 ? ' first' : '')), n = el('span', 'nm'), t = el('span', 'tx'), b = el('div', 'body'); n.textContent = (l.kind === 'hook' || m2) ? '' : (l.who || ''); b.appendChild(n); b.appendChild(t); c.appendChild(b); return c; }
    if (comic && !pre && PG.act && PG.act.parentNode) { /* 이 컷의 남은 대사를 전부 담을 사각 블록을 먼저 만든다: 폭·높이가 처음부터 정해지고 글자는 그 안에서 생긴다 */
      var blk = el('div', 'pcs'); blk.style.width = 'max-content'; blk.style.maxWidth = Math.min(PG.act.offsetWidth - 40, 640) + 'px'; PG.act.appendChild(blk);
      var mk = []; for (var j = i; j < lines.length; j++) { var pc = mkCap(lines[j], j); pc.classList.add('incap', 'pre'); pc.querySelector('.tx').textContent = String(lines[j].text || ''); blk.appendChild(pc); mk.push([j, pc]); }
      blk.style.width = Math.ceil(blk.getBoundingClientRect().width) + 'px'; blk.style.maxWidth = ''; /* 가장 긴 대사에 폭을 맞춘다 */
      mk.forEach(function (q) { q[1].style.height = q[1].offsetHeight + 'px'; q[1].querySelector('.tx').textContent = ''; CAPBY[q[0]] = q[1]; }); pre = CAPBY[i];
    }
    if (pre) { cap = pre; cap.classList.remove('pre'); body = cap.querySelector('.body'); nm = cap.querySelector('.nm'); tx = cap.querySelector('.tx'); }
    else { cap = el('div', 'cap ' + (ln.kind || '') + (mono ? ' mono' : '') + (o.right ? ' right' : '') + (o.top ? ' top' : '') + (o.capBox ? ' box' : '') + (i === 0 ? ' first' : '')); nm = el('span', 'nm'); tx = el('span', 'tx'); body = el('div', 'body'); }
    var src = (comic || mono) ? '' : speakerImg(ln), cav = cv.querySelector('.cav'); /* 오프닝을 뺀 인물 이야기에서는 말한 사람의 사진이 왼쪽에 */ /* 프로필은 대사 줄 수와 상관없이 고정된 자리에 두고, 같은 사람이면 그대로 둔다 */
    if (!src) { if (cav) cav.remove(); cav = null; }
    else {
      if (cav && cav.dataset.src !== src) { cav.remove(); cav = null; }
      if (!cav) { if (CAV.el && CAV.src === src && !CAV.el.dataset.bad) cav = CAV.el; else { cav = avatarEl(src); CAV.el = cav; CAV.src = src; } if (cav) { cav.classList.add('cav'); cav.dataset.src = src; cv.appendChild(cav); } }
      if (cav) { cav.classList.toggle('right', !!o.right); cav.classList.toggle('top', !!o.top); }
      if (cav && cap.classList.contains('first')) { cav.classList.remove('first'); void cav.offsetWidth; cav.classList.add('first'); }
    }
    if (cav) cap.classList.add('hasav');
    nm.textContent = (ln.kind === 'hook' || mono) ? '' : (ln.who || '');
    if (!pre) { body.appendChild(nm); body.appendChild(tx); cap.appendChild(body); if (o.pageCap && PG.act && PG.layer && PG.act.parentNode) { cap.classList.add('incap'); PG.act.appendChild(cap); } else cv.appendChild(cap); } /* pageCap: 자막이 말하는 컷 안에 들어간다 */
    if (ln.fx === 'thud') { thud(); shake(); } if (ln.fx === 'ring') { phone(); if (o.phone) phoneModal(); } if (ln.fx === 'sms') { smsShow(ln); cap.classList.add('smsln'); } else smsHide();
    var cpos = ln.pos || CAPPOS[capKey(o, ln)]; if (cpos) capApply(cap, cpos); capEditInit(cap, o, ln);
    hit.className = 'hit nx'; hit.textContent = '';
    var full = String(ln.text || ''); tx.textContent = full; /* 가운데에서 퍼지는 타자기 */
    if (PLAYING) histAdd({ who: (ln.kind === 'hook' || mono) ? '' : (ln.who || ''), text: full, mono: mono, ai: ln.kind === 'ai' });
    TK.voice = voiceFor(mono ? '' : ln.who, ln.kind); var tr = ln.fx === 'sms' ? await new Promise(function (r) { setTimeout(function () { r('done'); }, 900); }) : await typeText(tx, full, comic ? (mono ? 38 : 26) : (mono ? 52 : 38)); TK.voice = null; if (my !== run) return;
    if (tr === 'back') { if (i > 0) { i -= 2; continue; } return 'back'; }
    var lm = /^([\s\S]*?)(\S+)\s*$/.exec(full); /* 마지막 낱말과 ▶를 한 덩어리로 묶어, ▶만 다음 줄로 떨어지지 않게 */
    tx.textContent = ''; if (lm) { tx.appendChild(document.createTextNode(lm[1])); var nw = el('span', 'nw'); nw.textContent = lm[2]; nw.appendChild(hit); tx.appendChild(nw); } else { tx.textContent = full; tx.appendChild(hit); }
    var autoMs = +ln.ms || 0; if (comic) autoMs = Math.max(autoMs, 800 + full.length * 45); /* 오프닝(테스트): 다 쓰고 나면 글자 수에 비례해 읽을 시간을 준 뒤 자동으로 넘어간다. 누르면 바로 넘어감 */
    if ((await (o.phone && ln.fx === 'ring' ? phoneHold(hit) : hold(autoMs, true))) === 'back') { if (i > 0) { i -= 2; continue; } return 'back'; }
    if (ln.item) { hit.classList.remove('on'); var ir1 = await showItem(ln.item); if (ir1 === 'gone') return; if (ir1 === 'back') { if (i > 0) { i -= 1; continue; } return 'back'; } } /* 이 대사가 끝난 뒤 아이템 연출 */
  }
  smsHide();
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
    box.innerHTML = '<div class="cg-hd"><span class="cg-step">' + (LANG === 'en' ? 'Choice' : '선택') + ' <b>' + nth + '</b> / 2</span><span class="cg-pips"><i class="' + (nth >= 1 ? 'on' : '') + '"></i><i class="' + (nth >= 2 ? 'on' : '') + '"></i></span></div><h2 class="q">' + esc(o.q) + '</h2>';
    var row = el('div', 'opts lock'), done = false, shownAt = Date.now(); setTimeout(function () { row.classList.remove('lock'); }, 1600); /* 뜬 직후 1.6초는 눌리지 않는다 */ /* 고정 대기 없음: 연타 중일 때만 막는다 (아래 pick) */
    function pick(i) { if (done) return; if (Date.now() - shownAt < 1600) return; /* 선택지가 뜬 직후 0.7초는 누르던 클릭이 이어져 눌리지 않게 */ if (Date.now() - shownAt < 3000 && CLK - CLKP < 400) return; /* 선택지가 뜬 직후 3초 안에, 직전 클릭과 0.4초 안쪽 간격으로 눌렀다면 대사를 넘기던 연타로 보고 무시. 잠깐 멈췄다 누르면 바로 선택된다 */ done = true; histAdd({ sel: 1, text: String((o.options[i] && (o.options[i].label || o.options[i].say)) || '') }); onNext = null; row.classList.add('picked'); row.children[i].classList.add('chosen');
      if (nth === 2) { /* 마지막 분기: 안내 문구 없이, 화면이 짙은 색으로 가라앉은 뒤 곧바로 엔딩 */
        root.setAttribute('data-nolog', '1'); /* 선택 직후부터 엔딩이 끝날 때까지 기록 버튼을 숨긴다 */
        box.classList.add('end'); var bo = document.createElement('div'); bo.id = 'bo'; document.body.appendChild(bo); void bo.offsetWidth; bo.classList.add('on');
        setTimeout(function () { res(i); }, 2100); return; }
      box.classList.add('fb'); setTimeout(function () { res(i); }, 2600); }
    o.options.forEach(function (op, i) {
      var b = el('button', 'opt', '<span class="mk" aria-hidden="true"></span><span class="say">' + esc(op.label || op.say || '') + '</span>'); b.addEventListener('mouseenter', function () { if (done) return; ui('hover', i % 3); }); b.addEventListener('click', function () { pick(i); }); row.appendChild(b);
    });
    box.appendChild(row); if (nth !== 2) box.appendChild(el('div', 'cg-fb', '이 선택은 기억될 것입니다.')); cv.appendChild(box);
  });
}

function liftBo() { var b = document.getElementById('bo'); if (!b) return; setTimeout(function () { b.classList.remove('on'); setTimeout(function () { b.remove(); }, 1300); }, 500); }
function dropBo() { var b = document.getElementById('bo'); if (b) b.remove(); }
/* ---------- 흐름 ---------- */
function titleScreen() { /* 첫 화면: 오프닝 이미지 + 플레이 / 설정 */
  scene('title'); prog('title'); setBgm((SC && SC.audio && SC.audio.title) || 'media/title_bgm.mp3'); /* 대기(처음) 화면 BGM: 파일이 없으면 조용히 넘어간다 */
  var im = new Image(); im.className = 'bgimg'; im.onload = function () { if (root.getAttribute('data-scene') === 'title') showBg(im); }; im.onerror = function () { backEl.className = 'ph'; }; im.src = 'media/s0_delivered.png';
  fxSet('dn');
  var box = el('div', 'title', '<div class="ttl"><h1>So Who’s<br>Responsible?</h1></div><div class="btns"></div>');
  var row = box.querySelector('.btns');
  cv.appendChild(box);
  return new Promise(function (res) {
    var p = el('button', 'tbtn', '플레이'), s = el('button', 'tbtn', '설정');
    function go() { startBgm(); mobileLand(); res(); }
    p.onclick = go; s.onclick = openSettings;
    row.appendChild(p); row.appendChild(s);
    if (!KIOSK) { var w = el('button', 'tbtn web', '웹사이트로'); w.onclick = function () { location.href = '../'; }; row.appendChild(w); } /* 웹 방문자 전용 (전시장 ?zone=1 에는 없음) */
  });
}
async function openingSeq(my) {
  prog('p0');
  (SC.opening || []).map(function (x) { return x && x.src; }).filter(Boolean).reduce(function (p, u) { return p.then(function () { return pre(u); }); }, Promise.resolve()); /* 오프닝 그림을 순서대로 미리 받아 두어 컷 사이가 끊기지 않게 */
  root.setAttribute('data-op', '1'); /* 오프닝 동안만: 아래 그라데이션을 쓰지 않는다 */
  var nx2 = document.querySelector('#prevbtn .nx2'), nx2t = nx2 && nx2.firstChild; if (nx2t && nx2t.nodeType === 3) nx2t.nodeValue = '꾹 눌러 빨리 감기'; /* 오프닝은 저절로 넘어가므로, 누르고 있으면 빨리 감기 */
  SKIP = false; await runArr(SC.opening, 0, my);
  if (nx2t && nx2t.nodeType === 3) nx2t.nodeValue = '화면을 눌러 다음'; if (nx2) { nx2.classList.remove('ff'); nx2.querySelectorAll('i.x').forEach(function (n) { n.remove(); }); }
  root.removeAttribute('data-op');
}
async function guideScreen(my) { /* 로딩 뒤 처음 한 번만: 게임 방식을 짧게 알려 준다 */
  scene('1'); prog('guide');
  var g = el('div', 'guide', '<p class="g1">지금부터 한 사람의 삶, 그 한 조각을 겪게 됩니다.</p><p class="g2">당신의 선택에 따라 그의 운명이 달라집니다.</p><p class="g3">따라갈 사람을 눌러 고르세요.</p><span class="g4">화면을 누르면 계속됩니다</span>');
  var t = el('button', 'tap'); t.setAttribute('aria-label', '계속'); g.appendChild(t); cv.appendChild(g);
  var shownAll = false; setTimeout(function () { shownAll = true; }, 6300); /* 모든 문구가 다 올라온 뒤에야 넘어간다. 그 전에 누르면 문구가 바로 전부 나타난다 */
  await new Promise(function (res) { t.onclick = function () { if (!shownAll) return; /* 모션이 다 나오기 전에는 눌러도 넘어가지도, 건너뛰지도 않는다 */ t.onclick = null; g.classList.add('out'); setTimeout(res, 600); }; });
}
async function selectScreen(intro) { root.removeAttribute('data-nolog'); dropBo(); startBgm(); /* 세 사람이 화면을 가득 채우는 세로 패널. 눌러서 고르면 그 패널이 천천히 넓어지고, 한 번 더 누르면 이름이 나타난 뒤 시작 */
  S = { ci: 0, c1: 0, c2: 0 }; scene('1'); prog('sel');
  var wall = el('div', 'wall'); if (coverGhost()) wall.style.animation = 'fadein .7s ease both'; backEl.appendChild(wall);
  var box = el('div', 'sel cs' + (intro ? ' intro' : '')); box.innerHTML = '<h1>누구의 이야기를 따라가 볼까요?</h1>';
  var row = el('div', 'cs-row'); box.appendChild(row); cv.appendChild(box);
  var kk = el('div', 'cs-kk', '<span>당신의 선택이 한 사람의 운명을 가릅니다.</span>'); box.appendChild(kk); /* 이 한 줄이 가운데에서 위로 올라가 제목의 말머리가 된다 */
  var armed = false, shield = el('div', 'cs-shield'); box.appendChild(shield); /* 준비가 끝나기 전에는 화면 전체를 투명 막이 덮어, 어떤 경로로도 카드가 눌리지 않게 한다 */
  function armWhenDone(minMs) { /* 고정 시간이 아니라, 화면의 등장 모션이 실제로 전부 끝난 뒤에(최소 minMs 이후) 호버·선택을 연다 */
    var t0 = Date.now(), done = false;
    function open() { if (done) return; done = true; var w = Math.max(0, minMs - (Date.now() - t0)); setTimeout(function () { armed = true; selectScreen.__hz = 0; if (shield) { shield.remove(); shield = null; } }, w); }
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      var as = []; try { as = box.getAnimations({ subtree: true }).filter(function (a) { var t = a.effect && a.effect.getComputedTiming(); return t && t.iterations !== Infinity && t.endTime < 20000 && a.effect.target && a.effect.target.classList && a.effect.target.classList.contains('cs-card'); }); /* 카드 자체가 다 나오면 연다 (사진 줌·글씨는 기다리지 않음) */ } catch (e) {}
      Promise.all(as.map(function (a) { return a.finished.catch(function () {}); })).then(function () { open(); });
    }); });
    setTimeout(open, 9000); /* 안전장치 */
  }
  if (intro) { /* 처음 한 번: 한 줄이 화면 가운데에 뜨고, 위로 흘러 올라가며 질문이 이어서 나타난 뒤 카드가 열린다 */
    box.classList.add('intro');
    var rdy = false, rt = setTimeout(ready, 3600); /* 두 줄을 읽을 만큼만 */ function ready() { if (rdy) return; rdy = true; clearTimeout(rt); selectScreen.__hz = Date.now() + 2900; box.classList.remove('intro'); box.classList.add('stag', 'flow'); armWhenDone(0); /* 카드가 다 올라온 뒤에야 눌러진다 */ }
    /* 모션이 다 끝나야만 넘어간다: 클릭으로 건너뛸 수 없다 */
  } else { box.classList.add('stag', 'fast'); selectScreen.__hz = Date.now() + 1800; armWhenDone(0); } /* 다시하기: 모션을 빠르게 */
  function sentence(s) { return esc(String(s || '').trim()).replace(/[ \t]*\n[ \t]*/g, LANG === 'en' ? ' ' : '<br>'); } /* 영어는 직접 넣은 줄바꿈을 무시하고 자연스럽게 흐르게 */ /* 편집기에서 넣은 줄바꿈을 그대로 보여 준다 */
  var cards = [], cur = -1, going = false;
  /* 소리는 타이머가 아니라 화면 애니메이션이 실제로 시작되는 순간(animationstart)에 맞춘다 */
  function onStart(node, fn) { var done = false; node.addEventListener('animationstart', function (e) { if (e.target !== node || done) return; done = true; fn(); }); }
  onStart(kk, function () { ui('air', 'up'); ui('bloom'); }); onStart(box.querySelector('h1'), function () { ui('air', 'up'); });
  return new Promise(function (res) {
    function pick(i) {
      if (going || !armed) return;
      if (cur !== i) { cur = i; ui('pick', cards.indexOf(cards.filter(function (x) { return x.__i === i; })[0])); row.classList.add('has'); cards.forEach(function (b) { b.classList.toggle('on', b.__i === i); }); return; }
    }
    function go(i) { /* Play 버튼: 이름이 나타난 뒤 게임 시작 */
      if (going || cur !== i) return;
      going = true; ui('swell'); var cb = cards.filter(function (x) { return x.__i === i; })[0], bsrc = (CH[i].intro && CH[i].intro[0] && CH[i].intro[0].src) || CH[i].portrait || ''; /* 뒤에는 이 인물의 첫 장면을 어둡게 깔아, 곧 이어질 장면과 자연스럽게 이어지게 */
      if (bsrc) { var bd = el('div', 'cs-bd' + (CH[i].intro && CH[i].intro[0] && CH[i].intro[0].src ? ' scn' : ''), '<img src="' + esc(bsrc) + '" alt="">'); box.insertBefore(bd, box.firstChild); var bi = bd.querySelector('img'); bi.onerror = function () { bi.onerror = null; bd.classList.remove('scn'); if (CH[i].portrait) bi.src = CH[i].portrait; else bd.remove(); }; }
      if (cb) cb.style.setProperty('--dx', (row.offsetWidth / 2 - (cb.offsetLeft + cb.offsetWidth / 2)) + 'px'); /* 고른 카드가 가운데로 */
      box.classList.add('solo'); cards.forEach(function (b) { if (b.__i === i) b.classList.add('going'); }); /* 고른 인물이 화면 전체로 */
      setTimeout(function () { cards.forEach(function (b) { if (b.__i === i) b.classList.add('named'); }); }, 1150); /* 이름: 카드가 가운데에 자리 잡은 뒤 같은 자리에서 서서히 */
      setTimeout(function () { box.classList.add('leaving'); ui('air', 'down'); }, 3900); /* 이름이 나타난 뒤 잠시 머문다 */
      setTimeout(function () { res(i); }, 4600);
    }
    CH.forEach(function (c, i) {
      if (played[i]) return; /* 이미 플레이한 인물은 보여주지 않는다 */
      var pic = c.portrait ? '<img src="' + esc(c.portrait) + '" alt="">' : ''; /* 선택창 전용 그림(sel)이 있으면 그걸 쓰고, 로그·HUD 프로필은 portrait 를 그대로 쓴다 */
      var b = el('button', 'cs-card', pic + '<span class="cs-sh"></span><span class="cs-tx"><span class="cs-kw">' + esc(c.kw || '') + '</span><span class="cs-rl">' + esc(c.role || c.name) + '</span><span class="cs-nm">' + esc(c.name) + '</span><span class="cs-pr">' + sentence(c.prem) + '</span></span><span class="cs-play" role="button" tabindex="0">Play</span>');
      b.__i = i; cards.push(b); if (intro) onStart(b, function () { setTimeout(function () { ui('pop', cards.indexOf(b)); }, 520); }); b.addEventListener('mouseenter', function () { if (going || cur === i || !armed || Date.now() < (selectScreen.__hz || 0)) return; var nw = Date.now(); /* 카드가 다 올라오기 전에는 호버 소리 없음 */ if (nw - (selectScreen.__h || 0) < 120) return; selectScreen.__h = nw; ui('hover', cards.indexOf(b)); }); b.addEventListener('click', function () { pick(i); }); var pl = b.querySelector('.cs-play'); pl.addEventListener('click', function (e) { e.stopPropagation(); go(i); }); pl.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); go(i); } }); row.appendChild(b);
    });
  });
}
async function play(ci, rs) {
  var my = ++run; PHASE = 'play'; HIST = []; HKEY = {}; PLAYING = true; S = { ci: ci, c1: -1, c2: -1 }; var c = CH[ci], k; /* 아직 고르지 않은 선택은 -1 */
  prog('p1', ci); setBgm(c.bgm);
  if (!(rs && rs.c1 >= 0)) { SKIP = false; skipOn(true); await runArr(c.intro, 1, my); skipOn(false); prog('c1', ci); }
  S.c1 = (rs && rs.c1 >= 0) ? rs.c1 : await choose({ step: 2, id: c.key + '-C1', desc: c.c1.q, kicker: c.c1.kicker, q: c.c1.q, options: c.c1.options }, my);
  prog('p3', ci);
  var a1 = c.after1[S.c1];
  SKIP = false; skipOn(true); /* 건너뛰기: 인물 이야기 구간에서만. 다음 선택지 앞까지 넘어간다 */
  if (!(rs && rs.c2 >= 0)) { await runArr(a1, 3, my); prog('p4', ci); await runArr(c.mid, 4, my); } skipOn(false); if (!(rs && rs.c2 >= 0)) prog('c2', ci);
  S.c2 = (rs && rs.c2 >= 0) ? rs.c2 : await choose({ step: 5, id: c.key + '-C2', desc: c.c2.q, kicker: c.c2.kicker, q: c.c2.q, options: c.c2.options }, my);
  var e = c.endings[c.map[S.c1][S.c2]];
  if (my !== run) return;
  played[ci] = true; reached[endKey(c, e)] = true; save(); if (!(rs && rs.c2 >= 0)) prog('end', e.id);
  if (!(rs && rs.c2 >= 0)) report({ sid: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), src: KIOSK ? 'kiosk' : 'browser', test: TEST, ch: ci, c1: S.c1, c2: S.c2, ending: ['A', 'B', 'C'][ci] + '-' + (c.endings.indexOf(e) + 1) }); /* 서버는 인물별 5칸(A-1…C-5)만 받으므로 진엔딩도 자기 칸 번호로 */
  if (e.loadBefore) { await loadScreen(segUrls([e], 0), my); if (my !== run) return; }
  liftBo(); /* 가라앉았던 화면이 엔딩 장면으로 천천히 밝아진다 */
  CANBACK = false; LI = 0; var er;
  do { er = await cut(Object.assign({}, e, { scene: 'turn', mark: { id: endLabel(c, e), name: e.name, tru: isTrue(e) } }), my); } while (er === 'back' && my === run);
  if (my !== run) return;
  finalScreen(c, ci, e);
}

var HIST = [], HKEY = {}, PLAYING = false, LOGOPEN = false;
function histAdd(h) { var k = (h.sel ? 's|' : 'l|') + h.text; if (HKEY[k] === HIST.length - 1 && HIST.length) return; HKEY[k] = HIST.length; HIST.push(h); }
function openLog() { /* 지금까지의 대사·선택을 한 번에 보는 기록 창 (테스트) */
  if (LOGOPEN || !uiEl) return; LOGOPEN = true;
  var d = el('div', 'logp', '<div class="lg-box"><div class="lg-hd"><b>대화 기록</b><button class="lg-x" type="button">닫기</button></div><div class="lg-wrap"><div class="lg-list"></div><div class="lg-bar"><i></i></div></div></div>'), L = d.querySelector('.lg-list');
  if (!HIST.length) L.appendChild(el('div', 'lg-i', '<div class="t">아직 나눈 대화가 없습니다.</div>'));
  HIST.forEach(function (h) { var it = el('div', 'lg-i' + (h.sel ? ' pick' : '') + (h.mono ? ' mono' : '')); it.innerHTML = h.sel ? '<div class="w">나의 선택</div><div class="t">' + esc(h.text) + '</div>' : (h.who ? '<div class="w">' + esc(h.who) + '</div>' : '') + '<div class="t">' + esc(h.text) + '</div>'; L.appendChild(it); });
  uiEl.appendChild(d); L.scrollTop = L.scrollHeight;
  var bar = d.querySelector('.lg-bar'), th = bar.firstChild; /* 직접 만든 스크롤바: 내용 길이에 따라 막대 길이가 달라진다 */
  function upd() { var ch = L.clientHeight, sh = L.scrollHeight, th_h; if (sh <= ch + 2) { bar.style.opacity = 0; bar.style.pointerEvents = 'none'; return; } bar.style.opacity = ''; bar.style.pointerEvents = ''; var bh = bar.clientHeight; th_h = Math.max(36, bh * ch / sh); th.style.height = th_h + 'px'; th.style.transform = 'translateY(' + ((bh - th_h) * L.scrollTop / (sh - ch)) + 'px)'; }
  L.addEventListener('scroll', upd); upd(); setTimeout(upd, 60);
  th.addEventListener('pointerdown', function (e) { e.preventDefault(); var y0 = e.clientY, s0 = L.scrollTop, k = (L.scrollHeight - L.clientHeight) / Math.max(1, bar.clientHeight - th.offsetHeight), sc = d.getBoundingClientRect().width / (d.offsetWidth || 1); th.classList.add('drag'); function mv(ev) { L.scrollTop = s0 + (ev.clientY - y0) / (sc || 1) * k; } function up() { th.classList.remove('drag'); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); } window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); });
  bar.addEventListener('pointerdown', function (e) { if (e.target === th) return; var r = bar.getBoundingClientRect(); L.scrollTop = ((e.clientY - r.top) / r.height) * (L.scrollHeight - L.clientHeight); });
  function close() { if (!LOGOPEN) return; LOGOPEN = false; d.remove(); }
  d.querySelector('.lg-x').onclick = close; d.addEventListener('click', function (e) { if (e.target === d) close(); }); d.__close = close;
}
var PROFOPEN = false;
function openProfile(c) { /* 좌측 위 프로필을 누르면 이 인물의 소개를 모달로 다시 본다 */
  if (PROFOPEN || !uiEl || !c) return; PROFOPEN = true;
  var d = el('div', 'logp prof', '<div class="pf-box"><div class="pf-im"><img src="' + esc(c.portrait || '') + '" alt=""></div><div class="pf-tx"><div class="pf-kw">' + esc(c.kw || '') + '</div><div class="pf-nm">' + esc(c.name || '') + '</div><div class="pf-rl">' + esc(c.role || '') + '</div><i class="pf-ln"></i><p>' + esc(String(c.prem || '').trim()).replace(/[ \t]*\n[ \t]*/g, ' ') + '</p><button class="lg-x" type="button">닫기</button></div></div>');
  uiEl.appendChild(d); function close() { if (!PROFOPEN) return; PROFOPEN = false; d.remove(); document.removeEventListener('keydown', esc2, true); }
  function esc2(e) { if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); } }
  document.addEventListener('keydown', esc2, true);
  d.querySelector('.lg-x').onclick = close; d.addEventListener('click', function (e) { e.stopPropagation(); if (e.target === d) close(); });
}
document.addEventListener('keydown', function (e) { if (!LOGOPEN) return; if (e.key === 'Escape') { var d = uiEl.querySelector('.logp'); if (d && d.__close) d.__close(); } e.stopImmediatePropagation(); e.preventDefault(); }, true);
(function () { if (!uiEl) return; var b = el('button', '', '대화 기록'); b.id = 'logbtn'; b.type = 'button'; b.onclick = function (e) { e.stopPropagation(); openLog(); }; b.addEventListener('mousedown', function (e) { e.preventDefault(); }); uiEl.appendChild(b); if (skipBtn) uiEl.appendChild(skipBtn); })();
function finalScreen(c, ci, cur) {
  try { localStorage.setItem('gbd_seen', '1'); } catch (e) {}
  var pv = backEl.querySelector('.bgimg'), pvSrc = pv ? pv.getAttribute('src') : ''; /* 방금 본 엔딩 이미지를 어둡게 깔아 둔다 */
  scene('turn');
  if (pvSrc) { var bim = new Image(); bim.className = 'bgimg'; bim.onload = function () { if (root.getAttribute('data-scene') === 'turn' && backEl.isConnected) showBg(bim); }; bim.src = pvSrc; }
  fxSet('', true);
  var gotTrue = isTrue(cur), trueE = c.endings.filter(isTrue)[0], others = c.endings.filter(function (e) { return !isTrue(e); });
  var trueSeen = !!(trueE && reached[endKey(c, trueE)]);
  var more = '이 캐릭터에는 ' + others.length + '개의 엔딩이 더 있고, True Ending에' + (gotTrue || trueSeen ? ' 도달했어요.' : '는 도달하지 못했어요.'); if (gotTrue) more = 'True Ending에 도달했어요. 다른 엔딩이 ' + others.length + '개 더 있어요.';
  if (LANG === 'en') more = gotTrue ? 'You reached the True Ending. There ' + (others.length === 1 ? 'is 1 more ending' : 'are ' + others.length + ' more endings') + '.' : 'This character has ' + others.length + ' more ending' + (others.length === 1 ? '' : 's') + (trueSeen ? ', and you reached the True Ending.' : ', and you have not reached the True Ending.');
  var tIdx = c.endings.indexOf(trueE);
  var TIPS = { '서연': '두 번의 선택 모두, 책임을 묻는 상대를 사람이 아닌 기업으로 향하게 해 보세요.', '루소': '첫 선택에서는 AI가 스스로 선택했음을 보여주는 기록을 언론에 공개해 보세요. 마지막 증언에서는 기계 처벌만으로는 풀리지 않는 모순까지 함께 말해 보세요.', '엠마': '먼저 로봇의 위험을 숨기지 않고 모두 공개하세요. 마지막에는 형사 처벌은 피하되 피해자를 구제할 현실적인 타협안을 내놓아 보세요.' }; /* script.json 에 tip 이 없으면 이 문구를 쓴다 */
  var tipTx = c.tip || TIPS[c.name] || '', tipHtml = (!gotTrue && tipTx) ? '<div class="tip"><b>Tip</b><span>' + esc(tipTx) + '</span></div>' : '';
  var truHtml = trueE ? '<div class="truinfo">' + tipHtml + '<div class="rate"><b></b><span></span></div></div>' : '';
  var f = el('div', 'final', '<div class="big">누구를 위한 책임이었나요?</div><div class="more">' + more + '</div><div class="sil"></div>' + truHtml + '<div class="btns"></div><div class="lower"></div>');
  var sil = f.querySelector('.sil');
  others.concat(trueE ? [trueE] : []).forEach(function (e) { /* 다른 엔딩이 있다는 암시: 아직 못 본 엔딩은 흐린 실루엣으로만 (진엔딩은 맨 끝) */
    var seen = !!reached[endKey(c, e)], t = el('div', 'tile' + (seen ? ' seen' : '') + (isTrue(e) ? ' tru' : ''), (e.src ? '<img src="' + esc(e.src) + '" alt="">' : '') + '<span>' + (seen ? '' : '?') + '</span><i class="tn">' + esc(e.name || '') + '</i>');
    sil.appendChild(t);
  });
  if (trueE) { try { fetch('/api/stats', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (st) { var row = st && st.chEnding && st.chEnding[ci], v = row && row[tIdx]; if (typeof v !== 'number') return; var pc = Math.round(v * 100), rt = f.querySelector('.rate'); if (!rt) return; rt.querySelector('b').textContent = pc < 1 ? '<1%' : pc + '%'; rt.querySelector('span').textContent = '이 인물을 플레이한 관람객이 진엔딩에 도달했어요'; rt.classList.add('on'); }).catch(function () {}); } catch (e) {} } /* 관람객 통계(서버가 충분히 모였을 때만) */
  var btns = f.querySelector('.btns'), lower = f.querySelector('.lower');
  var left = CH.some(function (_, i) { return !played[i]; });
  function home() { restart(); } /* 새로 불러오면 모든 인물이 다시 선택지에 나타난다 */
  var a = el('button', 'btn primary', '다시하기'); a.onclick = function () { SEEN = true; SKIPHINT = false; played = {}; start(); }; btns.appendChild(a); /* 인물 선택 창으로 (모든 인물이 다시 보인다) */
  var h = el('button', 'btn primary', '처음으로'); h.onclick = home; btns.appendChild(h);
  cv.appendChild(f); poke();
}
var SELLOADED = false;
async function start(rs) {
  var my = ++run, first = !SELLOADED;
  root.removeAttribute('data-op');
  if (!SELLOADED) { /* 인물 선택 화면 앞 로딩: 선택 화면 인물 사진 + 각 인물의 도입 컷 이미지를 미리 받는다 */
    SELLOADED = true;
    var u = []; CH.forEach(function (c) { if (c.portrait) u.push(c.portrait); segUrls(c.intro || [], 0).forEach(function (s) { u.push(s); }); });
    u = u.filter(function (s, i) { return s && u.indexOf(s) === i; });
    await loadScreen(u, my); if (my !== run) return;
  }
  var ci; if (rs && rs.ph === 'play' && CH[rs.ci]) ci = rs.ci; else { PHASE = 'select'; ci = await selectScreen(first && !rs); } await play(ci, rs && rs.ph === 'play' ? rs : null);
}
var PHASE = 'title', RS = null;
try { var _rs = JSON.parse(sessionStorage.getItem('gbd_resume') || 'null'); sessionStorage.removeItem('gbd_resume'); if (_rs && Date.now() - _rs.ts < 60000) RS = _rs; } catch (e) {}
if (RS && RS.fs) document.addEventListener('pointerdown', function fsb() { document.removeEventListener('pointerdown', fsb, true); goFull(); if (AU.bgm && AU.bgm.paused) { try { AU.bgm.play().catch(function () {}); } catch (e) {} } }, true); /* 새로고침하면 브라우저가 전체 화면을 풀어 버린다: 첫 터치에서 다시 켠다 */
window.__gbdCP = function () { if (PHASE === 'select') return { ph: 'select', seen: SEEN, played: played, reached: reached }; if (PHASE === 'play') return { ph: 'play', seen: SEEN, ci: S.ci, c1: S.c1, c2: S.c2, played: played, reached: reached }; if (PHASE === 'opening') return { ph: 'opening', seen: SEEN }; return { ph: 'title' }; };
async function boot() { var my = ++run, rs = RS; RS = null; if (rs && rs.ph && rs.ph !== 'title') { SEEN = SEEN || !!rs.seen; /* 건너뛰기는 '다시하기'를 한 사람에게만 — 언어만 바꿨다고 켜지지 않는다 */ if (rs.played) played = rs.played; if (rs.reached) reached = rs.reached; if (rs.ph === 'opening') { PHASE = 'opening'; await openingSeq(my); if (my !== run) return; await start(); return; } await start(rs); return; } PHASE = 'title'; await titleScreen(); if (my !== run) return; PHASE = 'opening'; await openingSeq(my); if (my !== run) return; await start(); }
function load() {
  return fetch('script.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.json(); })
    .catch(function () { return fetch('script.default.json').then(function (r) { return r.json(); }); });
}
if (location.protocol === 'file:') { cv.innerHTML = '<div style="position:absolute;inset:0;display:grid;place-items:center;text-align:center;font-size:34px;line-height:1.6;color:#FAF4EF;padding:0 120px">파일을 직접 열면 실행되지 않아요.<br>터미널에서 npm run dev 후<br>http://localhost:3000 으로 열어 주세요.</div>'; root.setAttribute('data-scene', 'turn'); } else load().then(function (j) {
  if (LANG === 'en') trData(j); SC = j; CH = SC.chars; CH.forEach(function (c, i) { c.n = i + 1; [c.portrait].concat(Object.keys(c.cast || {}).map(function (k) { return c.cast[k]; })).forEach(function (u) { if (u) new Image().src = u; }); }); /* 사진 미리 불러오기 */
  poke(); boot();
});
window.addEventListener('beforeunload', function () { if (AU.bgm) AU.bgm.pause(); });
/* 이미지·글자는 끌거나 선택되지 않는다 (입력창은 예외) */
document.addEventListener('dragstart', function (e) { e.preventDefault(); });
document.addEventListener('selectstart', function (e) { var t = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement; if (t && t.closest && t.closest('input, textarea, [contenteditable]')) return; e.preventDefault(); });

/* 오프닝 빨리 감기: 화면을 0.4초 넘게 꾹 누르고 있으면 누르는 동안 대사·컷이 빠르게 넘어간다 */
(function () {
  var ffT = 0, ffI = 0, ffOn = false, ffEnd = 0;
  function lbl(t) { var n = document.querySelector('#prevbtn .nx2'), f = n && n.firstChild; if (f && f.nodeType === 3 && root.getAttribute('data-op') === '1') f.nodeValue = t; if (n && root.getAttribute('data-op') === '1') { if (!n.querySelector('i.x')) { n.appendChild(el('i', 'x')); n.appendChild(el('i', 'x')); } n.classList.toggle('ff', t === '빨리 감는 중'); } } /* 우측 아래 힌트 문구만 바꾼다. 빨리 감는 중에는 삼각형 셋이 차례로 흐른다 */
  function stop() { clearTimeout(ffT); clearInterval(ffI); ffT = ffI = 0; if (ffOn) { ffOn = false; ffEnd = Date.now(); lbl('꾹 눌러 빨리 감기'); } }
  document.addEventListener('pointerdown', function (e) {
    if (root.getAttribute('data-op') !== '1') return; if (e.target.closest && e.target.closest('button, a, input, textarea')) return; stop();
    ffT = setTimeout(function () {
      ffOn = true; lbl('빨리 감는 중');
      function go() { if (root.getAttribute('data-op') !== '1') return stop(); if (onNext) onNext(); } go(); ffI = setInterval(go, 240);
    }, 400);
  });
  ['pointerup', 'pointercancel', 'pointerleave', 'blur'].forEach(function (ev) { (ev === 'blur' ? window : document).addEventListener(ev, stop); });
  document.addEventListener('click', function (e) { if (Date.now() - ffEnd < 350) { e.stopPropagation(); e.preventDefault(); } }, true); /* 손을 뗄 때 생기는 클릭이 한 칸 더 넘기지 않게 */
})();
})();

