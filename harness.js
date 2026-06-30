/* ============================================================================
 * Phonics Playground — shared HARNESS (sound-catch build).
 *
 * Activity-ONLY (no diagnostic/eval/teacher layer — David 2026-06-30). Each app
 * ships its own copy of this engine so it stays a fully self-contained bundle.
 *
 * Exposes one global: window.PG = { audio, sfx, stage, fx, validateContent,
 *                                   runFish, runFishSession, RM }.
 * App-specific config (which target, round size) lives in app.js.
 *
 * Quality bar (David): EXCEED the source. Real direct manipulation (drag the
 * hook, not tap-a-fish) + a shared juice layer + real game feel. The fishing
 * idea is from Story Phonics; this is the *good* version, rebuilt from scratch.
 * ========================================================================== */
(function () {
  'use strict';

  const RM = (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) || false;
  const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };
  const shuffle = a => [...a].sort(() => Math.random() - 0.5);
  const wait = ms => new Promise(r => setTimeout(r, RM ? Math.min(ms, 120) : ms));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);

  /* ---- AUDIO: ONE voice via Azure Neural TTS (en-US-AnaNeural, azure-tts.js).
   *      Words + instructions synthesized live; isolated short-vowel sounds are
   *      pre-trimmed AnaNeural .wav. No browser-TTS fallback by design (silent,
   *      never robotic). Single channel: every call stops the prior one. ---- */
  const audio = (function () {
    let pending = null;
    const TTS = () => (typeof AzureTTS !== 'undefined' ? AzureTTS : null);
    function settle() { const r = pending; pending = null; if (r) r(); }
    function viaAzure(start) {
      settle();
      return new Promise(res => {
        pending = res;
        const done = () => { if (pending === res) pending = null; res(); };
        const t = TTS();
        if (!t) { done(); return; }
        const ok = start(t, { onend: done, onfail: done });
        if (ok === false) done();
      });
    }
    function play(word)   { return viaAzure((t, cb) => t.speak(String(word), cb)); }
    function say(text)    { return viaAzure((t, cb) => t.speak(String(text), cb)); }
    function playClip(path) { return viaAzure((t, cb) => t.playUrl(String(path), { onend: cb.onend })); }
    // generalized: a path (has / or .) plays as-is; a bare key keeps the vowel_*.wav convention
    function playSound(v) { const p = /[\/.]/.test(String(v)) ? v : 'clips/vowel_' + v + '.wav'; return viaAzure((t, cb) => t.playUrl(p, { onend: cb.onend })); }
    function stop()       { settle(); const t = TTS(); if (t) { try { t.stop(); } catch (_) {} } }
    function unlock() {   // prime audio on first gesture — file-independent (silent WAV data-uri)
      try { const a = new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA='); a.muted = true; const p = a.play(); if (p && p.catch) p.catch(() => {}); } catch (_) {}
    }
    function has() { return true; }
    async function sequence(keys, gap) { gap = gap == null ? 300 : gap; for (const k of keys) { await play(k); await wait(gap); } }
    return { play, say, playClip, playSound, sequence, stop, unlock, has };
  })();

  /* ---- SFX: short non-speech game-feel cues via WebAudio (free, no assets,
   *      separate channel from the AnaNeural voice). Part of the JUICE layer. ---- */
  const sfx = (function () {
    let ac = null;
    function ctx() {
      if (ac === null) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) { ac = false; } }
      if (ac && ac.state === 'suspended') { try { ac.resume(); } catch (_) {} }
      return ac || null;
    }
    function tone(freq, t0, dur, type, gain) {
      const c = ctx(); if (!c) return;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain || 0.18, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g).connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.02);
    }
    function noise(t0, dur, gain) {                       // splash = short filtered noise burst
      const c = ctx(); if (!c) return;
      const n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      const s = c.createBufferSource(); s.buffer = buf;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400;
      const g = c.createGain(); g.gain.value = gain || 0.25;
      s.connect(f).connect(g).connect(c.destination); s.start(t0);
    }
    return {
      reel()   { const c = ctx(); if (!c) return; tone(520, c.currentTime, 0.08, 'square', 0.08); },
      splash() { const c = ctx(); if (!c) return; noise(c.currentTime, 0.22, 0.22); },
      good()   { const c = ctx(); if (!c) return; const t = c.currentTime; tone(660, t, 0.12, 'sine', 0.16); tone(880, t + 0.09, 0.16, 'sine', 0.16); tone(1320, t + 0.2, 0.18, 'sine', 0.12); },
      bad()    { const c = ctx(); if (!c) return; const t = c.currentTime; tone(300, t, 0.16, 'sine', 0.14); tone(220, t + 0.1, 0.2, 'sine', 0.12); },
      weld()   { const c = ctx(); if (!c) return; const t = c.currentTime; tone(440, t, 0.07, 'sawtooth', 0.09); tone(880, t + 0.05, 0.09, 'sawtooth', 0.11); tone(1320, t + 0.13, 0.13, 'triangle', 0.11); },
      pop()    { const c = ctx(); if (!c) return; tone(700, c.currentTime, 0.06, 'triangle', 0.12); }
    };
  })();

  /* ---- STAGE: the guide mascot ("Bloo" — CSS placeholder, NOT Pepper) + speech
   *      bubble. Real 3D-render Bloo art = a gated paid pass; this stand-in keeps
   *      the build free and on-concept (big-eared listening creature). Poses swap
   *      a class: idle / cheer / think. ---- */
  const stage = (function () {
    const POSE = { idle: 'char/bloo.png', cheer: 'char/bloo-cheer.png', think: 'char/bloo-think.png' };
    const buddy = el('div', 'pg-mascot', '<img class="bloo-img" src="' + POSE.idle + '" alt="Bloo">');
    const bImg = buddy.querySelector('.bloo-img');
    const bubble = el('div', 'stage-bubble from-left', '<p class="bubble-text"></p>');
    bubble.style.display = 'none';
    function pose(name, holdMs) {
      bImg.src = POSE[name] || POSE.idle;
      clearTimeout(pose._t);
      if (name && name !== 'idle') pose._t = setTimeout(() => { bImg.src = POSE.idle; }, holdMs || 1500);
    }
    function say(text, hold) {
      bubble.querySelector('.bubble-text').textContent = text;
      bubble.style.display = 'block';
      clearTimeout(say._t);
      if (hold !== true) say._t = setTimeout(() => { bubble.style.display = 'none'; }, 2400);
    }
    return {
      mount() { document.body.append(buddy, bubble); },
      say, pose,
      cheer() { pose('cheer', 1500); say(['Yes!', 'Got it!', 'Nice catch!', 'Woohoo!'][Math.floor(Math.random() * 4)]); },
      encourage() { pose('think', 1400); say('Hmm, listen again!'); }
    };
  })();

  /* ---- FX: success feedback + the visual JUICE layer (splash droplets, squash,
   *      stars). Reduced-motion gated. ---- */
  const fx = {
    flash(node, ok) {
      node.classList.remove('flash-good', 'flash-soft'); void node.offsetWidth;
      node.classList.add(ok ? 'flash-good' : 'flash-soft');
    },
    squash(node) {
      if (RM || !node) return;
      node.classList.remove('squash'); void node.offsetWidth; node.classList.add('squash');
    },
    stars(node) {
      if (RM || !node) return;
      try {
        const r = node.getBoundingClientRect();
        for (let n = 0; n < 6; n++) {
          const s = el('span', 'star-pop', '★');
          s.style.left = (r.left + r.width / 2) + 'px'; s.style.top = (r.top + r.height / 2) + 'px';
          s.style.setProperty('--dx', (Math.cos(n / 6 * 6.28) * 60).toFixed(0) + 'px');
          s.style.setProperty('--dy', (Math.sin(n / 6 * 6.28) * 60 - 20).toFixed(0) + 'px');
          document.body.append(s); setTimeout(() => s.remove(), 800);
        }
      } catch (e) {}
    },
    // water splash droplets at a viewport point
    splash(x, y, color) {
      if (RM) return;
      for (let n = 0; n < 9; n++) {
        const d = el('span', 'drop'); const ang = (n / 9) * 6.28, sp = rnd(30, 70);
        d.style.left = x + 'px'; d.style.top = y + 'px';
        d.style.background = color || '#7FC6F2';
        d.style.setProperty('--dx', (Math.cos(ang) * sp).toFixed(0) + 'px');
        d.style.setProperty('--dy', (Math.sin(ang) * sp - 26).toFixed(0) + 'px');
        document.body.append(d); setTimeout(() => d.remove(), 650);
      }
    }
  };

  /* ---- CONTENT VALIDATION (generalized targets[]): fail LOUD, never silently
   *      drop. Returns the target keys that have enough words to be playable. ---- */
  function validateContent(content, opts) {
    opts = opts || {};
    const minWords = opts.minWords || 2;
    const per = {}, playable = [], thin = [], placeholderThin = [];
    (content.targets || []).forEach(tg => {
      const n = (tg.words || []).length;
      const placeholders = (tg.words || []).filter(w => w.placeholder).length;
      const real = n - placeholders;
      per[tg.key] = { total: n, real, placeholders };
      if (n >= minWords) playable.push(tg.key); else thin.push(tg.key);
      if (real < minWords) placeholderThin.push(tg.key);
    });
    console.info('[content] per-target (total/real/placeholder):', per);
    if (thin.length || placeholderThin.length) {
      let msg = '';
      if (thin.length) msg += 'NOT playable (need ≥' + minWords + '): ' + thin.join(', ') + '. ';
      if (placeholderThin.length) msg += 'emoji placeholders, needs real art: ' + placeholderThin.join(', ') + '. ';
      console.warn('[content] ' + msg);
      const banner = el('div', 'pg-devbanner', 'art gap (dev) — ' + msg + '<b>artist action.</b>');
      const show = () => { if (document.body && !document.querySelector('.pg-devbanner')) document.body.prepend(banner); };
      if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
    }
    return { per, playable, thin, placeholderThin, ok: thin.length === 0 && placeholderThin.length === 0 };
  }

  const artHTML = w => w.img ? '<img class="fish-img" src="' + w.img + '" alt="">' : '<span class="fish-emoji">' + w.emoji + '</span>';

  /* ====================================================================
   * runFish — THE MECHANIC (cast-and-reel, real direct manipulation).
   *
   * Fish drift across a pond carrying picture-words. Mascot names a target
   * sound. The child DRAGS a hook (on a line from the rod) around the pond;
   * when the hook touches a fish it hooks on and reels up. A target-sound
   * catch lands in the bucket with juice; a wrong catch wriggles + slips back.
   * Real pointer-drag + moving targets + timing — never tap-to-select.
   *
   * opts = { target:{key,label,anchor}, fish:[{word,key,art,onTarget}],
   *          onRoundComplete(res) }
   * ==================================================================== */
  function runFish(host, opts) {
    host.innerHTML = '';
    host.append(el('h2', 'act-title', 'Sound Catch'));
    host.append(el('p', 'act-sub', 'Catch every ' + opts.target.label + ' fish — like ' + opts.target.anchor + '!'));

    const targetTotal = opts.fish.filter(f => f.onTarget).length;
    let caught = 0, reeling = false, raf = 0, running = true, dragging = false;
    const HOOK_REST_Y = 26;   // hook hangs just below the rod, ABOVE the fish, when idle

    const wrap = el('div', 'pond-wrap');
    const pond = el('div', 'pond', '<div class="water-sheen"></div>');
    // rod + line (SVG) + hook
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'line-svg');
    const line = document.createElementNS(NS, 'line'); line.setAttribute('class', 'fish-line');
    svg.append(line);
    const rod = el('div', 'rod');
    const hook = el('div', 'hook', '<div class="hook-tip"></div>');
    // bucket + counter
    const bucket = el('div', 'bucket',
      '<span class="bucket-count">0/' + targetTotal + '</span>' +
      '<div class="bucket-handle"></div>' +
      '<div class="bucket-body"><div class="bucket-pile"></div>' +
      '<div class="bucket-water"><div class="water-top"></div></div></div>' +
      '<div class="bucket-rim"></div>');
    pond.append(svg, rod, hook);
    wrap.append(pond, bucket);
    host.append(wrap);

    // geometry (pond-relative px); set after layout
    let W = 0, H = 0, rodX = 0, rodY = 0, hx = 0, hy = 0;
    function measure() {
      const r = pond.getBoundingClientRect(); W = r.width; H = r.height;
      rodX = W / 2; rodY = -6;
      if (!hx) { hx = W / 2; hy = HOOK_REST_Y; }
    }

    // build fish
    const fishObjs = shuffle(opts.fish).map((w) => {
      const f = el('div', 'fish' + (w.onTarget ? ' on-target' : ''),
        '<div class="fish-inner"><div class="fish-tail"></div><div class="fish-fin"></div>' +
        '<div class="fish-body">' + w.art + '</div><div class="fish-eye"></div></div>');
      f.style.touchAction = 'none';
      pond.append(f);
      return { el: f, w, x: 0, y: 0, vx: 0, baseY: 0, phase: rnd(0, 6.28), amp: rnd(8, 18), hooked: false, caught: false };
    });
    function placeFish() {
      fishObjs.forEach((s) => {
        s.x = rnd(20, Math.max(60, W - 110));
        s.baseY = rnd(H * 0.30, H * 0.86);
        s.y = s.baseY;
        s.vx = (Math.random() < 0.5 ? -1 : 1) * rnd(0.5, 1.2);
        s.el.classList.toggle('swim-left', s.vx < 0);
        s.el.style.transform = 'translate(' + Math.round(s.x) + 'px,' + Math.round(s.y) + 'px)';
      });
    }

    function updateLine() {
      hook.style.transform = 'translate(' + hx + 'px,' + hy + 'px)';
      line.setAttribute('x1', rodX); line.setAttribute('y1', Math.max(0, rodY));
      line.setAttribute('x2', hx); line.setAttribute('y2', hy);
    }

    function dist(s) {
      const cx = s.x + 47, cy = s.y + 30;   // fish translate origin → approx fish-body center
      return Math.hypot(cx - hx, cy - hy);
    }

    function frame() {
      if (!running) return;
      const t = performance.now() / 1000;
      for (const s of fishObjs) {
        if (s.caught || s.hooked) continue;
        s.x += s.vx;
        if (s.x < 10) { s.x = 10; s.vx = Math.abs(s.vx); s.el.classList.remove('swim-left'); }
        if (s.x > W - 104) { s.x = W - 104; s.vx = -Math.abs(s.vx); s.el.classList.add('swim-left'); }
        s.y = s.baseY + Math.sin(t * 1.6 + s.phase) * s.amp;
        s.el.style.transform = 'translate(' + Math.round(s.x) + 'px,' + Math.round(s.y) + 'px)';
      }
      updateLine();
      if (!reeling && dragging) {            // only catch while the child is actively dragging the hook
        for (const s of fishObjs) {
          if (s.caught || s.hooked) continue;
          if (dist(s) < 52) { hookFish(s); break; }
        }
      }
      raf = requestAnimationFrame(frame);
    }

    function vpCenter(node) { const r = node.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }

    function hookFish(s) {
      reeling = true; s.hooked = true;
      s.el.classList.add('hooked');
      sfx.reel();
      const onTarget = s.w.onTarget;
      // reel: glide the fish along to the hook, then up toward rod/bucket
      s.el.style.transition = 'transform .34s cubic-bezier(.4,1.3,.5,1)';
      s.x = hx; s.y = hy; s.el.style.transform = 'translate(' + hx + 'px,' + hy + 'px)';
      setTimeout(() => {
        if (onTarget) {
          // reel up out of the water toward the bucket
          s.el.style.transition = 'transform .4s ease-in, opacity .4s';
          s.x = clamp(W - 30, 0, W); s.y = -40;
          s.el.style.transform = 'translate(' + s.x + 'px,' + s.y + 'px) scale(.6)';
          s.el.style.opacity = '0.2';
          const bc = vpCenter(bucket);
          sfx.good(); fx.splash(bc.x, bc.y, '#FFD66B'); stage.cheer();
          // bucket feedback = splash + the fish drop + water rise (handled on settle below)
          audio.play(s.w.word);
          setTimeout(() => {
            s.caught = true; s.el.remove();
            caught++;
            // dump the caught picture into the bucket (it drops in + piles up)
            const pile = bucket.querySelector('.bucket-pile');
            if (pile) {
              const idx = pile.children.length, cols = 2, cw = 40, rh = 26;
              const pic = el('div', 'caught-pic', s.w.art);
              pic.style.left = ((idx % cols) * cw + (Math.random() * 7)) + 'px';        // stack 2-wide
              pic.style.bottom = (Math.floor(idx / cols) * rh + (Math.random() * 5)) + 'px'; // …then up
              pic.style.setProperty('--r', (Math.random() * 34 - 17).toFixed(0) + 'deg');  // random tilt
              pile.append(pic);
            }
            const water = bucket.querySelector('.bucket-water');
            if (water) water.style.height = Math.min(80 + caught * 5, 102) + 'px';   // ~3/4 full, tops up as fish pile in
            bucket.querySelector('.bucket-count').textContent = caught + '/' + targetTotal;
            reeling = false;
            if (caught >= targetTotal) done();
          }, 360);
        } else {
          // wrong: small lift + wriggle, splash, then drop back and resume
          const c = vpCenter(s.el); sfx.bad(); fx.splash(c.x, c.y, '#9FB6D6');
          stage.encourage();
          s.el.classList.add('wriggle');
          audio.play(s.w.word);
          s.el.style.transition = 'transform .3s ease';
          s.y = s.baseY; s.el.style.transform = 'translate(' + Math.round(s.x) + 'px,' + Math.round(s.y) + 'px)';
          setTimeout(() => {
            s.el.classList.remove('hooked', 'wriggle');
            s.el.style.transition = '';
            s.hooked = false; reeling = false;
          }, 520);
        }
      }, 360);
    }

    function done() {
      running = false; cancelAnimationFrame(raf);
      setTimeout(() => { if (typeof opts.onRoundComplete === 'function') opts.onRoundComplete({ caught, total: targetTotal }); }, 300);
    }

    // pointer: the hook follows the finger (real drag). It only CATCHES while
    // actively dragged; on release it reels back up to rest, out of the fish.
    function moveTo(clientX, clientY) {
      const r = pond.getBoundingClientRect();
      hx = clamp(clientX - r.left, 16, W - 16);
      hy = clamp(clientY - r.top, 8, H - 12);
      updateLine();
    }
    pond.addEventListener('pointerdown', e => { dragging = true; try { pond.setPointerCapture(e.pointerId); } catch (_) {} moveTo(e.clientX, e.clientY); hook.classList.add('grab'); });
    pond.addEventListener('pointermove', e => { if (dragging) moveTo(e.clientX, e.clientY); });
    const endDrag = () => {
      dragging = false; hook.classList.remove('grab');
      hx = W / 2; hy = HOOK_REST_Y; updateLine();   // reel the line back up to rest, out of the fish
    };
    pond.addEventListener('pointerup', endDrag);
    pond.addEventListener('pointercancel', endDrag);

    // teach-before-test: model the target sound SLOWLY + explain it, then instruct.
    // (Paced + explanatory per David: /a/ … /a/ … like apple … it's a short vowel …
    //  catch every fish with the /a/ sound. Bubble text == what is being played.)
    measure(); placeFish(); updateLine();
    const T = opts.target;
    (async () => {
      if (opts.teachDelayMs) await wait(opts.teachDelayMs);   // wait out the water-sweep reveal on transitioned rounds
      stage.say('Listen carefully…', true); await wait(550);
      stage.say(T.label, true);
      await audio.playSound(T.key); await wait(700);
      await audio.playSound(T.key); await wait(700);
      stage.say(T.label + ' … like ' + T.anchor + '!', true);
      await audio.playSound(T.key); await wait(320);
      await audio.say(T.anchor + '.'); await wait(750);
      stage.say(T.label + ' is a short vowel sound.', true);
      await audio.say('It is a short vowel sound.'); await wait(700);
      stage.say('Now — catch every fish with the ' + T.label + ' sound!', true);
      await audio.playSound(T.key); await wait(280);
      await audio.say('Catch every fish with this sound, like ' + T.anchor + '!');
    })();
    window.addEventListener('resize', () => { measure(); }, { passive: true });
    raf = requestAnimationFrame(frame);
  }

  /* ---- ROUND TRANSITION (David: themed water sweep): a win-celebration beat,
   *      then a water curtain that rises to HIDE the scene swap, announces the next
   *      vowel, and drains to reveal the new pond. Reusable across sort/fish apps. ---- */
  function celebrateRound(host, opts) {
    return new Promise(resolve => {
      stage.pose('cheer', 1700);
      stage.say('You caught all the ' + opts.label + ' fish! 🎉', true);
      sfx.good();
      const pile = host.querySelector('.bucket-pile');               // caught fish do a happy bounce
      if (pile) { pile.classList.remove('cheer'); void pile.offsetWidth; pile.classList.add('cheer'); }
      const bk = host.querySelector('.bucket'); if (bk) fx.stars(bk);
      host.append(el('div', 'round-cheer',
        '<div class="rc-star">★</div><div class="rc-msg">Pond ' + opts.roundNum + ' of ' + opts.total + ' done!</div>'));
      setTimeout(resolve, 1300);
    });
  }

  function waterSweep(opts) {
    return new Promise(resolve => {
      const curtain = el('div', 'water-curtain', '<div class="wc-top"></div><div class="wc-bridge"></div>');
      document.body.append(curtain);                 // on <body> so host.innerHTML='' can't wipe it
      void curtain.offsetWidth;
      curtain.classList.add('cover');                // rise to cover (~.6s)
      setTimeout(() => {
        if (typeof opts.onCovered === 'function') opts.onCovered();   // swap the scene UNDER the cover
        const br = curtain.querySelector('.wc-bridge');
        if (br) br.textContent = opts.bridgeText || '';
        curtain.classList.add('show-bridge');
        setTimeout(() => {
          curtain.classList.remove('cover'); curtain.classList.add('recede');   // drain to reveal
          setTimeout(() => { curtain.remove(); resolve(); }, 720);
        }, 850);
      }, 600);
    });
  }

  /* ---- SESSION: chain rounds, rotate the target sound, ramp difficulty.
   *      App supplies the playable targets; this owns round flow + session end. ---- */
  function runFishSession(host, opts) {
    const targetsByKey = {}; opts.content.targets.forEach(t => { targetsByKey[t.key] = t; });
    const playable = opts.playable.slice();
    const maxRounds = opts.maxRounds || Math.min(4, playable.length + 1);
    const state = { round: 0, seen: {}, stars: 0 };

    function pickTarget() {
      const ordered = shuffle(playable).sort((a, b) => (state.seen[a] || 0) - (state.seen[b] || 0));
      const k = ordered[0]; state.seen[k] = (state.seen[k] || 0) + 1; return k;
    }
    function buildFish(targetKey, level) {
      const tg = targetsByKey[targetKey];
      const nTarget = Math.min(2 + level, (tg.words || []).length, 4);
      const fish = shuffle(tg.words).slice(0, nTarget).map(w => ({ word: w.word, key: targetKey, art: artHTML(w), onTarget: true }));
      // distractors from other playable targets
      const others = playable.filter(k => k !== targetKey);
      const nDist = Math.min(1 + level, 4);
      const pool = shuffle(others.flatMap(k => targetsByKey[k].words.map(w => ({ w, k }))));
      pool.slice(0, nDist).forEach(({ w, k }) => fish.push({ word: w.word, key: k, art: artHTML(w), onTarget: false }));
      return fish;
    }
    function startRound(key, teachDelayMs) {
      const level = Math.min(state.round, 2);
      runFish(host, {
        target: targetsByKey[key],
        fish: buildFish(key, level),
        teachDelayMs: teachDelayMs || 0,
        onRoundComplete() {
          const justLabel = targetsByKey[key].label;              // the vowel just finished
          state.round++; state.stars++;
          const last = state.round >= maxRounds;
          const nextKey = last ? null : pickTarget();
          celebrateRound(host, { label: justLabel, roundNum: state.round, total: maxRounds })
            .then(() => waterSweep({
              bridgeText: last ? 'You did it! 🎉' : 'Next sound: ' + targetsByKey[nextKey].label,
              onCovered: () => { if (last) finish(host); else startRound(nextKey, 900); }   // swap under the cover
            }));
        }
      });
    }
    // autoplay gate: first gesture unlocks audio
    host.innerHTML = '';
    const startWrap = el('div', 'start-wrap');
    const startBtn = el('button', 'big-next', '🎣  Play');
    startBtn.addEventListener('click', () => { audio.unlock(); startRound(pickTarget(), 0); });
    startWrap.append(startBtn);
    host.append(startWrap);
  }

  /* ---- FINISH (activity-only celebration — no diagnostics) ---- */
  function finish(host) {
    host.innerHTML = '';
    host.append(el('div', 'finish-stars', '★★★'));
    host.append(el('p', 'act-sub', 'Great fishing! You filled the bucket!'));
    const again = el('button', 'big-next', 'Play again');
    again.onclick = () => { if (typeof window.startActivity === 'function') window.startActivity(); };
    host.append(again);
    stage.cheer();
  }

  /* ====================================================================
   * runDigraph — THE MECHANIC ("Sound Weld"): two letters fuse to one sound.
   * A pictured word shows a 2-cell gap (🚢 [_][_]ip). The child drags the two
   * letters that make the digraph into the gap; when both correct letters land,
   * they WELD into one glowing capsule that plays the single sound, the word
   * completes, and the picture cheers. Wrong pair → gentle shake + pop-back.
   * Stationary tiles, the gap is the only target (age-5 motor-safe). A stuck
   * hint pulses the right tiles after a pause. The fusion IS the answer.
   * opts = { target:{key,label,ipa,sound,teach}, word, tray:[chars],
   *          teachFirst, teachDelayMs, onRoundComplete(res) }
   * ==================================================================== */
  const dgArt = w => (w.img && !w.placeholder)
    ? '<img class="dg-img" src="' + w.img + '" alt="">'
    : '<span class="dg-emoji">' + (w.emoji || '?') + '</span>';

  function dgShake(n) { if (RM || !n) return; n.classList.remove('dg-shake'); void n.offsetWidth; n.classList.add('dg-shake'); setTimeout(() => n.classList.remove('dg-shake'), 520); }
  function dgConfetti(node) {
    if (RM || !node) return;
    try {
      const r = node.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const cols = ['#2F6BF6', '#FFD66B', '#3FB76B', '#F4584E', '#9B6BF6'];
      for (let i = 0; i < 18; i++) {
        const c = el('span', 'confetti'); const a = rnd(0, 6.28), sp = rnd(70, 160);
        c.style.left = cx + 'px'; c.style.top = cy + 'px'; c.style.background = cols[i % cols.length];
        c.style.setProperty('--dx', (Math.cos(a) * sp).toFixed(0) + 'px');
        c.style.setProperty('--dy', (Math.sin(a) * sp - 34).toFixed(0) + 'px');
        c.style.setProperty('--rot', rnd(-240, 240).toFixed(0) + 'deg');
        document.body.append(c); setTimeout(() => c.remove(), 950);
      }
    } catch (e) {}
  }

  function runDigraph(host, opts) {
    host.innerHTML = '';
    const T = opts.target, Wd = opts.word;
    try { window.__dgRound = { digraph: Wd.digraph, word: Wd.word, frame: Wd.frame, level: T.level || 0 }; } catch (_) {}  // playtest hook
    const need = Wd.digraph.split('').sort().join('');        // canonical letter set, e.g. 'hs'
    const gi = Wd.frame.indexOf('__');
    const before = Wd.frame.slice(0, gi), after = Wd.frame.slice(gi + 2);

    const wrap = el('div', 'dg-wrap');
    wrap.append(el('div', 'dg-pic', dgArt(Wd)));
    const wordRow = el('div', 'dg-word');
    if (before) wordRow.append(el('span', 'dg-fixed', before));
    const slot = el('div', 'dg-slot');
    const cellA = el('div', 'dg-cell'), cellB = el('div', 'dg-cell');
    slot.append(cellA, cellB);
    wordRow.append(slot);
    if (after) wordRow.append(el('span', 'dg-fixed', after));
    wrap.append(wordRow);
    const tray = el('div', 'dg-tray');
    wrap.append(tray);
    host.append(wrap);

    const cells = [cellA, cellB];
    let solved = false, busy = false, hintT = 0;
    const cellChar = c => (c.firstChild ? c.firstChild.dataset.ch : null);
    const placedSet = () => cells.map(cellChar).filter(Boolean).sort().join('');

    function cellUnder(x, y) {
      for (const c of cells) {
        const r = c.getBoundingClientRect(), pad = 30;       // generous age-5 hit area
        if (x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) return c;
      }
      return null;
    }
    function attachDrag(t) {
      let dragging = false, ox = 0, oy = 0;
      const move = (x, y) => { t.style.left = Math.round(x - ox) + 'px'; t.style.top = Math.round(y - oy) + 'px'; };
      const down = e => {
        if (solved || busy || t.classList.contains('placed')) return;
        dragging = true; t.classList.add('grab');
        try { t.setPointerCapture(e.pointerId); } catch (_) {}
        const r = t.getBoundingClientRect(); ox = e.clientX - r.left; oy = e.clientY - r.top;
        t.style.position = 'fixed'; t.style.zIndex = '50'; t.style.width = r.width + 'px'; t.style.margin = '0';
        move(e.clientX, e.clientY);
      };
      const up = e => {
        if (!dragging) return; dragging = false; t.classList.remove('grab');
        const cell = cellUnder(e.clientX, e.clientY);
        t.style.position = ''; t.style.left = ''; t.style.top = ''; t.style.zIndex = ''; t.style.width = ''; t.style.margin = '';
        if (cell && !cell.firstChild) { cell.append(t); t.classList.add('placed'); check(); }
        else tray.append(t);
      };
      t.addEventListener('pointerdown', down);
      t.addEventListener('pointermove', e => { if (dragging) move(e.clientX, e.clientY); });
      t.addEventListener('pointerup', up);
      t.addEventListener('pointercancel', up);
    }
    const makeTile = ch => { const t = el('div', 'dg-tile', ch); t.dataset.ch = ch; t.style.touchAction = 'none'; attachDrag(t); return t; };
    shuffle(opts.tray).forEach(ch => tray.append(makeTile(ch)));
    cells.forEach(c => c.addEventListener('click', () => {       // tap a placed letter to take it back
      if (solved || busy) return; const ch = c.firstChild; if (ch) { ch.classList.remove('placed'); tray.append(ch); }
    }));

    function check() {
      if (!cells.every(c => c.firstChild)) return;
      busy = true; clearTimeout(hintT);
      if (placedSet() === need) win(); else reject();
    }
    function win() {
      solved = true;
      const pic = wrap.querySelector('.dg-pic');
      slot.classList.add('slam'); sfx.pop();                   // 1) the two letters rush together…
      setTimeout(() => {
        cells.forEach(c => { while (c.firstChild) c.firstChild.remove(); });
        slot.classList.remove('slam'); slot.classList.add('welded');
        slot.innerHTML = '<div class="dg-capsule">' + Wd.digraph + '</div>';
        const cap = slot.querySelector('.dg-capsule');
        sfx.weld(); fx.squash(cap); fx.stars(cap); dgShake(wrap);   // 2) …SLAM: spark + screen-shake
        (async () => {
          await wait(190);
          await audio.playClip(T.sound);                       // the single digraph sound /ʃ/ — capsule pulses
          cap.classList.add('pulse');
          slot.classList.add('done');
          if (pic) { pic.classList.add('celebrate'); fx.stars(pic); }   // 3) the picture leaps + celebrates
          dgConfetti(pic || wrap); sfx.good(); stage.cheer();
          await wait(320);
          await audio.playClip(Wd.clip);                       // …then the whole word
          if (typeof opts.addToShelf === 'function') opts.addToShelf(Wd);   // collect it on the Word Wall
          await wait(560);
          if (typeof opts.onRoundComplete === 'function') opts.onRoundComplete({ word: Wd.word, ok: true });
        })();
      }, 230);
    }
    function reject() {                                         // wrong pair — weaker feedback than a win (no stars/cheer)
      sfx.bad(); stage.encourage(); slot.classList.add('shake');
      setTimeout(() => {
        slot.classList.remove('shake');
        cells.forEach(c => { const ch = c.firstChild; if (ch) { ch.classList.remove('placed'); tray.append(ch); } });
        busy = false; scheduleHint();
      }, 650);
    }
    function scheduleHint() {
      clearTimeout(hintT);
      hintT = setTimeout(() => {
        if (solved || busy) return;
        Wd.digraph.split('').forEach(ch => {
          const tl = tray.querySelector('.dg-tile[data-ch="' + ch + '"]');
          if (tl) { tl.classList.remove('hintpulse'); void tl.offsetWidth; tl.classList.add('hintpulse'); }
        });
        scheduleHint();
      }, 8000);
    }

    (async () => {                                             // teach-before-test (slow, explanatory)
      if (opts.teachDelayMs) await wait(opts.teachDelayMs);
      if (opts.teachFirst) {
        stage.pose('think', 1600);
        stage.say('Two letters make one sound…', true);
        await audio.playClip(T.teach);                         // "Two letters, one sound. /sh/. Like ship."
        await wait(300);
      }
      stage.say('Build the word — drag the two letters in!', true);
      scheduleHint();
    })();
  }

  /* ---- ROUND/STAGE TRANSITION — themed SPARK sweep (not the fishing water).
   *      A flash-curtain rises to hide the swap, announces the next digraph, recedes. ---- */
  function celebrateStage(host, o) {
    return new Promise(resolve => {
      stage.pose('cheer', 1700);
      stage.say('You made every ' + o.label + ' word! 🎉', true);
      sfx.good();
      host.append(el('div', 'round-cheer', '<div class="rc-star">★</div><div class="rc-msg">Stage ' + o.roundNum + ' of ' + o.total + ' done!</div>'));
      setTimeout(resolve, 1300);
    });
  }
  function sparkSweep(o) {
    return new Promise(resolve => {
      const curtain = el('div', 'spark-curtain', '<div class="sc-flash"></div><div class="sc-bridge"></div>');
      document.body.append(curtain); void curtain.offsetWidth;  // on <body> so host.innerHTML='' can't wipe it
      curtain.classList.add('cover');
      setTimeout(() => {
        if (typeof o.onCovered === 'function') o.onCovered();
        const br = curtain.querySelector('.sc-bridge'); if (br) br.textContent = o.bridgeText || '';
        curtain.classList.add('show-bridge');
        setTimeout(() => { curtain.classList.add('recede'); setTimeout(() => { curtain.remove(); resolve(); }, 620); }, 820);
      }, 520);
    });
  }

  /* ---- SESSION: stage per digraph (L1 sh / L2 ch / L3 th) + an L4 mixed round.
   *      Within a stage, distractor letters ramp (≥1 even at the start). ---- */
  const DISTRACT = ['b', 'c', 'd', 'f', 'g', 'k', 'l', 'm', 'n', 'p', 'r', 's', 't', 'w'];
  function runDigraphSession(host, opts) {
    const stages = opts.content.targets.slice()
      .sort((a, b) => (a.level || 0) - (b.level || 0))
      .filter(t => opts.playable.indexOf(t.key) >= 0);
    const MAXW = opts.maxPerStage || 4;
    const mixWords = shuffle(stages.flatMap(s => s.words.slice(0, MAXW).map(w => ({ w, key: s.key })))).slice(0, 4);
    const totalStages = stages.length + (mixWords.length ? 1 : 0);

    // Word Wall — a persistent collection strip that fills with every word built (the goal/progress spine).
    const oldShelf = document.querySelector('.dg-shelf'); if (oldShelf) oldShelf.remove();
    const shelf = el('div', 'dg-shelf', '<span class="shelf-label">★ Word Wall</span><div class="shelf-row"></div>');
    if (host.parentNode) host.parentNode.insertBefore(shelf, host);
    const shelfRow = shelf.querySelector('.shelf-row');
    function addToShelf(Wd) {
      const p = el('div', 'shelf-pic', (Wd.img && !Wd.placeholder) ? '<img src="' + Wd.img + '" alt="">' : (Wd.emoji || '?'));
      shelfRow.append(p);
    }

    function trayFor(word, level, mix) {
      const correct = word.digraph.split('');
      const pool = mix ? ['s', 'c', 't'].filter(x => correct.indexOf(x) < 0)   // distinguishing onsets of sh/ch/th
                       : shuffle(DISTRACT.filter(x => correct.indexOf(x) < 0));
      return shuffle(correct.concat(pool.slice(0, Math.min(1 + level, 3))));    // ≥1 distractor even at level 0
    }

    let si = 0, wi = 0, mi = 0;
    function startWord(teachDelayMs) {
      const stg = stages[si], words = stg.words.slice(0, MAXW), word = words[wi];
      runDigraph(host, {
        target: stg, word, tray: trayFor(word, wi, false), addToShelf,
        teachFirst: wi === 0, teachDelayMs: teachDelayMs || 0,
        onRoundComplete() { wi++; (wi < words.length) ? startWord(0) : endStage(); }
      });
    }
    function endStage() {
      const stg = stages[si];
      celebrateStage(host, { label: stg.label, roundNum: si + 1, total: totalStages }).then(() => {
        si++; wi = 0;
        const lastStage = si >= stages.length;
        sparkSweep({
          bridgeText: lastStage ? (mixWords.length ? 'Now mix them up!' : 'You did it! 🎉') : 'Next: ' + stages[si].label,
          onCovered: () => { lastStage ? (mixWords.length ? startMix(900) : finishDg(host)) : startWord(900); }
        });
      });
    }
    function startMix(teachDelayMs) {
      if (mi >= mixWords.length) { finishDg(host); return; }
      const { w, key } = mixWords[mi];
      const stg = stages.find(s => s.key === key);
      runDigraph(host, {
        target: stg, word: w, tray: trayFor(w, 2, true), addToShelf,
        teachFirst: mi === 0, teachDelayMs: teachDelayMs || 0,
        onRoundComplete() { mi++; startMix(0); }
      });
    }

    host.innerHTML = '';
    const sw = el('div', 'start-wrap');
    const btn = el('button', 'big-next', '✨  Play');
    btn.addEventListener('click', () => { audio.unlock(); startWord(0); });
    sw.append(btn); host.append(sw);
  }
  function finishDg(host) {
    host.innerHTML = '';
    host.append(el('div', 'finish-stars', '★★★'));
    host.append(el('p', 'act-sub', 'Great welding! You built every word!'));
    const again = el('button', 'big-next', 'Play again');
    again.onclick = () => { if (typeof window.startActivity === 'function') window.startActivity(); };
    host.append(again);
    stage.cheer();
  }

  window.PG = { audio, sfx, stage, fx, validateContent, runFish, runFishSession, runDigraph, runDigraphSession, RM };
})();
