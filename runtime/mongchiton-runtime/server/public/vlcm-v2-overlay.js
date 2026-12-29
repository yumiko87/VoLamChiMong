/* VoLamChiMong v2 non-destructive overlay pill injected into /choi/index.html.
 * Adds features from play.kyucvlcm.click without altering client/ or client-readable/:
 *   - Treo máy siêu nhẹ (5 FPS requestAnimationFrame throttle)
 *   - FPS Cap selector (Không / 60 / 30 / 5) + live FPS readout
 *   - Multi-channel switcher (Kênh 1–4)
 *   - Collapsible minimal pill so zero native HUD buttons are ever occluded.
 */
(function () {
  if (window.__VLCM_V2_OVERLAY__) return;
  window.__VLCM_V2_OVERLAY__ = true;

  var nativeRaf = window.requestAnimationFrame.bind(window);
  var nativeFetch = window.fetch ? window.fetch.bind(window) : null;
  var gameToken = null;
  if (nativeFetch) {
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      return nativeFetch(input, init).then(function (res) {
        if (url.indexOf('/api/login') !== -1 && res.ok) {
          try {
            res.clone().json().then(function (d) {
              if (d && d.token) {
                gameToken = d.token;
                window.__vlcmGameToken = d.token;
              }
            }).catch(function () {});
          } catch (e) {}
        }
        return res;
      });
    };
  }
  var targetFps = 0;
  var ultraLite = false;
  var lastRun = 0;
  var fpsFrames = 0;
  var fpsStart = performance.now();
  var liveFps = 0;

  window.requestAnimationFrame = function (cb) {
    var eff = ultraLite ? 5 : targetFps;
    if (eff <= 0) {
      return nativeRaf(function (ts) {
        fpsFrames++;
        if (ts - fpsStart >= 1000) {
          liveFps = Math.round((fpsFrames * 1000) / (ts - fpsStart));
          fpsFrames = 0;
          fpsStart = ts;
        }
        cb(ts);
      });
    }
    var minMs = 1000 / eff;
    var timer = setTimeout(function () {
      nativeRaf(function (ts) {
        lastRun = ts;
        fpsFrames++;
        if (ts - fpsStart >= 1000) {
          liveFps = Math.round((fpsFrames * 1000) / (ts - fpsStart));
          fpsFrames = 0;
          fpsStart = ts;
        }
        cb(ts);
      });
    }, Math.max(0, minMs - (performance.now() - lastRun)));
    return timer;
  };

  function mount() {
    var bar = document.createElement('div');
    bar.id = 'vlcm-v2-pill';
    bar.style.cssText = [
      'position:fixed', 'top:2px', 'left:50%', 'transform:translateX(-50%)',
      'z-index:99990', 'display:flex', 'align-items:center', 'gap:5px',
      'background:rgba(12,18,32,0.84)', 'border:1px solid rgba(212,164,77,0.5)',
      'border-radius:14px', 'padding:1px 8px', 'color:#f5d58e',
      'font:10px/1.2 system-ui,-apple-system,sans-serif',
      'box-shadow:0 3px 10px rgba(0,0,0,0.4)', 'user-select:none'
    ].join(';');

    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.textContent = 'v2';
    toggle.title = 'Mở / thu gọn thanh tối ưu VLCM v2';
    toggle.style.cssText = 'background:#c9973e;color:#111;border:none;border-radius:10px;padding:1px 6px;font-weight:700;cursor:pointer;font-size:10px;';

    var fpsEl = document.createElement('span');
    fpsEl.id = 'vlcm-v2-fps';
    fpsEl.textContent = 'FPS --';
    fpsEl.style.cssText = 'min-width:46px;color:#e2e8f0;';

    var body = document.createElement('span');
    body.style.cssText = 'display:flex;align-items:center;gap:6px;';

    var liteBtn = document.createElement('button');
    liteBtn.type = 'button';
    liteBtn.id = 'vlcm-v2-lite';
    liteBtn.textContent = 'Siêu nhẹ: TẮT';
    liteBtn.style.cssText = 'background:#1e293b;color:#e2e8f0;border:1px solid #475569;border-radius:8px;padding:2px 7px;cursor:pointer;font-size:10px;';
    liteBtn.addEventListener('click', function () {
      ultraLite = !ultraLite;
      liteBtn.textContent = ultraLite ? 'Siêu nhẹ: 5 FPS' : 'Siêu nhẹ: TẮT';
      liteBtn.style.background = ultraLite ? '#15803d' : '#1e293b';
      fpsEl.textContent = 'FPS ' + (ultraLite ? 5 : liveFps);
    });

    var fpsSel = document.createElement('select');
    fpsSel.id = 'vlcm-v2-fps-cap';
    fpsSel.style.cssText = 'background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:1px 4px;font-size:10px;';
    [[0, 'Max FPS'], [60, '60 FPS'], [30, '30 FPS']].forEach(function (pair) {
      var o = document.createElement('option');
      o.value = String(pair[0]);
      o.textContent = pair[1];
      fpsSel.appendChild(o);
    });
    fpsSel.addEventListener('change', function () {
      targetFps = Number(fpsSel.value) || 0;
    });

    var chSel = document.createElement('select');
    chSel.id = 'vlcm-v2-channel';
    chSel.style.cssText = 'background:#0f172a;color:#f5d58e;border:1px solid #475569;border-radius:6px;padding:1px 4px;font-size:10px;';
    for (var i = 1; i <= 4; i++) {
      var opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = 'Kênh ' + i;
      chSel.appendChild(opt);
    }
    chSel.addEventListener('change', function () {
      var ch = Number(chSel.value) || 1;
      try { sessionStorage.setItem('vlcm_v2_channel', String(ch)); } catch (e) {}
      if (!gameToken) return;
      fetch('/api/channel/select', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + gameToken },
        body: JSON.stringify({ channel: ch, token: gameToken })
      }).catch(function () {});
    });

    var expanded = false;
    body.style.display = 'none';
    toggle.addEventListener('click', function () {
      expanded = !expanded;
      body.style.display = expanded ? 'flex' : 'none';
    });

    body.appendChild(fpsEl);
    body.appendChild(liteBtn);
    body.appendChild(fpsSel);
    body.appendChild(chSel);
    bar.appendChild(toggle);
    bar.appendChild(body);
    document.body.appendChild(bar);

    setInterval(function () {
      fpsEl.textContent = 'FPS ' + (liveFps || (ultraLite ? 5 : '--'));
    }, 1000);

    // Restore "Nạp" (.ev-nap) to its original icon/behavior and place "Kỳ ngộ"
    // in the "Tải Launcher" (.ev-tai-launcher) slot right beside "Nạp".
    function patchTopBar() {
      var launchBtns = document.querySelectorAll('.ev-tai-launcher');
      launchBtns.forEach(function (btn) {
        btn.style.display = '';
        if (btn.dataset.vlcmKyNgo === '1') return;
        btn.dataset.vlcmKyNgo = '1';
        btn.classList.add('vlcm-kyngo-btn');
        btn.style.background = 'none';
        btn.style.backgroundImage = 'none';
        btn.title = 'Kỳ ngộ giang hồ';
        btn.setAttribute('aria-label', 'Kỳ ngộ');
        btn.textContent = '';
        var orb = document.createElement('div');
        orb.className = 'vlcm-kyngo-orb';
        orb.textContent = 'Kỳ';
        var lbl = document.createElement('span');
        lbl.className = 'vlcm-kyngo-lbl';
        lbl.textContent = 'Kỳ ngộ';
        btn.appendChild(orb);
        btn.appendChild(lbl);
        btn.addEventListener('click', function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          ev.stopImmediatePropagation();
          if (window.__vlcmOpenKyNgo) window.__vlcmOpenKyNgo('tientrang');
        }, true);
      });
    }
    patchTopBar();
    setInterval(patchTopBar, 700);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
