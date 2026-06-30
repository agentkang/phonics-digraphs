/* static-tts.js — drop-in replacement for the live Azure layer.
 * Defines the same global `AzureTTS` the harness expects (window.PG.audio wraps it),
 * backed by pre-rendered clips — so this bundle needs no key, no Speech SDK, and makes
 * no network voice calls. Unknown text resolves to silence, never a robotic browser voice.
 * Production note: the live path (Azure Speech via a short-lived token endpoint) lives in
 * the original azure-tts.js, which is intentionally NOT shipped in this static demo. */
(function () {
  var CLIPS = window.PG_CLIPS || {};   // word -> clip
  var LINES = window.PG_LINES || {};   // spoken non-word line -> clip
  var cur = null;
  function stop() { if (cur) { try { cur.pause(); cur.src = ''; } catch (e) {} cur = null; } }
  function playUrl(url, opts) {
    opts = opts || {}; stop();
    try {
      var a = new Audio(url); cur = a;
      var done = function () { if (cur === a) cur = null; if (opts.onend) opts.onend(); };
      a.addEventListener('ended', done);
      a.addEventListener('error', done);
      var p = a.play(); if (p && p.catch) p.catch(done);
      return true;
    } catch (e) { if (opts.onend) opts.onend(); return false; }
  }
  function speak(text, opts) {
    opts = opts || {};
    var url = CLIPS[String(text).toLowerCase()] || LINES[String(text)];
    if (!url) { if (opts.onend) opts.onend(); return false; }   // unknown -> silent
    return playUrl(url, { onend: opts.onend });
  }
  window.AzureTTS = {
    ready: true, initing: false,
    init: function () {},
    speak: speak,
    speakVowel: function (ipa, letter, word, opts) { return speak(word, opts); },
    speakBlend: function (s, word, opts) { return speak(word, opts); },
    playUrl: playUrl,
    stop: stop
  };
})();
