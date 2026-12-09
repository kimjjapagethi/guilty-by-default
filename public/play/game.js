/* =====================================================================================================
 * Guilty by Default — game runtime (public/play/game.js)
 * =====================================================================================================
 * One self-contained file (no build step, no modules). Formatted with Prettier; comments are in English.
 * Korean inside string literals is user-facing UI text; lang-en.js maps it to English when ?lang=en.
 *
 * PAGE / DOM
 *   index.html loads ../shared/ds.css, game.css, lang-en.js (window.GBD_EN) and this file.
 *   #ghost + #back : full-screen background layers (previous picture fading out / current picture)
 *   #fx            : dim / gradient layer          #canvas : 1600x900 stage, scaled by fit()
 *   #hudl          : speaker profile (top-left)    #ui     : gear, log, previous, skip buttons and overlays (same scale as stage)
 *
 * FLOW
 *   load script.json -> boot() -> titleScreen() -> openingSeq() -> start() -> loadScreen() (first time)
 *   -> selectScreen() -> play(ci): runArr(intro) -> choose() C1 -> runArr -> mid -> choose() C2 -> ending cut -> final screen
 *   runArr() plays an array of cuts; cut() / cut0() render one cut (background, comic panels, subtitle lines, items, phone/SMS fx).
 *
 * SESSION RESET (important when debugging overlapping old/new screens)
 *   restart() = "Back to start" (settings button, kiosk idle timeout, final-screen button). It never reloads the page:
 *     1. EPOCH++ and run++ : every async routine captured `var ep = EPOCH` / `var my = ++run`; all awaits go through
 *        G(promise, ep), so a routine from an older epoch freezes forever instead of drawing into the new session.
 *     2. __gbdKillAll() cancels every tracked timeout / interval / animation frame / <audio>; AU.ctx (WebAudio) is closed.
 *     3. transient DOM (stage, ghost, speech bubbles, overlays) is removed, permanent layers are kept, fit() re-applies the scale.
 *     4. boot() builds a fresh title screen. SELLOADED=false so the loading screen runs again.
 *
 * QUERY STRING
 *   ?kiosk=1 | ?zone=1 exhibition mode (idle return)   ?test=1 no stats   ?lang=en   ?edit=1 subtitle position editor   ?skip=1
 *
 * SECTION INDEX (line numbers refer to this file)
 *      62  Pause
 *     177  Language (ko / en)
 *     323  Screen fitting
 *     346  Helpers
 *     519  Loading screen
 *     811  Sound & settings
 *    2220  Server records
 *    2278  Scene elements
 *    2487  Comic-style cut pages
 *    2698  Subtitle position editor
 *    3652  Flow
 *
 * FUNCTION INDEX (line:name)
 *   186:setLang, 199:trData, 283:isFull, 299:isTrue, 302:endKey, 305:endLabel, 319:save, 324:fit
 *   347:el, 353:esc, 368:fxSet, 381:setHud, 390:applyHud, 417:ghostClear, 424:scene, 475:pre
 *   497:warm, 520:segUrls, 535:loadScreen, 657:placeSkip, 664:skipHint, 719:skipOn, 730:setPrev
 *   747:runArr, 771:showBg, 786:fadeOutGhost, 798:coverGhost, 818:_cl, 834:saveVol, 840:gain
 *   843:sfxVol, 848:applyVol, 874:bgmRetry, 892:setBgm, 928:startBgm, 951:voiceFor, 968:tick
 *   1047:phone, 1096:phoneModal, 1118:phoneHold, 1160:smsPing, 1201:smsHide, 1211:smsShow, 1236:thud
 *   1325:shake, 1334:ui, 1571:sfx, 1591:paperSfx, 1678:openSettings, 1783:closeSettings, 1973:G
 *   1978:restart, 2085:idleClose, 2092:idlePrompt, 2124:poke, 2171:goFull, 2190:rotChk
 *   2198:mobileLand, 2231:postJson, 2238:prog, 2245:qGet, 2252:qSet, 2257:flush, 2267:report
 *   2282:imgCands, 2294:bg, 2337:avatarEl, 2358:speakerImg, 2370:hud, 2380:frame, 2389:showCard
 *   2396:match, 2405:resolveLines, 2425:crossfx, 2481:cut, 2491:pagePrep, 2511:mkPanels, 2707:capKey
 *   2710:capApply, 2718:capSave, 2755:capEditInit, 2819:cut0, 3541:choose, 3638:liftBo, 3648:dropBo
 *   3653:titleScreen, 3698:openingSeq, 3729:selectScreen, 3961:play, 4068:histAdd, 4074:openLog
 *   4153:openProfile, 4220:finalScreen, 4337:start, 4394:boot, 4424:load
 * ===================================================================================================== */
/* Guilty by Default — 3-player-style story game (v4, based on the scenario script book). Content lives in script.json; styling in ds.css + game.css.
 * Mouse is the primary input: click = choose / next (Enter/Space also = next), Esc = settings.  ?zone=1 (exhibition kiosk) = return to start after 90 s without input,  ?test=1 = exclude from stats */
(function () {
  "use strict";
  /* ---------- Pause: opening settings freezes cutscene time (typing, waits, auto-advance); closing resumes from the remaining time ---------- */
  (function () {
    var oST = window.setTimeout.bind(window),
      oCT = window.clearTimeout.bind(window),
      T = {},
      nid = 1e9,
      paused = false;
    window.setTimeout = function (fn, ms) {
      if (typeof fn !== "function") return oST.apply(window, arguments);
      var a = Array.prototype.slice.call(arguments, 2),
        id = ++nid,
        r = { rem: +ms || 0, t0: performance.now(), h: 0 };
      r.run = function () {
        delete T[id];
        fn.apply(null, a);
      };
      /* a timer created WHILE paused (a cut that was still loading when settings opened, a typing step...) is registered but not started: it begins only when the pause ends */
      if (!paused) r.h = oST(r.run, r.rem);
      T[id] = r;
      return id;
    };
    window.clearTimeout = function (id) {
      if (id >= 1e9) {
        var r = T[id];
        if (r) {
          if (r.h) oCT(r.h);
          delete T[id];
        }
        return;
      }
      oCT(id);
    };
    /* Track timers, intervals, animation frames and audio so restart() can cancel everything the previous session scheduled in one call */
    var oSI = window.setInterval.bind(window),
      oCI = window.clearInterval.bind(window),
      oRAF = window.requestAnimationFrame.bind(window),
      oCAF = window.cancelAnimationFrame.bind(window),
      IV = {},
      RF = {},
      AUS = [],
      OA = window.Audio;
    window.setInterval = function (fn, ms) {
      var id = oSI.apply(window, arguments);
      IV[id] = 1;
      return id;
    };
    window.clearInterval = function (id) {
      delete IV[id];
      return oCI(id);
    };
    window.requestAnimationFrame = function (fn) {
      var id = oRAF(function (t) {
        delete RF[id];
        fn(t);
      });
      RF[id] = 1;
      return id;
    };
    window.cancelAnimationFrame = function (id) {
      delete RF[id];
      return oCAF(id);
    };
    window.Audio = function (src) {
      var a = arguments.length ? new OA(src) : new OA();
      AUS.push(a);
      if (AUS.length > 60) AUS.splice(0, AUS.length - 60);
      return a;
    };
    window.Audio.prototype = OA.prototype;
    window.__gbdKillAll = function () {
      paused = false;
      window.__gbdResumeQ = null;
      Object.keys(T).forEach(function (k) {
        var r = T[k];
        if (r && r.h) oCT(r.h);
        delete T[k];
      });
      Object.keys(IV).forEach(function (k) {
        oCI(+k);
        delete IV[k];
      });
      Object.keys(RF).forEach(function (k) {
        oCAF(+k);
        delete RF[k];
      });
      AUS.forEach(function (a) {
        try {
          a.pause();
          a.removeAttribute("src");
          a.load();
        } catch (e) {}
      });
      AUS.length = 0;
    };
    window.__gbdPause = function (on) {
      if (on === paused) return;
      paused = on;
      var now = performance.now();
      /* Freeze everything that moves: CSS animations AND transitions (panel slides, wipes, slow zooms), Web Animations (spin-out) and the recorded narration.
         The settings screen itself (.setp / .setdim / #gear) keeps animating. */
      try {
        if (on) {
          window.__gbdFrozen = [];
          document.getAnimations().forEach(function (a) {
            var t = a.effect && a.effect.target;
            if (t && t.closest && t.closest(".setp, .setdim, #gear, #homebtn")) return;
            if (a.playState === "running") {
              a.pause();
              window.__gbdFrozen.push(a);
            }
          });
        } else {
          (window.__gbdFrozen || []).forEach(function (a) {
            try {
              a.play();
            } catch (e) {}
          });
          window.__gbdFrozen = [];
        }
        if (SEG && SEG.a) {
          if (on) SEG.a.pause();
          else if (!SEG.a.ended) SEG.a.play().catch(function () {});
        }
      } catch (e) {}
      Object.keys(T).forEach(function (k) {
        var r = T[k];
        if (on) {
          if (r.h) {
            oCT(r.h);
            r.h = 0;
            r.rem = Math.max(0, r.rem - (now - r.t0));
          }
        } else {
          r.t0 = now;
          if (!r.h) r.h = oST(r.run, r.rem);
        }
      });
      if (!on) {
        var q = window.__gbdResumeQ;
        window.__gbdResumeQ = null;
        if (q) q();
      }
    };
  })();
  /* ---------- Language (ko / en): shares the website's localStorage key 'gbd-lang'. ?lang=en also works. English strings live in lang-en.js (draft translation) ---------- */
  var LANG = "ko";
  try {
    var _lq = /[?&]lang=(ko|en)/.exec(location.search);
    LANG = _lq
      ? _lq[1]
      : "ko"; /* default is Korean; when the website is in English, the play link carries ?lang=en */
  } catch (e) {}
  var EN = window.GBD_EN || {};
  function setLang(l) {
    try {
      var cp = { fs: isFull(), ts: Date.now() };
      if (window.__gbdCP) {
        var q0 = window.__gbdCP();
        for (var k0 in q0) cp[k0] = q0[k0];
      }
      sessionStorage.setItem("gbd_resume", JSON.stringify(cp));
    } catch (e) {}
    var u = location.href.replace(/([?&])lang=(ko|en)&?/, "$1").replace(/[?&]$/, "");
    u += (u.indexOf("?") < 0 ? "?" : "&") + "lang=" + l;
    location.href = u;
  }
  function trData(o) {
    /* Translate the loaded script's sentences to English (names, keys and speakers are used by game logic, so only the on-screen text changes) */
    if (typeof o === "string") return EN[o] || o;
    if (Array.isArray(o)) {
      for (var i = 0; i < o.length; i++) o[i] = trData(o[i]);
      return o;
    }
    if (o && typeof o === "object") {
      var isCh = "portrait" in o;
      Object.keys(o).forEach(function (kk) {
        if (kk === "who" || kk === "key" || kk === "cast" || (isCh && (kk === "name" || kk === "role")))
          return;
        o[kk] = trData(o[kk]);
      });
    }
    return o;
  }
  if (LANG === "en")
    (function () {
      /* translate fixed on-screen strings (buttons, name tags, ...) to English */
      try {
        document.documentElement.lang = "en";
      } catch (e) {}
      function tr(n) {
        if (n.nodeType === 3) {
          var v = n.nodeValue,
            t = v.trim();
          if (t && EN[t] && EN[t] !== t)
            /* identical translation (e.g. "...") is skipped: writing the same text back re-triggers the observer forever and froze the page */
            n.nodeValue = v.replace(t, function () {
              return EN[t];
            });
          return;
        }
        if (n.nodeType !== 1) return;
        ["aria-label", "title"].forEach(function (a) {
          var x = n.getAttribute && n.getAttribute(a);
          if (x && EN[x]) n.setAttribute(a, EN[x]);
        });
        var cs = n.childNodes,
          br = false,
          ok = cs.length > 1;
        for (var i = 0; i < cs.length; i++) {
          if (cs[i].nodeName === "BR") br = true;
          else if (cs[i].nodeType !== 3) ok = false;
        }
        if (ok && br) {
          var key = Array.prototype.map
            .call(cs, function (c) {
              return c.nodeName === "BR" ? "\n" : c.nodeValue;
            })
            .join("");
          if (EN[key] && EN[key] !== key) {
            n.innerHTML = EN[key].replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "<br>");
            return;
          }
        }
        for (var j = 0; j < cs.length; j++) tr(cs[j]);
      }
      new MutationObserver(function (ms) {
        ms.forEach(function (m) {
          if (m.type === "childList") Array.prototype.forEach.call(m.addedNodes, tr);
          else tr(m.target);
        });
      }).observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["aria-label", "title"],
      });
      tr(document.body);
    })();
  var SC = null,
    CH = [];
  /* Host page: index.html is a thin wrapper that holds this game (game.html) in an iframe. Fullscreen belongs to the HOST, so
   * "Back to start" can hard-reload the game iframe (a perfectly clean state) without ever leaving fullscreen. When the game
   * is opened directly (no host), HOST is null and the old in-page behaviour is used. */
  var HOST = (function () {
    try {
      return window.parent !== window && window.parent.__gbdHost ? window.parent.__gbdHost : null;
    } catch (e) {
      return null;
    }
  })();
  function isFull() {
    return HOST ? HOST.isFull() : !!document.fullscreenElement;
  }

  var Q = location.search,
    KIOSK = /[?&](kiosk|zone)=1/.test(Q),
    TEST = /[?&]test=1/.test(Q);
  var backEl = document.getElementById("back"),
    cv = document.getElementById("canvas"),
    uiEl = document.getElementById("ui"),
    root = document.documentElement;
  var S = { ci: 0, c1: 0, c2: 0 },
    run = 0;

  var played = {},
    reached = {};
  function isTrue(e) {
    return /true/i.test((e && e.id) || "");
  }
  function endKey(c, e) {
    return (c.key || "") + "/" + e.id;
  } /* true endings all share the same id, so prefix the character key to tell them apart */
  function endLabel(c, e) {
    /* the true ending is labelled "True Ending", the others "Ending 1-4" in order */
    if (isTrue(e)) return "True Ending";
    var n = 0;
    for (var i = 0; i < c.endings.length; i++) {
      if (!isTrue(c.endings[i])) n++;
      if (c.endings[i] === e) break;
    }
    return "Ending " + n;
  }
  try {
    localStorage.removeItem("gbd_end");
    localStorage.removeItem("gbd_played");
  } catch (e) {} /* clean up records left by older versions */
  function save() {
    /* nothing is saved, so records never carry over between visitors */
  }

  /* ---------- Screen fitting ---------- */
  function fit() {
    var fl = root.classList.contains("fakeland"),
      W = fl ? innerHeight : root.clientWidth || innerWidth,
      H = fl ? innerWidth : root.clientHeight || innerHeight,
      s = Math.min(W / 1600, H / 900);
    var t =
      "translate(" +
      Math.round((W - 1600 * s) / 2) +
      "px," +
      Math.round((H - 900 * s) / 2) +
      "px) scale(" +
      s +
      ")";
    var rs = root.style; /* where the 1600x900 stage sits: the letterbox dim layer (#dimfill) leaves exactly this rectangle open */
    rs.setProperty("--cvx", Math.round((W - 1600 * s) / 2) + "px");
    rs.setProperty("--cvy", Math.round((H - 900 * s) / 2) + "px");
    rs.setProperty("--cvw", Math.round(1600 * s) + "px");
    rs.setProperty("--cvh", Math.round(900 * s) + "px");
    cv.style.transform = t;
    if (uiEl) uiEl.style.transform = t;
    if (hudEl) hudEl.style.transform = t;
  }
  addEventListener("resize", fit);
  addEventListener("load", fit);
  if (window.visualViewport) visualViewport.addEventListener("resize", fit);
  fit();

  /* ---------- Helpers ---------- */
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  }
  var ghost = el("div", "");
  ghost.id = "ghost";
  backEl.parentNode.insertBefore(
    ghost,
    backEl,
  ); /* layer that keeps the previous background behind during a scene change (prevents flashes) */
  /* the gradient and dim are not rebuilt per cut: one layer is created once and only its opacity is animated (prevents flicker) */
  var fxEl = el("div", "");
  fxEl.id = "fx";
  fxEl.innerHTML =
    '<div class="layer shade dn"></div><div class="layer shade up"></div><div class="layer scrim dim"></div>';
  backEl.parentNode.insertBefore(fxEl, backEl.nextSibling);
  var dimFill = el("div", ""); /* letterbox dim: every in-stage dim (item viewer, log, skip hint) is repeated outside the stage so it fills the whole screen at any aspect ratio (see #dimfill in game.css) */
  dimFill.id = "dimfill";
  document.body.appendChild(dimFill);
  function fxSet(shade, scrim, tall) {
    fxEl.setAttribute("data-shade", shade || "");
    fxEl.setAttribute("data-scrim", scrim ? "1" : "");
    fxEl.setAttribute("data-tall", tall ? "1" : "");
  }
  /* the top-left character photo is not redrawn per cut either; if the character is the same it stays as is */
  var hudEl = el("div", "");
  hudEl.id = "hudl";
  cv.parentNode.insertBefore(hudEl, cv.nextSibling);
  fit();
  var hudWant = null,
    hudKey = null,
    hudQ = false;
  function setHud(c) {
    hudWant = c;
    if (hudQ) return;
    hudQ = true;
    Promise.resolve().then(function () {
      hudQ = false;
      applyHud();
    });
  }
  function applyHud() {
    var c = hudWant;
    if (!c || !c.portrait) {
      hudEl.classList.remove("on");
      return;
    }
    if (hudKey !== c.portrait) {
      hudKey = c.portrait;
      hudEl.innerHTML = "";
      var a = avatarEl(c.portrait);
      if (a) {
        a.classList.add("hudclick");
        a.setAttribute("role", "button");
        a.setAttribute("aria-label", "프로필 보기");
        a.addEventListener("click", function (e) {
          e.stopPropagation();
          openProfile(hudWant);
        });
        hudEl.appendChild(a);
      }
    }
    hudEl.classList.add("on");
  }
  /* Background transition rules: #ghost holds only "the last picture currently visible".
   It is emptied once the new picture is fully shown, and fades out if the next cut has no picture. Stale timers are
   invalidated through BG.tok so an old picture never reappears and a new one never vanishes suddenly. */
  var BG = { tok: 0, fading: false };
  function ghostClear() {
    BG.tok++;
    BG.fading = false;
    ghost.innerHTML = "";
    ghost.style.transition = "none";
    ghost.style.opacity = "1";
  }
  function scene(name) {
    smsHide();
    chatHide(true);
    phoneStop();
    sfxStop();
    clearInterval(PHI);
    if (PHL) {
      root.removeAttribute("data-itemlock");
      PHL = false;
    }
    document.querySelectorAll(".pmod").forEach(function (x) {
      x.remove();
    });
    document.querySelectorAll(".pcol").forEach(function (x) {
      x.classList.add("out");
      setTimeout(function () {
        x.remove();
      }, 800);
    });
    var wasPage = backEl.classList.contains("pmode");
    if (wasPage)
      ghostClear(); /* when moving on within a cut page, do not lay the previous picture over everything */
    var prev = wasPage ? null : backEl.querySelector(".bgimg");
    if (prev) {
      /* hand the currently visible picture over to the ghost layer (keeping its current opacity if mid-fade) */
      var o = parseFloat(getComputedStyle(prev).opacity);
      if (isNaN(o)) o = 1;
      if (o >= 1 || BG.fading) ghostClear();
      else BG.tok++;
      var g = prev; /* MOVE the already decoded element into the ghost (a clone has to be decoded again, which blinked on big PNGs) */
      g.removeAttribute("style");
      g.className = "bgimg";
      g.style.opacity = o;
      ghost.style.transition = "none";
      ghost.style.opacity = "1";
      ghost.appendChild(g);
      if (o < 1) {
        void g.offsetWidth;
        g.style.transition = "opacity .25s ease";
        g.style.opacity = "1";
      }
    } else if (backEl.classList.contains("ph"))
      ghostClear(); /* keep the old picture that a placeholder cut was covering from coming back to life */
    else if (!BG.fading) BG.tok++;
    root.setAttribute("data-scene", name);
    root.removeAttribute("data-final"); /* only finalScreen() turns this on, after its own scene() call */
    cv.innerHTML = "";
    backEl.innerHTML = "";
    backEl.className = "";
    fxSet("", false);
    setHud(null);
  }
  var CAV = { el: null, src: "" }; /* speaker profile (fixed position) */
  var PRE =
    {}; /* images that are preloaded and decoded (so large PNGs do not make transitions stutter or appear late) */
  /* media/*.png has a same-name .webp (max 2880px); load it first and fall back to the PNG (the same URL is used for preload and display) */
  function wp(s) {
    return typeof s === "string" && /^media\/[^?]*\.png$/.test(s) ? s.replace(/\.png$/, ".webp") : s;
  }
  function pre(src) {
    if (!src) return Promise.resolve(false);
    if (PRE[src]) return PRE[src].p;
    var im = new Image(),
      o = { im: im },
      wsrc = wp(src),
      tried = wsrc === src;
    o.p = new Promise(function (ok) {
      im.onload = function () {
        (im.decode ? im.decode() : Promise.resolve())
          .catch(function () {})
          .then(function () {
            ok(true);
          });
      };
      im.onerror = function () {
        if (!tried) {
          tried = true;
          im.src = src;
          return;
        }
        ok(false);
      };
    });
    im.src = wsrc;
    PRE[src] = o;
    return o.p;
  }
  var WARM = -1;
  function warm(c) {
    /* preload this character's cut images one by one from the start */
    if (!c) return;
    var list = [],
      add = function (a) {
        (a || []).forEach(function (x) {
          if (x && x.src) list.push(x.src);
        });
      };
    add(c.intro);
    (c.after1 || []).forEach(add);
    add(c.mid);
    add(c.endings);
    [].concat(c.intro || [], c.mid || [], c.endings || []).forEach(function (x) {
      if (x && x.cross && x.cross.src) list.push(x.cross.src);
    });
    list.reduce(function (p, u) {
      return p.then(function () {
        return pre(u);
      });
    }, Promise.resolve());
  }
  /* ---------- Loading screen: if a cut is marked "loading screen before this cut", it preloads the images up to the next loading point ---------- */
  function segUrls(arr, k) {
    var u = [];
    for (var j = k; j < arr.length; j++) {
      var x = arr[j];
      if (j > k && x.loadBefore) break;
      (x.src ? [x.src] : imgCands(x.id, "")).forEach(function (s) {
        u.push(s);
      });
      if (x.cross && x.cross.src) u.push(x.cross.src);
      if (x.profile && x.profile.img) u.push(x.profile.img);
    }
    return u.filter(function (s, i) {
      return s && u.indexOf(s) === i;
    });
  }
  function loadScreen(urls, my) {
    return new Promise(function (res) {
      var L = SC.loading || {},
        org = SC.org || {},
        tips = (L.tips || []).filter(function (t) {
          return t && String(t).trim();
        });
      if (!tips.length && org.text) tips = [org.text];
      var min = L.min >= 0 && L.min !== "" && L.min != null ? +L.min : 1500;
      scene("load");
      if (L.img) {
        var li = new Image();
        li.className = "bgimg";
        li.onload = function () {
          if (root.getAttribute("data-scene") === "load" && backEl.isConnected) showBg(li);
        };
        li.src = L.img;
      }
      fxSet("", false); /* no dim */
      var box = el(
        "div",
        "loading",
        '<div class="lfill"></div><div class="ltip"><div class="lh"></div><p class="lt"></p></div><div class="lbar"><i></i></div><div class="lpct">0%</div>',
      );
      cv.appendChild(box);
      var bar = box.querySelector(".lbar i"),
        fill = box.querySelector(".lfill"),
        pct = box.querySelector(".lpct"),
        lh = box.querySelector(".lh"),
        lt = box.querySelector(".lt"),
        ti = 0,
        timer = 0,
        done = 0,
        total = urls.length;
      if (L.title && String(L.title).trim()) {
        lh.textContent = L.title;
        lh.className = "lh big";
      } else
        lh.textContent =
          org.title || ""; /* a title, if given, is shown large; if empty, the group name is shown small */
      function tip() {
        if (!tips.length) return;
        lt.style.opacity = "0";
        setTimeout(
          function () {
            if (!box.isConnected) return;
            lt.textContent = tips[ti++ % tips.length];
            lt.style.opacity = "1";
          },
          ti ? 350 : 0,
        );
      }
      tip();
      if (tips.length > 1)
        timer = setInterval(function () {
          if (!box.isConnected) clearInterval(timer);
          else tip();
        }, 5000);
      /* Progress bar: fills smoothly following the slower of (share of images downloaded) and (share of the minimum display time elapsed); hits 100% the moment both are done */
      var t0 = Date.now(),
        cur = 0,
        raf = 0,
        fin = false;
      function goal() {
        var t = min > 0 ? Math.min(1, (Date.now() - t0) / min) : 1,
          d = total ? done / total : 1;
        return Math.min(t, d);
      }
      function prog() {
        if (!box.isConnected) return;
        cur += (goal() - cur) * 0.2;
        if (fin) cur = 1;
        bar.style.width = (cur * 100).toFixed(2) + "%";
        pct.textContent = Math.round(cur * 100) + "%";
        if (!fin) raf = requestAnimationFrame(prog);
      }
      prog();
      var jobs = urls.map(function (u) {
        return Promise.race([
          pre(u),
          new Promise(function (r) {
            setTimeout(r, 20000);
          }),
        ]).then(function () {
          done++;
        });
      });
      var minP = new Promise(function (r) {
        setTimeout(r, min);
      });
      Promise.all([Promise.all(jobs), minP]).then(function () {
        clearInterval(timer);
        fin = true;
        cancelAnimationFrame(raf);
        bar.style.width = "100%";
        pct.textContent = "100%";
        setTimeout(function () {
          /* does not advance automatically when finished; the player clicks to continue */
          if (!box.isConnected) return;
          pct.textContent = "";
          box.appendChild(el("div", "lgo", "클릭해서 계속<i></i>"));
          var tap = el("div", "ltap");
          box.appendChild(tap);
          tap.addEventListener("click", function () {
            tap.remove();
            res();
          });
        }, 250);
      });
    });
  }
  var BACKFN = null,
    CANBACK = false,
    LI = 0,
    prevBtn = null,
    SKIP = false,
    skipBtn = null,
    SEEN = false;
  try {
    SEEN = /[?&]skip=1/.test(location.search); /* Skip exists only after "Play again" (or ?skip=1 for testing) - never after Back to start */
    sessionStorage.removeItem("gbd_seen");
  } catch (e) {} /* true only after pressing "Play again / Back to start" within the same visit */ /* the Skip button is shown only to people who have finished the game once (or with ?skip=1) */
  var skipT = 0;
  function placeSkip() {
    /* Place Skip directly left of the log button, with the same text gap (about 40 px) as between "Log" and "Click to continue" (computed because the log label length differs per language) */
    var lg = document.getElementById("logbtn");
    if (!skipBtn || !lg || !lg.offsetParent) return;
    skipBtn.style.right = uiEl.offsetWidth - (lg.offsetLeft - 4) + "px";
  }
  var SKIPJUMP = false; /* true after the Skip button jumped to a choice: that choice can be picked right away */
  var SKIPHINT = false; /* show a one-time hint the first time Skip becomes available after "Play again" */
  function skipHint() {
    if (SKIPHINT || !skipBtn || !uiEl) return;
    SKIPHINT = true;
    var en = LANG === "en";
    setTimeout(function () {
      if (!skipBtn.classList.contains("on")) {
        SKIPHINT = false;
        return;
      }
      var d = el("div", "skh", "");
      uiEl.appendChild(d);
      /* the tooltip bubble is drawn by CSS (#skipbtn.hl::before reads data-tip), so no pixel measuring is needed */
      /* the bubble is a real element with inline styles (no CSS pseudo-elements / classes), so a stale or partly loaded stylesheet cannot break it */
      var tip = document.createElement("div");
      tip.className = "skh-tip";
      tip.textContent = en ? "Skip is now available" : "건너뛰기가 생겼어요";
      tip.style.cssText =
        "position:absolute;left:" + (skipBtn.offsetLeft + skipBtn.offsetWidth / 2) + "px;top:" + (skipBtn.offsetTop - 16) + "px;transform:translate(-50%,-100%);width:max-content;white-space:nowrap;text-align:center;box-sizing:border-box;padding:14px 22px;border-radius:var(--r-m);background:var(--ivory);color:var(--burgundy-dark);font-size:24px;font-weight:600;line-height:1.2;letter-spacing:-.01em;box-shadow:0 10px 30px rgba(0,0,0,.35);pointer-events:none;z-index:2;";
      var caret = document.createElement("i");
      caret.style.cssText =
        "position:absolute;left:50%;bottom:-8px;width:16px;height:16px;border-radius:var(--r-xs);background:var(--ivory);transform:translateX(-50%) rotate(45deg);";
      tip.appendChild(caret);
      d.appendChild(tip); /* the bubble lives inside the dim layer itself (above its background), so the dim can never darken it */
      skipBtn.style.zIndex = "45";
      skipBtn.style.opacity = "1";
      skipBtn.style.pointerEvents = "none"; /* during the hint the Skip button cannot be pressed; a press anywhere (the dim) just closes the hint */
      window.__gbdPause(true);
      root.setAttribute("data-paused", "1");
      void d.offsetWidth;
      d.classList.add("on");
      function close(e) {
        if (e) {
          e.stopPropagation();
          e.preventDefault();
        }
        d.removeEventListener("pointerdown", close);
        d.classList.remove("on");
        tip.remove();
        skipBtn.style.zIndex = "";
        skipBtn.style.opacity = "";
        skipBtn.style.pointerEvents = "";
        root.removeAttribute("data-paused");
        window.__gbdPause(false);
        setTimeout(function () {
          d.remove();
        }, 400);
      }
      d.addEventListener("pointerdown", close);
    }, 420);
  }
  function skipOn(on) {
    if (on) SKIPJUMP = false;
    if (skipBtn) skipBtn.classList.toggle("on", !!on && SEEN);
    if (!on) SKIP = false;
    clearInterval(skipT);
    if (on && SEEN) {
      placeSkip();
      skipT = setInterval(placeSkip, 100);
      skipHint();
    }
  }
  var prevT = 0;
  function setPrev(on, back, now) {
    /* so the button does not blink off and on between cuts: turning it off is delayed and cancelled if it turns on again soon */
    if (!prevBtn) return;
    clearTimeout(prevT);
    if (on) {
      prevBtn.classList.add("on");
      prevBtn.classList.toggle("nob", !back);
      return;
    }
    if (now) {
      prevBtn.classList.remove("on");
      return;
    }
    prevT = setTimeout(function () {
      prevBtn.classList.remove("on");
    }, 1600);
  }
  function logSkipped(lines) {
    /* lines the player skipped over are still written into the conversation log, as if they had been read */
    if (!PLAYING || !lines) return;
    for (var q = 0; q < lines.length; q++) {
      var l2 = lines[q],
        tx2 = String((l2 && l2.text) || "");
      if (!tx2) continue;
      var mn = l2.kind === "nar" && !!l2.who;
      histAdd({ who: l2.kind === "hook" || mn ? "" : l2.who || "", text: tx2, mono: mn, ai: l2.kind === "ai" });
    }
  }
  async function runArr(arr, step, my) {
    var ep = EPOCH;
    /* Shows the dialogue cuts in order. The Previous button goes back to the previous line / previous cut */
    var shown = [],
      loaded = {};
    for (var k = 0; k < arr.length; k++) {
      if (my !== run) return;
      if (SKIP) {
        var lastBg = null;
        for (var k2 = k; k2 < arr.length; k2++)
          if (match(arr[k2].when)) {
            logSkipped(resolveLines(arr[k2].lines));
            if (arr[k2].id) lastBg = arr[k2];
          }
        if (lastBg) {
          /* the skipped cuts' last image goes up as the background, so the choice screen shows the picture that belongs to it */
          scene(lastBg.scene || "cine");
          var nb = bg(lastBg.id, lastBg.desc, lastBg.src);
          if (nb && nb.ready) await G(nb.ready, ep); /* wait until it is really up, or the next scene change would drop it before it loads */
          if (my !== run) return;
        }
        break;
      }
      if (arr[k].loadBefore && !loaded[k]) {
        loaded[k] = 1;
        await G(loadScreen(segUrls(arr, k), my), ep);
        if (my !== run) return;
      }
      CANBACK = shown.length > 0;
      var r = await G(cut(Object.assign({ step: step }, arr[k]), my), ep);
      if (r === "skip") continue;
      if (r === "back") {
        if (shown.length) k = shown.pop() - 1;
        else k--;
        continue;
      }
      shown.push(k);
    }
  }
  function showBg(im) {
    /* make the new background fade in gradually over the previous one */
    im.style.opacity = "0";
    backEl.insertBefore(im, backEl.firstChild);
    void im.offsetWidth;
    im.style.transition = "opacity .7s ease";
    im.style.opacity = "1"; /* the image-transition fade is always on */
    var t = BG.tok;
    setTimeout(function () {
      if (BG.tok === t && im.parentNode) {
        im.dataset.done = "1";
        ghostClear();
      }
    }, 760);
  }
  function fadeOutGhost() {
    /* if the next cut has no image, the previous image fades away slowly */
    if (!ghost.firstChild) return;
    var t = ++BG.tok;
    BG.fading = true;
    void ghost.offsetWidth;
    ghost.style.transition = "opacity .7s ease";
    ghost.style.opacity = "0";
    setTimeout(function () {
      if (BG.tok === t) ghostClear();
    }, 780);
  }
  function coverGhost() {
    /* keep the previous picture behind while the image-less screen slowly covers from above */
    if (!ghost.firstChild) return false;
    var t = BG.tok;
    setTimeout(function () {
      if (BG.tok === t) ghostClear();
    }, 780);
    return true;
  }
  var PH = !/[?&]ph=0/.test(
    Q,
  ); /* cuts without an image show the cut number and storyboard description (hidden with ?ph=0) */

  /* ---------- Sound & settings ---------- */
  var VOL = {
    b: 0.7,
    s: 0.7,
    mb: false,
    ms: false,
  }; /* b: background music, s: sound effects (volume and mute for each) */
  function _cl(x) {
    return Math.max(0, Math.min(1, x));
  }
  try {
    try {
      localStorage.removeItem("gbd_vol"); /* older versions kept the volume in localStorage: it must not survive a power restart */
    } catch (e) {}
    var sv = JSON.parse(sessionStorage.getItem("gbd_vol") || "null"); /* sessionStorage: kept while the same tab reloads, gone after the browser / PC restarts */
    if (sv) {
      if (typeof sv.v === "number") {
        VOL.b = VOL.s = _cl(sv.v);
        VOL.mb = VOL.ms = !!sv.mute;
      }
      if (typeof sv.b === "number") VOL.b = _cl(sv.b);
      if (typeof sv.s === "number") VOL.s = _cl(sv.s);
      if (sv.mb != null) VOL.mb = !!sv.mb;
      if (sv.ms != null) VOL.ms = !!sv.ms;
    }
  } catch (e) {}
  function saveVol() {
    try {
      sessionStorage.setItem("gbd_vol", JSON.stringify(VOL));
    } catch (e) {}
  }
  var AU = { bgm: null, ctx: null };
  function gain() {
    return VOL.mb ? 0 : VOL.b;
  } /* background music */
  function sfxVol() {
    return VOL.ms ? 0 : Math.min(1, VOL.s * SFX_K);
  } /* sound effects */
  var BGM_GAIN = { sy_theme: 1.68, em_theme: 0.81, ru_theme: 0.57, true_ending: 0.48, title_bgm: 1.02 };
  var BGM_K = 0.4,
    SFX_K = 1.25; /* BGM plays at 30% of the settings volume; SFX at 1.25x (max 1) */
  function applyVol() {
    if (AU.bgm) AU.bgm.volume = Math.min(1, gain() * BGM_K * (AU.bgm.__k || 1));
  }
  var CLICK_SRC = "media/audio/click.mp3";
  document.addEventListener(
    "click",
    function (e) {
      /* UI sound only for real "button" presses: excluded are dialogue advance, loading, character-card selection and previous/next. Allow-list approach so a tap on empty space that happens to hit another element makes no sound */ var t =
        e.target;
      if (!t || !t.closest) return;
      var b = t.closest('button, [role="button"]');
      if (!b || b.closest("#prevbtn, .tap, .ltap, .lgo, document-envelope, guilty-desk") || b.classList.contains("cs-card")) return; /* the 3D canvases carry role=button but make paper sounds, not the UI click */
      if (root && root.getAttribute("data-scene") === "load") return;
      if (b.closest(".opts.picked, .opts.lock")) return; /* choice screen: no click sound once an option is picked (or while still locked), so mashing cannot stack sounds */
      var src = (SC && SC.audio && SC.audio.click) || CLICK_SRC;
      if (sfxVol() === 0) return;
      try {
        var a = new Audio(src);
        a.volume = Math.min(1, sfxVol());
        a.play().catch(function () {});
      } catch (e2) {}
    },
    true,
  );
  var BGM_WANT = "",
    BGM_T = 0;
  var BGM_ARM = false;
  function bgmRetry() {
    /* when the browser has blocked audio (e.g. right after a reload): start again on the first click / key press */
    if (BGM_ARM) return;
    BGM_ARM = true;
    function go() {
      BGM_ARM = false;
      document.removeEventListener("pointerdown", go, true);
      document.removeEventListener("keydown", go, true);
      if (BGM_WANT && !(AU.bgm && !AU.bgm.paused)) {
        var w = BGM_WANT;
        AU.bgm = null;
        BGM_WANT = "";
        setBgm(w);
      }
    }
    document.addEventListener("pointerdown", go, true);
    document.addEventListener("keydown", go, true);
  }
  function setBgm(src) {
    /* Swap BGM for the opening / per character: the old track fades down while the new one fades up. If the path is empty nothing changes */
    src = src || "";
    BGM_WANT = src;
    if (!src) return;
    if (AU.bgm && AU.bgm.__src === src) return;
    var old = AU.bgm,
      a = new Audio(src);
    a.loop = true;
    a.volume = 0;
    a.__src = src;
    a.__k = BGM_GAIN[(src.match(/([a-z_]+)\.mp3/) || [])[1]] || 1; /* loudness match to opening_bgm (-19.7 LUFS): sy_theme -24.2, em_theme -17.9, ru_theme -14.8, true_ending -13.4, title_bgm -19.5 */
    a.onerror = function () {
      if (AU.bgm === a) AU.bgm = old;
    };
    AU.bgm = a;
    var pl = a.play();
    if (pl && pl.catch)
      pl.catch(function (er) {
        AU.bgm = old;
        if (!er || er.name === "NotAllowedError") bgmRetry();
      });
    clearInterval(BGM_T);
    var k = 0;
    BGM_T = setInterval(function () {
      k++;
      var f = Math.min(1, k / 24);
      a.volume = Math.min(1, gain() * BGM_K * (a.__k || 1) * f);
      if (old) old.volume = Math.min(1, gain() * BGM_K * (old.__k || 1) * (1 - f));
      if (f >= 1) {
        clearInterval(BGM_T);
        if (old) {
          old.pause();
        }
      }
    }, 50);
  }
  function startBgm() {
    setBgm(SC && SC.audio && (SC.audio.opening || SC.audio.bgm));
  }

  /* Typewriter sound: generated in code (no file). The type can be chosen in settings (default 'tok') and follows the volume setting */
  var TK = { buf: null, last: 0, style: "tok", voice: null, perSpeaker: true };
  try {
    if (localStorage.getItem("gbd_tkv") === "0") TK.perSpeaker = false;
  } catch (e) {}
  /* Per-speaker typing sound (test): narration and monologue use the sound chosen in settings; named speakers each get their own sound type and pitch */
  var VOICES = {
    서연: { st: "blip", p: 1.2 },
    유족: { st: "blip", p: 1.2 },
    루소: { st: "tok", p: 0.78 },
    "피자 가게 사장": { st: "tok", p: 0.78 },
    엠마: { st: "pen", p: 0.85 },
    "로보틱스 CEO": { st: "pen", p: 0.85 },
    "길티 바이 디폴트": { st: "key", p: 1 },
    변호사: { st: "tok", p: 1.12 },
    아버지: { st: "tok", p: 0.62 },
    "수석 엔지니어": { st: "blip", p: 0.85 },
    "???": { st: "tok", p: 1.12 },
  }; /* ??? is the same person as the lawyer, so the same sound. Characters who recur throughout a story always share one sound even under different names (bereaved family / Seoyeon, pizza shop owner / Russo, robotics CEO / Emma) */
  function voiceFor(who, kind) {
    if (!TK.perSpeaker) return null;
    if (kind === "ai") return { st: "key", p: 1.35 };
    if (!who || kind === "nar" || kind === "hook") return null;
    if (VOICES[who]) return VOICES[who];
    var h = 0;
    for (var i = 0; i < who.length; i++)
      h =
        (h * 31 + who.charCodeAt(i)) >>>
        0; /* a speaker seen for the first time also gets a consistent sound per name */
    return { st: ["tok", "blip", "pen", "key"][h % 4], p: 0.75 + (h % 7) * 0.1 };
  }
  try {
    var tks = localStorage.getItem("gbd_tk");
    if (tks) TK.style = tks;
  } catch (e) {}

  var TKOP = false;
  function tick(force) {
    var g0 = sfxVol(),
      st = TK.style,
      pv = 1;
    if (!g0 || st === "off") return;
    if (root.getAttribute("data-op") === "1" && !TKOP) return; /* no typewriter ticks during the opening (the narration is recorded), except lines marked tick:true (the news flash) */
    if (TK.voice) {
      st = TK.voice.st;
      pv = TK.voice.p;
    }
    var now = performance.now();
    if (!force && now - TK.last < 38) return;
    TK.last = now;
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      AU.ctx = AU.ctx || new C();
      var c = AU.ctx,
        t0 = c.currentTime;
      if (c.state === "suspended") c.resume();
      function noise(len) {
        var b = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate),
          d = b.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2);
        var n = c.createBufferSource();
        n.buffer = b;
        return n;
      }
      function env(v, a, dec) {
        var g = c.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(v * g0, t0 + a);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + dec);
        g.connect(c.destination);
        return g;
      }
      if (st === "tok") {
        var o = c.createOscillator();
        o.type = "sine";
        var f0 = (210 + Math.random() * 40) * pv;
        o.frequency.setValueAtTime(f0, t0);
        o.frequency.exponentialRampToValueAtTime(f0 * 0.55, t0 + 0.05);
        o.connect(env(0.32, 0.004, 0.06));
        o.start(t0);
        o.stop(t0 + 0.08);
      } else if (st === "key") {
        var n = noise(0.02),
          hp = c.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = (2200 + Math.random() * 800) * pv;
        n.connect(hp);
        hp.connect(env(0.16, 0.002, 0.02));
        n.start(t0);
        var o2 = c.createOscillator();
        o2.type = "sine";
        o2.frequency.value = (120 + Math.random() * 20) * pv;
        o2.connect(env(0.22, 0.003, 0.05));
        o2.start(t0);
        o2.stop(t0 + 0.07);
      } else if (st === "pen") {
        var n2 = noise(0.05),
          bp = c.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = (4200 + Math.random() * 2200) * pv;
        bp.Q.value = 0.9;
        n2.connect(bp);
        bp.connect(env(0.2, 0.006, 0.045));
        n2.start(t0);
      } else {
        var o3 = c.createOscillator();
        o3.type = "triangle";
        o3.frequency.value = [660, 740, 830, 880][Math.floor(Math.random() * 4)] * pv;
        o3.connect(env(0.1, 0.004, 0.05));
        o3.start(t0);
        o3.stop(t0 + 0.07);
      }
    } catch (e) {}
  }
  /* Thud: low rumble plus a short impact generated in code (no file). Adding fx:'thud' to a line plays it when that line starts and shakes the screen once */
  /* Phone ring: a two-tone ring chopped quickly into a tremolo (about 20 Hz), rung twice as "brrring - brrring" */
  var RING = null; /* the ring that is sounding now: {out, nodes} so it can be cut off */
  function phoneStop() {
    var r = RING;
    RING = null;
    if (!r || !AU.ctx) return;
    try {
      var n = AU.ctx.currentTime;
      r.out.gain.cancelScheduledValues(n);
      r.out.gain.setValueAtTime(r.out.gain.value, n);
      r.out.gain.linearRampToValueAtTime(0.0001, n + 0.06);
      r.nodes.forEach(function (o) {
        try {
          o.stop(n + 0.08);
        } catch (e) {}
      });
    } catch (e) {}
  }
  function phone() {
    phoneStop();
    var g0 = sfxVol();
    if (!g0) return;
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      AU.ctx = AU.ctx || new C();
      var c = AU.ctx,
        t = c.currentTime;
      if (c.state === "suspended") c.resume();
      var lp = c.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 3200;
      var out = c.createGain();
      out.gain.value = 0;
      lp.connect(out);
      out.connect(c.destination);
      var tr = c.createGain();
      tr.gain.value = 0.5;
      tr.connect(lp); /* tremolo: a signal oscillating between 0 and 1 */
      var lfo = c.createOscillator();
      lfo.type = "square";
      lfo.frequency.value = 20;
      var ld = c.createGain();
      ld.gain.value = 0.5;
      lfo.connect(ld);
      ld.connect(tr.gain);
      lfo.start(t);
      var rn = [lfo];
      RING = { out: out, nodes: rn };
      [1400, 1760].forEach(function (f) {
        var o = c.createOscillator();
        rn.push(o);
        o.type = "sine";
        o.frequency.value = f;
        o.connect(tr);
        o.start(t);
        o.stop(t + 3.2);
      });
      for (var k = 0; k < 2; k++) {
        var a = t + 0.02 + k * 1.5;
        out.gain.setValueAtTime(0.0001, a);
        out.gain.linearRampToValueAtTime(0.2 * g0, a + 0.03);
        out.gain.setValueAtTime(0.2 * g0, a + 0.85);
        out.gain.linearRampToValueAtTime(0.0001, a + 0.9);
      }
      lfo.stop(t + 3.2);
    } catch (e) {}
  }
  /* Phone cut (modal version): the screen dims and a ringing phone appears in the centre. Tapping the phone closes the modal and the left phone / right kitchen come in as a collage */
  var PHI = 0,
    PHL = false;
  function phoneModal() {
    document.querySelectorAll(".pmod").forEach(function (x) {
      x.remove();
    });
    var en = LANG === "en";
    var m = el(
      "div",
      "pmod",
      '<button class="pm-btn" type="button" aria-label="' +
        (en ? "Answer the phone" : "전화 받기") +
        '"></button><i class="pm-w"></i><i class="pm-w w2"></i><i class="pm-w w3"></i><span class="pm-t">' +
        (en ? "Tap the phone to answer" : "전화기를 눌러 받아 보세요") +
        "</span>",
    );
    cv.appendChild(m);
    void m.offsetWidth;
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        m.classList.add("in");
      });
    });
  }
  function phoneHold(hit) {
    return new Promise(function (res) {
      hit.classList.remove("on");
      var m = cv.querySelector(".pmod");
      if (!m) {
        phoneModal();
        m = cv.querySelector(".pmod");
      }
      root.setAttribute("data-itemlock", "1");
      PHL = true;
      clearInterval(PHI);
      PHI = setInterval(phone, 3600);
      function done(v) {
        if (m.__d) return;
        m.__d = 1;
        clearInterval(PHI);
        if (PHL) {
          root.removeAttribute("data-itemlock");
          PHL = false;
        }
        m.classList.remove("in");
        m.classList.add("go");
        setTimeout(function () {
          m.remove();
        }, 600);
        onNext = null;
        BACKFN = null;
        res(v);
      }
      m.querySelector(".pm-btn").addEventListener("click", function (e) {
        e.stopPropagation();
        done("");
      });
      onNext = null;
      BACKFN = function () {
        done("back");
      };
      setPrev(true, CANBACK || LI > 0);
    });
  }
  /* Text-message alert: a banner drops in from the top with a "ding" sound. Adding fx:'sms' to a line shows that line as a banner instead of a subtitle */
  var SMS = null;
  function vib() {
    /* phone vibrating on a desk: three low buzzes */
    var g0 = sfxVol();
    if (!g0) return;
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      AU.ctx = AU.ctx || new C();
      var c = AU.ctx,
        t = c.currentTime + 0.02;
      if (c.state === "suspended") c.resume();
      var lp = c.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 520;
      lp.connect(c.destination);
      for (var k = 0; k < 3; k++) {
        var a = t + k * 0.62,
          e = c.createGain(),
          am = c.createGain(),
          lfo = c.createOscillator();
        e.gain.setValueAtTime(0.0001, a);
        e.gain.linearRampToValueAtTime(0.18 * g0, a + 0.03);
        e.gain.setValueAtTime(0.18 * g0, a + 0.4);
        e.gain.linearRampToValueAtTime(0.0001, a + 0.46);
        am.gain.value = 0.55;
        lfo.type = "square";
        lfo.frequency.value = 38;
        var ld = c.createGain();
        ld.gain.value = 0.45;
        lfo.connect(ld);
        ld.connect(am.gain);
        [118, 124].forEach(function (f) {
          var o = c.createOscillator();
          o.type = "sawtooth";
          o.frequency.value = f;
          o.connect(am);
          o.start(a);
          o.stop(a + 0.5);
        });
        am.connect(e);
        e.connect(lp);
        lfo.start(a);
        lfo.stop(a + 0.5);
      }
    } catch (er) {}
  }
  /* ---- Story sound effects (a line's "sfx": "<name>", optional "sfxDelay": ms). Synthesized with Web Audio; if media/sfx/<name>.mp3 exists it is used instead. Every effect is cut off when the next log (line / cut) starts. ---- */
  var SFXN = null,
    SFXREAL = {
      old_man_fall: 1, doorbell: 1, phone_vibrate: 1, seoyeon_crying: 1, russo_sobbing: 1, agent_footsteps: 1, paper_tear: 1,
      delivery_alarm: 1, phone_ring: 1, tv_static: 1, press_scene: 1, shop_bell: 1, camera_shutter: 1, russo_sigh: 1,
      meeting_room: 1, emma_footsteps: 1, emma_sigh: 1, knock: 1, desk_slam: 1, crowd_whisper: 1
    } /* real recordings: media/audio/sfx_<name>.mp3 (the synthesized recipes below are only the fallback for names not listed here) */,
    SFXDB = {
      agent_footsteps: 5.8, camera_shutter: -3.2, crowd_whisper: 12.3, delivery_alarm: -11.8, desk_slam: -6.3, doorbell: -10.8,
      emma_footsteps: 1.6, emma_sigh: 3.1, knock: 1.4, meeting_room: 8.6, old_man_fall: -7, paper_tear: -5, phone_ring: -20.3,
      phone_vibrate: -30, press_scene: 6.2, russo_sigh: 6.3, russo_sobbing: -4, seoyeon_crying: -4.8, shop_bell: -7.5, tv_static: 4.3
    } /* dB trim per recording so every effect sits just above the music (measured loudness: LUFS of each file vs the BGM at the default 70% / 70%) */,
    SFXRAMP = { phone_ring: 0.06, phone_vibrate: 0.06, delivery_alarm: 0.06, doorbell: 0.05, desk_slam: 0.04, shop_bell: 0.05 },
    SFXBLOCK = null,
    SFXFILES = {},
    SFXNB = null;
  /* audio unlock: after a reload (language switch) the page has had no click yet, so the browser keeps Web Audio suspended and blocks Audio.play() */
  ["pointerdown", "keydown", "touchstart"].forEach(function (ev) {
    document.addEventListener(
      ev,
      function () {
        try {
          if (AU.ctx && AU.ctx.state === "suspended") AU.ctx.resume();
          var b = SFXBLOCK;
          SFXBLOCK = null;
          if (b && (SFXN === b.N || b.N.kept)) b.a.play().catch(function () {});
        } catch (e) {}
      },
      true,
    );
  });
  var SFXKEPT = [];
  function sfxStopAll() {
    /* hard stop: also ends effects flagged sfxKeep (used when the whole story is reset) */
    sfxStop();
    SFXKEPT.splice(0).forEach(function (n) {
      n.timers.forEach(clearTimeout);
      try {
        if (n.aud) n.aud.pause();
      } catch (e) {}
    });
  }
  function sfxStop() {
    var n = SFXN;
    SFXN = null;
    if (!n) return;
    if (n.keep) {
      /* sfxKeep: this effect is allowed to play to its end even when the player skips ahead; it is just detached from the "current effect" slot */
      n.kept = true;
      SFXKEPT.push(n);
      phoneStop();
      return;
    }
    n.timers.forEach(clearTimeout);
    try {
      if (n.aud) {
        /* fade the recorded effect out over about 0.6 s instead of cutting it off when the player moves on */
        var au = n.aud,
          v0 = au.volume,
          st = Date.now(),
          FD = 600;
        if (au.paused || au.ended) au.pause();
        else {
          var fi = setInterval(function () {
            var k = (Date.now() - st) / FD;
            if (k >= 1) {
              clearInterval(fi);
              try {
                au.pause();
              } catch (e) {}
              return;
            }
            try {
              au.volume = Math.max(0, v0 * (1 - k));
            } catch (e) {}
          }, 30);
        }
      }
      if (n.out && AU.ctx) {
        var t = AU.ctx.currentTime;
        n.out.gain.cancelScheduledValues(t);
        n.out.gain.setValueAtTime(n.out.gain.value, t);
        n.out.gain.linearRampToValueAtTime(0.0001, t + 0.6);
        n.srcs.forEach(function (s) {
          try {
            s.stop(t + 0.65);
          } catch (e) {}
        });
      }
    } catch (e) {}
    phoneStop();
  }
  /* opening the settings freezes the sound effects too (recorded ones are paused, synthesized ones are silenced by suspending the audio context) and closing resumes them from the same spot */
  var SFXCTXSUSP = false;
  function sfxPause(on) {
    try {
      var list = SFXKEPT.concat(SFXN ? [SFXN] : []);
      if (on) {
        list.forEach(function (n) {
          if (n.aud && !n.aud.paused && !n.aud.ended) {
            n.aud.pause();
            n.__sp = true;
          }
        });
        if (AU.ctx && AU.ctx.state === "running") {
          SFXCTXSUSP = true;
          AU.ctx.suspend().catch(function () {});
        }
      } else {
        if (SFXCTXSUSP && AU.ctx) {
          SFXCTXSUSP = false;
          AU.ctx.resume().catch(function () {});
        }
        list.forEach(function (n) {
          if (n.__sp) {
            n.__sp = false;
            if (n.aud && !n.aud.ended) n.aud.play().catch(function () {});
          }
        });
      }
      SFXKEPT = SFXKEPT.filter(function (n) {
        return !(n.aud && n.aud.ended);
      });
    } catch (e) {}
  }
  var _gbdPause0 = window.__gbdPause;
  window.__gbdPause = function (on) {
    _gbdPause0(on);
    sfxPause(!!on);
  };
  var SFXS = {
    paper_tear: function (K) {
      /* ripping paper: a run of fast, bright noise crackles that swells and fades */
      var t = K.t + 0.02;
      for (var k = 0; k < 46; k++) {
        var x = k / 46,
          bell = Math.sin(Math.PI * Math.min(1, x * 1.05)),
          tt = t + x * 0.95 + Math.random() * 0.012;
        K.burst(tt, 0.016 + Math.random() * 0.02, 2200 + Math.random() * 5200, 0.9, (0.25 + Math.random() * 0.55) * (0.35 + bell * 0.65), "bandpass");
      }
      K.noiseEnv(t, 0.95, 3500, "highpass", 0.1, 0.3);
      K.burst(t + 1.02, 0.1, 3000, 0.8, 0.25, "bandpass");
    },
    footsteps: function (K) {
      /* a man walking closer on a hard floor: steps get louder */
      for (var k = 0; k < 14; k++) {
        var tt = K.t + 0.05 + k * 0.62 + (Math.random() - 0.5) * 0.03,
          v = 0.3 + 0.7 * (k / 13);
        K.burst(tt, 0.1, 320 + Math.random() * 120, 0.8, 0.7 * v, "lowpass");
        K.burst(tt + 0.012, 0.03, 1700, 1.2, 0.22 * v, "bandpass");
        K.tone("sine", 95, 48, tt, 0.13, 0.65 * v);
      }
    },
    heels: function (K) {
      /* heels clicking on a hallway floor */
      for (var k = 0; k < 12; k++) {
        var tt = K.t + 0.05 + k * 0.5 + (k % 2 ? 0.02 : 0),
          f = k % 2 ? 2900 : 3300;
        K.burst(tt, 0.03, f, 3, 0.8, "bandpass");
        K.tone("sine", k % 2 ? 1650 : 1850, 1300, tt, 0.07, 0.22);
        K.tone("sine", 230, 150, tt, 0.06, 0.3);
      }
    },
    alarm_ding: function (K) {
      /* "ti-rong~": a two-note notification chime */
      K.bell(K.t + 0.02, 1046.5, 0.5, 0.35);
      K.bell(K.t + 0.15, 1568, 0.55, 1.1);
    },
    paper_flutter: function (K) {
      /* a newspaper being flicked open: ONE airy swoosh and a single soft flap (it used to be a swoosh plus four flaps, which sounded like it played twice) */
      var t = K.t + 0.02;
      K.noiseEnv(t, 0.4, 1800, "bandpass", 0.26, 0.6);
      K.burst(t + 0.2, 0.09, 1500, 0.7, 0.45, "bandpass");
    },
    camera_click: function (K) {
      K.burst(K.t + 0.01, 0.02, 2800, 1.5, 0.9, "bandpass");
      K.burst(K.t + 0.06, 0.05, 1000, 1.2, 0.8, "bandpass");
      K.tone("sine", 160, 90, K.t + 0.06, 0.06, 0.25);
    },
    camera_flashes: function (K) {
      /* many cameras clicking, like a press conference */
      K.flashes(K.t, 3.8, 34, 0.85);
    },
    crowd_flash: function (K) {
      K.murmur(K.t, 4.6, 0.5);
      K.flashes(K.t + 0.3, 4.0, 24, 0.55);
    },
    sigh_m: function (K) {
      K.sigh(K.t + 0.02, 120, 98, 520, 1000, 1.0);
    },
    sigh_f: function (K) {
      K.sigh(K.t + 0.02, 235, 190, 720, 1250, 0.85);
    },
    tv_static: function (K) {
      /* a TV hissing on */
      var t = K.t + 0.02,
        c = K.c,
        g = c.createGain(),
        hp = c.createBiquadFilter(),
        bp = c.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 700;
      bp.type = "bandpass";
      bp.frequency.value = 3600;
      bp.Q.value = 0.45;
      var s = K.noiseSrc(t, 2.5);
      s.connect(hp);
      hp.connect(bp);
      bp.connect(g);
      g.connect(K.out);
      g.gain.setValueAtTime(0.0001, t);
      var x = t;
      while (x < t + 2.2) {
        g.gain.setValueAtTime(0.12 + Math.random() * 0.3, x);
        x += 0.03 + Math.random() * 0.06;
      }
      g.gain.setValueAtTime(0.0001, t + 2.35);
      K.burst(t, 0.12, 2000, 0.5, 0.9, "bandpass");
      K.tone("sine", 118, 118, t, 2.3, 0.07);
    },
    shop_bell: function (K) {
      /* "ding-a-ling": the little bell over a shop door */
      [0, 0.11, 0.2, 0.31].forEach(function (d, i) {
        K.bell(K.t + 0.02 + d, 2350 + (i % 2) * 60, 0.5 - i * 0.08, 0.9, true);
      });
    },
    crowd_phone: function (K) {
      K.murmur(K.t, 4.2, 0.55);
      K.timers.push(
        setTimeout(function () {
          if (SFXN === K.N) phone();
        }, 700),
      );
    },
    knock: function (K) {
      [0, 0.3, 0.6].forEach(function (d, i) {
        var tt = K.t + 0.03 + d;
        K.tone("sine", 200, 105, tt, 0.1, 0.9 - i * 0.05);
        K.burst(tt, 0.03, 1100, 2, 0.7, "bandpass");
        K.burst(tt, 0.05, 420, 1, 0.5, "lowpass");
      });
    },
    desk_slam: function (K) {
      var t = K.t + 0.01;
      K.tone("sine", 125, 42, t, 0.55, 1.0);
      K.burst(t, 0.28, 520, 0.8, 0.9, "lowpass");
      K.burst(t, 0.03, 2000, 1.2, 0.8, "bandpass");
      [0.1, 0.18, 0.29, 0.4].forEach(function (d) {
        K.burst(t + d, 0.04, 4200 + Math.random() * 1500, 0.9, 0.16, "bandpass");
      });
    },
    crying_f: function (K) {
      /* a woman sobbing: three voiced sobs with gasps between them */
      var t = K.t + 0.05;
      for (var k = 0; k < 3; k++) {
        var s = t + k * 1.15;
        K.burst(s, 0.22, 1300, 1, 0.3, "bandpass");
        K.voice(s + 0.2, 330 - k * 15, 240 - k * 10, 0.6, 700, 1300, 0.55, 3);
      }
      K.burst(t + 3.5, 0.08, 2500, 2, 0.25, "bandpass");
      K.burst(t + 3.75, 0.06, 2500, 2, 0.2, "bandpass");
    },
    doorbell: function (K) {
      doorbell();
    },
  };
  function sfxStart(name, delay, keep) {
    if ((!SFXS[name] && !SFXREAL[name]) || window.__gbdFF || root.hasAttribute("data-paused")) return;
    var g0 = sfxVol();
    if (!g0) return;
    sfxStop();
    var N = { out: null, srcs: [], timers: [], aud: null, keep: !!keep };
    SFXN = N;
    var go = function () {
      if (SFXN !== N && !N.kept) return;
      if (SFXREAL[name]) {
        try {
          var a = new Audio("media/audio/sfx_" + name + ".mp3");
          var lin = Math.pow(10, ((SFXDB[name] || 0) - 4) / 20) /* -4 dB on every recorded effect (overall a bit quieter) */,
            routed = false;
          /* per-effect loudness trim (SFXDB, dB) + a soft limiter, through Web Audio; a short fade-in keeps sudden sounds from hitting at full force */
          try {
            var C0 = window.AudioContext || window.webkitAudioContext;
            if (C0) {
              AU.ctx = AU.ctx || new C0();
              var c0 = AU.ctx;
              if (c0.state === "suspended") c0.resume().catch(function () {});
              var ms = c0.createMediaElementSource(a),
                gn = c0.createGain(),
                cp = c0.createDynamicsCompressor();
              cp.threshold.value = -14;
              cp.knee.value = 12;
              cp.ratio.value = 6;
              cp.attack.value = 0.003;
              cp.release.value = 0.2;
              gn.gain.setValueAtTime(0, c0.currentTime);
              gn.gain.linearRampToValueAtTime(lin, c0.currentTime + (SFXRAMP[name] || 0.02));
              ms.connect(gn);
              gn.connect(cp);
              cp.connect(c0.destination);
              routed = true;
            }
          } catch (e0) {}
          a.volume = routed ? Math.min(1, g0) : Math.min(1, g0 * Math.min(1, lin));
          var pr = a.play();
          if (pr && pr.catch)
            pr.catch(function () {
              SFXBLOCK = { a: a, N: N }; /* the browser blocked it (no click yet, e.g. right after a language reload): retry on the first click while it is still the current effect */
            });
          N.aud = a;
        } catch (e) {}
        return;
      }
      try {
        var C = window.AudioContext || window.webkitAudioContext;
        if (!C) return;
        AU.ctx = AU.ctx || new C();
        var c = AU.ctx;
        if (c.state === "suspended") c.resume();
        var out = c.createGain(),
          comp = c.createDynamicsCompressor();
        out.gain.value = 0.9 * g0;
        out.connect(comp);
        comp.connect(c.destination);
        N.out = out;
        if (!SFXNB) {
          SFXNB = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
          var d = SFXNB.getChannelData(0);
          for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        }
        var K = { c: c, out: out, t: c.currentTime, N: N, timers: N.timers };
        var push = function (s) {
          N.srcs.push(s);
          return s;
        };
        K.noiseSrc = function (t0, dur) {
          var s = c.createBufferSource();
          s.buffer = SFXNB;
          s.loop = true;
          s.start(t0, Math.random() * 1.5);
          s.stop(t0 + dur + 0.05);
          return push(s);
        };
        K.burst = function (t0, dur, f, q, peak, type) {
          var s = K.noiseSrc(t0, dur),
            fl = c.createBiquadFilter(),
            g = c.createGain();
          fl.type = type || "bandpass";
          fl.frequency.value = f;
          fl.Q.value = q || 1;
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.004, dur * 0.2));
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
          s.connect(fl);
          fl.connect(g);
          g.connect(out);
        };
        K.noiseEnv = function (t0, dur, f, type, peak, q) {
          var s = K.noiseSrc(t0, dur),
            fl = c.createBiquadFilter(),
            g = c.createGain();
          fl.type = type;
          fl.frequency.value = f;
          fl.Q.value = q || 1;
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(peak, t0 + dur * 0.3);
          g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
          s.connect(fl);
          fl.connect(g);
          g.connect(out);
        };
        K.tone = function (type, f1, f2, t0, dur, peak) {
          var o = push(c.createOscillator()),
            g = c.createGain();
          o.type = type;
          o.frequency.setValueAtTime(f1, t0);
          o.frequency.exponentialRampToValueAtTime(Math.max(1, f2), t0 + dur);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(peak, t0 + 0.004);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
          o.connect(g);
          g.connect(out);
          o.start(t0);
          o.stop(t0 + dur + 0.05);
        };
        K.bell = function (t0, f, peak, dec, metal) {
          var P = metal ? [[1, 1, 1], [2.4, 0.5, 0.7], [3.9, 0.35, 0.5], [5.7, 0.2, 0.35]] : [[1, 1, 1], [2, 0.3, 0.5], [3.01, 0.1, 0.3]];
          P.forEach(function (p) {
            var o = push(c.createOscillator()),
              g = c.createGain();
            o.type = "sine";
            o.frequency.value = f * p[0];
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.linearRampToValueAtTime(peak * p[1], t0 + 0.005);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + dec * p[2]);
            o.connect(g);
            g.connect(out);
            o.start(t0);
            o.stop(t0 + dec * p[2] + 0.05);
          });
        };
        K.flashes = function (t0, dur, n, peak) {
          var x = 0;
          for (var k = 0; k < n; k++) {
            var u = k / n,
              dens = 0.25 + 0.75 * Math.sin(Math.PI * Math.min(1, u * 1.1)),
              tt = t0 + u * dur + Math.random() * (dur / n) * 0.9;
            K.burst(tt, 0.02, 2400 + Math.random() * 900, 1.5, peak * dens * (0.5 + Math.random() * 0.5), "bandpass");
            K.burst(tt + 0.035, 0.04, 850 + Math.random() * 300, 1.2, peak * dens * 0.8 * (0.5 + Math.random() * 0.5), "bandpass");
            if (k % 5 === 0) K.tone("sine", 7000, 3200, tt, 0.22, 0.04 * peak);
          }
        };
        K.murmur = function (t0, dur, peak) {
          for (var v = 0; v < 7; v++) {
            var s = K.noiseSrc(t0, dur),
              fl = c.createBiquadFilter(),
              g = c.createGain();
            fl.type = "bandpass";
            fl.frequency.value = 280 + Math.random() * 1100;
            fl.Q.value = 3.5;
            g.gain.setValueAtTime(0.0001, t0);
            var x = t0;
            while (x < t0 + dur) {
              g.gain.linearRampToValueAtTime((0.2 + Math.random() * 0.8) * peak * 0.35, x + 0.1);
              x += 0.12 + Math.random() * 0.3;
            }
            g.gain.linearRampToValueAtTime(0.0001, t0 + dur + 0.2);
            s.connect(fl);
            fl.connect(g);
            g.connect(out);
          }
        };
        K.voice = function (t0, f1, f2, dur, fa, fb, peak, pulses) {
          var o = push(c.createOscillator()),
            lfo = push(c.createOscillator()),
            ld = c.createGain(),
            g = c.createGain(),
            am = c.createGain(),
            b1 = c.createBiquadFilter(),
            b2 = c.createBiquadFilter();
          o.type = "sawtooth";
          o.frequency.setValueAtTime(f1, t0);
          o.frequency.linearRampToValueAtTime(f2, t0 + dur);
          lfo.type = "sine";
          lfo.frequency.value = 5.5;
          ld.gain.value = f1 * 0.03;
          lfo.connect(ld);
          ld.connect(o.frequency);
          b1.type = "bandpass";
          b1.frequency.value = fa;
          b1.Q.value = 5;
          b2.type = "bandpass";
          b2.frequency.value = fb;
          b2.Q.value = 6;
          o.connect(b1);
          o.connect(b2);
          var mix = c.createGain();
          mix.gain.value = 1;
          b1.connect(mix);
          b2.connect(mix);
          mix.connect(am);
          am.connect(g);
          g.connect(out);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(peak, t0 + 0.08);
          g.gain.linearRampToValueAtTime(peak * 0.8, t0 + dur * 0.7);
          g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
          if (pulses) {
            var step = dur / (pulses * 2);
            am.gain.setValueAtTime(1, t0);
            for (var k = 0; k < pulses; k++) {
              am.gain.setValueAtTime(0.35, t0 + step * (2 * k + 1));
              am.gain.setValueAtTime(1, t0 + step * (2 * k + 2));
            }
          }
          o.start(t0);
          lfo.start(t0);
          o.stop(t0 + dur + 0.05);
          lfo.stop(t0 + dur + 0.05);
        };
        K.sigh = function (t0, f1, f2, fa, fb, sc) {
          /* inhale, then a breathy, falling exhale */
          K.noiseEnv(t0, 0.5 * sc, 900, "bandpass", 0.18, 0.7);
          K.noiseEnv(t0 + 0.55 * sc, 1.2 * sc, 800, "bandpass", 0.45, 0.6);
          K.voice(t0 + 0.65 * sc, f1, f2, 0.95 * sc, fa, fb, 0.32, 0);
        };
        SFXS[name](K);
      } catch (e) {}
    };
    if (delay > 0) N.timers.push(setTimeout(go, delay));
    else go();
  }
  try {
    Object.keys(SFXS).forEach(function (n) {
      if (SFXREAL[n]) return;
      fetch("media/sfx/" + n + ".mp3", { method: "HEAD" })
        .then(function (r) {
          if (r.ok) SFXFILES[n] = 1;
        })
        .catch(function () {});
    });
  } catch (e) {}
  function smsPing() {
    var g0 = sfxVol();
    if (!g0) return;
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      AU.ctx = AU.ctx || new C();
      var c = AU.ctx,
        t = c.currentTime + 0.01;
      if (c.state === "suspended") c.resume();
      var lp = c.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 5200;
      lp.connect(c.destination);
      [
        [1318.5, 0, 0.5],
        [1760, 0.12, 1.0],
      ].forEach(function (n) {
        /* two high notes: E then A, the second one rings longer */
        [
          [1, 1],
          [2, 0.18],
          [3.01, 0.06],
        ].forEach(function (h) {
          var o = c.createOscillator(),
            e = c.createGain();
          o.type = "sine";
          o.frequency.value = n[0] * h[0];
          var a = t + n[1],
            pk = 0.08 * g0 * h[1];
          e.gain.setValueAtTime(0.0001, a);
          e.gain.linearRampToValueAtTime(pk, a + 0.006);
          e.gain.exponentialRampToValueAtTime(0.0001, a + n[2]);
          o.connect(e);
          e.connect(lp);
          o.start(a);
          o.stop(a + n[2] + 0.05);
        });
      });
    } catch (e) {}
  }
  function doorbell() {
    /* doorbell 'ding-dong': a bright bell tone, then a lower one that rings longer */
    var g0 = sfxVol();
    if (!g0) return;
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      AU.ctx = AU.ctx || new C();
      var c = AU.ctx,
        t = c.currentTime + 0.02;
      if (c.state === "suspended") c.resume();
      var lp = c.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 4200;
      lp.connect(c.destination);
      [
        [659.25, 0, 1.1],
        [523.25, 0.55, 1.9],
      ].forEach(function (n) {
        [
          [1, 1],
          [2.0, 0.34],
          [2.76, 0.16],
          [5.4, 0.05],
        ].forEach(function (h) {
          var o = c.createOscillator(),
            e = c.createGain();
          o.type = "sine";
          o.frequency.value = n[0] * h[0];
          var a = t + n[1],
            pk = 0.24 * g0 * h[1];
          e.gain.setValueAtTime(0.0001, a);
          e.gain.linearRampToValueAtTime(pk, a + 0.008);
          e.gain.exponentialRampToValueAtTime(0.0001, a + n[2] / (h[0] > 2 ? 2 : 1));
          o.connect(e);
          e.connect(lp);
          o.start(a);
          o.stop(a + n[2] + 0.05);
        });
      });
    } catch (e) {}
  }
  function smsSent() {
    /* outgoing message: one soft rising 'pop' with a short airy tail, clearly different from the incoming ding */
    var g0 = sfxVol();
    if (!g0) return;
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      AU.ctx = AU.ctx || new C();
      var c = AU.ctx,
        t = c.currentTime + 0.01;
      if (c.state === "suspended") c.resume();
      var lp = c.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 3200;
      lp.connect(c.destination);
      var o = c.createOscillator(),
        e = c.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(420, t);
      o.frequency.exponentialRampToValueAtTime(840, t + 0.14);
      e.gain.setValueAtTime(0.0001, t);
      e.gain.linearRampToValueAtTime(0.22 * g0, t + 0.012);
      e.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
      o.connect(e);
      e.connect(lp);
      o.start(t);
      o.stop(t + 0.3);
      var n = c.createBufferSource(),
        len = Math.floor(c.sampleRate * 0.18),
        buf = c.createBuffer(1, len, c.sampleRate),
        d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      n.buffer = buf;
      var hp = c.createBiquadFilter(),
        ng = c.createGain();
      hp.type = "highpass";
      hp.frequency.value = 2500;
      ng.gain.setValueAtTime(0.0001, t + 0.04);
      ng.gain.linearRampToValueAtTime(0.05 * g0, t + 0.07);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      n.connect(hp);
      hp.connect(ng);
      ng.connect(lp);
      n.start(t + 0.04);
    } catch (e) {}
  }
  /* Chat UI (fx:'chat'): the lines of one cut that carry fx:'chat' are drawn as message bubbles (the father on the left with his photo and name, anyone else on the right). A blank line in the text starts a new bubble. The panel stays until the cut ends */
  var CHAT = null;
  function chatHide(now) {
    if (!CHAT) return;
    var d = CHAT;
    CHAT = null;
    if (now) return d.remove();
    d.classList.remove("in");
    d.classList.add("out");
    setTimeout(function () {
      d.remove();
    }, 520);
  }
  function chatParts(t) {
    return String(t || "")
      .replace(/^[\s“"‘']+|[\s”"’']+$/g, "")
      .split(/\n\s*\n/)
      .map(function (x) {
        return x.trim();
      })
      .filter(Boolean);
  }
  function chatShow(lines, i) {
    var idx = [];
    for (var j = 0; j < i + 1 && j < lines.length; j++) if (lines[j] && lines[j].fx === "chat") idx.push(j);
    if (!idx.length) return chatHide(true);
    var key = idx.join(","),
      live = CHAT && CHAT.isConnected,
      oldKey = live ? CHAT.dataset.k : "",
      newest = idx[idx.length - 1],
      isFather = function (ln) {
        return /아버지|father|dad/i.test(String((ln && ln.who) || ""));
      };
    if (live && oldKey === key) return 0;
    var append = live && key.indexOf(oldKey + ",") === 0; /* only new lines were added: keep the existing bubbles untouched (no flicker) */
    var d;
    if (append) d = CHAT;
    else {
      chatHide(true);
      d = el("div", "chat in"); /* rebuilt (first time or after going back): no fade, so nothing flashes */
      if (!live) {
        d.classList.remove("in");
      }
    }
    var cnt = 0,
      from = append ? oldKey.split(",").length : 0;
    idx.slice(from).forEach(function (j) {
      var ln = lines[j],
        them = isFather(ln),
        anim = j === newest,
        g = el("div", "cg " + (them ? "them" : "me")),
        col = el("div", "cc"),
        bs = el("div", "cbs");
      if (them) {
        var av = el("img", "cph");
        av.alt = "";
        av.src = "chars/prof_oldman_chat.webp";
        av.onerror = function () {
          av.remove();
        };
        g.appendChild(av);
        var nm = el("div", "cnm");
        nm.textContent = ln.who || "";
        col.appendChild(nm);
      }
      chatParts(ln.text).forEach(function (t) {
        var b = el("div", "cb" + (anim ? " nw" : ""));
        b.textContent = t;
        if (anim) {
          var dl = (them ? 0.7 : 0.15) + cnt * (them ? 1.3 : 0.5);
          b.style.setProperty("--d", dl + "s");
          setTimeout(them ? smsPing : smsSent, Math.round(dl * 1000)); /* incoming: ding; outgoing (Seoyeon's reply): a softer 'sent' whoosh */
          cnt++;
        }
        bs.appendChild(b);
      });
      col.appendChild(bs);
      g.appendChild(col);
      d.appendChild(g);
    });
    d.dataset.k = key;
    d.dataset.max = String(newest);
    if (!append) {
      cv.appendChild(d);
      CHAT = d;
      void d.offsetWidth;
      d.classList.add("in");
    }
    return cnt;
  }
  function smsHide() {
    if (!SMS) return;
    var d = SMS;
    SMS = null;
    d.classList.remove("in");
    d.classList.add("out");
    setTimeout(function () {
      d.remove();
    }, 520);
  }
  function smsShow(ln) {
    smsHide();
    var msg = String(ln.text || "").replace(/^[\s“"‘']+|[\s”"’']+$/g, "");
    var ICO =
      ln.icon === "pizza"
        ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.2 7.4Q12 2.2 20.8 7.4L12 22z" fill="currentColor"/><path d="M3.2 7.4Q12 2.2 20.8 7.4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><g fill="var(--burgundy)"><circle cx="9.4" cy="9.8" r="1.5"/><circle cx="14.6" cy="9.4" r="1.4"/><circle cx="12" cy="14.2" r="1.5"/><circle cx="11.6" cy="18" r=".8"/></g></svg>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5H11l-4.2 3.2V17H4A1.5 1.5 0 0 1 2.5 15.5V7A1.5 1.5 0 0 1 4 5.5z" fill="currentColor"/></svg>';
    var d = el(
      "div",
      "sms" + (ln.big ? " big" : ""),
      '<div class="sms-ic">' +
        ICO +
        '</div><div class="sms-bd"><div class="sms-hd"><span class="sms-ap"></span><span>' +
        (LANG === "en" ? "now" : "지금") +
        '</span></div><div class="sms-nm"></div><div class="sms-tx"></div></div>',
    );
    d.querySelector(".sms-ap").textContent = ln.app || (LANG === "en" ? "Messages" : "메시지");
    d.querySelector(".sms-nm").textContent = ln.who || "";
    d.querySelector(".sms-tx").textContent = msg;
    cv.appendChild(d);
    SMS = d;
    void d.offsetWidth;
    d.classList.add("in");
    smsPing();
  }
  function boom() {
    /* true-ending title: a deep, long "kuuung" generated in code (sub-bass drop + mid-bass body + an impact + a low rumble that fades slowly), louder than before and run through a compressor so it does not clip */
    var g0 = sfxVol();
    if (!g0) return;
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      AU.ctx = AU.ctx || new C();
      var c = AU.ctx,
        t = c.currentTime + 0.05;
      if (c.state === "suspended") c.resume();
      var bus = c.createGain(),
        cp = c.createDynamicsCompressor();
      cp.threshold.value = -10;
      cp.knee.value = 6;
      cp.ratio.value = 8;
      cp.attack.value = 0.003;
      cp.release.value = 0.3;
      bus.connect(cp);
      cp.connect(c.destination);
      function tone(type, f0, f1, fdur, peak, dec) {
        var o = c.createOscillator(),
          g = c.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f0, t);
        o.frequency.exponentialRampToValueAtTime(f1, t + fdur);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(peak * g0, t + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
        o.connect(g);
        g.connect(bus);
        o.start(t);
        o.stop(t + dec + 0.1);
      }
      tone("sine", 78, 28, 3.2, 0.85, 4.8); /* sub-bass drop */
      tone("triangle", 156, 56, 2.2, 0.25, 3.0); /* body, so it is audible on small speakers too */
      function noise(len, pw, f0, f1, fdur, gain) {
        var L = Math.floor(c.sampleRate * len),
          b = c.createBuffer(1, L, c.sampleRate),
          d = b.getChannelData(0);
        for (var i = 0; i < L; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / L, pw);
        var n = c.createBufferSource();
        n.buffer = b;
        var lp = c.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(f0, t);
        lp.frequency.exponentialRampToValueAtTime(f1, t + fdur);
        var ng = c.createGain();
        ng.gain.value = gain * g0;
        n.connect(lp);
        lp.connect(ng);
        ng.connect(bus);
        n.start(t);
      }
      noise(4.4, 2.0, 320, 60, 3.8, 0.5); /* low rumble */
    } catch (e) {}
  }
  function thud() {
    var g0 = sfxVol();
    if (!g0) return;
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      AU.ctx = AU.ctx || new C();
      var c = AU.ctx,
        t = c.currentTime;
      if (c.state === "suspended") c.resume();
      var rnd = function (a, b) {
        return a + Math.random() * (b - a);
      };
      /* room tone: a space (reverb) made from briefly decaying noise, so it sounds like a dull door closing rather than a mechanical sine tone */
      if (!TK.room) {
        var L = Math.floor(c.sampleRate * 1.6),
          ir = c.createBuffer(2, L, c.sampleRate);
        for (var ch = 0; ch < 2; ch++) {
          var d = ir.getChannelData(ch);
          for (var i = 0; i < L; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / L, 3.2);
        }
        TK.room = c.createConvolver();
        TK.room.buffer = ir;
        var w = c.createGain();
        w.gain.value = 0.55;
        var rl = c.createBiquadFilter();
        rl.type = "lowpass";
        rl.frequency.value = 900;
        TK.room.connect(rl);
        rl.connect(w);
        w.connect(c.destination);
      }
      function env(v, a, dec, dest) {
        var g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(v * g0, t + a);
        g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
        g.connect(c.destination);
        if (dest) g.connect(TK.room);
        return g;
      }
      function noise(len, pw) {
        var b = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate),
          d = b.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, pw);
        var n = c.createBufferSource();
        n.buffer = b;
        return n;
      }
      /* 1) low body: a slightly distorted (waveshaper) bass tone instead of a pure sine, dropping quickly */
      var o = c.createOscillator();
      o.type = "triangle";
      var f0 = rnd(82, 96);
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.45, t + 0.38);
      var sh = c.createWaveShaper(),
        cv2 = new Float32Array(256);
      for (var k = 0; k < 256; k++) {
        var x = k / 128 - 1;
        cv2[k] = Math.tanh(x * 2.2);
      }
      sh.curve = cv2;
      var blp = c.createBiquadFilter();
      blp.type = "lowpass";
      blp.frequency.value = 480;
      o.connect(sh);
      sh.connect(blp);
      blp.connect(env(1.1, 0.008, 0.6, true));
      o.start(t);
      o.stop(t + 0.6);
      /* 2) the "thunk" of wood / a door hitting: mid-low noise, very short */
      var n = noise(0.14, 2.6),
        bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = rnd(170, 230);
      bp.Q.value = 0.8;
      n.connect(bp);
      bp.connect(env(1.7, 0.004, 0.14, true));
      n.start(t);
      /* 3) texture of the upper impact: very faint high-frequency noise */
      var n2 = noise(0.05, 3),
        hp = c.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 1200;
      n2.connect(hp);
      hp.connect(env(0.045, 0.002, 0.03, false));
      n2.start(t);
    } catch (e) {}
  }
  function shake() {
    cv.classList.remove("shake");
    void cv.offsetWidth;
    cv.classList.add("shake");
    setTimeout(function () {
      cv.classList.remove("shake");
    }, 700);
  }
  /* Screen-transition and appearance sounds (all soft sounds made in code): air = wind-like sweep (up when entering / down when leaving), pop = as cards appear one by one (higher pitch for larger n), swell = when the chosen character fills the screen */
  function ui(kind, n) {
    if (kind === "ending" && n === "tru") return; /* the true ending is silent apart from its theme music and the typewriter */
    var g0 = sfxVol();
    if (!g0) return;
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      AU.ctx = AU.ctx || new C();
      var c = AU.ctx,
        t = c.currentTime;
      if (c.state === "suspended") c.resume();
      function noise(len) {
        var b = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate),
          d = b.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        var s = c.createBufferSource();
        s.buffer = b;
        return s;
      }
      function g(v, a, dec) {
        var x = c.createGain();
        x.gain.setValueAtTime(0.0001, t);
        x.gain.exponentialRampToValueAtTime(v * g0, t + a);
        x.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
        x.connect(c.destination);
        return x;
      }
      if (kind === "air") {
        var up = n !== "down",
          nz = noise(1.3),
          bp = c.createBiquadFilter();
        bp.type = "bandpass";
        bp.Q.value = 0.8;
        bp.frequency.setValueAtTime(up ? 320 : 1500, t);
        bp.frequency.exponentialRampToValueAtTime(up ? 1500 : 280, t + 0.9);
        nz.connect(bp);
        bp.connect(g(0.16, up ? 0.5 : 0.18, up ? 0.5 : 0.8));
        nz.start(t);
        nz.stop(t + 1.3);
      } else if (kind === "pop") {
        var o = c.createOscillator();
        o.type = "sine";
        var f = [392, 466, 554][n || 0] || 440;
        o.frequency.setValueAtTime(f * 0.82, t);
        o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
        o.connect(g(0.22, 0.01, 0.28));
        o.start(t);
        o.stop(t + 0.4);
        var o2 = c.createOscillator();
        o2.type = "sine";
        o2.frequency.value = f * 2;
        o2.connect(g(0.05, 0.01, 0.18));
        o2.start(t);
        o2.stop(t + 0.3);
      } else if (kind === "hover") {
        /* when hovering over a card: a very small, soft, breath-like sound */
        var hf = [330, 392, 440][n || 0] || 392,
          oh = c.createOscillator();
        oh.type = "sine";
        oh.frequency.setValueAtTime(hf, t);
        oh.frequency.exponentialRampToValueAtTime(hf * 1.04, t + 0.18);
        oh.connect(g(0.07, 0.04, 0.2));
        oh.start(t);
        oh.stop(t + 0.3);
        var nh = noise(0.25),
          hp = c.createBiquadFilter();
        hp.type = "bandpass";
        hp.frequency.value = 2400;
        hp.Q.value = 1.2;
        nh.connect(hp);
        hp.connect(g(0.025, 0.03, 0.14));
        nh.start(t);
        nh.stop(t + 0.25);
      } else if (kind === "pick") {
        /* when a card is first picked: two gentle notes */
        var pf = [392, 466, 554][n || 0] || 440;
        [
          [pf, 0],
          [pf * 1.5, 0.09],
        ].forEach(function (q) {
          var op = c.createOscillator();
          op.type = "sine";
          op.frequency.value = q[0];
          var gg = c.createGain();
          gg.gain.setValueAtTime(0.0001, t + q[1]);
          gg.gain.exponentialRampToValueAtTime(0.12 * g0, t + q[1] + 0.03);
          gg.gain.exponentialRampToValueAtTime(0.0001, t + q[1] + 0.7);
          op.connect(gg);
          gg.connect(c.destination);
          op.start(t + q[1]);
          op.stop(t + q[1] + 0.8);
        });
      } else if (kind === "bloom") {
        /* when the selection screen opens: a low chord that blooms outward */
        [196, 294, 392].forEach(function (f0, k) {
          var ob = c.createOscillator();
          ob.type = "sine";
          ob.frequency.value = f0;
          var gb = c.createGain();
          gb.gain.setValueAtTime(0.0001, t + k * 0.12);
          gb.gain.exponentialRampToValueAtTime(0.09 * g0, t + k * 0.12 + 0.7);
          gb.gain.exponentialRampToValueAtTime(0.0001, t + k * 0.12 + 2.2);
          ob.connect(gb);
          gb.connect(c.destination);
          ob.start(t + k * 0.12);
          ob.stop(t + k * 0.12 + 2.3);
        });
      } else if (kind === "ending") {
        /* Ending: a low, wide "ooong" resonance that swells and settles. The true ending's chord is higher and brighter */
        var tr = n === "tru",
          roots = tr ? [98, 147, 196, 294, 392] : [82.4, 123.5, 164.8, 247],
          dur = tr ? 9.5 : 6,
          pk = tr ? 3.2 : 2.2;
        var lp2 = c.createBiquadFilter();
        lp2.type = "lowpass";
        lp2.Q.value = 0.6;
        lp2.frequency.setValueAtTime(260, t);
        lp2.frequency.exponentialRampToValueAtTime(tr ? 1700 : 1000, t + pk);
        lp2.frequency.exponentialRampToValueAtTime(300, t + dur);
        var mg = c.createGain();
        mg.gain.setValueAtTime(0.0001, t);
        mg.gain.exponentialRampToValueAtTime(0.34 * g0, t + pk);
        mg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        lp2.connect(mg);
        mg.connect(c.destination);
        roots.forEach(function (f0, k) {
          [-6, 6].forEach(function (dt) {
            var ov = c.createOscillator();
            ov.type = k < 2 ? "sawtooth" : "triangle";
            ov.frequency.value = f0;
            ov.detune.value = dt;
            var gv = c.createGain();
            gv.gain.value = (k < 2 ? 0.14 : 0.07) / (1 + k * 0.25);
            ov.connect(gv);
            gv.connect(lp2);
            ov.start(t);
            ov.stop(t + dur + 0.1);
          });
        });
        var sb = c.createOscillator();
        sb.type = "sine";
        sb.frequency.value = roots[0] / 2;
        var sg = c.createGain();
        sg.gain.setValueAtTime(0.0001, t);
        sg.gain.exponentialRampToValueAtTime(0.16 * g0, t + pk);
        sg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        sb.connect(sg);
        sg.connect(c.destination);
        sb.start(t);
        sb.stop(t + dur + 0.1);
        if (tr) {
          /* True ending: grander - one deep drum hit, a wide overlapping choir-like chord (slow tremolo), room reverb, and a sparkling afterglow rising upward */
          var IR = c.createBuffer(2, Math.floor(c.sampleRate * 3.4), c.sampleRate);
          for (var ch2 = 0; ch2 < 2; ch2++) {
            var dd = IR.getChannelData(ch2);
            for (var q2 = 0; q2 < dd.length; q2++)
              dd[q2] = (Math.random() * 2 - 1) * Math.pow(1 - q2 / dd.length, 2.6);
          }
          var rv = c.createConvolver();
          rv.buffer = IR;
          var rg = c.createGain();
          rg.gain.value = 0.55;
          rv.connect(rg);
          rg.connect(c.destination);
          var dr = c.createOscillator();
          dr.type = "sine";
          dr.frequency.setValueAtTime(92, t);
          dr.frequency.exponentialRampToValueAtTime(42, t + 0.9);
          var dg = c.createGain();
          dg.gain.setValueAtTime(0.0001, t);
          dg.gain.exponentialRampToValueAtTime(0.5 * g0, t + 0.02);
          dg.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
          dr.connect(dg);
          dg.connect(c.destination);
          dg.connect(rv);
          dr.start(t);
          dr.stop(t + 2.5);
          [392, 523.25, 659.25, 783.99].forEach(function (f1, k1) {
            [-9, 0, 9].forEach(function (dt1) {
              var oc = c.createOscillator();
              oc.type = "triangle";
              oc.frequency.value = f1;
              oc.detune.value = dt1;
              var lf = c.createOscillator(),
                lg = c.createGain();
              lf.frequency.value = 4.5 + k1 * 0.3;
              lg.gain.value = 4;
              lf.connect(lg);
              lg.connect(oc.detune);
              lf.start(t);
              lf.stop(t + dur + 0.2);
              var gc = c.createGain();
              gc.gain.setValueAtTime(0.0001, t + 0.9 + k1 * 0.25);
              gc.gain.exponentialRampToValueAtTime(0.055 * g0, t + 0.9 + k1 * 0.25 + 2.4);
              gc.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.6);
              oc.connect(gc);
              gc.connect(c.destination);
              gc.connect(rv);
              oc.start(t + 0.9 + k1 * 0.25);
              oc.stop(t + dur + 0.7);
            });
          });
          [1046.5, 1318.5, 1568, 2093].forEach(function (f2, k2) {
            var os = c.createOscillator();
            os.type = "sine";
            os.frequency.value = f2;
            var gs = c.createGain(),
              ts = t + 2.8 + k2 * 0.42;
            gs.gain.setValueAtTime(0.0001, ts);
            gs.gain.exponentialRampToValueAtTime(0.05 * g0, ts + 0.05);
            gs.gain.exponentialRampToValueAtTime(0.0001, ts + 1.9);
            os.connect(gs);
            gs.connect(c.destination);
            gs.connect(rv);
            os.start(ts);
            os.stop(ts + 2);
          });
        }
      } else if (kind === "swell") {
        var o3 = c.createOscillator();
        o3.type = "sine";
        o3.frequency.setValueAtTime(110, t);
        o3.frequency.exponentialRampToValueAtTime(196, t + 1.4);
        o3.connect(g(0.2, 0.9, 1.1));
        o3.start(t);
        o3.stop(t + 2.2);
        var nz2 = noise(2),
          lp = c.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(300, t);
        lp.frequency.exponentialRampToValueAtTime(1800, t + 1.4);
        nz2.connect(lp);
        lp.connect(g(0.1, 0.9, 1.0));
        nz2.start(t);
        nz2.stop(t + 2);
      }
    } catch (e) {}
  }
  var BELLT = 0;
  var SEG = null; /* recorded narration that runs across several cuts: a cut's "voice" starts it, a line's "vTo" (seconds into the file) says when that line ends */
  var SEGBOOST = 1.6; /* narration is boosted above the audio element's 1.0 ceiling through a Web Audio gain */
  function segVol(a, v) {
    if (v <= 1) {
      a.volume = v;
      return;
    }
    a.volume = 1;
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      AU.ctx = AU.ctx || new C();
      var g = AU.ctx.createGain();
      g.gain.value = v;
      AU.ctx.createMediaElementSource(a).connect(g);
      g.connect(AU.ctx.destination);
      if (AU.ctx.state === "suspended") AU.ctx.resume();
    } catch (e) {
      a.volume = 1;
    }
  }
  function segStop() {
    if (SEG) {
      try {
        SEG.a.pause();
      } catch (e) {}
      SEG = null;
    }
  }
  /* fast-forward (hold in the opening): the narration is silent meanwhile; on release it restarts from the point that matches the line now on screen */
  var SEGSRC = null,
    SEGK = 1,
    SEGPREV = 0,
    LSTART = 0,
    LAT = 0,
    LT0 = 0,
    LFX = "",
    SEGDUR = {};
  window.__gbdFF = false;
  var LVTO = 0,
    LHOLD = false,
    FFPEND = false;
  window.__gbdFFBegin = function () {
    FFPEND = false;
    segStop();
    clearTimeout(BELLT);
  };
  function ffResume(at) {
    var src = SEGSRC;
    try {
      segStop();
      var a = new Audio(src);
      segVol(a, sfxVol() * 1.15 * SEGK * SEGBOOST);
      var go = function () {
        if (SEG && SEG.a !== a) return;
        if (a.duration && at >= a.duration - 0.05) return;
        try {
          a.currentTime = at;
        } catch (e) {}
        a.play().catch(function () {});
      };
      SEG = { a: a };
      if (a.readyState >= 1) go();
      else a.addEventListener("loadedmetadata", go, { once: true });
      if (LFX === "bell") {
        clearTimeout(BELLT);
        BELLT = setTimeout(doorbell, Math.max(0, ((SEGDUR[src] || 0) - at) * 1000) + 500);
      }
    } catch (e) {}
  }
  window.__gbdFFEnd = function () {
    if (root.getAttribute("data-op") !== "1" || !SEGSRC || sfxVol() === 0) return;
    var at = LAT + (performance.now() - LT0) / 1000;
    /* released between two lines (the screen is changing): the current line's time is already over, so wait and start from the NEXT line's start instead of replaying the old line's tail */
    if (!LHOLD || (LVTO > 0 && at > LVTO - 0.05)) {
      FFPEND = true;
      return;
    }
    ffResume(at);
  };
  window.__gbdFFResumeNow = function (at) {
    ffResume(at);
  };
  var OP_VOICE_ALL = true; /* true: the new OP narration (media/voice/en) is used in Korean mode too; false: Korean mode goes back to the old op_1~3.mp3 */
  function VX(x, k) {
    /* English mode: a script field "<k>En" (e.g. voiceEn, vToEn, vkEn) overrides the Korean narration setting */
    return (LANG === "en" || OP_VOICE_ALL) && x[k + "En"] !== undefined ? x[k + "En"] : x[k];
  }
  function segStart(src, k) {
    segStop();
    SEGSRC = src || null;
    SEGK = +k > 0 ? +k : 1;
    if (window.__gbdFF) return;
    if (root.hasAttribute("data-paused")) {
      /* settings are open: do not start the narration behind them, start it when the pause ends */
      window.__gbdResumeQ = function () {
        segStart(src, k);
      };
      return;
    }
    if (!src || sfxVol() === 0) return;
    try {
      var a = new Audio(src);
      segVol(a, sfxVol() * 1.15 * (+k > 0 ? +k : 1) * SEGBOOST); /* k = per-segment gain (vk in script.json): e.g. 0.55 turns the AI voice down */
      a.play().catch(function () {});
      SEG = { a: a };
    } catch (e) {}
  }
  function sfx(src) {
    if (!src || sfxVol() === 0 || root.hasAttribute("data-paused")) return;
    try {
      var a = new Audio(src);
      a.volume = sfxVol();
      a.play().catch(function () {});
    } catch (e) {}
  }
  var PSMP =
    {}; /* if media/sfx/paper-draw.mp3, paper-unfold.mp3 and paper-flap.mp3 exist, use those files instead of the synthesized sounds */
  ["draw", "unfold", "flap"].forEach(function (k) {
    try {
      fetch("media/sfx/paper-" + k + ".mp3", { method: "HEAD" })
        .then(function (r) {
          if (r.ok && /audio/.test(r.headers.get("content-type") || ""))
            PSMP[k] = "media/sfx/paper-" + k + ".mp3";
        })
        .catch(function () {});
    } catch (e) {}
  });
  function paperSfx(kind) {
    /* Paper sound (synthesized): reduce continuous noise so it does not sound like sand or plastic, and mix short crisp friction sounds (crinkle) with a low flutter */
    if (PSMP[kind]) {
      sfx(PSMP[kind]);
      return;
    }
    try {
      var g0 = sfxVol();
      if (!g0) return;
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      var cx = (AU.ctx = AU.ctx || new C());
      if (cx.state === "suspended") cx.resume();
      var T = cx.currentTime + 0.01;
      function hit(t, dur, ft, f0, f1, q, amp, atk) {
        var n = Math.max(8, Math.floor(cx.sampleRate * dur)),
          buf = cx.createBuffer(1, n, cx.sampleRate),
          d = buf.getChannelData(0);
        for (var i = 0; i < n; i++) {
          var x = i / n,
            e = x < atk ? x / atk : Math.pow(1 - (x - atk) / (1 - atk), 2);
          d[i] = (Math.random() * 2 - 1) * e;
        }
        var sn = cx.createBufferSource();
        sn.buffer = buf;
        var f = cx.createBiquadFilter();
        f.type = ft;
        f.Q.value = q;
        f.frequency.setValueAtTime(f0, t);
        f.frequency.exponentialRampToValueAtTime(f1, t + dur);
        var g = cx.createGain();
        g.gain.value = Math.min(1, g0 * amp * 2.2);
        sn.connect(f);
        f.connect(g);
        g.connect(cx.destination);
        sn.start(t);
      }
      function thump(t, f0, f1, dur, amp) {
        var o = cx.createOscillator(),
          g = cx.createGain();
        o.type = "triangle";
        o.frequency.setValueAtTime(f0, t);
        o.frequency.exponentialRampToValueAtTime(f1, t + dur);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(Math.min(1, g0 * amp), t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g);
        g.connect(cx.destination);
        o.start(t);
        o.stop(t + dur + 0.02);
      }
      function crinkle(t0, span, n, amp) {
        for (var k = 0; k < n; k++) {
          var tt = t0 + Math.random() * span,
            fq = 1800 + Math.random() * 4200;
          hit(
            tt,
            0.004 + Math.random() * 0.01,
            "bandpass",
            fq,
            fq * 0.8,
            1.1,
            amp * (0.4 + Math.random() * 0.6),
            0.05,
          );
        }
      }
      if (kind === "seal") {
        /* a plain, dull "딱": the seal lets go with one short dry tap (no rip, no shards) */
        thump(T, 250, 115, 0.07, 0.38);
        hit(T, 0.035, "lowpass", 2600, 900, 0.8, 0.3, 0.08);
        hit(T, 0.012, "bandpass", 3000, 2200, 1.4, 0.2, 0.1);
      } else if (kind === "rustle") {
        /* the sheet unfolding / shifting inside as the seal lets go: dry paper crinkle with a thin airy rub (played together with the seal / glue sound) */
        crinkle(T + 0.02, 0.32, 16, 0.5);
        hit(T, 0.34, "bandpass", 1700, 3000, 0.8, 0.07, 0.3);
      } else if (kind === "flutter") {
        /* paper sliding out and fluttering: the soft wind swell underneath (the earlier sound that was liked) plus a few slow, airy flaps that thin out like a sheet settling. Played for every document */
        hit(T, 0.62, "lowpass", 650, 2300, 0.7, 0.2, 0.5);
        [0, 0.12, 0.26, 0.43, 0.63].forEach(function (dt, fx) {
          hit(T + 0.05 + dt, 0.1 + fx * 0.015, "lowpass", 1300 - fx * 120, 420, 0.7, 0.34 * (1 - fx * 0.16), 0.3);
          thump(T + 0.05 + dt, 120 - fx * 8, 60, 0.07, 0.13 * (1 - fx * 0.16));
        });
        crinkle(T + 0.05, 0.6, 8, 0.28);
      } else if (kind === "creak") {
        /* sticky glue letting go (synthesized): a soft low drag, many tiny fast "tk-tk-tk" releases that spread out as it peels, and a few wet little pops. (replaces the earlier wooden creak) */
        var spanS = 0.66,
          nT = 26;
        hit(T, spanS + 0.1, "bandpass", 700, 1300, 0.9, 0.07, 0.25); /* tacky drag */
        for (var kT = 0; kT < nT; kT++) {
          var xk = kT / nT,
            tk = T + Math.pow(xk, 1.35) * spanS,
            fk = 2000 + Math.random() * 2800;
          hit(
            tk,
            0.005 + Math.random() * 0.011,
            "bandpass",
            fk,
            fk * 0.7,
            2.4,
            0.36 * (0.45 + Math.random() * 0.55) * (1 - 0.45 * xk),
            0.12,
          );
        }
        [0.12, 0.31, 0.5].forEach(function (pp, ix) {
          thump(T + pp * spanS * 1.3 + Math.random() * 0.03, 430 - ix * 40, 150, 0.055, 0.2); /* wet pop */
        });
      } else if (kind === "draw") {
        hit(T, 0.38, "lowpass", 700, 2400, 0.7, 0.22, 0.45);
        thump(T + 0.3, 150, 80, 0.12, 0.25);
      } else if (kind === "flap") {
        thump(T, 170, 70, 0.14, 0.5);
        hit(T, 0.09, "lowpass", 1700, 700, 0.8, 0.5, 0.08);
        hit(T + 0.1, 0.07, "lowpass", 1500, 700, 0.8, 0.3, 0.08);
      } else {
        hit(T, 0.5, "lowpass", 600, 2000, 0.7, 0.16, 0.5);
        thump(T + 0.55, 130, 70, 0.14, 0.22);
      }
    } catch (e) {}
  }
  var setOpen = false,
    panel = null,
    setDim = null;
  var ICON_ON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6"/><path d="M18 6.5a8 8 0 0 1 0 11"/></svg>';
  var ICON_OFF =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';
  function openSettings() {
    if (setOpen) return;
    setOpen = true;
    root.setAttribute("data-setopen", "1"); /* the gear / home icons hide while the settings screen is up */
    var inGame = root.getAttribute("data-scene") !== "title";
    if (inGame) {
      window.__gbdPause(true);
      root.setAttribute("data-paused", "1");
    } /* cutscene pause */
    var ko = LANG !== "en";
    panel = el(
      "div",
      "setp",
      '<div class="card" role="dialog" aria-label="설정"><div class="sh"><h2>설정</h2></div>' +
        '<div class="sr vrow" data-k="b"><span class="sl">배경음악</span><div class="sc"><button class="smute" type="button" aria-label="배경음악 켜기/끄기"></button><div class="vol" role="slider" aria-label="배경음악 음량"><div class="vt"><i class="vf"></i><b class="vh"></b></div></div><output></output></div></div>' +
        '<div class="sr vrow" data-k="s"><span class="sl">효과음</span><div class="sc"><button class="smute" type="button" aria-label="효과음 켜기/끄기"></button><div class="vol" role="slider" aria-label="효과음 음량"><div class="vt"><i class="vf"></i><b class="vh"></b></div></div><output></output></div></div>' +
        '<div class="sr"><span class="sl">언어</span><div class="sc"><div class="dd" id="sdd"><button class="ddb" type="button" aria-haspopup="listbox"><span class="ddv"></span><svg viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1.5l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button><div class="ddl" role="listbox"><button type="button" role="option" data-lg="ko">한국어</button><button type="button" role="option" data-lg="en">English</button></div></div></div></div>' +
        '<div class="sfoot">' +
        '<span class="snote">' + (KIOSK ? "" : "F로 전체 화면") + "</span>" + /* exhibition: no hint text, but the empty slot stays so the buttons keep their place */
        (inGame ? '<button class="shome" id="shome" type="button">처음 화면으로</button>' : "") +
        '<button class="sx" id="sclose" type="button">' +
        (inGame ? "계속하기" : "닫기") +
        "</button></div></div>",
    );
    setDim = el("div", "setdim");
    document.body.appendChild(setDim);
    setDim.addEventListener(
      "click",
      closeSettings,
    ); /* a dim that covers the whole screen (including the letterbox) */
    uiEl.appendChild(panel);
    panel.querySelectorAll(".vrow").forEach(function (row) {
      /* sliders for background music and sound effects: applied immediately as they move (no confirmation sound) */
      var k = row.getAttribute("data-k"),
        mk = k === "b" ? "mb" : "ms",
        vol = row.querySelector(".vol"),
        ro = row.querySelector("output"),
        rm = row.querySelector(".smute"),
        vf = vol.querySelector(".vf"),
        vh = vol.querySelector(".vh");
      function draw() {
        var off = VOL[mk],
          pc = off ? 0 : Math.round(VOL[k] * 100);
        ro.textContent = off ? (ko ? "꺼짐" : "Off") : pc;
        rm.innerHTML = off ? ICON_OFF : ICON_ON;
        vf.style.width = pc + "%";
        vh.style.left = pc + "%";
        vol.style.opacity = off ? 0.45 : 1;
        vol.setAttribute("aria-valuenow", pc);
      }
      function setFrom(e) {
        var r = vol.querySelector(".vt").getBoundingClientRect();
        var x = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
        VOL[k] = Math.round(x * 20) / 20;
        VOL[mk] = VOL[k] === 0;
        applyVol();
        saveVol();
        draw();
      }
      vol.addEventListener("pointerdown", function (e) {
        e.preventDefault();
        vol.setPointerCapture(e.pointerId);
        vol.classList.add("drag");
        setFrom(e);
        vol.onpointermove = setFrom;
      });
      vol.addEventListener("pointerup", function () {
        vol.classList.remove("drag");
        vol.onpointermove = null;
      });
      rm.onclick = function () {
        VOL[mk] = !VOL[mk];
        if (!VOL[mk] && VOL[k] === 0) VOL[k] = 0.7;
        applyVol();
        saveVol();
        draw();
      };
      draw();
    });
    var dd = panel.querySelector("#sdd"),
      ddv = dd.querySelector(".ddv");
    ddv.textContent = LANG === "en" ? "English" : "한국어";
    dd.querySelector(".ddb").onclick = function (e) {
      e.stopPropagation();
      dd.classList.toggle("open");
    };
    dd.querySelectorAll(".ddl button").forEach(function (b) {
      b.classList.toggle("on", b.dataset.lg === LANG);
      b.onclick = function (e) {
        e.stopPropagation();
        if (b.dataset.lg !== LANG) setLang(b.dataset.lg);
        else dd.classList.remove("open");
      };
    });
    panel.addEventListener("click", function () {
      dd.classList.remove("open");
    });
    var h = panel.querySelector("#shome");
    if (h)
      h.onclick = function () {
        restart();
      };
    panel.querySelector("#sclose").onclick = closeSettings;
    panel.addEventListener("click", function (e) {
      if (e.target === panel) closeSettings();
    });
  }
  function closeSettings() {
    if (!setOpen) return;
    setOpen = false;
    root.removeAttribute("data-setopen");
    root.removeAttribute("data-paused");
    window.__gbdPause(false);
    if (panel) panel.remove();
    panel = null;
    if (setDim) setDim.remove();
    setDim = null;
  }
  (function () {
    var g = el(
      "button",
      "",
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    );
    g.id = "gear";
    g.setAttribute("aria-label", "설정");
    g.onclick = function () {
      setOpen ? closeSettings() : openSettings();
    };
    if (uiEl) uiEl.appendChild(g);
    if (!KIOSK) {
      /* web version: a home icon next to the gear that goes back to the website (the exhibition kiosk has no such button) */
      var hb = el(
        "button",
        "",
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/><path d="M10 19.5v-5h4v5"/></svg>',
      );
      hb.id = "homebtn";
      hb.type = "button";
      hb.setAttribute("aria-label", "웹사이트로 돌아가기");
      hb.title = "웹사이트로 돌아가기";
      hb.onclick = function () {
        var u = new URL("../", location.href).href;
        try {
          (window.top || window).location.href = u;
        } catch (e) {
          location.href = u;
        }
      };
      if (uiEl) uiEl.appendChild(hb);
    }
    prevBtn = el(
      "div",
      "",
      '<button type="button" class="pv"><i></i>이전</button><button type="button" class="nx2">화면을 눌러 다음<i></i></button>',
    );
    prevBtn.id = "prevbtn";
    var lastBack = 0;
    function doBack() {
      var t = Date.now();
      if (t - lastBack < 500) return;
      lastBack = t;
      if (BACKFN) BACKFN();
    } /* so that mashing or key repeat does not skip several steps at once */
    prevBtn.querySelector(".pv").onclick = function (e) {
      e.stopPropagation();
      doBack();
    };
    window.__doBack = doBack;
    Array.prototype.forEach.call(prevBtn.querySelectorAll("button"), function (bt) {
      bt.tabIndex = -1;
      bt.addEventListener("mousedown", function (e) {
        e.preventDefault();
      });
    }); /* do not keep focus after pressing, so Space / Enter do not act on the button and the screen advance at the same time */
    prevBtn.querySelector(".nx2").onclick = function (e) {
      e.stopPropagation();
      if (root.hasAttribute("data-itemlock")) return;
      if (root.getAttribute("data-op") === "1" && (!window.__gbdOpTap || Date.now() - (window.__gbdLineT || 0) < 450)) return;
      if (onNext) onNext();
    };
    skipBtn = el("button", "", "건너뛰기");
    skipBtn.id = "skipbtn";
    skipBtn.type = "button";
    skipBtn.onclick = function (e) {
      e.stopPropagation();
      SKIP = true;
      SKIPJUMP = true; /* the next choice screen opens unlocked (no anti-mash wait) */
      if (onNext) onNext();
    };
    if (uiEl) uiEl.appendChild(skipBtn);
    if (uiEl) uiEl.appendChild(prevBtn);
  })();

  /* Cursor: the default cursor is hidden; if play/cursor.svg (or .png) and cursor-hover.svg (or .png) exist, those images are used.
   Without the files a small dot is used instead. The hotspot (the point in the image that actually clicks) is set by the CSS variables --cur-x / --cur-y (default: the image's top-left) */
  (function () {
    if (!window.matchMedia || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    var cur = document.createElement("div");
    cur.id = "cur";
    document.body.appendChild(cur);
    var imgs = { n: "", h: "" };
    function probe(key, names) {
      (function next(i) {
        if (i >= names.length) return;
        var im = new Image();
        im.onload = function () {
          imgs[key] = names[i];
          paint();
        };
        im.onerror = function () {
          next(i + 1);
        };
        im.src = names[i];
      })(0);
    }
    var hov = false,
      vis = false;
    function nativeCur() {
      /* let the browser (OS) draw the cursor itself: following it with JavaScript lags and jumps when the screen is heavy */
      var R = document.documentElement;
      if (!imgs.n) return;
      var cs = getComputedStyle(cur),
        cx = parseFloat(cs.getPropertyValue("--cur-x")) || 0,
        cy = parseFloat(cs.getPropertyValue("--cur-y")) || 0;
      R.style.setProperty("--cn", 'url("' + imgs.n + '")');
      R.style.setProperty("--cnx", cx);
      R.style.setProperty("--cny", cy);
      R.style.setProperty("--ch", 'url("' + (imgs.h || imgs.n) + '")');
      R.style.setProperty("--chx", cx);
      R.style.setProperty("--chy", cy);
    }
    function paint() {
      nativeCur();
      var u = (hov && imgs.h) || imgs.n;
      cur.style.backgroundImage = u ? 'url("' + u + '")' : "";
      cur.classList.toggle("dot", !u);
      cur.classList.toggle("hov", hov);
    }
    paint();
    probe("n", ["cursor.svg", "cursor.png"]);
    probe("h", ["cursor-hover.svg", "cursor-hover.png"]);
    var CUR_SPEED = false; /* cursor size change by speed: temporarily off after reports that the cursor jumps (set to true to turn it on) */
    var mx = 0,
      my = 0,
      px = 0,
      py = 0,
      pt = 0,
      vs = 0,
      csc = 1,
      lastMove = 0,
      running = false; /* speed is measured each frame and smoothed by averaging (so uneven event intervals do not make it jump) */
    function loop(t) {
      var dt = Math.max(8, t - (pt || t - 16));
      pt = t;
      var v = Math.hypot(mx - px, my - py) / dt;
      px = mx;
      py = my;
      vs += (v - vs) * 0.22;
      var tgt = 1 + Math.min(0.7, Math.max(0, vs - 0.8) * 0.2);
      csc += (tgt - csc) * 0.1;
      cur.style.setProperty("--cs", csc.toFixed(3));
      if (t - lastMove < 250 || Math.abs(csc - 1) > 0.004) requestAnimationFrame(loop);
      else {
        running = false;
        pt = 0;
        vs = 0;
        cur.style.setProperty("--cs", 1);
      }
    }
    document.addEventListener(
      "mousemove",
      function (e) {
        if (CUR_SPEED && !running) {
          px = mx || e.clientX;
          py = my || e.clientY;
          running = true;
          pt = 0;
          requestAnimationFrame(loop);
        }
        mx = e.clientX;
        my = e.clientY;
        lastMove = performance.now(); /* the faster it moves, the slightly bigger it gets */
        cur.style.transform = "translate(" + e.clientX + "px," + e.clientY + "px)";
        if (!vis) {
          vis = true;
          cur.classList.add("on");
        }
        var t = e.target,
          h = !!(
            t &&
            t.closest &&
            t.closest('button, .tap, .opt, .cs-card, #gear, #homebtn, input, a, [role="button"]')
          );
        if (h !== hov) {
          hov = h;
          paint();
        }
      },
      { passive: true },
    );
    document.addEventListener("mouseleave", function () {
      vis = false;
      cur.classList.remove("on");
    });
    document.addEventListener("mouseenter", function () {
      vis = true;
      cur.classList.add("on");
    });
    document.documentElement.classList.add("nocur");
  })();

  /* input: waiting for a choice / waiting for next */
  var onNext = null,
    idleT = 0;
  var IDLE_MS = /[?&]idle=(\d+)/.exec(Q) ? +/[?&]idle=(\d+)/.exec(Q)[1] * 1000 : 90000,
    idleBox = null,
    idleCt = 0;
  /* Session epoch: bumped by restart(). Every async routine captures it (var ep) and wraps each await in G(); once the epoch
   * changes, a stale routine's await never resolves again, so it can no longer draw on, or steal state from, the new session. */
  var EPOCH = 0;
  function G(p, ep) {
    return Promise.resolve(p).then(function (v) {
      return ep !== EPOCH ? new Promise(function () {}) : v;
    });
  }
  function restart() {
    /* Back to start / restart: music and sound-effect settings go back to the defaults (volume 0.7, not muted); the language setting is kept */
    VOL.b = VOL.s = 0.7;
    VOL.mb = VOL.ms = false;
    try {
      sessionStorage.removeItem("gbd_vol");
    } catch (e) {}
    applyVol();
    if (HOST) {
      /* Hard restart: reload the game iframe inside the host page. Everything (timers, DOM, module state, audio) starts from zero,
       * and fullscreen is held by the host, so it is not dropped. */
      if (window.__gbdReloading) return;
      window.__gbdReloading = true;
      HOST.reload();
      return;
    }
    EPOCH++;
    sfxStopAll(); /* a kept effect (sfxKeep) must not outlive the story */
    SELLOADED = false; /* the loading screen runs again after Back to start */
    SEEN = false;
    SKIPHINT = false; /* Back to start: does not reload the page, only resets state (so fullscreen is not dropped). Every character appears in the choices again */
    run++;
    PLAYING = false;
    played = {};
    reached = {};
    S = { ci: 0, c1: 0, c2: 0 };
    onNext = null;
    /* Module-level state that survives a DOM wipe. PG (comic page state) was the cause of the "old panels in the new opening" bug:
       with a stale PG.key / PG.layer the first opening cut thought it continued the previous page and reused detached panels. */
    PG = { key: null, layer: null, map: {}, act: null, cur: null, leaving: false };
    SMS = null;
    PROFOPEN = false;
    CANBACK = false;
    BACKFN = null;
    LI = 0;
    PHL = false;
    HIST = [];
    TK.buf = null;
    TK.voice = null;
    if (window.__gbdKillAll)
      window.__gbdKillAll(); /* cancel all timers, intervals, animations and sounds of the previous session, so a frozen cut sequence can never wake up and draw on screen again */
    try {
      if (AU.ctx) {
        AU.ctx.close();
        AU.ctx = null;
      }
    } catch (e) {} /* clean up scheduled sound effects (phone ring, alert sound, ...) */
    var bo = document.getElementById("bo");
    if (bo)
      bo.remove(); /* the dark "sink" overlay of the last branch; the other body-level layers (ghost, fx, hud, cursor) are permanent and must stay */
    [].slice.call(uiEl.children).forEach(function (n) {
      if (["gear", "homebtn", "logbtn", "prevbtn", "skipbtn"].indexOf(n.id) < 0) n.remove();
    });
    uiEl.className = "";
    /* keep the settings, log, previous and skip buttons; remove everything else (speech bubbles, popups, ...) */ backEl.removeAttribute(
      "style",
    );
    fit(); /* cv / uiEl keep their inline style: it holds the screen-fit scale. fit() re-applies it */ /* remove leftover inline styles and classes (position, zoom and opacity from the previous scene) */
    [].slice.call(root.attributes).forEach(function (a) {
      if (a.name.indexOf("data-") === 0 && a.name !== "data-scene" && a.name !== "data-lang")
        root.removeAttribute(a.name);
    });
    closeSettings();
    idleClose();
    clearTimeout(idleT);
    ghostClear();
    backEl.innerHTML = "";
    backEl.className = "";
    cv.innerHTML =
      ""; /* so the previous scene's picture (including the ghost) does not remain and overlap behind the start screen */
    skipOn(false);
    setHud(null);
    document.querySelectorAll(".skh, .idle, .pmod, .sms").forEach(function (x) {
      x.remove();
    });
    window.__gbdOpTap = false;
    ["data-itemlock", "data-paused", "data-setopen", "data-nolog", "data-op"].forEach(function (k) {
      root.removeAttribute(k);
    }); /* clean up so the previous scene's skip button, profile, alerts, etc. do not stay and overlap when returning to the start */
    if (AU.bgm) {
      try {
        AU.bgm.pause();
      } catch (e) {}
      AU.bgm = null;
    }
    boot();
    poke();
    try {
      var cur = (document
        .querySelector('script[src*="game.js"]')
        .getAttribute("src")
        .match(/v=([^&]+)/) ||
        [])[1]; /* so a screen left on for a long time does not stay on old design / old code: if the server's latest version differs, reload once */
      if (cur)
        fetch("game.html", { cache: "no-store" })
          .then(function (r) {
            return r.text();
          })
          .then(function (t) {
            var m = t.match(/game\.js\?v=([^"'&]+)/);
            if (m && m[1] !== cur) {
              try {
                sessionStorage.setItem(
                  "gbd_resume",
                  JSON.stringify({ fs: isFull(), ts: Date.now(), ph: "title" }),
                );
              } catch (e) {}
              location.reload();
            }
          })
          .catch(function () {});
    } catch (e) {}
  }
  function idleClose() {
    clearInterval(idleCt);
    if (idleBox) {
      idleBox.remove();
      idleBox = null;
    }
  }
  function idlePrompt() {
    /* Exhibition: after a stretch with no input the screen darkens with a 5-second countdown; if there is still no response, return to the start screen */
    if (root.getAttribute("data-scene") === "title") return poke();
    if (root.getAttribute("data-op") === "1") return poke(); /* never during the opening (it plays by itself): the 90 s count starts when the opening ends */
    idleClose();
    var n = 5;
    idleBox = el("div", "idle");
    var inner = el(
      "div",
      "idlein",
      '<div class="it">아직 거기 계시나요?</div><div class="ring"><svg viewBox="0 0 200 200" aria-hidden="true"><circle class="rb" cx="100" cy="100" r="92"/><circle class="rf" cx="100" cy="100" r="92" pathLength="1"/></svg><div class="in">' +
        n +
        "</div></div>",
    );
    inner.style.transform = uiEl.style.transform;
    idleBox.appendChild(inner);
    document.body.appendChild(idleBox);
    idleCt = setInterval(function () {
      n--;
      if (n <= 0) {
        clearInterval(idleCt);
        restart();
        return;
      }
      var c = idleBox && idleBox.querySelector(".in");
      if (c) {
        c.textContent = n;
        c.classList.remove("t");
        void c.offsetWidth;
        c.classList.add("t");
      }
    }, 1000);
  }
  function poke() {
    if (!KIOSK) return;
    clearTimeout(idleT);
    idleClose();
    idleT = setTimeout(idlePrompt, IDLE_MS);
  }
  /* All keyboard input is blocked: keyboard errors were frequent, so play proceeds with mouse / touch only (input fields excluded) */
  ["keydown", "keyup", "keypress"].forEach(function (ev) {
    document.addEventListener(
      ev,
      function (e) {
        var t = e.target && e.target.nodeType === 1 ? e.target : null;
        if (t && t.closest && t.closest("input, textarea, select, [contenteditable]")) return;
        if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "f" || e.key === "F" || e.key === "Escape"))
          return; /* only F (fullscreen) and Esc (settings) stay alive */
        if (e.key === "F5" || ((e.ctrlKey || e.metaKey) && (e.key === "r" || e.key === "R")))
          return; /* leave reload (F5, Ctrl/Cmd+R, hard reload) to the browser */
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      true,
    );
  });
  document.addEventListener("keydown", function (e) {
    poke();
    if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey) {
      /* F = toggle fullscreen (web and exhibition) */
      e.preventDefault();
      if (HOST) {
        if (HOST.isFull()) HOST.exit();
        else HOST.enter();
      } else if (document.fullscreenElement) {
        if (document.exitFullscreen) document.exitFullscreen();
      } else if (root.requestFullscreen) {
        try {
          var p = root.requestFullscreen();
          if (p && p.catch) p.catch(function () {});
        } catch (x) {}
      }
      return;
    }
    if (e.key === "Escape") {
      if (document.querySelector("guilty-desk")) return;
      e.preventDefault();
      setOpen ? closeSettings() : openSettings();
    }
  });
  function goFull() {
    if (HOST) return HOST.enter();
    if (document.fullscreenElement || !root.requestFullscreen) return;
    try {
      var p = root.requestFullscreen();
      if (p && p.catch) p.catch(function () {});
    } catch (x) {}
  }
  /* Mobile: pressing Play tries fullscreen + landscape lock; if the phone is still upright, the whole screen is rotated 90 degrees to show landscape (html.fakeland) */
  var TOUCH = false,
    ROTON = false,
    rotEl = null;
  try {
    TOUCH =
      window.matchMedia("(pointer: coarse)").matches ||
      navigator.maxTouchPoints > 0 ||
      Math.min(innerWidth, innerHeight) <= 560 ||
      /[?&]land=1/.test(location.search);
  } catch (e) {} /* treat as mobile if it is a touch device or the screen is narrow (can be forced with ?land=1) */
  function rotChk() {
    var port = innerHeight > innerWidth;
    var on = ROTON && TOUCH && port;
    if (root.classList.contains("fakeland") !== on) {
      root.classList.toggle("fakeland", on);
      fit();
    }
  }
  function mobileLand() {
    if (!TOUCH || ROTON) return;
    ROTON = true;
    goFull();
    try {
      if (screen.orientation && screen.orientation.lock)
        screen.orientation.lock("landscape").catch(function () {});
    } catch (e) {}
    rotChk();
  }
  addEventListener("resize", rotChk);
  addEventListener("orientationchange", function () {
    setTimeout(function () {
      rotChk();
      fit();
    }, 200);
  });
  /* moving the mouse (or touching / scrolling) also counts as "still here": it resets the 90 s idle timer and dismisses the "아직 거기 계시나요?" prompt */
  (function () {
    var lx = -1,
      ly = -1,
      lt = 0;
    document.addEventListener(
      "pointermove",
      function (e) {
        if (!KIOSK) return;
        if (lx >= 0 && Math.abs(e.clientX - lx) + Math.abs(e.clientY - ly) < 4) return; /* ignore tiny jitter */
        lx = e.clientX;
        ly = e.clientY;
        var t = Date.now();
        if (!idleBox && t - lt < 400) return; /* the timer itself is reset at most every 0.4 s; the prompt is dismissed at once */
        lt = t;
        poke();
      },
      true,
    );
    ["wheel", "touchstart"].forEach(function (ev) {
      document.addEventListener(ev, poke, { capture: true, passive: true });
    });
  })();
  document.addEventListener("pointerdown", function () {
    poke();
    if (KIOSK) goFull();
  }); /* Exhibition: clicking the screen enters fullscreen (browsers allow it only after a click / key press) */

  /* ---------- Server records ---------- */
  var CLK = 0,
    CLKP = 0;
  document.addEventListener(
    "pointerdown",
    function () {
      CLKP = CLK;
      CLK = Date.now();
    },
    true,
  );
  /* area of the choice cards plus a margin: remember the last press there, EXCEPT presses on the "화면을 눌러 다음" / Skip / log buttons. A press here shortly before (or right after) the choice buttons appear keeps those buttons disabled for a moment */
  var ZK1 = 0,
    ZR = null /* measured rectangle of the choice cards (fractions of the stage) */,
    ZM = 60; /* margin around that rectangle, in stage px (1600x900) - an arbitrary value, adjust if needed */
  document.addEventListener(
    "pointerdown",
    function (e) {
      var r = cv && cv.getBoundingClientRect ? cv.getBoundingClientRect() : null;
      if (!r || !r.width) return;
      var fx = (e.clientX - r.left) / r.width,
        fy = (e.clientY - r.top) / r.height;
      var Z = ZR || { l: 96 / 1600, r: 1504 / 1600, t: 560 / 900, b: 830 / 900 }; /* before the first measurement: ESTIMATED area of the choice cards */
      var mx = ZM / 1600,
        my2 = ZM / 900;
      if (fx > Z.l - mx && fx < Z.r + mx && fy > Z.t - my2 && fy < Z.b + my2 && !(e.target && e.target.closest && e.target.closest("#prevbtn, #skipbtn, #logbtn, .opts")))
        ZK1 = Date.now();
    },
    true,
  );
  function postJson(url, o) {
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(o),
    });
  }
  function prog(step, ans) {
    try {
      postJson("/api/progress", { step: step, ans: ans == null ? undefined : String(ans) }).catch(
        function () {},
      );
    } catch (e) {}
  }
  function qGet() {
    try {
      return JSON.parse(localStorage.getItem("gbd_q") || "[]");
    } catch (e) {
      return [];
    }
  }
  function qSet(a) {
    try {
      localStorage.setItem("gbd_q", JSON.stringify(a));
    } catch (e) {}
  }
  function flush() {
    var q = qGet();
    if (!q.length) return;
    qSet([]);
    q.forEach(function (p) {
      postJson("/api/play", p).catch(function () {
        qSet(qGet().concat([p]));
      });
    });
  }
  function report(p) {
    postJson("/api/play", p)
      .then(function (r) {
        if (!r.ok && r.status !== 200) throw 0;
      })
      .catch(function () {
        qSet(qGet().concat([p]));
      });
  }
  flush();

  /* ---------- Scene elements ---------- */
  var IMG_PREFIX = {
    A: "SY",
  }; /* cut A-S<n> -> media/SY_S<n>.webp. For other characters add an entry here once the name is decided (e.g. B: 'RS') */
  function imgCands(id, src) {
    var c = src ? (wp(src) !== src ? [wp(src), src] : [src]) : [],
      m = /^([A-Z])-S(\d+)$/.exec(id || "");
    if (m && IMG_PREFIX[m[1]]) {
      var base = "media/seoyeon/" + IMG_PREFIX[m[1]] + "_S" + m[2];
      c.push(base + ".webp", base + ".png");
    }
    ["webp", "png", "jpg"].forEach(function (e) {
      c.push("scenes/" + id + "." + e);
    });
    return c;
  }
  function bg(id, desc, src) {
    /* the background is laid over the whole screen (#back, cover); only the guide chip sits inside the 1600x900 canvas */
    var b = el("div", "layer bg");
    cv.appendChild(b);
    function none() {
      if (!PH) {
        fadeOutGhost();
        return;
      }
      backEl.className = "ph" + (coverGhost() ? " fadein" : "");
      b.classList.add("ph");
      b.innerHTML =
        '<span class="id">' + esc(id || "") + '</span><div class="ds">' + esc(desc || "") + "</div>";
    }
    if (!id) {
      none();
      return b;
    }
    var c = imgCands(id, src),
      i = 0,
      im = new Image();
    im.className = "bgimg";
    b.ready = new Promise(function (ok) {
      im.onload = function () {
        (im.decode ? im.decode() : Promise.resolve())
          .catch(function () {})
          .then(function () {
            if (b.isConnected) showBg(im);
            ok();
          });
      }; /* fade only after it has fully loaded and decoded */
      im.onerror = function () {
        if (!b.isConnected) return ok();
        if (++i < c.length) im.src = c[i];
        else {
          none();
          ok();
        }
      };
    });
    im.src = c[0];
    return b;
  }
  function avatarEl(src) {
    /* round profile photo. Not created if the file is missing (no placeholder) */
    if (!src) return null;
    var d = el("span", "av"),
      im = new Image();
    im.alt = "";
    im.onerror = function () {
      d.dataset.bad = "1";
      d.remove();
    };
    im.onload = function () {
      d.classList.add("ld");
    };
    /* visible only after the photo has fully loaded, so the background colour does not flash first */ im.src =
      src;
    if (im.complete && im.naturalWidth) d.classList.add("ld");
    /* the photo is preloaded before the line appears (pre, below), so it shows at the same moment as the line and name */ d.appendChild(
      im,
    );
    return d;
  }
  function speakerImg(ln) {
    /* the speaker's photo: the line's img -> the character's cast[name] -> the protagonist's own portrait */
    var c = CH[S.ci],
      who = ln.who || "";
    if (ln.img) return ln.img;
    if (!c || !who || ln.kind === "hook") return "";
    var base = who.replace(/\s*\(.*\)\s*$/, "").trim(),
      cast = c.cast || {};
    if (cast[who]) return cast[who];
    if (cast[base]) return cast[base];
    return who === c.name || base === c.name ? c.portrait || "" : "";
  }
  function hud(step) {
    /* top-left: only the character photo (oval). The name is not shown */
    var c = step > 0 ? CH[S.ci] : null;
    if (!c) return;
    var av = avatarEl(c.portrait);
    if (!av) return;
    var h = el("div", "hud");
    h.appendChild(av);
    cv.appendChild(h);
  }
  function frame(img, cls) {
    return (
      '<div class="frame ' +
      (cls || "") +
      '">' +
      (img ? '<img src="' + esc(img) + '" alt="">' : '<span class="nop">PROFILE</span>') +
      "</div>"
    );
  }
  function showCard(html) {
    var d = el("div", "pcard", html);
    cv.appendChild(d);
    return d;
  }
  /* One cut: background + subtitle lines. Click / Enter to advance. If a line has ms>0 it advances automatically after that time
   * Cut options: mark={id,name} (ending name tag) · top (subtitle at top) · scene · sfx */
  function match(w) {
    /* Condition {c1:[0,2], c2:[1]}: the chosen option must be in the list to pass (a missing key means no condition) */
    if (!w) return true;
    var ok = true;
    ["c1", "c2"].forEach(function (k) {
      if (w[k] && w[k].length && w[k].indexOf(S[k]) < 0) ok = false;
    });
    return ok;
  }
  function resolveLines(arr) {
    /* lines that fail the condition are dropped, and if a matching alternate line exists it is swapped in */
    var out = [];
    (arr || []).forEach(function (ln) {
      if (!match(ln.when)) return;
      var r = ln,
        alts = ln.alts || [];
      for (var i = 0; i < alts.length; i++)
        if (match(alts[i].when)) {
          r = Object.assign({}, ln, {
            who: alts[i].who != null && alts[i].who !== "" ? alts[i].who : ln.who,
            text: alts[i].text != null ? alts[i].text : ln.text,
            kind: alts[i].kind != null && alts[i].kind !== "" ? alts[i].kind : ln.kind,
          });
          break;
        }
      out.push(r);
    });
    return out;
  }
  function crossfx(x, b, my) {
    /* Flash image B over image A (the cut image). The interval gets shorter and shorter, so it speeds up */
    var A = backEl.querySelector(".bgimg");
    if (!A || !x || !x.src) return;
    var B = new Image();
    B.className = "bgimg xb";
    B.style.opacity = "0";
    B.src = wp(x.src);
    B.onerror = function () {
      B.onerror = null;
      B.src = x.src;
    };
    backEl.appendChild(B);
    var t = Math.max(40, +x.start || 700),
      e = Math.max(30, +x.end || 70),
      dur = Math.max(500, +x.dur || 5000),
      on = false,
      el_ = 0,
      soft = !!x.soft;
    function alive() {
      return my === run && b.isConnected && B.parentNode === backEl;
    }
    function finish() {
      if (!alive()) return;
      B.style.transition = "";
      if (x.endOn === "B") {
        B.style.opacity = "1";
        B.className = "bgimg";
        if (A.parentNode) A.remove();
      } else {
        B.remove();
      }
    }
    function step() {
      if (!alive()) return;
      on = !on;
      B.style.transition = soft ? "opacity " + Math.round(t * 0.7) + "ms linear" : "none";
      B.style.opacity = on ? "1" : "0";
      el_ += t;
      t = Math.max(e, t * 0.88);
      if (el_ >= dur) {
        setTimeout(function () {
          if (alive()) {
            if (x.endOn === "B" && !on) {
              B.style.transition = "none";
              B.style.opacity = "1";
            }
            if (x.endOn !== "B" && on) {
              B.style.transition = "none";
              B.style.opacity = "0";
            }
            finish();
          }
        }, Math.round(t));
        return;
      }
      setTimeout(step, Math.round(t));
    }
    setTimeout(step, Math.round(t));
  }
  async function cut(o, my) {
    var ep = EPOCH;
    var r = await G(cut0(o, my), ep);
    setPrev(false);
    return r;
  }
  /* ---------- Comic-style cut pages: panels unfold one by one within a scene (or across consecutive cuts).
    When a new panel comes in, existing panels shrink along the same curve to make room, so at any moment they stop the panels are tightly packed.
    Panel data: pageKey (same value = continue the previous cut's page) + panels[{id, cx, cy, zoom, from(l/r/t/b/f), rects:{lineIndex:[x,y,w,h]}, on:[lineIndex]}] ---------- */
  var PG = { key: null, layer: null, map: {}, act: null };
  function pagePrep(o, bgl, keep) {
    /* as soon as the cut starts, lay down the page (layer) and a dark background, so there is no moment where the new picture shows through or the previous panels are empty */
    var layer;
    if (keep && PG.layer) layer = PG.layer;
    else {
      layer = el("div", "pnl");
      PG.map = {};
      PG.act = null;
    }
    cv.insertBefore(layer, bgl.nextSibling);
    if (!o.pageEnd)
      backEl.classList.add("pmode"); /* pageEnd: the panels fold away and this cut's background is revealed */
    PG.key = o.pageEnd ? null : o.pageKey || null;
    PG.layer = o.pageEnd ? null : layer;
    PG.cur = layer;
    if (o.pageEnd)
      setTimeout(function () {
        layer.remove();
      }, 4500);
  }
  function mkPanels(o, bgl, keep) {
    var bi = backEl.querySelector(".bgimg");
    if (!o.panels || !o.panels.length || (!bi && !o.pageEnd)) {
      PG.key = null;
      PG.layer = null;
      return null;
    }
    var src = bi ? bi.currentSrc || bi.src : "",
      layer = PG.cur;
    var COL = {
      l: function (r) {
        return [r[0], r[1], 0, r[3]];
      },
      r: function (r) {
        return [r[0] + r[2], r[1], 0, r[3]];
      },
      t: function (r) {
        return [r[0], r[1], r[2], 0];
      },
      b: function (r) {
        return [r[0], r[1] + r[3], r[2], 0];
      },
      br: function (r) {
        return [r[0] + r[2], r[1] + r[3], 0, 0];
      },
      f: function (r) {
        return r;
      },
    }; /* br: grows diagonally from the bottom-right corner */
    function ch0(d) {
      return parseFloat(d.style.height) || 900;
    }
    function put(d, r) {
      d._w = r[2]; /* final width (offsetWidth still shows the in-between value while the panel is resizing) */
      d.style.left = r[0] + "px";
      d.style.top = r[1] + "px";
      d.style.width = r[2] + "px";
      d.style.height = r[3] + "px";
    }
    var specs = o.panels.map(function (p) {
      var ks = Object.keys(p.rects || {})
        .map(Number)
        .sort(function (a, b) {
          return a - b;
        });
      return { p: p, ks: ks };
    });
    var WIPE = {
      l: "inset(0 100% 0 0)",
      r: "inset(0 0 0 100%)",
      t: "inset(0 0 100% 0)",
      b: "inset(100% 0 0 0)",
      br: "inset(100% 0 0 100%)",
      f: "inset(0)",
    };
    function img(d, p, withWipe) {
      /* fill the picture into the panel: if the slot is empty it is revealed with a wipe from the edge */
      var fx = p.cx == null ? 0.5 : p.cx,
        fy = p.cy == null ? 0.5 : p.cy,
        f = p.from || "f",
        z = p.zoom || 1,
        bd = el("div", "bd");
      var hs = 0;
      String(p.id)
        .split("")
        .forEach(function (ch) {
          hs = (hs * 7 + ch.charCodeAt(0)) >>> 0;
        });
      var pan = [0, 0] /* opening: no slow zoom / pan inside the pictures (directed by hand instead) */,
        zi = !!p.zin,
        z1 = z; /* slow zoom / pan within the image: zin=true zooms in, otherwise zooms out. pan=[x%,y%] sets the direction */
      var T0 = zi
          ? "scale(" + z + ") translate(0%,0%)"
          : "scale(" + z1 + ") translate(" + -pan[0] + "%," + -pan[1] + "%)",
        T1 = zi
          ? "scale(" + z1 + ") translate(" + pan[0] + "%," + pan[1] + "%)"
          : "scale(" + z + ") translate(0%,0%)";
      bd.style.cssText =
        'background-image:' +
        (p.src
          ? /^media\/[^?]*\.png$/.test(p.src)
            ? 'url("' + wp(p.src) + '"),url("' + p.src + '")'
            : 'url("' + p.src + '")'
          : 'url("' + src + '")') +
        ";background-position:" +
        fx * 100 +
        "% " +
        fy * 100 +
        "%;transform-origin:" +
        fx * 100 +
        "% " +
        fy * 100 +
        "%;transform:" +
        T0;
      if (withWipe) {
        bd.style.clipPath = WIPE[f] || WIPE.f;
        if (f === "f") bd.style.opacity = 0;
      }
      if (p.grow) {
        bd.style.backgroundSize = p.bgs0 || p.bgs;
        bd.style.backgroundPosition = p.pos0 || "50% 50%";
      } /* grow: starts exactly like the picture it grows out of (same size / position), then shrinks into its own crop */
      else if (p.bgs) bd.style.backgroundSize = p.bgs; /* bgs: fixed background-size, so a crop animation does not re-scale the picture (cover would) */
      d.appendChild(bd);
      d.classList.remove("empty");
      d._shown = true;
      if (withWipe) {
        void bd.offsetWidth;
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            bd.style.clipPath = "inset(0)";
            bd.style.opacity = 1;
            bd.style.transform = T1;
          });
        });
      } else
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            bd.style.transform = T1;
          });
        });
      bd._T1 = T1;
    }
    return function (i) {
      var made = null,
        changed = false;
      specs.forEach(function (sp) {
        var p = sp.p,
          d = PG.map[p.id],
          k = -1;
        sp.ks.forEach(function (q) {
          if (q <= i) k = q;
        });
        if (!d && p.slot) {
          d = el("div", "pnc empty");
          put(d, p.slot);
          layer.appendChild(d);
          PG.map[p.id] = d;
        } /* empty slot: the page layout is fixed from the start */
        if (!d && k >= 0) {
          /* new panel: unfolds from the edge */
          var r0 = p.rects[k],
            f = p.from || "f";
          d = el("div", "pnc" + (p.bare ? " bare" : ""));
          d._nodim = !!p.nodim;
          put(d, p.grow || r0);
          var SL = {
            l: [-(r0[0] + r0[2]), 0],
            r: [1600 - r0[0], 0],
            br: [1600 - r0[0], 0],
            t: [0, -(r0[1] + r0[3])],
            b: [0, 900 - r0[1]],
            f: [0, 0],
          }[f] || [0, 0]; /* slide in: slides in from the screen edge at its final size */
          if (p.lock && (f === "l" || f === "r")) {
            d.style.left = r0[0] + SL[0] + "px"; /* slides by left (not transform), exactly like the cropping neighbour, so the gap between them stays constant */
            d._lockL = r0[0];
          } else d.style.transform = "translate(" + SL[0] + "px," + SL[1] + "px)";
          if (f === "f" && !p.drop && !p.nofade) d.style.opacity = 0; /* nofade: appears at once (so it replaces the same picture shown behind it without a flash) */
          layer.appendChild(d);
          PG.map[p.id] = d;
          img(d, p, false);
          if (p.drop && d.animate) {
            /* drop-in: tilts clockwise into place from above and lies on top of the picture underneath (fully opaque the whole time) */
            d.style.zIndex = 6;
            d.animate(
              [
                { transform: "translate(-90px,-1000px) rotate(-14deg)" },
                { transform: "translate(0,0) rotate(0deg)" },
              ],
              { duration: 1000, easing: "cubic-bezier(.2,.7,.2,1)" },
            );
          }
          made = d;
          changed = true;
          if (f === "f" && PG.leaving) {
            d.style.transitionDelay = ".55s";
            setTimeout(function () {
              d.style.transitionDelay = "";
            }, 2400);
          } /* the new page appears only after the previous page has almost disappeared */
          void d.offsetWidth;
          requestAnimationFrame(function () {
            requestAnimationFrame(function () {
              if (d._lockL != null) d.style.left = d._lockL + "px";
              else d.style.transform = "translate(0,0)";
              d.style.opacity = 1;
              if (p.grow) {
                put(d, r0);
                var gb = d.querySelector(".bd");
                if (gb) {
                  gb.style.transition =
                    "background-size 1s cubic-bezier(.4,.05,.2,1), background-position 1s cubic-bezier(.4,.05,.2,1), transform 10s cubic-bezier(.25,.5,.3,1)";
                  gb.style.backgroundSize = p.bgs;
                  gb.style.backgroundPosition = (p.cx == null ? 0.5 : p.cx) * 100 + "% " + (p.cy == null ? 0.5 : p.cy) * 100 + "%";
                }
              }
            });
          });
          d._k = k + ":" + o.src + o.id;
          return;
        }
        if (!d) return;
        if (k >= 0 && d._k !== k + ":" + o.src + o.id) {
          if (p.spin && p.rects[k][2] === 0 && d.animate) {
            /* spin-out: the panel turns round and round while shrinking, then disappears (the next scene is already underneath) */
            var rr = p.rects[k];
            d.style.zIndex = 6;
            d._an = d.animate(
              [
                { transform: "rotate(0deg) scale(1)" },
                { transform: "rotate(-1080deg) scale(.03)" },
              ],
              { duration: 900, easing: "cubic-bezier(.35,.1,.8,.7)", fill: "forwards" },
            );
            d._an.onfinish = function () {
              put(d, rr);
              d.style.visibility = "hidden";
            };
            window.__gbdSpins = window.__gbdSpins || [];
            window.__gbdSpins.push(d._an);
            d._k = k + ":" + o.src + o.id;
            changed = true;
            return;
          }
          var nr = p.rects[k];
          if (p.fall && (nr[2] === 0 || nr[3] === 0) && d.animate) {
            /* fall-out: the picture tilts a little counter-clockwise and drops off the bottom of the screen fast, fully opaque the whole way */
            d.style.zIndex = 6;
            d._an = d.animate(
              [
                { transform: "translate(0,0) rotate(0deg)" },
                { transform: "translate(-110px," + (ch0(d) + 260) + "px) rotate(-16deg)" },
              ],
              { duration: 950, easing: "cubic-bezier(.55,0,.85,.45)", fill: "forwards" },
            );
            d._an.onfinish = function () {
              d.style.visibility = "hidden";
            };
            window.__gbdSpins = window.__gbdSpins || [];
            window.__gbdSpins.push(d._an);
          } else if (p.toWall && (nr[2] === 0 || nr[3] === 0)) {
            /* to-wall: once the picture on top has landed, this picture fades out and the flat burgundy behind it shows */
            setTimeout(function () {
              d.style.background = "var(--burgundy-dark)";
              var bdd = d.querySelector(".bd");
              if (bdd) bdd.style.opacity = 0;
            }, 1000);
          } else if (p.hide && (nr[2] === 0 || nr[3] === 0)) {
            /* hide: the panel stays where it is (covered by the next picture) and is switched off a moment later so it cannot show up when that picture moves away */
            setTimeout(function () {
              d.style.visibility = "hidden";
            }, 1800);
          } else if (p.cut && (nr[2] === 0 || nr[3] === 0)) {
            /* cut: the grow panel that follows already lies exactly over this picture, so just switch this one off right after it is painted */
            requestAnimationFrame(function () {
              requestAnimationFrame(function () {
                d.style.visibility = "hidden";
              });
            });
          } else if (p.push && (nr[2] === 0 || nr[3] === 0)) {
            /* push-out: the panel keeps its size and slides off the screen (l = to the left, u = upwards) in step with the picture that comes in */
            var cl = parseFloat(d.style.left) || 0,
              ct = parseFloat(d.style.top) || 0,
              cw = parseFloat(d.style.width) || 0,
              ch = parseFloat(d.style.height) || 0;
            var pt =
              p.push === "u"
                ? "translate(0," + -(ct + ch) + "px)"
                : p.push === "r"
                  ? "translate(1600px,0)"
                  : "translate(" + -(cl + cw) + "px,0)";
            requestAnimationFrame(function () {
              requestAnimationFrame(function () {
                d.style.transform = pt; /* same two-frame delay as the picture that slides in, so both start together */
              });
            });
            setTimeout(function () {
              d.style.visibility = "hidden";
            }, 1400);
          } else {
            d._w = nr[2];
            requestAnimationFrame(function () {
              requestAnimationFrame(function () {
                put(d, nr); /* same two-frame delay as the pictures that slide in, so a resize and a slide start on the same frame */
              });
            });
          }
          changed = true;
          d._k = k + ":" + o.src + o.id;
        }
        if (p.show != null && i >= p.show && !d._shown) {
          img(d, p, true);
          made = d;
          changed = true;
        }
      });
      if (made) PG.act = made;
      var act = PG.act;
      specs.forEach(function (sp) {
        if (sp.p.on && sp.p.on.indexOf(i) >= 0 && PG.map[sp.p.id]) act = PG.map[sp.p.id];
      });
      Object.keys(PG.map).forEach(function (id) {
        PG.map[id].classList.remove("dim"); /* opening: no dimming of the panels that are not speaking */
      });
      return changed;
    };
  }
  /* ---------- Subtitle position editor: each line can have its own subtitle box position and width.
    Adding ?edit=1 to the URL enters edit mode: drag the subtitle box to move it, use the right handle to change the width, double-click to reset to the default position.
    The position is saved to that line's pos:{l,t,w} in script.json, as % of the panel (for subtitles inside a panel) or of the screen. ---------- */
  var CAPEDIT = /[?&]edit=1/.test(Q),
    CAPPOS = {},
    capSaveT = 0;
  try {
    CAPPOS = JSON.parse(localStorage.getItem("gbd_cappos") || "{}") || {};
  } catch (e) {}
  function capKey(o, ln) {
    return (o.src || o.id || "") + "|" + (ln.who || "") + "|" + String(ln.text || "").slice(0, 16);
  }
  function capApply(cap, pos) {
    cap.classList.add("placed");
    cap.style.left = pos.l + "%";
    cap.style.top = pos.t + "%";
    cap.style.width = pos.w + "%";
    cap.style.right = "auto";
    cap.style.bottom = "auto";
  }
  function capSave(o, ln, pos) {
    var base =
      (o.lines || []).filter(function (l) {
        return l === ln || (l.text === ln.text && (l.who || "") === (ln.who || ""));
      })[0] || ln;
    if (pos) {
      base.pos = pos;
      CAPPOS[capKey(o, ln)] = pos;
    } else {
      delete base.pos;
      delete CAPPOS[capKey(o, ln)];
    }
    try {
      localStorage.setItem("gbd_cappos", JSON.stringify(CAPPOS));
    } catch (e) {}
    var bd = document.getElementById("capbadge");
    if (bd) bd.textContent = "저장 중…";
    clearTimeout(capSaveT);
    capSaveT = setTimeout(function () {
      var copy = JSON.parse(JSON.stringify(SC));
      (copy.chars || []).forEach(function (c) {
        delete c.n;
      });
      fetch("/api/script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(copy),
      })
        .then(function (r) {
          if (bd)
            bd.textContent = r.ok ? "저장됨 (script.json)" : "서버 저장 실패 — 이 브라우저에만 임시 저장됨";
        })
        .catch(function () {
          if (bd) bd.textContent = "서버 저장 실패 — 이 브라우저에만 임시 저장됨";
        });
    }, 500);
  }
  function capEditInit(cap, o, ln) {
    if (!CAPEDIT) return;
    cap.classList.add("editable");
    document.body.classList.add("capedit");
    if (!document.getElementById("capbadge")) {
      var b = el("div", "capbadge");
      b.id = "capbadge";
      b.textContent = "자막 위치 편집: 끌어서 이동 · 오른쪽 손잡이로 너비 · 더블클릭=기본 위치";
      document.body.appendChild(b);
    }
    var rz = el("i", "rz");
    cap.appendChild(rz);
    function metrics() {
      var h = cap.parentNode.getBoundingClientRect(),
        c = cap.getBoundingClientRect();
      return {
        h: h,
        c: c,
        l: ((c.left - h.left) / h.width) * 100,
        t: ((c.top - h.top) / h.height) * 100,
        w: (c.width / h.width) * 100,
      };
    }
    function drag(ev, mode) {
      ev.preventDefault();
      ev.stopPropagation();
      var m = metrics(),
        x0 = ev.clientX,
        y0 = ev.clientY,
        pos = { l: m.l, t: m.t, w: m.w };
      capApply(cap, pos);
      function mv(e) {
        var dx = ((e.clientX - x0) / m.h.width) * 100,
          dy = ((e.clientY - y0) / m.h.height) * 100;
        if (mode === "move") {
          pos.l = Math.round((m.l + dx) * 10) / 10;
          pos.t = Math.round((m.t + dy) * 10) / 10;
        } else {
          pos.w = Math.max(12, Math.round((m.w + dx) * 10) / 10);
        }
        capApply(cap, pos);
      }
      function up() {
        removeEventListener("mousemove", mv);
        removeEventListener("mouseup", up);
        capSave(o, ln, { l: pos.l, t: pos.t, w: pos.w });
      }
      addEventListener("mousemove", mv);
      addEventListener("mouseup", up);
    }
    cap.addEventListener("mousedown", function (e) {
      if (e.target === rz) return;
      drag(e, "move");
    });
    rz.addEventListener("mousedown", function (e) {
      drag(e, "size");
    });
    cap.addEventListener("dblclick", function (e) {
      e.stopPropagation();
      cap.classList.remove("placed");
      cap.style.left = cap.style.top = cap.style.width = cap.style.right = cap.style.bottom = "";
      capSave(o, ln, null);
    });
  }
  async function cut0(o, my) {
    var ep = EPOCH;
    if (my !== run) return;
    LI = 0;
    var CAPBY = {};
    if (o.pageCap && root.getAttribute("data-op") === "1")
      cv.querySelectorAll(".pcs").forEach(function (p) {
        if (p.classList.contains("figbox")) {
          p.style.transition = "opacity .3s";
          p.style.opacity = 0;
          setTimeout(function () {
            p.remove();
          }, 350);
          return;
        }
        p.className = "pcs-old";
        setTimeout(function () {
          p.remove();
        }, 450);
      }); /* when moving on to the next scene, the previous scene's speech bubbles are removed */
    if (!match(o.when)) return "skip"; /* condition for the whole cut */
    var lines = resolveLines(o.lines);
    if ((o.lines || []).length && !lines.length && !o.profile && !o.mark && !o.card)
      return "skip"; /* if none of the lines match the condition, the cut is skipped */
    var pgKeep = !!(o.pageKey && PG.key === o.pageKey && PG.layer);
    var oldLayer =
      !pgKeep && PG.cur && PG.cur.isConnected
        ? PG.cur
        : null; /* when the page changes, the previous page fades away slowly instead of cutting off abruptly */
    scene(o.scene || "cine");
    var bgl = bg(o.id, o.desc, o.src);
    if (o.panels && o.panels.length) pagePrep(o, bgl, pgKeep);
    else {
      PG.key = null;
      PG.layer = null;
      PG.cur = null;
    }
    if (oldLayer) {
      oldLayer.classList.add("leaving");
      cv.appendChild(oldLayer);
      void oldLayer.offsetWidth;
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          oldLayer.style.opacity = 0;
        });
      });
      PG.leaving = true;
      setTimeout(function () {
        oldLayer.remove();
        PG.leaving = false;
      }, 750);
    }
    var shaded = false,
      fxMode = o.top ? "up" : "dn";
    if (o.step > 0)
      setHud(CH[S.ci]); /* after a character has been chosen, the top-left profile is always shown */
    if (lines.length && !+o.lead && !(+lines[0].delay > 0) && !o.profile && !o.mark) {
      fxSet(fxMode);
      shaded = true;
    } /* a cut where the subtitle appears right away: carries over the previous cut's gradient as is */
    var pnlEarly = o.pageEnd ? mkPanels(o, bgl, pgKeep) : null;
    if (pnlEarly)
      pnlEarly(0); /* a cut that closes the page folds it immediately without waiting for the picture */
    if (bgl.ready) {
      await G(
        Promise.race([
          Promise.all([bgl.ready, o.cross && o.cross.src ? pre(o.cross.src) : 0]),
          new Promise(function (r) {
            setTimeout(r, 5000);
          }),
        ]),
        ep,
      );
      if (my !== run) return;
    } /* start lines and effects after the image has appeared */
    var pnlStep = pnlEarly || mkPanels(o, bgl, pgKeep);
    if (o.cross && o.cross.src) crossfx(o.cross, bgl, my); /* image A / B alternating effect */
    if (o.mark) {
      /* Ending: the image and the ending name appear first, then the story continues */
      fxSet("", true);
      root.setAttribute("data-title", "1");
      if (o.mark.tru) {
        var bl = el("div", "trbloom");
        cv.appendChild(bl);
        setTimeout(function () {
          bl.remove();
        }, 6200);
      } /* true ending: a warm light spreads and then settles */
      if (!o.mark.tru)
        setTimeout(function () {
          ui("ending", "");
        }, 200); /* the true ending has no entrance sound (only its theme music) */
      /* the true-ending title no longer plays the boom (boom() is kept, unused) */
      var mk = el(
        "div",
        "endmark intro" + (o.mark.tru ? " tru" : ""),
        '<div class="id">' + esc(o.mark.id) + "</div><h2>" + esc(o.mark.name) + "</h2>",
      );
      cv.appendChild(mk);
      await G(
        new Promise(function (r) {
          var t = setTimeout(fin, o.mark.tru ? 4600 : 3600);
          function fin() {
            clearTimeout(t);
            onNext = null;
            BACKFN = null;
            r();
          }
          onNext = fin;
          BACKFN = fin;
        }),
        ep,
      );
      if (my !== run) return; /* skipped when pressed */
      root.removeAttribute("data-title");
      mk.classList.add("out");
      await G(
        new Promise(function (r) {
          setTimeout(r, 900);
        }),
        ep,
      );
      mk.remove();
      if (my !== run) return;
      if (!lines.length) return; /* a title-card-only cut (multi-cut true ending): go straight on to the next cut */
    }
    if (WARM !== S.ci) {
      WARM = S.ci;
      warm(CH[S.ci]);
    }
    var tap = el("div", "tap");
    cv.appendChild(tap);
    var hit = el("div", "hit", "▼");
    cv.appendChild(hit);
    tap.addEventListener("click", function () {
      if (root.hasAttribute("data-itemlock")) return;
      /* the opening (test): a tap shows the next line; holding to fast-forward is off. Other data-op sequences (true endings) are unchanged */
      if (root.getAttribute("data-op") === "1") {
        if (!window.__gbdOpTap || Date.now() - (window.__gbdLineT || 0) < 450) return;
      }
      if (onNext) onNext();
    });
    function typeText(tx, full, ms) {
      if (SKIP)
        return Promise.resolve(
          "skip",
        ); /* Typed one character at a time from the centre: line-break positions are measured first, and each line widens to both sides while staying centred. Pressing completes that line immediately; one more press is needed to advance */
      return new Promise(function (res) {
        var lines = [],
          tn = tx.firstChild;
        try {
          var prev = null,
            st = 0,
            rg = document.createRange();
          for (var i = 0; i < full.length; i++) {
            rg.setStart(tn, i);
            rg.setEnd(tn, i + 1);
            var rc = rg.getClientRects()[0];
            if (!rc) continue;
            if (prev !== null && rc.top > prev + 6) {
              lines.push(full.slice(st, i));
              st = i;
            }
            prev = rc.top;
          }
          lines.push(full.slice(st));
        } catch (e) {
          lines = [full];
        }
        lines = lines.map(function (l) {
          return l.replace(/\s+$/, "").replace(/^[ \t]+/, "");
        });
        if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return res("done");
        tx.textContent = "";
        var els = lines.map(function (l) {
          var d = el("div", "ln");
          tx.appendChild(d);
          return d;
        });
        var seq = [];
        lines.forEach(function (l, k) {
          Array.from(l).forEach(function (ch) {
            seq.push([k, ch]);
          });
        });
        var n = 0,
          t = 0,
          fin = false,
          got = lines.map(function () {
            return "";
          });
        function end(v) {
          if (fin) return;
          fin = true;
          clearTimeout(t);
          onNext = null;
          BACKFN = null;
          res(v);
        }
        function step() {
          if (fin) return;
          if (n >= seq.length) return end("done");
          var q = seq[n++];
          got[q[0]] += q[1];
          els[q[0]].textContent = got[q[0]];
          if (q[1] !== " " && q[1] !== "\n") tick();
          var nq = seq[n];
          t = setTimeout(
            step,
            /[.!?…]/.test(q[1]) ? (nq && nq[1] === q[1] ? ms : ms * 6) /* a run of dots ("...") types straight through */ : /[,，]/.test(q[1]) ? ms * 3 : q[1] === " " ? 0 : ms,
          );
        }
        onNext = function () {
          end("skip");
        };
        BACKFN = function () {
          end("back");
        };
        setPrev(true, CANBACK || LI > 0);
        step();
      });
    }
    function hold(ms, showHit) {
      if (SKIP) return Promise.resolve();
      window.__gbdLineT = Date.now();
      return new Promise(function (res) {
        var t = ms
          ? setTimeout(function () {
              go(false);
            }, ms)
          : 0;
        function go(byTap) {
          clearTimeout(t);
          /* opening, tap-to-next: the narration stops the instant the player taps; the next line restarts it from its own start */
          if (byTap === true && window.__gbdOpTap && root.getAttribute("data-op") === "1") {
            segStop();
            clearTimeout(BELLT);
            FFPEND = true;
          }
          hit.classList.remove("on");
          onNext = null;
          BACKFN = null;
          res();
        }
        if (showHit) hit.classList.add("on");
        onNext = function () {
          go(true);
        };
        BACKFN = function () {
          clearTimeout(t);
          hit.classList.remove("on");
          onNext = null;
          BACKFN = null;
          res("back");
        };
        setPrev(true, CANBACK || LI > 0);
      });
    }
    if (o.sfx) sfx(o.sfx);
    if (o.lead && (await G(hold(o.lead, false), ep)) === "back") return "back";
    if (o.profile) {
      var p = o.profile,
        d = showCard(
          frame(p.img, "sm") +
            '<div class="pn">' +
            esc(p.name) +
            '</div><div class="pr">' +
            esc(p.role) +
            "</div>",
        );
      var pr = await G(hold(0, true), ep);
      d.remove();
      if (pr === "back") return "back";
    }
    var HCB = { x0: 0.369, x1: 0.631, y0: 0.172, y1: 0.828 }; /* the closed envelope's area inside the 3D canvas (fractions) - taps outside it do nothing */
    var HCS = 0.82,
      HCTY = 0; /* closed envelope display scale / vertical nudge (same as .itm.desk.hc .itm-desk in game.css) - sized to match the Emma desk envelope */
    var HCG = { x: 0.5, y: 0.2 }; /* hint ring position on the envelope (fraction of the 3D canvas) */
    async function showItem(it) {
      /* Item: the screen darkens, the item appears, and its name and description show beside it. Pressing closes it */
      var md = it.model === "desk",
        hc = /^hc-/.test(it.model || ""),
        m3 = it.model === "envelope";
      if (md) {
        try {
          await G(import("./media/desk/desk-experience.js?v=en"), ep);
        } catch (e) {
          md = false;
        }
      }
      if (hc) {
        try {
          await G(import("./media/hc/document-experience.js?v=clip"), ep);
        } catch (e) {
          hc = false;
        }
      } /* hc-russo / hc-seoyeon: Humanoid Company document envelope (3D), shown like the desk item */
      var dsk = md || hc;
      if (m3) {
        try {
          await G(import("./media/envelope/envelope-experience.js"), ep);
        } catch (e) {
          m3 = false;
        }
      } /* 3D envelope (test): can be dragged to rotate and pressed to open */
      var realH =
        KIOSK || it.real === false
          ? ""
          : '<div class="itm-real"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 2.5h7l3 3v12H5z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M8 10h5M8 13h5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg><span>전시에서는 이 서류들을 실물로 직접 볼 수 있어요.</span></div>';
      var ipic = m3
        ? '<envelope-opening class="itm-3d" asset-base="media/envelope/assets/"></envelope-opening>'
        : it.img
          ? '<img src="' + esc(it.img) + '" alt="">'
          : '<svg viewBox="0 0 240 190" role="img" aria-label="' +
            esc(it.name || "") +
            '"><rect class="i1" x="22" y="64" width="196" height="112" rx="4"/><rect class="i2" x="48" y="26" width="144" height="86" rx="3"/><circle class="i3" cx="120" cy="69" r="26"/><text x="120" y="78" text-anchor="middle" class="i4">₩</text><path class="i5" d="M22 64 L120 134 L218 64 L218 176 L22 176 Z"/><path class="i6" d="M22 64 L120 134 L218 64"/></svg>';
      var idv = el(
        "div",
        "itm",
        '<div class="itm-dim"></div><div class="itm-in"><div class="itm-pic">' +
          ipic +
          '</div><div class="itm-tx">' +
          (it.tag == null
            ? '<div class="itm-k">획득</div>'
            : it.tag
              ? '<div class="itm-k">' + esc(it.tag) + "</div>"
              : "") +
          '<div class="itm-nm">' +
          esc(it.name || "") +
          "</div><p>" +
          esc(it.desc || "").replace(/\n/g, "<br>") +
          "</p>" +
          (it.real && !dsk ? realH : "") +
          (m3
            ? '<div class="itm-h">봉투를 눌러 열어 보세요<br>끌어서 돌려 보고, 바깥을 누르면 다음으로</div>'
            : "") +
          "</div></div>",
      );
      if (m3) idv.classList.add("m3");
      function dEx() {
        /* the 3D document object of the current item (desk scene or standalone envelope) */
        return hc ? dk.exp : dk.desk && dk.desk.items && dk.desk.items.document;
      }
      if (dsk) {
        idv.classList.add("desk");
        if (hc) idv.classList.add("hc");
        idv.innerHTML = '<div class="itm-dim"></div>';
        var dk = document.createElement(hc ? "document-envelope" : "guilty-desk");
        dk.className = "itm-desk";
        if (hc) {
          dk.setAttribute("asset-base", "media/hc/" + it.model.slice(3) + "/assets/");
          dk.setAttribute("no-seal", "");
          dk.setAttribute("flap-style", "peel");
          dk.options = { pixelRatioCap: 1.6, sound: false, zoomRange: [1, 1], clickToPlay: false, orbit: false, envelopeFill: 0.78 * HCS }; /* orbit:false -> no drag-rotate, no wheel / pinch zoom (the paper can still be pressed to flutter) */
        } else {
          dk.setAttribute("asset-base", "media/desk/assets/");
          /* no zoom-in when the envelope is pressed: the document already rests at the "focused" position, and the focus move takes (almost) no time, so it opens right away */
          dk.options = { pixelRatioCap: 1.6, focusDur: 0.001, layout: { document: { x: 0, y: 0, z: 0.3, rot: 0 } } };
        }
        idv.appendChild(dk);
        /* while the document is sliding out of the envelope (state "playing") the paper cannot be pressed / dragged: swallow the pointer events before the 3D canvas gets them */
        ["pointerdown", "pointermove", "pointerup", "click", "touchstart", "mousedown"].forEach(function (evn) {
          dk.addEventListener(
            evn,
            function (e) {
              var dq = hc ? dk.exp : dk.desk && dk.desk.items && dk.desk.items.document;
              if (dq && dq.state === "playing") {
                e.stopPropagation();
                e.stopImmediatePropagation();
              }
            },
            true,
          );
        });
        idv.appendChild(el("div", "itm-dh", "봉투를 눌러 열어 보세요"));
        idv.appendChild(
          el(
            "div",
            "itm-tx itm-dtx",
            '<div class="itm-nm">' +
              esc(it.name || "") +
              "</div><p>" +
              esc(it.desc || "").replace(/\n/g, "<br>") +
              "</p>" +
              realH,
          ),
        );
        var gl = el("div", "itm-glint");
        idv.appendChild(gl);
        root.setAttribute("data-itemlock", "1");
        var gT0 = performance.now(),
          pAct = false,
          pFl = false,
          pst = "idle";
        idv.addEventListener("pointerdown", function (e) {
          gT0 = performance.now();
          gl.classList.remove("on");
          var dc5 = dEx();
          if (idv.__opened && dc5 && dc5.overSheet && dc5.overSheet(e.clientX, e.clientY))
            paperSfx("flap"); /* only when the paper is pressed (the envelope makes no sound) */
        }); /* if not pressed for 2 seconds, the seal sparkles as a hint / pressing the document plays a flutter sound */
        (function () {
          /* before opening, the seal glows softly to show where to press / once opened the hint disappears, and when fully open the document moves left and the description shows on the right */
          function tick() {
            if (!idv.isConnected) return;
            var d3 = hc ? dk.exp : dk.desk,
              dd = dEx();
            if (!hc && d3 && d3.active && !pAct) {
              pAct = true; /* Emma's desk: the wax seal breaks the moment the document is opened (that desk keeps the item state at "idle", it only sets .active) */
              paperSfx("seal");
              paperSfx("rustle");
            }
            if (dd && dd.tl && !pFl && dd.tl.time && dd.tl.time() > 0.2 && dd.tl.time() >= ((dd.o && dd.o.timing && dd.o.timing.extract) || 1.4)) {
              pFl = true; /* default for every document: the flutter sound as the paper slides out of the envelope */
              paperSfx("flutter");
            }
            if (dd && dd.state !== pst) {
              if (hc && pst === "idle" && dd.state === "playing") {
                paperSfx("creak"); /* only when it starts to open (glued flap = sticky peel) */
                paperSfx("rustle");
                paperSfx("draw");
              }
              if (hc && dd.state === "done") paperSfx("unfold"); /* Emma's desk gets only the one clean seal snap, none of the long peeling / unfolding sounds */
              pst = dd.state;
            }
            if (dd && dd.state === "done") {
              idv.classList.add("opened");
              root.removeAttribute("data-itemlock");
            }
            idv.__opened = idv.classList.contains("opened");
            if (dd && ((d3 && d3.active) || dd.state !== "idle")) {
              idv.classList.add("started");
              gl.classList.remove("on");
            } else if (hc && dd && performance.now() - gT0 >= 2000) {
              /* no wax seal on these envelopes: the hint ring sits on the flap's left corner, where it starts to peel */
              var hs = Math.round(dk.offsetHeight * 0.097 * HCS);
              gl.style.width = gl.style.height = hs + "px";
              gl.style.margin = -hs / 2 + "px 0 0 " + -hs / 2 + "px";
              /* the canvas is shown at HCS scale (centered, nudged down by HCTY), so the ring position is scaled the same way */
              gl.style.left = dk.offsetLeft + dk.offsetWidth / 2 + (dk.offsetWidth * HCG.x - dk.offsetWidth / 2) * HCS + "px";
              gl.style.top = dk.offsetTop + dk.offsetHeight * (0.5 + HCTY) + (dk.offsetHeight * HCG.y - dk.offsetHeight / 2) * HCS + "px";
              gl.classList.remove("on"); /* Seoyeon / Russo envelopes: the pulsing hit-point hint ring is not shown (the text hint stays) */
            } else if (dd && dd.sealGroup && d3.camera && performance.now() - gT0 < 2000) {
              gl.classList.remove("on");
            } else if (dd && dd.sealGroup && d3.camera) {
              var v = dd.sealGroup.position.clone();
              dd.sealGroup.getWorldPosition(v);
              v.project(d3.camera);
              var gs = Math.round(dk.offsetHeight * 0.097);
              gl.style.width = gl.style.height = gs + "px";
              gl.style.margin = -gs / 2 + "px 0 0 " + -gs / 2 + "px";
              gl.style.left = ((v.x + 1) / 2) * dk.offsetWidth + "px";
              gl.style.top = ((1 - v.y) / 2) * dk.offsetHeight + "px";
              gl.classList.add("on");
            }
            requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        })();
        /* start after it is attached to the screen */ var nxl = document.querySelector("#prevbtn .nx2"),
          nxt = nxl && nxl.firstChild;
        if (nxt && nxt.nodeType === 3) {
          idv.__rest = function () {
            root.removeAttribute("data-itemlock");
            nxt.nodeValue = "화면을 눌러 다음";
          };
        }
      }
      function hcOnEnv(de, x, y) {
        /* ray-cast the click against the 3D envelope (works for any tilt / position) */
        try {
          var r = dk.getBoundingClientRect();
          if (!de._ray || !de.envelope) return false;
          de._ray.setFromCamera({ x: ((x - r.left) / r.width) * 2 - 1, y: -((y - r.top) / r.height) * 2 + 1 }, de.camera);
          return de._ray.intersectObject(de.envelope, true).length > 0;
        } catch (err) {
          return false;
        }
      }
      if (hc) {
        /* opening starts only when the envelope itself is tapped (not a drag, not the empty area around it) */
        var hcDown = null;
        dk.addEventListener("pointerdown", function (e) {
          hcDown = { x: e.clientX, y: e.clientY };
        });
        dk.addEventListener("pointerup", function (e) {
          var de = dEx();
          if (!hcDown || !de || de.state !== "idle") return;
          if (Math.abs(e.clientX - hcDown.x) + Math.abs(e.clientY - hcDown.y) > 8) return;
          var r = dk.getBoundingClientRect(),
            fx = (e.clientX - r.left) / r.width,
            fy = (e.clientY - r.top) / r.height;
          if (fx > HCB.x0 && fx < HCB.x1 && fy > HCB.y0 && fy < HCB.y1) de.play();
        });
      }
      cv.appendChild(idv);
      ui("swell");
      idv.addEventListener("click", function (e) {
        if (hc) {
          if (!idv.__opened) return;
          var de = dEx();
          /* once opened, pressing the paper OR the envelope does nothing; only the empty area advances */
          if (de && de.overSheet && (de.overSheet(e.clientX, e.clientY) || hcOnEnv(de, e.clientX, e.clientY))) return;
        }
        if (md) {
          var d4 = dk && dk.desk;
          if (!idv.__opened) return;
          /* before opening, pressing outside does not advance */ if (
            d4 &&
            d4._pick &&
            d4._pick(e.clientX, e.clientY)
          )
            return;
        }
        /* anywhere other than the envelope / document advances to the next */ if (
          m3 &&
          e.target.closest &&
          e.target.closest("envelope-opening")
        )
          return;
        if (onNext) onNext();
      }); /* anywhere on the item screen advances to the next */
      await G(
        new Promise(function (r) {
          setTimeout(r, 1900);
        }),
        ep,
      );
      if (my !== run) {
        if (idv.__rest) idv.__rest();
        idv.remove();
        return "gone";
      }
      var ir = await G(hold(0, true), ep);
      if (idv.__rest) idv.__rest();
      idv.classList.add("out");
      await G(
        new Promise(function (r) {
          setTimeout(r, 520);
        }),
        ep,
      );
      idv.remove();
      return ir === "back"
        ? "back"
        : ""; /* after the item has fully disappeared, the next line is typed out */
    }
    if (o.item) {
      var ir0 = await G(showItem(o.item), ep);
      if (ir0 === "back") return "back";
      if (ir0 === "gone") return;
    }
    for (var i = 0; i < lines.length; i++) {
      if (my !== run) return;
      if (SKIP) {
        logSkipped(lines.slice(i));
        return "skip";
      }
      var pgChanged = pnlStep ? pnlStep(i) : false;
      LI = i;
      var ln = lines[i],
        comic = !!(o.pageCap && root.getAttribute("data-op") === "1"),
        old = comic ? null : cv.querySelector(".cap");
      hit.classList.remove("on");
      cv.appendChild(hit);
      /* temporarily set the ▶ aside without deleting it */ if (old) old.remove();
      if (comic) {
        Object.keys(CAPBY).forEach(function (k) {
          if (+k > i && CAPBY[k]) {
            CAPBY[k].classList.add("pre");
            CAPBY[k].querySelector(".tx").textContent = "";
          }
        });
      } /* comic style: the previous line's speech bubble stays; it is removed only when going back */
      var sfxEarly = false;
      if (ln.sfxFirst) {
        /* sfxFirst: the sound (and vibration) plays first with NO subtitle on screen (the previous one was removed above); the text comes up after ln.delay ms or on a click */
        sfxEarly = true;
        sfxStop();
        if (ln.sfx) sfxStart(ln.sfx, +VX(ln, "sfxDelay") || 0, !!ln.sfxKeep);
        if (ln.fx === "vib") vib();
      }
      if (+ln.delay > 0 && (await G(hold(+ln.delay, false), ep)) === "back") {
        if (i > 0) {
          i -= 2;
          continue;
        }
        return "back";
      } /* time during which only the image is shown before this line appears (pressing skips it) */
      if (my !== run) return;
      if (pgChanged && o.pageCap && (await G(hold(comic ? 1100 : 1100, false), ep)) === "back") {
        if (i > 0) {
          i -= 2;
          continue;
        }
        return "back";
      } /* wait while the panel unfolds, then show the subtitle */
      if (my !== run) return;
      if (!shaded) {
        shaded = true;
        fxSet(fxMode);
      }
      var mono = ln.kind === "nar" && !!ln.who;
      /* monologue: what the character says inside their head - without photo or name */ var psrc = "";
      if (psrc) {
        await G(
          Promise.race([
            pre(psrc),
            new Promise(function (r) {
              setTimeout(r, 1500);
            }),
          ]),
          ep,
        );
        if (my !== run) return;
      } /* show it together with the name and line once the profile photo is ready */
      var cap,
        nm,
        tx,
        body,
        pre = comic && CAPBY[i];
      function mkCap(l, i2) {
        var m2 = l.kind === "nar" && !!l.who,
          c = el(
            "div",
            "cap " +
              (l.kind || "") +
              (m2 ? " mono" : "") +
              (o.right ? " right" : "") +
              (o.top ? " top" : "") +
              (o.capBox ? " box" : "") +
              (i2 === 0 ? " first" : ""),
          ),
          n = el("span", "nm"),
          t = el("span", "tx"),
          b = el("div", "body");
        n.textContent = l.kind === "hook" || m2 ? "" : l.who || "";
        b.appendChild(n);
        b.appendChild(t);
        c.appendChild(b);
        return c;
      }
      if (comic && !pre && PG.act && PG.act.parentNode) {
        /* first build a rectangular block that holds all the remaining lines of this cut: its width and height are fixed from the start and the characters appear inside it */
        var blk = el("div", "pcs"),
          FB = lines[i].box; /* box:[x,y,w] = a subtitle box placed in stage pixels (from the Figma storyboard); plain:true = no box, text only */
        blk.style.width = "max-content";
        blk.style.maxWidth = Math.min((PG.act._w != null ? PG.act._w : PG.act.offsetWidth) - 40, 640) + "px";
        if (FB) {
          blk.classList.add("figbox");
          if (lines[i].plain) blk.classList.add("plain");
          if (lines[i].bt) blk.classList.add("bt-" + lines[i].bt); /* box kind from the storyboard: d = ivory (dialogue), n = pale blue (narration / AI), news = ivory + accent text */
          if (lines[i].fw === "heavy") blk.classList.add("heavy");
          blk.style.left = FB[0] + "px";
          blk.style.top = FB[1] + "px";
          blk.style.maxWidth = "none";
          cv.appendChild(blk);
        } else PG.act.appendChild(blk);
        var mk = [];
        for (var j = i; j < (FB ? i + 1 : lines.length); j++) {
          /* a line with its own box (FB) gets a block of its own, so every box of the storyboard keeps its own position */
          var pc = mkCap(lines[j], j);
          pc.classList.add("incap", "pre");
          pc.querySelector(".tx").textContent = String(lines[j].text || "");
          blk.appendChild(pc);
          mk.push([j, pc]);
        }
        if (FB && LANG === "en") {
          /* English: the Korean box widths do not fit English text, so the box hugs its text (wraps only at the stage edge) */
          blk.classList.add("hug");
          blk.style.width = "max-content";
          blk.style.maxWidth = Math.max(300, Math.min(FB[2] ? 1600 : 900, 1600 - FB[0] - 40)) + "px";
        } else if (FB && FB[2]) blk.style.width = FB[2] + "px";
        else blk.style.width = Math.ceil(blk.getBoundingClientRect().width / (cv.getBoundingClientRect().width / 1600 || 1)) + "px";
        if (!blk.classList.contains("hug")) blk.style.maxWidth = ""; /* fit the width to the longest line */
        mk.forEach(function (q) {
          q[1].style.height = q[1].offsetHeight + "px";
          q[1].querySelector(".tx").textContent = "";
          CAPBY[q[0]] = q[1];
        });
        pre = CAPBY[i];
      }
      if (pre) {
        cap = pre;
        cap.classList.remove("pre");
        if (comic) cap.classList.add("in"); /* opening: the box and its text come in together as one piece */
        body = cap.querySelector(".body");
        nm = cap.querySelector(".nm");
        tx = cap.querySelector(".tx");
      } else {
        cap = el(
          "div",
          "cap " +
            (ln.kind || "") +
            (mono ? " mono" : "") +
            (o.right ? " right" : "") +
            (o.top ? " top" : "") +
            (o.capBox ? " box" : "") +
            (i === 0 ? " first" : ""),
        );
        nm = el("span", "nm");
        tx = el("span", "tx");
        body = el("div", "body");
      }
      var src =
          comic || mono || ln.fx === "chat" /* chat bubbles (the father's and Seoyeon's replies) never get the bottom-left speaker profile */
            ? ""
            : speakerImg(ln),
        cav =
          cv.querySelector(
            ".cav",
          ); /* in a character's story (except the opening) the speaker's photo goes on the left */ /* the profile stays at a fixed position regardless of the number of lines, and stays as is if it is the same person */
      if (!src) {
        if (cav) cav.remove();
        cav = null;
      } else {
        if (cav && cav.dataset.src !== src) {
          cav.remove();
          cav = null;
        }
        if (!cav) {
          if (CAV.el && CAV.src === src && !CAV.el.dataset.bad) cav = CAV.el;
          else {
            cav = avatarEl(src);
            CAV.el = cav;
            CAV.src = src;
          }
          if (cav) {
            cav.classList.add("cav");
            cav.dataset.src = src;
            cv.appendChild(cav);
          }
        }
        if (cav) {
          cav.classList.toggle("right", !!o.right);
          cav.classList.toggle("top", !!o.top);
        }
        if (cav && cap.classList.contains("first")) {
          cav.classList.remove("first");
          void cav.offsetWidth;
          cav.classList.add("first");
        }
      }
      if (cav) cap.classList.add("hasav");
      nm.textContent = ln.kind === "hook" || mono ? "" : ln.who || "";
      if (!pre) {
        body.appendChild(nm);
        body.appendChild(tx);
        cap.appendChild(body);
        if (o.pageCap && PG.act && PG.layer && PG.act.parentNode) {
          cap.classList.add("incap");
          PG.act.appendChild(cap);
        } else cv.appendChild(cap);
      } /* pageCap: the subtitle goes inside the panel of the one speaking */
      if (i === 0 && VX(o, "voice")) segStart(VX(o, "voice"), VX(o, "vk"));
      if (ln.vOff) SEGSRC = null; /* this line has no recorded audio */
      if ((i === 0 && VX(o, "voice")) || VX(ln, "voice")) SEGPREV = 0; /* a new audio file starts here */
      LSTART = SEGPREV;
      if (+VX(ln, "vTo") > 0) SEGPREV = +VX(ln, "vTo");
      LFX = ln.fx || "";
      LAT = LSTART;
      LT0 = performance.now();
      TKOP = !!ln.tick;
      if (ln.fx === "rise") cap.classList.add("rise"); /* the text slowly rises into place */
      clearTimeout(BELLT);
      var bellMs = 0;
      if (ln.fx === "bell") {
        /* the doorbell rings after the narration of this line has finished, still within this cut */
        bellMs =
          SEG && SEG.a.duration > 0
            ? Math.max(0, (SEG.a.duration - SEG.a.currentTime) * 1000) + 500
            : SEGSRC && SEGDUR[SEGSRC] > 0
              ? Math.max(0, (SEGDUR[SEGSRC] - LSTART) * 1000) + 500
              : 0; /* while fast-forwarding there is no audio object: use the file length measured at the start of the opening */
        if (ln.sfx !== "doorbell") BELLT = setTimeout(doorbell, bellMs); /* a recorded doorbell on this line replaces the synthesized one (the wait below stays) */
      }
      if (VX(ln, "voice")) segStart(VX(ln, "voice"), VX(ln, "vk"));
      LVTO = +VX(ln, "vTo") > 0 ? +VX(ln, "vTo") : 0;
      /* tap-to-next in the opening: the previous line's narration is cut off and the narration jumps to where this line starts */
      if (window.__gbdOpTap && SEG && !VX(ln, "voice") && !window.__gbdFF) {
        if (ln.vOff) segStop();
        else if (SEG.a.currentTime < LSTART - 0.15) ffResume(LSTART);
      }
      if (FFPEND && !window.__gbdFF) {
        FFPEND = false;
        if (!SEG && SEGSRC && !ln.vOff) ffResume(LSTART);
      }
      if (ln.fx === "thud") {
        var doThud = function () {
          thud();
          if (!ln.noshake) shake();
        };
        if (+VX(ln, "fxDelay") > 0) setTimeout(doThud, +VX(ln, "fxDelay")); /* fxDelay: the impact lands this many ms after the line appears */
        else doThud();
      }
      if (ln.fx === "ring") {
        if (!ln.sfx) phone(); /* a recorded ring on this line replaces the synthesized ring */
        if (o.phone) phoneModal();
      } else if (!o.phone) phoneStop(); /* the next line after the ring: the ringing is cut off */
      if (!sfxEarly) {
        sfxStop(); /* the previous log's effect ends when this one starts */
        if (ln.sfx) sfxStart(ln.sfx, +VX(ln, "sfxDelay") || 0, !!ln.sfxKeep);
        if (ln.fx === "vib") vib();
      }
      if (ln.fx === "ping") smsPing(); /* notification sound only (no banner) */
      var chatN = chatShow(lines, i); /* chat bubbles of this cut so far (stay on screen across the lines that follow) */
      if (ln.fx === "chat") {
        smsHide();
        cap.classList.add("smsln");
      } else if (ln.fx === "sms") {
        smsShow(ln);
        cap.classList.add("smsln");
      } else smsHide();
      var cpos = ln.pos || CAPPOS[capKey(o, ln)];
      if (cpos) capApply(cap, cpos);
      capEditInit(cap, o, ln);
      hit.className = "hit nx";
      hit.textContent = "";
      var full = String(ln.text || "");
      tx.textContent = full; /* typewriter that spreads out from the centre */
      if (PLAYING)
        histAdd({
          who: ln.kind === "hook" || mono ? "" : ln.who || "",
          text: full,
          mono: mono,
          ai: ln.kind === "ai",
        });
      TK.voice = voiceFor(mono ? "" : ln.who, ln.kind);
      var tr =
        ln.fx === "sms" || ln.fx === "chat"
          ? await G(
              new Promise(function (r) {
                setTimeout(
                  function () {
                    r("done");
                  },
                  ln.fx === "chat" ? (ln.chatMs != null ? +ln.chatMs : 1500 + Math.min(2, Math.max(0, (chatN || 1) - 1)) * 1300) /* chatMs: wait after this chat line before the next line */ : 900,
                );
              }),
              ep,
            )
          : comic && !ln.tick
            ? "done" /* opening: no typewriter (only lines marked tick:true, the news flash, are typed) */
            : (ln.tick &&
                ((tx.style.visibility = "hidden") /* the full text must not show while the box is still fading in */,
                (cap.style.visibility = "hidden") /* ...and neither must the empty box (it is as wide as the full text and used to flash up, vanish, then come back small when typing began) */,
                await G(new Promise(function (r) { setTimeout(r, 500); }), ep),
                (tx.style.visibility = ""),
                (cap.style.visibility = ""),
                (cap.style.animation = "none"),
                void cap.offsetWidth,
                (cap.style.animation = "")),
              await G(typeText(tx, full, +ln.tms > 0 ? +ln.tms : comic ? (mono ? 38 : 26) : mono ? 52 : 38), ep)); /* tms: ms per character for this line */
      TKOP = false;
      TK.voice = null;
      if (my !== run) return;
      if (tr === "back") {
        if (i > 0) {
          i -= 2;
          continue;
        }
        return "back";
      }
      var lm = /^([\s\S]*?)(\S+)\s*$/.exec(
        full,
      ); /* bind the last word and the ▶ together so the ▶ never falls alone onto the next line */
      tx.textContent = "";
      if (lm) {
        tx.appendChild(document.createTextNode(lm[1]));
        var nw = el("span", "nw");
        nw.textContent = lm[2];
        nw.appendChild(hit);
        tx.appendChild(nw);
      } else {
        tx.textContent = full;
        tx.appendChild(hit);
      }
      var autoMs = +ln.ms || 0;
      if (comic)
        autoMs = Math.max(
          autoMs,
          1300 + full.length * 80,
        ); /* Opening (test): after finishing typing, it waits a reading time proportional to the character count, then advances automatically. Pressing advances immediately */
      if (ln.fx === "rise") autoMs = Math.max(autoMs, 4200);
      if (comic && /(\.\.\.|…)\s*$/.test(full) && ln.hold == null) autoMs = Math.min(autoMs, 900); /* a line that trails off with "..." flows straight into the next box (otherwise it sits there looking cut off) */
      if (ln.hold != null) autoMs = Math.max(0, +ln.hold) || 1; /* hold: ms the finished line stays before the next one (overrides the reading-time rule) */
      if (ln.fx === "chat") autoMs = Math.max(autoMs, 700); /* chat: once the bubbles (two per line) have been sent, the next log comes up by itself */
      if (SEG && +VX(ln, "vTo") > 0 && autoMs > 0)
        autoMs = Math.max(300, Math.round((+VX(ln, "vTo") - (SEG.a.currentTime > 0 ? SEG.a.currentTime : LSTART - 0.35)) * 1000)); /* advance when the narration reaches this line's end time */
      else if (!SEG && SEGSRC && +VX(ln, "vTo") > 0 && autoMs > 0)
        autoMs = Math.max(300, Math.round((+VX(ln, "vTo") - LSTART) * 1000)); /* no audio object (fast-forward / muted): keep the same pacing */
      if (ln.fx === "bell" && ln.sfx !== "doorbell") autoMs = bellMs + 2300; /* wait for the doorbell to ring out before the next cut */
      LAT = SEG && SEG.a.currentTime > 0 ? SEG.a.currentTime : LSTART;
      LT0 = performance.now();
      LHOLD = true;
      var holdRes = await G(o.phone && ln.fx === "ring" ? phoneHold(hit) : hold(autoMs, true), ep);
      LHOLD = false;
      if (holdRes === "back") {
        if (i > 0) {
          i -= 2;
          continue;
        }
        return "back";
      }
      if (ln.item) {
        hit.classList.remove("on");
        var ir1 = await G(showItem(ln.item), ep);
        if (ir1 === "gone") return;
        if (ir1 === "back") {
          if (i > 0) {
            i -= 1;
            continue;
          }
          return "back";
        }
      } /* item effect after this line ends */
    }
    sfxStop();
    smsHide();
    chatHide();
    if (!lines.length && !o.profile && (await G(hold(0, true), ep)) === "back") return "back";
  }
  /* Choice: N cards (mouse click) */
  function choose(o, my) {
    setPrev(false, false, true);
    BACKFN =
      null; /* Choice: lay the previous cut's image darkened and list the options top to bottom in the subtitle area (text only; on hover, the symbol logo + burgundy) */
    return new Promise(function (res) {
      if (my !== run) return;
      scene("cine"); /* the previous cut's picture stays on the ghost layer as the backdrop: it is not loaded a second time */
      fxSet("dn", false, true);
      if (o.step > 0) setHud(CH[S.ci]);
      var box = el("div", "choice game");
      var nth = /C2$/.test(o.id || "") ? 2 : 1;
      box.innerHTML =
        '<div class="cg-hd"><span class="cg-step">' +
        (LANG === "en" ? "Choice" : "선택") +
        " <b>" +
        nth +
        '</b> / 2</span><span class="cg-pips"><i class="' +
        (nth >= 1 ? "on" : "") +
        '"></i><i class="' +
        (nth >= 2 ? "on" : "") +
        '"></i></span></div><h2 class="q">' +
        esc(o.q) +
        "</h2>";
      var fast = SKIPJUMP; /* arrived by pressing Skip: no lock / anti-mash wait */
      SKIPJUMP = false;
      var row = el("div", "opts"),
        done = false,
        shownAt = Date.now();
      /* the buttons are shown but cannot be pressed while the player is still mashing the bottom-right quarter: locked if that quarter was pressed within 1.5 s before they appeared (for 1.6 s), and kept locked while it keeps being pressed after they appeared (until 0.9 s after the last press). Not applied after Skip */
      var zBefore = ZK1 && shownAt - ZK1 < 1500;
      function locked() {
        if (fast) return false;
        var n = Date.now();
        if (zBefore && n - shownAt < 1600) return true;
        return !!(ZK1 > shownAt - 1 && n - shownAt < 4000 && n - ZK1 < 900);
      }
      if (!fast && zBefore) row.classList.add("lock");
      var lockIv = setInterval(function () {
        if (done || !row.isConnected) return clearInterval(lockIv);
        row.classList.toggle("lock", locked());
        if (!row.getAnimations || !row.getAnimations({ subtree: true }).length) {
          var rr = row.getBoundingClientRect(),
            cr = cv.getBoundingClientRect();
          if (rr.width && cr.width)
            ZR = {
              l: (rr.left - cr.left) / cr.width,
              r: (rr.right - cr.left) / cr.width,
              t: (rr.top - cr.top) / cr.height,
              b: (rr.bottom - cr.top) / cr.height,
            };
        }
      }, 80);
      function pick(i) {
        if (done) return;
        if (locked()) return;
        done = true;
        histAdd({ sel: 1, text: String((o.options[i] && (o.options[i].label || o.options[i].say)) || "") });
        onNext = null;
        /* if the options are still sliding in (fast pick right after Skip, or a quick click), finish those entrance animations first: otherwise the chosen one leaves its animation at once while the others are still mid-entrance and they vanish at different moments */
        Array.prototype.forEach.call(row.children, function (bb) {
          if (bb.getAnimations)
            bb.getAnimations().forEach(function (an) {
              try {
                an.finish();
              } catch (e2) {}
            });
        });
        void row.offsetWidth; /* flush the style so every option starts its fade from its real (full) opacity */
        row.classList.add("picked");
        row.children[i].classList.add("chosen");
        if (nth === 2) {
          /* last branch: with no guide text, the screen sinks into a deep colour and then goes straight to the ending */
          root.setAttribute(
            "data-nolog",
            "1",
          ); /* hide the log button from right after choosing until the ending is over */
          box.classList.add("end");
          var bo = document.createElement("div");
          bo.id = "bo";
          document.body.appendChild(bo);
          void bo.offsetWidth;
          bo.classList.add("on");
          setTimeout(function () {
            res(i);
          }, 2100);
          return;
        }
        box.classList.add("fb");
        setTimeout(function () {
          res(i);
        }, 2600);
      }
      o.options.forEach(function (op, i) {
        var b = el(
          "button",
          "opt",
          '<span class="mk" aria-hidden="true"></span><span class="say">' +
            esc(op.label || op.say || "") +
            "</span>",
        );
        b.addEventListener("mouseenter", function () {
          if (done) return;
          ui("hover", i % 3);
        });
        b.addEventListener("click", function () {
          pick(i);
        });
        row.appendChild(b);
      });
      box.appendChild(row);
      if (nth !== 2) box.appendChild(el("div", "cg-fb", "이 선택은 기억될 것입니다."));
      cv.appendChild(box);
    });
  }

  function liftBo() {
    var b = document.getElementById("bo");
    if (!b) return;
    setTimeout(function () {
      b.classList.remove("on");
      setTimeout(function () {
        b.remove();
      }, 1300);
    }, 500);
  }
  function dropBo() {
    var b = document.getElementById("bo");
    if (b) b.remove();
  }
  /* ---------- Flow ---------- */
  function titleScreen() {
    /* first screen: opening image + Play / Settings */
    scene("title");
    prog("title");
    setBgm(
      (SC && SC.audio && SC.audio.title) || "media/audio/title_bgm.mp3",
    ); /* BGM for the waiting (first) screen: if the file is missing it silently moves on */
    var im = new Image();
    im.className = "bgimg";
    im.onload = function () {
      if (root.getAttribute("data-scene") === "title") showBg(im);
    };
    im.onerror = function () {
      backEl.className = "ph";
    };
    im.src = "media/common/frontpage_candidate1.webp"; /* new front page picture (16:10, cover-cropped to the 16:9 stage) */
    var _imerr = im.onerror;
    im.onerror = function () {
      im.onerror = _imerr;
      im.src = "media/common/front_page.png";
    };
    fxSet("dn");
    var box = el(
      "div",
      "title",
      '<div class="ttl"><h1>So Who’s<br>Responsible?</h1>' +
        (LANG === "en" ? "" : "<p>그래서, 누가 책임질건데?</p>") +
        '</div><div class="btns"></div>',
    );
    var row = box.querySelector(".btns");
    cv.appendChild(box);
    return new Promise(function (res) {
      var p = el("button", "tbtn", "플레이"),
        s = el("button", "tbtn tgear", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>');
      s.setAttribute("aria-label", LANG === "en" ? "Settings" : "설정"); /* same gear icon as the in-game settings button */
      var started = false;
      function go() {
        if (started) return;
        started = true;
        startBgm();
        mobileLand();
        /* headphone notice: a dimmed screen with one line, held for a moment (a click skips it after 0.8 s), then the opening starts */
        var hs = el(
            "div",
            "hsnote",
            '<div class="hsin"><svg class="hsic" viewBox="-70 60 1796 1530" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M348 1543C319 1536 310 1527 283 1470C219 1339 166 1203 125 1066C112 1024 110 1014 115 998C118 986 120 983 135 964C140 957 140 953 140 915C139 875 140 878 129 866C114 851 111 840 112 806C123 420 441 112 830 113C1217 113 1531 420 1544 808C1545 840 1541 851 1527 866C1516 878 1517 875 1516 915C1516 953 1516 957 1521 964C1536 983 1538 986 1541 998C1546 1014 1545 1023 1532 1063C1503 1162 1463 1270 1421 1366C1395 1426 1360 1501 1351 1513C1315 1568 1230 1543 1230 1477C1230 1460 1230 1458 1251 1415C1312 1290 1365 1155 1401 1034C1419 975 1423 967 1451 953C1466 946 1466 945 1466 906C1465 876 1466 878 1455 866C1441 852 1439 843 1438 812C1423 362 953 82 552 285C353 385 226 585 218 812C217 843 215 851 201 866C190 878 191 877 190 905C190 945 190 945 207 954C233 968 238 976 253 1027C294 1162 343 1288 406 1416C424 1455 427 1462 427 1477C427 1519 388 1551 348 1543ZM497 1466C466 1459 454 1442 403 1324C344 1190 275 996 275 965C275 928 305 903 369 887C409 877 430 880 449 898C460 908 461 910 490 986C523 1072 551 1144 582 1220C642 1370 638 1360 638 1375C638 1405 622 1424 576 1447C540 1465 515 1471 497 1466ZM1128 1465C1082 1453 1036 1425 1025 1403C1012 1378 1013 1372 1045 1294C1092 1177 1121 1103 1164 990C1194 913 1194 911 1203 902C1222 881 1246 876 1287 887C1358 905 1388 934 1379 978C1361 1067 1227 1405 1194 1445C1177 1465 1154 1472 1128 1465Z"/><g fill="none" stroke="currentColor" stroke-width="14" stroke-linecap="round"><path class="w w1" d="M137 1128A290 290 0 0 0 137 1372"/><path class="w w2" d="M47 1085A390 390 0 0 0 47 1415"/><path class="w w1 r" d="M1519 1128A290 290 0 0 1 1519 1372"/><path class="w w2 r" d="M1609 1085A390 390 0 0 1 1609 1415"/></g></svg><p>더 몰입감 있는 플레이를 위해<br>헤드셋 착용을 권장합니다.</p></div>',
          ),
          t0 = Date.now(),
          fin = false;
        if (LANG === "en") hs.querySelector("p").innerHTML = "For a more immersive experience,<br>we recommend wearing headphones.";
        function done() {
          if (fin) return;
          fin = true;
          res(); /* the opening starts underneath while the burgundy screen is still opaque, then it fades away */
          setTimeout(function () {
            hs.classList.remove("on");
            setTimeout(function () {
              hs.remove();
            }, 800);
          }, 350);
        }
        hs.addEventListener("click", function () {
          if (Date.now() - t0 > 800) done();
        });
        document.body.appendChild(hs);
        void hs.offsetWidth;
        hs.classList.add("on");
        setTimeout(done, 3800);
      }
      p.onclick = go;
      s.onclick = openSettings;
      row.appendChild(p); /* settings: the same gear button as in the game, at the top right (#gear), no separate button here */
      /* web version: the 'back to website' button is now the home icon (#homebtn) next to the gear */
    });
  }
  async function openingSeq(my) {
    var ep = EPOCH;
    prog("p0");
    (SC.opening || [])
      .reduce(function (a, x) {
        if (x) {
          a.push(x.src);
          (x.panels || []).forEach(function (p) {
            if (p && p.src) a.push(p.src);
          });
        }
        return a;
      }, [])
      .filter(Boolean)
      .reduce(function (p, u) {
        return p.then(function () {
          return pre(u);
        });
      }, Promise.resolve()); /* preload the opening pictures in order so there are no breaks between cuts */
    segStop();
    SEGSRC = null;
    SEGPREV = 0;
    (SC.opening || []).forEach(function (c) {
      [c.voice]
        .concat(
          (c.lines || []).map(function (l) {
            return l.voice;
          }),
        )
        .forEach(function (u) {
          if (!u || SEGDUR[u] !== undefined) return;
          SEGDUR[u] = 0;
          try {
            var t = new Audio();
            t.preload = "metadata";
            t.addEventListener("loadedmetadata", function () {
              SEGDUR[u] = t.duration || 0;
            });
            t.src = u;
          } catch (e) {}
        });
    }); /* measure the audio file lengths (the doorbell timing needs them while fast-forwarding) */
    root.setAttribute("data-op", "1"); /* during the opening only: the bottom gradient is not used */
    var nx2 = document.querySelector("#prevbtn .nx2"),
      nx2t = nx2 && nx2.firstChild;
    if (nx2t && nx2t.nodeType === 3)
      nx2t.nodeValue =
        "화면을 눌러 다음 대사"; /* the opening advances by itself; a tap shows the next line (test) */
    window.__gbdOpTap = true;
    SKIP = false;
    await G(runArr(SC.opening, 0, my), ep);
    if (SEG && SEG.a && !SEG.a.paused && !SEG.a.ended) {
      /* let the last narration line finish before the loading screen takes over (it used to be cut off) */
      var remS = (SEG.a.duration || 0) - SEG.a.currentTime;
      if (remS > 0 && remS < 4) await G(new Promise(function (r) { setTimeout(r, remS * 1000 + 200); }), ep);
    }
    segStop();
    SEGSRC = null;
    if (nx2t && nx2t.nodeType === 3) nx2t.nodeValue = "화면을 눌러 다음";
    if (nx2) {
      nx2.classList.remove("ff");
      nx2.querySelectorAll("i.x").forEach(function (n) {
        n.remove();
      });
    }
    window.__gbdOpTap = false;
    root.removeAttribute("data-op");
    poke(); /* the opening is over: the 90 s idle count starts from here */
  }

  async function cutsSeq(c, e, my) {
    /* An ending played like the opening: e.cuts = comic cuts (panels / caption boxes), automatic advance, holding the screen fast-forwards.
       The first cut carries the ending title card (mark). Narration audio can be attached later with lines[].voice / vTo, exactly as in the opening. */
    var ep = EPOCH;
    var arr = e.cuts;
    var markCut = { id: e.cuts[0].id + "-title", src: e.cuts[0].src, desc: e.cuts[0].desc, scene: "turn", lines: [], mark: { id: endLabel(c, e), name: e.name, tru: isTrue(e) } };
    arr
      .reduce(function (a, x) {
        if (x) {
          a.push(x.src);
          (x.panels || []).forEach(function (p) {
            if (p && p.src) a.push(p.src);
          });
        }
        return a;
      }, [])
      .filter(function (u, i, q) {
        return u && q.indexOf(u) === i;
      })
      .reduce(function (p, u) {
        return p.then(function () {
          return pre(u);
        });
      }, Promise.resolve());
    segStop();
    SEGSRC = null;
    SEGPREV = 0;
    arr.forEach(function (cu) {
      [cu.voice]
        .concat(
          (cu.lines || []).map(function (l) {
            return l.voice;
          }),
        )
        .forEach(function (u) {
          if (!u || SEGDUR[u] !== undefined) return;
          SEGDUR[u] = 0;
          try {
            var t = new Audio();
            t.preload = "metadata";
            t.addEventListener("loadedmetadata", function () {
              SEGDUR[u] = t.duration || 0;
            });
            t.src = u;
          } catch (er2) {}
        });
    });
    SKIP = false;
    CANBACK = false;
    await G(runArr([markCut], 0, my), ep); /* ending title over the dimmed picture (normal ending look) */
    if (my !== run) return;
    root.setAttribute("data-op", "1");
    var nx2 = document.querySelector("#prevbtn .nx2"),
      nx2t = nx2 && nx2.firstChild;
    if (nx2t && nx2t.nodeType === 3) nx2t.nodeValue = "화면을 눌러 다음 대사"; /* same mechanism as the opening: it advances by itself, a tap cuts the narration and shows the next line */
    window.__gbdOpTap = true;
    await G(runArr(arr, 0, my), ep);
    if (SEG && SEG.a && !SEG.a.paused && !SEG.a.ended) {
      var remS = (SEG.a.duration || 0) - SEG.a.currentTime;
      if (remS > 0 && remS < 4) await G(new Promise(function (r) { setTimeout(r, remS * 1000 + 200); }), ep);
    }
    segStop();
    SEGSRC = null;
    if (nx2t && nx2t.nodeType === 3) nx2t.nodeValue = "화면을 눌러 다음";
    if (nx2) {
      nx2.classList.remove("ff");
      nx2.querySelectorAll("i.x").forEach(function (n) {
        n.remove();
      });
    }
    window.__gbdOpTap = false;
    root.removeAttribute("data-op");
  }

  async function selectScreen(intro) {
    var ep = EPOCH;
    root.removeAttribute("data-nolog");
    dropBo();
    startBgm(); /* Vertical panels in which three people fill the screen. Pressing one picks it and that panel slowly widens; pressing once more makes the name appear and then starts */
    S = { ci: 0, c1: 0, c2: 0 };
    scene("1");
    prog("sel");
    var wall = el("div", "wall");
    if (coverGhost()) wall.style.animation = "fadein .7s ease both";
    backEl.appendChild(wall);
    var box = el("div", "sel cs" + (intro ? " intro" : ""));
    box.innerHTML = "<h1>누구의 이야기를 따라가 볼까요?</h1>";
    var row = el("div", "cs-row");
    box.appendChild(row);
    cv.appendChild(box);
    var kk = el("div", "cs-kk", "<span>당신의 선택이 한 사람의 운명을 가릅니다.</span>");
    box.appendChild(kk); /* this single line rises from the centre and becomes the lead-in of the title */
    var armed = false,
      shield = el("div", "cs-shield");
    box.appendChild(
      shield,
    ); /* until preparation is finished a transparent shield covers the whole screen so no path can press a card */
    function armWhenDone(minMs) {
      /* not a fixed time: hover and selection open only after the screen's appearance motion has actually finished (and at least minMs has passed) */
      var t0 = Date.now(),
        done = false;
      function open() {
        if (done) return;
        done = true;
        var w = Math.max(0, minMs - (Date.now() - t0));
        setTimeout(function () {
          armed = true;
          selectScreen.__hz = 0;
          if (shield) {
            shield.remove();
            shield = null;
          }
        }, w);
      }
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          var as = [];
          try {
            as = box.getAnimations({ subtree: true }).filter(function (a) {
              var t = a.effect && a.effect.getComputedTiming();
              return (
                t &&
                t.iterations !== Infinity &&
                t.endTime < 20000 &&
                a.effect.target &&
                a.effect.target.classList &&
                a.effect.target.classList.contains("cs-card")
              );
            }); /* opens once the card itself has fully appeared (does not wait for the photo zoom or the text) */
          } catch (e) {}
          Promise.all(
            as.map(function (a) {
              return a.finished.catch(function () {});
            }),
          ).then(function () {
            open();
          });
        });
      });
      setTimeout(open, 9000); /* safety net */
    }
    if (intro) {
      /* first time only: one line appears in the centre of the screen and flows upward while the question follows, and then the cards open */
      box.classList.add("intro");
      var rdy = false,
        rt = setTimeout(ready, 2400);
      /* just long enough to read two lines */ function ready() {
        if (rdy) return;
        rdy = true;
        clearTimeout(rt);
        selectScreen.__hz = Date.now() + 2900;
        box.classList.remove("intro");
        box.classList.add("stag", "flow");
        armWhenDone(0); /* can be pressed only after the cards have fully come up */
      }
      /* advances only after the motion has fully finished: it cannot be skipped by clicking */
    } else {
      box.classList.add("stag", "fast");
      selectScreen.__hz = Date.now() + 1800;
      armWhenDone(0);
    } /* Play again: faster motion */
    function sentence(s) {
      return esc(String(s || "").trim()).replace(/[ \t]*\n[ \t]*/g, LANG === "en" ? " " : "<br>");
    } /* in English, ignore manually inserted line breaks and let the text flow naturally */ /* show the line breaks entered in the editor as they are */
    var cards = [],
      cur = -1,
      going = false;
    /* the sound is synced not to a timer but to the moment the on-screen animation actually starts (animationstart) */
    function onStart(node, fn) {
      var done = false;
      node.addEventListener("animationstart", function (e) {
        if (e.target !== node || done) return;
        done = true;
        fn();
      });
    }
    onStart(kk, function () {
      ui("air", "up");
      ui("bloom");
    });
    onStart(box.querySelector("h1"), function () {
      ui("air", "up");
    });
    return new Promise(function (res) {
      function pick(i) {
        if (going || !armed) return;
        if (cur !== i) {
          cur = i;
          ui(
            "pick",
            cards.indexOf(
              cards.filter(function (x) {
                return x.__i === i;
              })[0],
            ),
          );
          row.classList.add("has");
          cards.forEach(function (b) {
            b.classList.toggle("on", b.__i === i);
          });
          return;
        }
      }
      function go(i) {
        /* Play button: the game starts after the name has appeared */
        if (going || cur !== i) return;
        going = true;
        ui("swell");
        var cb = cards.filter(function (x) {
            return x.__i === i;
          })[0],
          bsrc =
            (CH[i].intro && CH[i].intro[0] && CH[i].intro[0].src) ||
            CH[i].portrait ||
            ""; /* behind it, this character's first scene is laid darkened so it connects naturally to the scene that follows */
        if (bsrc) {
          var bd = el(
            "div",
            "cs-bd" + (CH[i].intro && CH[i].intro[0] && CH[i].intro[0].src ? " scn" : ""),
            '<img src="' + esc(bsrc) + '" alt="">',
          );
          box.insertBefore(bd, box.firstChild);
          var bi = bd.querySelector("img");
          /* the same backdrop is repeated on a fixed layer outside the stage so it fills the whole screen at any aspect ratio (#bdfill in game.css) */
          var bf = document.getElementById("bdfill");
          if (!bf) {
            bf = el("div", "");
            bf.id = "bdfill";
            document.body.appendChild(bf);
          }
          bf.className = bd.classList.contains("scn") ? "scn" : "";
          bf.innerHTML = '<img src="' + esc(bsrc) + '" alt="">';
          bi.onerror = function () {
            bi.onerror = null;
            bd.classList.remove("scn");
            bf.className = "";
            if (CH[i].portrait) {
              bi.src = CH[i].portrait;
              bf.innerHTML = '<img src="' + esc(CH[i].portrait) + '" alt="">';
            } else {
              bd.remove();
              bf.innerHTML = "";
            }
          };
        }
        if (cb)
          cb.style.setProperty(
            "--dx",
            row.offsetWidth / 2 - (cb.offsetLeft + cb.offsetWidth / 2) + "px",
          ); /* the chosen card moves to the centre */
        box.classList.add("solo");
        cards.forEach(function (b) {
          if (b.__i === i) b.classList.add("going");
        }); /* the chosen character fills the whole screen */
        setTimeout(function () {
          cards.forEach(function (b) {
            if (b.__i === i) b.classList.add("named");
          });
        }, 1150); /* name: fades in slowly in the same place after the card has settled in the centre */
        setTimeout(function () {
          box.classList.add("leaving");
          ui("air", "down");
        }, 3900); /* stays for a moment after the name appears */
        setTimeout(function () {
          res(i);
        }, 4600);
      }
      CH.forEach(function (c, i) {
        if (played[i]) return; /* characters already played are not shown */
        var pic = c.portrait
          ? '<img src="' + esc(c.portrait) + '" alt="">'
          : ""; /* if a selection-screen-only picture (sel) exists use it; the log / HUD profile keeps using portrait as before */
        var b = el(
          "button",
          "cs-card",
          pic +
            '<span class="cs-sh"></span><span class="cs-tx"><span class="cs-kw">' +
            esc(c.kw || "") +
            '</span><span class="cs-rl">' +
            esc(c.role || c.name) +
            '</span><span class="cs-nm">' +
            esc(c.name) +
            '</span><span class="cs-pr">' +
            sentence(c.prem) +
            '</span></span><span class="cs-play" role="button" tabindex="0">Play</span>',
        );
        b.__i = i;
        cards.push(b);
        if (intro)
          onStart(b, function () {
            setTimeout(function () {
              ui("pop", cards.indexOf(b));
            }, 520);
          });
        b.addEventListener("mouseenter", function () {
          if (going || cur === i || !armed || Date.now() < (selectScreen.__hz || 0)) return;
          var nw = Date.now();
          /* no hover sound before the cards have fully come up */ if (nw - (selectScreen.__h || 0) < 120)
            return;
          selectScreen.__h = nw;
          ui("hover", cards.indexOf(b));
        });
        b.addEventListener("click", function () {
          pick(i);
        });
        var pl = b.querySelector(".cs-play");
        pl.addEventListener("click", function (e) {
          e.stopPropagation();
          go(i);
        });
        pl.addEventListener("keydown", function (e) {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            go(i);
          }
        });
        row.appendChild(b);
      });
    });
  }
  async function play(ci, rs) {
    var ep = EPOCH;
    var my = ++run;
    setTimeout(function () {
      /* warm up the closing-screen thumbnails (this character's endings) so that screen does not decode them while it animates in */
      try {
        ((CH[ci] && CH[ci].endings) || []).forEach(function (e2) {
          if (e2 && e2.src) pre(e2.src);
        });
      } catch (e3) {}
    }, 1500);
    PHASE = "play";
    HIST = [];
    HKEY = {};
    PLAYING = true;
    S = { ci: ci, c1: -1, c2: -1 };
    var c = CH[ci],
      k; /* choices not yet made are -1 */
    prog("p1", ci);
    setBgm(c.bgm || (SC && SC.audio && (SC.audio.opening || SC.audio.bgm)));
    if (!(rs && rs.c1 >= 0)) {
      SKIP = false;
      skipOn(true);
      await G(runArr(c.intro, 1, my), ep);
      skipOn(false);
      prog("c1", ci);
    }
    S.c1 =
      rs && rs.c1 >= 0
        ? rs.c1
        : await G(
            choose(
              {
                step: 2,
                id: c.key + "-C1",
                desc: c.c1.q,
                kicker: c.c1.kicker,
                q: c.c1.q,
                options: c.c1.options,
              },
              my,
            ),
            ep,
          );
    prog("p3", ci);
    var a1 = c.after1[S.c1];
    SKIP = false;
    skipOn(
      true,
    ); /* Skip: only within a character's story section. Jumps ahead to just before the next choice */
    if (!(rs && rs.c2 >= 0)) {
      await G(runArr(a1, 3, my), ep);
      prog("p4", ci);
      await G(runArr(c.mid, 4, my), ep);
    }
    skipOn(false);
    if (!(rs && rs.c2 >= 0)) prog("c2", ci);
    S.c2 =
      rs && rs.c2 >= 0
        ? rs.c2
        : await G(
            choose(
              {
                step: 5,
                id: c.key + "-C2",
                desc: c.c2.q,
                kicker: c.c2.kicker,
                q: c.c2.q,
                options: c.c2.options,
              },
              my,
            ),
            ep,
          );
    var e = c.endings[c.map[S.c1][S.c2]];
    if (my !== run) return;
    played[ci] = true;
    reached[endKey(c, e)] = true;
    save();
    if (!(rs && rs.c2 >= 0)) prog("end", e.id);
    if (!(rs && rs.c2 >= 0))
      report({
        sid: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
        src: KIOSK ? "kiosk" : "browser",
        test: TEST,
        ch: ci,
        c1: S.c1,
        c2: S.c2,
        ending: ["A", "B", "C"][ci] + "-" + (c.endings.indexOf(e) + 1),
      }); /* the server accepts only 5 slots per character (A-1...C-5), so the true ending also uses its own slot number */
    if (e.loadBefore) {
      await G(loadScreen(segUrls([e], 0), my), ep);
      if (my !== run) return;
    }
    if (isTrue(e)) setBgm("media/audio/true_ending.mp3"); /* the true ending has its own theme */
    liftBo(); /* the sunken screen slowly brightens into the ending scene */
    CANBACK = false;
    LI = 0;
    var er;
    if (e.cuts && e.cuts.length) {
      await G(cutsSeq(c, e, my), ep); /* true ending: opening-style multi-cut sequence (panels + caption boxes, advances by itself, hold to fast-forward) */
    } else
    do {
      er = await G(
        cut(
          Object.assign({}, e, { scene: "turn", mark: { id: endLabel(c, e), name: e.name, tru: isTrue(e) } }),
          my,
        ),
        ep,
      );
    } while (er === "back" && my === run);
    if (my !== run) return;
    finalScreen(c, ci, e);
  }

  var HIST = [],
    HKEY = {},
    PLAYING = false,
    LOGOPEN = false;
  function histAdd(h) {
    var k = (h.sel ? "s|" : "l|") + h.text;
    if (HKEY[k] === HIST.length - 1 && HIST.length) return;
    HKEY[k] = HIST.length;
    HIST.push(h);
  }
  function openLog() {
    /* log window that shows all lines and choices so far at once (test) */
    if (LOGOPEN || !uiEl) return;
    LOGOPEN = true;
    var d = el(
        "div",
        "logp",
        '<div class="lg-box"><div class="lg-hd"><b>대화 기록</b><button class="lg-x" type="button">닫기</button></div><div class="lg-wrap"><div class="lg-list"></div><div class="lg-bar"><i></i></div></div></div>',
      ),
      L = d.querySelector(".lg-list");
    if (!HIST.length) L.appendChild(el("div", "lg-i", '<div class="t">아직 나눈 대화가 없습니다.</div>'));
    HIST.forEach(function (h) {
      var it = el("div", "lg-i" + (h.sel ? " pick" : "") + (h.mono ? " mono" : ""));
      it.innerHTML = h.sel
        ? '<div class="w">나의 선택</div><div class="t">' + esc(h.text) + "</div>"
        : (h.who ? '<div class="w">' + esc(h.who) + "</div>" : "") +
          '<div class="t">' +
          esc(h.text) +
          "</div>";
      L.appendChild(it);
    });
    uiEl.appendChild(d);
    L.scrollTop = L.scrollHeight;
    var bar = d.querySelector(".lg-bar"),
      th = bar.firstChild; /* hand-made scrollbar: the bar length varies with the content length */
    function upd() {
      var ch = L.clientHeight,
        sh = L.scrollHeight,
        th_h;
      if (sh <= ch + 2) {
        bar.style.opacity = 0;
        bar.style.pointerEvents = "none";
        return;
      }
      bar.style.opacity = "";
      bar.style.pointerEvents = "";
      var bh = bar.clientHeight;
      th_h = Math.max(36, (bh * ch) / sh);
      th.style.height = th_h + "px";
      th.style.transform = "translateY(" + ((bh - th_h) * L.scrollTop) / (sh - ch) + "px)";
    }
    L.addEventListener("scroll", upd);
    upd();
    setTimeout(upd, 60);
    th.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      var y0 = e.clientY,
        s0 = L.scrollTop,
        k = (L.scrollHeight - L.clientHeight) / Math.max(1, bar.clientHeight - th.offsetHeight),
        sc = d.getBoundingClientRect().width / (d.offsetWidth || 1);
      th.classList.add("drag");
      function mv(ev) {
        L.scrollTop = s0 + ((ev.clientY - y0) / (sc || 1)) * k;
      }
      function up() {
        th.classList.remove("drag");
        window.removeEventListener("pointermove", mv);
        window.removeEventListener("pointerup", up);
      }
      window.addEventListener("pointermove", mv);
      window.addEventListener("pointerup", up);
    });
    bar.addEventListener("pointerdown", function (e) {
      if (e.target === th) return;
      var r = bar.getBoundingClientRect();
      L.scrollTop = ((e.clientY - r.top) / r.height) * (L.scrollHeight - L.clientHeight);
    });
    function close() {
      if (!LOGOPEN) return;
      LOGOPEN = false;
      d.remove();
    }
    d.querySelector(".lg-x").onclick = close;
    d.addEventListener("click", function (e) {
      if (e.target === d) close();
    });
    d.__close = close;
  }
  var PROFOPEN = false;
  function openProfile(c) {
    /* pressing the top-left profile shows this character's introduction again as a modal */
    if (PROFOPEN || !uiEl || !c) return;
    PROFOPEN = true;
    var d = el(
      "div",
      "logp prof",
      '<div class="pf-box"><div class="pf-im"><img src="' +
        esc(c.portrait || "") +
        '" alt=""></div><div class="pf-tx"><div class="pf-kw">' +
        esc(c.kw || "") +
        '</div><div class="pf-nm">' +
        esc(c.name || "") +
        '</div><div class="pf-rl">' +
        esc(c.role || "") +
        '</div><i class="pf-ln"></i><p>' +
        esc(String(c.prem || "").trim()).replace(/[ \t]*\n[ \t]*/g, " ") +
        '</p><button class="lg-x" type="button">닫기</button></div></div>',
    );
    uiEl.appendChild(d);
    function close() {
      if (!PROFOPEN) return;
      PROFOPEN = false;
      d.remove();
      document.removeEventListener("keydown", esc2, true);
    }
    function esc2(e) {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        close();
      }
    }
    document.addEventListener("keydown", esc2, true);
    d.querySelector(".lg-x").onclick = close;
    d.addEventListener("click", function (e) {
      e.stopPropagation();
      if (e.target === d) close();
    });
  }
  document.addEventListener(
    "keydown",
    function (e) {
      if (!LOGOPEN) return;
      if (e.key === "Escape") {
        var d = uiEl.querySelector(".logp");
        if (d && d.__close) d.__close();
      }
      e.stopImmediatePropagation();
      e.preventDefault();
    },
    true,
  );
  (function () {
    if (!uiEl) return;
    var b = el("button", "", "대화 기록");
    b.id = "logbtn";
    b.type = "button";
    b.onclick = function (e) {
      e.stopPropagation();
      openLog();
    };
    b.addEventListener("mousedown", function (e) {
      e.preventDefault();
    });
    uiEl.appendChild(b);
    if (skipBtn) uiEl.appendChild(skipBtn);
  })();
  function finalScreen(c, ci, cur) {
    try {
      localStorage.setItem("gbd_seen", "1");
    } catch (e) {}
    var pv = backEl.querySelector(".bgimg"),
      pvSrc = pv ? pv.getAttribute("src") : "",
      wasPg = backEl.classList.contains("pmode"); /* lay the ending image just seen, darkened, behind */
    if (!pvSrc && wasPg && cur && cur.src) pvSrc = cur.src; /* true ending (cut pages): the last picture is the ending's own image */
    scene("turn");
    root.setAttribute("data-final", "1"); /* the closing screen (other endings): bottom log / prev / next / skip buttons stay hidden */
    if (pvSrc && wasPg) {
      /* came from a cut page: put the already decoded picture straight into the ghost layer at full opacity, with no fade, so the screen does not blink before the closing text */
      var pe = PRE[pvSrc] && PRE[pvSrc].im,
        gi = pe || new Image();
      gi.className = "bgimg";
      gi.removeAttribute("style");
      ghostClear();
      ghost.style.transition = "none";
      ghost.style.opacity = "1";
      ghost.appendChild(gi);
      if (!pe) gi.src = wp(pvSrc);
    } else if (pvSrc) {
      var bim = new Image();
      bim.className = "bgimg";
      bim.onload = function () {
        if (root.getAttribute("data-scene") === "turn" && backEl.isConnected) showBg(bim);
      };
      bim.src = pvSrc;
    }
    fxSet("", true);
    var gotTrue = isTrue(cur),
      trueE = c.endings.filter(isTrue)[0],
      others = c.endings.filter(function (e) {
        return !isTrue(e);
      });
    var trueSeen = !!(trueE && reached[endKey(c, trueE)]);
    var left = others.filter(function (e) {
      return !reached[endKey(c, e)];
    }).length; /* the number shown is the endings of this character NOT yet opened (the one just reached and any seen on earlier runs are not counted) */
    var leftAll = left + (trueE && !trueSeen && !gotTrue ? 1 : 0); /* unseen endings of this character, True Ending included */
    var more = !trueE
      ? left
        ? "이 캐릭터에는 다른 엔딩이 " + left + "개 더 있어요."
        : "이 캐릭터의 엔딩은 모두 확인했어요."
      : (gotTrue || trueSeen ? "True Ending에 도달했어요." : "True Ending을 아직 못 봤어요.") +
        " " +
        (left ? "이 캐릭터에는 다른 엔딩이 " + left + "개 더 있어요." : "이 캐릭터의 다른 엔딩은 모두 확인했어요.");
    if (gotTrue) more = left ? "True Ending에 도달했어요. 다른 엔딩이 " + left + "개 더 있어요." : "True Ending에 도달했어요. 다른 엔딩도 모두 확인했어요.";
    if (LANG === "en") {
      var oth = left ? "This character has " + left + " more ending" + (left === 1 ? "" : "s") + "." : "You have seen all the other endings of this character.";
      more = !trueE
        ? oth
        : gotTrue
          ? "You reached the True Ending. " + (left ? "There " + (left === 1 ? "is 1 more ending" : "are " + left + " more endings") + "." : "You have seen all the other endings too.")
          : (trueSeen ? "You reached the True Ending." : "You haven't seen the True Ending yet.") + " " + oth;
    }
    var tIdx = c.endings.indexOf(trueE);
    var TIPS = {
      서연: "두 번의 선택 모두, 책임을 묻는 상대를 사람이 아닌 기업으로 향하게 해 보세요.",
      루소: "첫 선택에서는 AI가 스스로 선택했음을 보여주는 기록을 언론에 공개해 보세요. 마지막 증언에서는 기계 처벌만으로는 풀리지 않는 모순까지 함께 말해 보세요.",
      엠마: "먼저 로봇의 위험을 숨기지 않고 모두 공개하세요. 마지막에는 형사 처벌은 피하되 피해자를 구제할 현실적인 타협안을 내놓아 보세요.",
    }; /* if script.json has no tip, use this text */
    var tipTx = c.tip || TIPS[c.name] || "",
      tipHtml = !gotTrue && tipTx ? '<div class="tip"><b>Tip</b><span>' + esc(tipTx) + "</span></div>" : "";
    var truHtml = trueE
      ? '<div class="truinfo">' + tipHtml + '<div class="rate"><b></b><span></span></div></div>'
      : "";
    var f = el(
      "div",
      "final",
      '<div class="big">누구를 위한 책임이었나요?</div><div class="more">' +
        more +
        '</div><div class="sil"></div>' +
        truHtml +
        '<div class="btns"></div><div class="lower"></div>',
    );
    var sil = f.querySelector(".sil");
    others.concat(trueE ? [trueE] : []).forEach(function (e) {
      /* a hint that other endings exist: endings not yet seen are only a faded silhouette (the true ending is last) */
      var seen = !!reached[endKey(c, e)],
        t = el(
          "div",
          "tile" + (seen ? " seen" : "") + (isTrue(e) ? " tru" : ""),
          (e.src ? '<img decoding="async" src="' + esc(wp(e.src)) + '" alt="">' : "") +
            "<span>" +
            (seen ? "" : "?") +
            '</span><i class="tn">' +
            esc(e.name || "") +
            "</i>",
        );
      sil.appendChild(t);
    });
    if (trueE) {
      try {
        fetch("/api/stats", { cache: "no-store" })
          .then(function (r) {
            return r.json();
          })
          .then(function (st) {
            var row = st && st.chEnding && st.chEnding[ci],
              v = row && row[tIdx];
            if (typeof v !== "number") return;
            var pc = Math.round(v * 100),
              rt = f.querySelector(".rate");
            if (!rt) return;
            rt.querySelector("b").textContent = pc < 1 ? "<1%" : pc + "%";
            rt.querySelector("span").textContent = "이 인물을 플레이한 관람객이 진엔딩에 도달했어요";
            rt.classList.add("on");
          })
          .catch(function () {});
      } catch (e) {}
    } /* visitor statistics (only once the server has gathered enough) */
    var btns = f.querySelector(".btns"),
      lower = f.querySelector(".lower");
    var left = CH.some(function (_, i) {
      return !played[i];
    });
    function home() {
      restart();
    } /* after a fresh load every character appears in the choices again */
    var a = el("button", "btn primary", "다시하기");
    a.onclick = function () {
      SEEN = true; /* SKIPHINT is not reset here: the "Skip is now available" hint shows only on the first "Play again" */
      played = {};
      start();
    };
    btns.appendChild(a); /* to the character selection window (every character is visible again) */
    var h = el("button", "btn primary", "처음으로");
    h.onclick = home;
    btns.appendChild(h);
    cv.appendChild(f);
    poke();
  }
  var SELLOADED = false;
  async function start(rs) {
    var ep = EPOCH;
    var my = ++run,
      first = !SELLOADED;
    root.removeAttribute("data-op");
    if (!SELLOADED) {
      /* loading before the character selection screen: preloads the selection-screen portraits + each character's intro cut images */
      SELLOADED = true;
      var u = [];
      CH.forEach(function (c) {
        if (c.portrait) u.push(c.portrait);
        segUrls(c.intro || [], 0).forEach(function (s) {
          u.push(s);
        });
      });
      u = u.filter(function (s, i) {
        return s && u.indexOf(s) === i;
      });
      await G(loadScreen(u, my), ep);
      if (my !== run) return;
    }
    var ci;
    if (rs && rs.ph === "play" && CH[rs.ci]) ci = rs.ci;
    else {
      PHASE = "select";
      ci = await G(selectScreen(first && !rs), ep);
    }
    await G(play(ci, rs && rs.ph === "play" ? rs : null), ep);
  }
  var PHASE = "title",
    RS = null;
  try {
    var _rs = JSON.parse(sessionStorage.getItem("gbd_resume") || "null");
    sessionStorage.removeItem("gbd_resume");
    if (_rs && Date.now() - _rs.ts < 60000) RS = _rs;
  } catch (e) {}
  if (RS && RS.fs)
    document.addEventListener(
      "pointerdown",
      function fsb() {
        document.removeEventListener("pointerdown", fsb, true);
        goFull();
        if (AU.bgm && AU.bgm.paused) {
          try {
            AU.bgm.play().catch(function () {});
          } catch (e) {}
        }
      },
      true,
    ); /* reloading makes the browser drop fullscreen: re-enter it on the first touch */
  window.__gbdCP = function () {
    if (PHASE === "select") return { ph: "select", seen: SEEN, played: played, reached: reached };
    if (PHASE === "play")
      return { ph: "play", seen: SEEN, ci: S.ci, c1: S.c1, c2: S.c2, played: played, reached: reached };
    if (PHASE === "opening") return { ph: "opening", seen: SEEN };
    return { ph: "title" };
  };
  async function boot() {
    var ep = EPOCH;
    var my = ++run,
      rs = RS;
    RS = null;
    if (rs && rs.ph && rs.ph !== "title") {
      SEEN = SEEN || !!rs.seen;
      /* Skip is for people who have pressed "Play again" only - changing just the language does not turn it on */ if (
        rs.played
      )
        played = rs.played;
      if (rs.reached) reached = rs.reached;
      if (rs.ph === "opening") {
        PHASE = "opening";
        startBgm(); /* the opening music is normally started by the title's Play button; after a language switch (page reload) that screen is skipped, so start it here (if the browser blocks it, the first click / key press starts it) */
        await G(openingSeq(my), ep);
        if (my !== run) return;
        await G(start(), ep);
        return;
      }
      await G(start(rs), ep);
      return;
    }
    PHASE = "title";
    await G(titleScreen(), ep);
    if (my !== run) return;
    PHASE = "opening";
    await G(openingSeq(my), ep);
    if (my !== run) return;
    await G(start(), ep);
  }
  function load() {
    return fetch("script.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw 0;
        return r.json();
      })
      .catch(function () {
        return fetch("script.default.json").then(function (r) {
          return r.json();
        });
      });
  }
  if (location.protocol === "file:") {
    cv.innerHTML =
      '<div style="position:absolute;inset:0;display:grid;place-items:center;text-align:center;font-size:34px;line-height:1.6;color:#FAF4EF;padding:0 120px">파일을 직접 열면 실행되지 않아요.<br>터미널에서 npm run dev 후<br>http://localhost:3000 으로 열어 주세요.</div>';
    root.setAttribute("data-scene", "turn");
  } else
    load().then(function (j) {
      if (LANG === "en") trData(j);
      SC = j;
      CH = SC.chars;
      CH.forEach(function (c, i) {
        c.n = i + 1;
        [c.portrait]
          .concat(
            Object.keys(c.cast || {}).map(function (k) {
              return c.cast[k];
            }),
          )
          .forEach(function (u) {
            if (u) new Image().src = u;
          });
      }); /* preload photos */
      poke();
      boot();
    });
  window.addEventListener("beforeunload", function () {
    if (AU.bgm) AU.bgm.pause();
  });
  /* images and text cannot be dragged or selected (input fields are the exception) */
  document.addEventListener("dragstart", function (e) {
    e.preventDefault();
  });
  document.addEventListener("selectstart", function (e) {
    var t = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
    if (t && t.closest && t.closest("input, textarea, [contenteditable]")) return;
    e.preventDefault();
  });

  /* Opening fast-forward: holding the screen for more than 0.4 s makes lines / cuts advance quickly while pressed */
  (function () {
    var ffT = 0,
      ffI = 0,
      ffOn = false,
      ffEnd = 0;
    function lbl(t) {
      var n = document.querySelector("#prevbtn .nx2"),
        f = n && n.firstChild;
      if (f && f.nodeType === 3 && root.getAttribute("data-op") === "1") f.nodeValue = t;
      if (n && root.getAttribute("data-op") === "1") {
        if (!n.querySelector("i.x")) {
          n.appendChild(el("i", "x"));
          n.appendChild(el("i", "x"));
        }
        n.classList.toggle("ff", t === "빨리 감는 중");
      }
    } /* change only the hint text at the bottom right. While fast-forwarding, three triangles flow in turn */
    function stop() {
      clearTimeout(ffT);
      clearInterval(ffI);
      ffT = ffI = 0;
      if (ffOn) {
        ffOn = false;
        window.__gbdFF = false;
        if (window.__gbdFFEnd) window.__gbdFFEnd(); /* the narration continues from the line now on screen */
        ffEnd = Date.now();
        lbl("꾹 눌러 빨리 감기");
      }
    }
    document.addEventListener("pointerdown", function (e) {
      if (root.getAttribute("data-op") !== "1" || window.__gbdOpTap) return;
      var ffb = e.target.closest && e.target.closest("button, a, input, textarea");
      if (ffb && !ffb.matches("#prevbtn .nx2")) return; /* the bottom-right "hold to fast-forward" hint is a button too: holding it must fast-forward as well (its click does nothing during the opening) */
      stop();
      ffT = setTimeout(function () {
        ffOn = true;
        window.__gbdFF = true;
        if (window.__gbdFFBegin) window.__gbdFFBegin(); /* narration is silent while fast-forwarding */
        lbl("빨리 감는 중");
        function go() {
          if (root.getAttribute("data-op") !== "1") return stop();
          if (onNext) onNext();
        }
        go();
        ffI = setInterval(go, 240);
      }, 400);
    });
    ["pointerup", "pointercancel", "pointerleave", "blur"].forEach(function (ev) {
      (ev === "blur" ? window : document).addEventListener(ev, stop);
    });
    document.addEventListener(
      "click",
      function (e) {
        if (Date.now() - ffEnd < 350) {
          e.stopPropagation();
          e.preventDefault();
        }
      },
      true,
    ); /* so the click produced on release does not advance one extra step */
  })();
})();
