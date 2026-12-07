/* Desktop-only guard. The server adds this script to the game's entry pages (/play/, /play/game.html) without changing those files.
   Phones and tablets (including iPadOS in "desktop site" mode) are sent to the notice page instead of the game. */
(function () {
  var ua = navigator.userAgent || '';
  var mobile = /Android|iPhone|iPad|iPod|Mobile|Windows Phone|Silk|Kindle|webOS|BlackBerry|Opera Mini/i.test(ua) ||
    (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (!mobile) return;
  var me = document.currentScript, base = me && me.src ? me.src.replace(/desktop-only\.js(\?.*)?$/, '') : '/shared/';
  try { window.stop(); } catch (e) {}
  location.replace(base + 'desktop-only.html');
})();
