/* VoLamChiMong v0.5.0 — 13-Tab "Kỳ ngộ giang hồ" UI matching 42.96.16.138/choi/
 * + preserves play.kyucvlcm.click's 154-item/7-tab Tiền Trang Chi Mộng, Giftcodes, Đăng nhập, Năng động & Tích Lũy Nhận Quà.
 */
(function () {
  if (window.__VLCM_KYNGO_UI__) return;
  window.__VLCM_KYNGO_UI__ = true;

  var NAV = [
    { id: 'tientrang',       label: 'Tiền Trang Chi Mộng', icon: '/cdn/art/program526/skin/ui.tse/ui.ico.money.silver.png' },
    { id: 'ngoaihinh',       label: 'Ngoại hình',          icon: '/cdn/res/data/ico_jpg/icon_2300.jpg' },
    { id: 'doanchienthuong', label: 'Đoạn Chiến Thương',   icon: '/cdn/res/data/ico_jpg/icon_16742.jpg', mist: true },
    { id: 'diemdanh',        label: 'Điểm danh',           icon: '/cdn/res/data/ico_jpg/icon_3527.jpg' },
    { id: 'quaonline',       label: 'Quà online',          icon: '/cdn/res/data/ico_jpg/icon_5479.jpg' },
    { id: 'bikipmoi',        label: 'Bí kíp mới',          icon: '/cdn/res/data/ico_jpg/icon_2918.jpg' },
    { id: 'doimonphai',      label: 'Đổi môn phái',        icon: '/cdn/res/data/ico_jpg/icon_2940.jpg' },
    { id: 'honhoan',         label: 'Hồn Hoàn',            icon: '/cdn/res/data/ico_jpg/icon_4847.jpg', soul: true },
    { id: 'luclong',         label: 'Lục Long',            icon: '/cdn/res/data/ico_jpg/icon_21012.jpg' },
    { id: 'thienphu',        label: 'Thiên Phú',           icon: '/cdn/res/data/ico_jpg/icon_2378.jpg' },
    { id: 'vanbaocac',       label: 'Vạn Bảo Các',         icon: '/cdn/res/data/ico_jpg/icon_10675.jpg' },
    { id: 'thucuoithan',     label: 'Thú cưỡi Thần',       icon: '/cdn/res/data/ico_jpg/icon_4585.jpg' },
    { id: 'thumuadothan',    label: 'Thu mua đồ Thần',     icon: '/cdn/res/data/ico_jpg/icon_5308.jpg' },
  ];

  var SECTS = [
    { id: 1, name: 'Thiếu Lâm', img: '/cdn/res/ui/xingxiang_shaolin.png' },
    { id: 2, name: 'Toàn Chân', img: '/cdn/res/ui/xingxiang_quanzhen.png' },
    { id: 3, name: 'Cổ Mộ',     img: '/cdn/res/ui/xingxiang_gumu.png' },
    { id: 4, name: 'Đào Hoa',   img: '/cdn/res/ui/xingxiang_taohua.png' },
  ];

  var state = null;
  var activeNav = 'tientrang';
  var ttMode = 'bank'; // 'bank' | 'shop'
  var ttTab = 1;
  var ttSearch = '';
  var selectedRowId = 0;
  var ddMode = 'month'; // 'month' | 'daily' | 'spend'
  var hhGuard = true;
  var msgText = '';
  var msgErr = false;
  var backdrop = null;

  function fmt(n) { return Number(n || 0).toLocaleString('vi-VN'); }
  function getToken() { return window.__vlcmGameToken || ''; }
  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt !== undefined && txt !== null) e.textContent = txt;
    return e;
  }
  function img(src, alt) {
    var i = document.createElement('img');
    i.src = src;
    i.alt = alt || '';
    i.loading = 'lazy';
    return i;
  }
  function setMsg(txt, err) {
    msgText = txt || '';
    msgErr = !!err;
    var m = backdrop && backdrop.querySelector('.kn-msg');
    if (m) { m.textContent = msgText; m.className = 'kn-msg' + (msgErr ? ' err' : ''); }
    var t = backdrop && backdrop.querySelector('.kn-toast');
    if (t) {
      t.textContent = msgText;
      t.className = 'kn-toast' + (msgText ? ' show' : '') + (msgErr ? ' err' : '');
    }
  }
  function bonusSummary(b) {
    if (!b) return 'Chưa có thuộc tính';
    var parts = [];
    if (b.atk) parts.push('Công +' + fmt(b.atk));
    if (b.def) parts.push('Thủ +' + fmt(b.def));
    if (b.hp) parts.push('HP +' + fmt(b.hp));
    if (b.mp) parts.push('MP +' + fmt(b.mp));
    if (b.pp) parts.push('TL +' + fmt(b.pp));
    if (b.crit) parts.push('Bạo +' + fmt(b.crit));
    if (b.dodge) parts.push('Né +' + fmt(b.dodge));
    return parts.length ? parts.join(' · ') : 'Chưa có thuộc tính';
  }

  function apiGet(path) {
    var tok = getToken();
    return fetch(path + (tok ? '?token=' + encodeURIComponent(tok) : ''), {
      headers: tok ? { Authorization: 'Bearer ' + tok } : {},
    }).then(function (r) { return r.json(); });
  }
  function apiPost(path, body) {
    var tok = getToken();
    var p = Object.assign({ token: tok }, body || {});
    return fetch(path, {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}),
      body: JSON.stringify(p),
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (d && d.ok) {
        state = d;
        setMsg(d.message || 'Thành công.', false);
        render();
      } else {
        setMsg((d && d.error) || 'Thao tác thất bại.', true);
      }
      return d;
    }).catch(function () { setMsg('Lỗi kết nối máy chủ.', true); });
  }
  function refresh() {
    return apiGet('/api/kyngo/state').then(function (d) {
      if (d && d.ok) { state = d; render(); }
      else setMsg((d && d.error) || 'Hãy đăng nhập vào game trước.', true);
    }).catch(function () { setMsg('Không tải được dữ liệu Kỳ ngộ.', true); });
  }

  function ensureModal() {
    if (backdrop) return backdrop;
    backdrop = el('div', 'hidden');
    backdrop.id = 'vlcm-kyngo-backdrop';
    var dlg = el('div', 'kn-dialog');
    var hdr = el('div', 'kn-header');
    hdr.appendChild(el('h2', '', 'Kỳ ngộ giang hồ'));
    var x = el('button', 'kn-close', '×');
    x.title = 'Đóng';
    x.addEventListener('click', close);
    hdr.appendChild(x);
    dlg.appendChild(hdr);

    var main = el('div', 'kn-main');
    main.appendChild(el('div', 'kn-sidebar'));
    main.appendChild(el('div', 'kn-body'));
    dlg.appendChild(main);

    var ftr = el('div', 'kn-footer');
    ftr.appendChild(el('span', 'kn-wallet', 'Đang tải...'));
    ftr.appendChild(el('span', 'kn-msg', ''));
    var ref = el('button', 'kn-btn', 'Làm mới');
    ref.addEventListener('click', refresh);
    ftr.appendChild(ref);
    dlg.appendChild(ftr);

    backdrop.appendChild(dlg);
    backdrop.addEventListener('click', function (ev) { if (ev.target === backdrop) close(); });
    document.body.appendChild(backdrop);
    return backdrop;
  }

  function open(tab) {
    ensureModal();
    if (tab && NAV.some(function (n) { return n.id === tab; })) activeNav = tab;
    backdrop.classList.remove('hidden');
    render();
    refresh();
  }
  function close() { if (backdrop) backdrop.classList.add('hidden'); }
  window.__vlcmOpenKyNgo = open;

  function renderSidebar(sb) {
    sb.textContent = '';
    NAV.forEach(function (n) {
      var b = el('button', 'kn-nav' + (activeNav === n.id ? ' on' : ''));
      b.type = 'button';
      b.appendChild(img(n.icon, n.label));
      b.appendChild(el('span', '', n.label));
      b.addEventListener('click', function () { activeNav = n.id; render(); });
      sb.appendChild(b);
    });
  }

  function makeBankPair(title, icon, have, banked, currency) {
    var box = el('div', 'kn-box');
    var h = el('div', '', '');
    h.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:6px;margin-bottom:4px;font:bold 15px "Times New Roman",serif;color:#f3d689';
    h.appendChild(img(icon, title)).style.cssText = 'width:26px;height:26px;object-fit:contain';
    h.appendChild(el('span', '', title));
    box.appendChild(h);
    box.appendChild(el('div', 'kn-muted', 'Trong túi ' + fmt(have) + ' · Đã gửi ' + fmt(banked))).style.textAlign = 'center';
    var row = el('div', '');
    row.style.cssText = 'display:flex;gap:6px;justify-content:center;margin-top:8px';
    var inp = el('input', 'kn-input');
    inp.type = 'number'; inp.min = '1'; inp.value = '100'; inp.style.width = '110px';
    var dep = el('button', 'kn-btn', 'Gửi');
    var wit = el('button', 'kn-btn', 'Rút');
    dep.addEventListener('click', function () { apiPost('/api/kyngo/bank', { action: 'deposit', currency: currency, amount: Number(inp.value) || 0 }); });
    wit.addEventListener('click', function () { apiPost('/api/kyngo/bank', { action: 'withdraw', currency: currency, amount: Number(inp.value) || 0 }); });
    row.appendChild(inp); row.appendChild(dep); row.appendChild(wit);
    box.appendChild(row);
    return box;
  }

  // 1. Tiền Trang Chi Mộng (Bank + 10-item Exchange + 154-item/7-tab Shop)
  function renderTienTrang(body) {
    body.appendChild(el('div', 'kn-title', 'Tiền Trang Chi Mộng'));
    var modeBar = el('div', 'kn-subtabs');
    var bBank = el('button', 'kn-subtab' + (ttMode === 'bank' ? ' on' : ''), 'Ngân Khố & Đổi Nguyên Liệu');
    var bShop = el('button', 'kn-subtab' + (ttMode === 'shop' ? ' on' : ''), 'Cửa Hàng Tiền Trang (154 vật phẩm)');
    bBank.addEventListener('click', function () { ttMode = 'bank'; render(); });
    bShop.addEventListener('click', function () { ttMode = 'shop'; render(); });
    modeBar.appendChild(bBank); modeBar.appendChild(bShop);
    body.appendChild(modeBar);

    if (ttMode === 'bank') {
      var scroll = el('div', 'kn-scroll');
      // Shortcut banner to Thu mua đồ Thần
      var banner = el('div', 'kn-box');
      banner.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px';
      var bl = el('div', ''); bl.style.cssText = 'display:flex;align-items:center;gap:10px';
      var bi = img('/cdn/res/data/ico_jpg/icon_5308.jpg', 'Thu mua đồ Thần');
      bi.style.cssText = 'width:40px;height:40px;border:1px solid #d4b86a';
      bl.appendChild(bi);
      var bt = el('div', '');
      bt.appendChild(el('div', 'kn-gold', 'Thu mua đồ Thần'));
      bt.appendChild(el('div', 'kn-muted', '200.000 Vàng không khóa mỗi món'));
      bl.appendChild(bt);
      var goTm = el('button', 'kn-btn', 'Đến thu mua');
      goTm.addEventListener('click', function () { activeNav = 'thumuadothan'; render(); });
      banner.appendChild(bl); banner.appendChild(goTm);
      scroll.appendChild(banner);

      // Ngân khố 2-col
      var gBank = el('div', 'kn-grid2');
      gBank.appendChild(makeBankPair('Vàng', '/cdn/art/program526/skin/ui.tse/ui.ico.money.silver.png', state.wallet.gold, state.wallet.bankGold, 'gold'));
      gBank.appendChild(makeBankPair('Vàng khóa', '/cdn/art/program526/skin/ui.tse/ui.ico.money.lijin.png', state.wallet.locked, state.wallet.bankLocked, 'locked'));
      scroll.appendChild(gBank);
      scroll.appendChild(el('div', 'kn-muted', 'Gửi và rút đúng loại tiền. Không tính lãi hoặc tích nạp.'));

      // 10-item Đổi nguyên liệu bằng Vàng khóa
      scroll.appendChild(el('div', 'kn-subhead', 'Đổi nguyên liệu bằng Vàng khóa'));
      var exGrid = el('div', 'kn-grid2');
      (state.exchange || []).forEach(function (ex) {
        var c = el('div', 'kn-ex-card');
        c.appendChild(img(ex.icon, ex.name));
        var inf = el('div', 'kn-ex-info');
        inf.appendChild(el('div', 'kn-ex-name', ex.name));
        inf.appendChild(el('div', 'kn-ex-meta', 'Có ' + fmt(ex.owned) + ' · ' + fmt(ex.price) + ' Vàng khóa / món'));
        c.appendChild(inf);
        var q = el('input', 'kn-input kn-ex-qty');
        q.type = 'number'; q.min = '1'; q.max = '999'; q.value = '1';
        var btn = el('button', 'kn-btn', 'Đổi');
        btn.addEventListener('click', function () { apiPost('/api/kyngo/exchange', { id: ex.id, count: Number(q.value) || 1 }); });
        c.appendChild(q); c.appendChild(btn);
        exGrid.appendChild(c);
      });
      scroll.appendChild(exGrid);
      body.appendChild(scroll);
      return;
    }

    // Sub-view: 154-item / 7-tab Tiền Trang shop (play.kyucvlcm.click)
    var tabs = state.tientrang.tabs || [];
    var sub = el('div', 'kn-subtabs');
    tabs.forEach(function (t) {
      var b = el('button', 'kn-subtab' + (ttTab === t.id ? ' on' : ''), t.name + ' (' + t.count + ')');
      b.addEventListener('click', function () { ttTab = t.id; selectedRowId = 0; render(); });
      sub.appendChild(b);
    });
    var sInput = el('input', 'kn-input');
    sInput.placeholder = 'Tìm vật phẩm...';
    sInput.style.cssText = 'margin-left:auto;width:155px';
    sInput.value = ttSearch;
    sInput.addEventListener('input', function () { ttSearch = sInput.value; renderShopGrid(); });
    sub.appendChild(sInput);
    body.appendChild(sub);

    var split = el('div', 'kn-tt-split');
    var grid = el('div', 'kn-grid');
    var detail = el('div', 'kn-detail');
    split.appendChild(grid); split.appendChild(detail);
    body.appendChild(split);

    function currentItems() {
      var tabObj = tabs.find(function (t) { return t.id === ttTab; }) || tabs[0];
      var list = tabObj ? tabObj.items : [];
      var q = ttSearch.trim().toLowerCase();
      if (q) list = list.filter(function (it) { return it.name.toLowerCase().includes(q); });
      return list;
    }
    function renderDetail(it) {
      detail.textContent = '';
      if (!it) { detail.appendChild(el('div', 'kn-muted', 'Chọn một vật phẩm để xem chi tiết.')); return; }
      detail.appendChild(img(it.iconUrl, it.name));
      var nm = el('div', 'kn-gold', it.name); nm.style.textAlign = 'center';
      detail.appendChild(nm);
      var pr = el('div', '', 'Giá: ' + fmt(it.price) + ' Vàng / Vé Vàng'); pr.style.textAlign = 'center';
      detail.appendChild(pr);
      if (it.maxLimit > 0) detail.appendChild(el('div', 'kn-muted', 'Giới hạn: ' + it.bought + '/' + it.maxLimit));
      var desc = el('div', 'kn-box', it.desc || 'Vật phẩm Tiền Trang Chi Mộng.');
      desc.style.cssText += ';flex:1;font-size:13px;overflow-y:auto';
      detail.appendChild(desc);
      var row = el('div', ''); row.style.cssText = 'display:flex;gap:6px;align-items:center';
      var q = el('input', 'kn-input'); q.type = 'number'; q.min = '1'; q.max = it.maxLimit > 0 ? String(Math.max(1, it.remaining)) : '999'; q.value = '1'; q.style.width = '64px';
      var buy = el('button', 'kn-btn kn-btn-gold', it.maxLimit > 0 && it.remaining <= 0 ? 'Đã hết lượt' : 'Mua ngay');
      buy.style.flex = '1';
      buy.disabled = it.maxLimit > 0 && it.remaining <= 0;
      buy.addEventListener('click', function () { apiPost('/api/kyngo/tientrang/buy', { rowId: it.rowId, count: Math.max(1, Number(q.value) || 1) }); });
      row.appendChild(q); row.appendChild(buy);
      detail.appendChild(row);
    }
    function renderShopGrid() {
      grid.textContent = '';
      var items = currentItems();
      if (!selectedRowId && items.length) selectedRowId = items[0].rowId;
      var sel = items.find(function (x) { return x.rowId === selectedRowId; }) || items[0] || null;
      items.forEach(function (it) {
        var c = el('div', 'kn-card' + (sel && sel.rowId === it.rowId ? ' sel' : ''));
        if (it.hot) c.appendChild(el('span', 'kn-hot', 'HOT'));
        if (it.maxLimit > 0) c.appendChild(el('span', 'kn-limit', it.remaining + '/' + it.maxLimit));
        c.appendChild(img(it.iconUrl, it.name));
        c.appendChild(el('div', 'kn-card-name', it.name));
        c.appendChild(el('div', 'kn-card-price', fmt(it.price) + ' Vàng'));
        c.addEventListener('click', function () { selectedRowId = it.rowId; renderShopGrid(); });
        grid.appendChild(c);
      });
      renderDetail(sel);
    }
    renderShopGrid();
  }

  // 2. Ngoại hình
  function renderNgoaiHinh(body) {
    body.appendChild(el('div', 'kn-title', 'Ngoại hình'));
    var scroll = el('div', 'kn-scroll');
    var nh = state.ngoaihinh || {};
    var mBox = el('div', 'kn-box');
    mBox.style.cssText = 'display:flex;align-items:center;gap:18px;padding:16px';
    var mFrame = el('div', 'kn-showcase');
    mFrame.appendChild(img('/cdn/res/data/ico_big/ico2293.png', 'Long Lân'));
    mBox.appendChild(mFrame);
    var mt = el('div', ''); mt.style.flex = '1';
    mt.appendChild(el('div', 'kn-gold', 'Long Lân (Truyền Thuyết)')).style.fontSize = '18px';
    mt.appendChild(el('div', 'kn-muted', 'Cần có Thú cưỡi trong chuồng để đổi dáng cưỡi và xuất chiến. (Đang có ' + (nh.mountCount || 0) + ' thú cưỡi)'));
    var mb = el('button', 'kn-btn', nh.mountSkin === 12662 ? 'Gỡ ngoại hình Long Lân' : 'Khoác Long Lân');
    mb.style.marginTop = '10px';
    mb.addEventListener('click', function () { apiPost('/api/kyngo/ngoaihinh', { kind: 'mount' }); });
    mt.appendChild(mb); mBox.appendChild(mt);
    scroll.appendChild(mBox);

    var wh = el('div', 'kn-subhead', 'Thần Binh khi cưỡi thú');
    var rst = el('button', 'kn-btn', 'Về vũ khí gốc');
    rst.addEventListener('click', function () { apiPost('/api/kyngo/ngoaihinh', { kind: 'weapon', value: 0 }); });
    wh.appendChild(rst);
    scroll.appendChild(wh);

    var wGrid = el('div', 'kn-grid2');
    [
      { id: 102602, name: 'Chu Tiên Liêm', icon: '/cdn/res/data/ico_big/ico5305.png' },
      { id: 102601, name: 'Cuồng Long Trảo', icon: '/cdn/res/data/ico_big/ico6157.png' },
    ].forEach(function (w) {
      var c = el('div', 'kn-beast-card' + (nh.weaponSkin === w.id ? ' on' : ''));
      c.appendChild(el('div', 'kn-gold', w.name)).style.fontSize = '16px';
      var wf = el('div', 'kn-showcase');
      wf.appendChild(img(w.icon, w.name));
      c.appendChild(wf);
      var b = el('button', 'kn-btn', nh.weaponSkin === w.id ? 'Đang dùng' : 'Chọn ngoại hình');
      b.style.width = '100%';
      b.disabled = nh.weaponSkin === w.id;
      b.addEventListener('click', function () { apiPost('/api/kyngo/ngoaihinh', { kind: 'weapon', value: w.id }); });
      c.appendChild(b); wGrid.appendChild(c);
    });
    scroll.appendChild(wGrid);
    scroll.appendChild(el('div', 'kn-muted', 'Đổi miễn phí · Không thay đổi thuộc tính chiến đấu.'));
    body.appendChild(scroll);
  }

  // 3. Đoạn Chiến Thương
  function renderDct(body) {
    body.appendChild(el('div', 'kn-title', 'Đoạn Chiến Thương'));
    var scroll = el('div', 'kn-scroll');
    var dct = state.dct || {};
    var top = el('div', 'kn-box');
    top.style.textAlign = 'center';
    top.textContent = 'Cổ Lôi · ' + dct.matches + '/' + dct.maxMatches + ' trận hôm nay · ' + fmt(dct.points) + ' điểm';
    scroll.appendChild(top);

    if (dct.battle) {
      var bt = dct.battle;
      var arena = el('div', 'kn-box');
      var bars = el('div', 'kn-grid2');
      var pCol = el('div', '');
      pCol.appendChild(el('div', 'kn-gold', 'Bạn: ' + bt.playerHp + '/' + bt.playerMax + (bt.buffTurns ? ' (Trợ uy ×' + bt.buffTurns + ')' : '')));
      var pb = el('div', 'kn-bar hp'); var pi = el('i'); pi.style.width = Math.round((bt.playerHp / bt.playerMax) * 100) + '%'; pb.appendChild(pi); pCol.appendChild(pb);
      var eCol = el('div', '');
      eCol.appendChild(el('div', '', bt.enemyName + ': ' + bt.enemyHp + '/' + bt.enemyMax));
      var eb = el('div', 'kn-bar enemy'); var ei = el('i'); ei.style.width = Math.round((bt.enemyHp / bt.enemyMax) * 100) + '%'; eb.appendChild(ei); eCol.appendChild(eb);
      bars.appendChild(pCol); bars.appendChild(eCol);
      arena.appendChild(bars);
      var acts = el('div', ''); acts.style.cssText = 'display:flex;gap:8px;justify-content:center;margin:8px 0';
      [['attack', 'Xuất kích'], ['defend', 'Thủ thế'], ['cheer', 'Trợ uy']].forEach(function (pair) {
        var ab = el('button', 'kn-btn kn-btn-gold', pair[1]);
        ab.addEventListener('click', function () { apiPost('/api/kyngo/dct/action', { move: pair[0] }); });
        acts.appendChild(ab);
      });
      arena.appendChild(acts);
      var log = el('div', 'kn-log');
      (bt.log || []).forEach(function (line) { log.appendChild(el('div', '', line)); });
      arena.appendChild(log);
      scroll.appendChild(arena);
    } else {
      var vs = el('div', 'kn-vs-box');
      var s1 = el('div', 'kn-vs-side');
      s1.appendChild(img('/cdn/res/ui/xingxiang_quanzhen.png', 'Phe Xanh'));
      s1.appendChild(el('div', 'kn-gold', 'Phe Xanh'));
      var j1 = el('button', 'kn-btn', 'Gia nhập phe Xanh');
      j1.addEventListener('click', function () { apiPost('/api/kyngo/dct/join', { side: 'blue' }); });
      s1.appendChild(j1);
      var s2 = el('div', 'kn-vs-side');
      s2.appendChild(img('/cdn/res/ui/xingxiang_shaolin.png', 'Phe Đỏ'));
      s2.appendChild(el('div', 'kn-gold', 'Phe Đỏ'));
      var j2 = el('button', 'kn-btn', 'Gia nhập phe Đỏ');
      j2.addEventListener('click', function () { apiPost('/api/kyngo/dct/join', { side: 'red' }); });
      s2.appendChild(j2);
      vs.appendChild(s1); vs.appendChild(el('div', 'kn-vs-mid', 'VS')); vs.appendChild(s2);
      scroll.appendChild(vs);
    }
    scroll.appendChild(el('div', 'kn-muted', 'Đấu theo lượt với máy. Thủ thế giảm sát thương. Trợ uy hồi máu và tăng sức đánh trong 3 đòn.'));

    var mGrid = el('div', 'kn-grid3');
    (dct.milestones || []).forEach(function (m) {
      var c = el('div', 'kn-mcard' + (m.ready ? ' ready' : ''));
      c.appendChild(el('div', 'kn-gold', m.score + ' điểm'));
      var iw = el('div', 'kn-mcard-ico'); iw.appendChild(img(m.icon, m.name)); iw.appendChild(el('b', '', String(m.count))); c.appendChild(iw);
      c.appendChild(el('div', '', m.name + ' × ' + m.count));
      var b = el('button', 'kn-btn', m.claimed ? 'Đã nhận' : 'Nhận');
      b.disabled = !!m.claimed;
      b.addEventListener('click', function () { apiPost('/api/kyngo/dct/claim', { score: m.score }); });
      c.appendChild(b); mGrid.appendChild(c);
    });
    scroll.appendChild(mGrid);
    body.appendChild(scroll);
  }

  // 4. Điểm danh + Tích Lũy Nhận Quà
  function renderDiemDanh(body) {
    body.appendChild(el('div', 'kn-title', 'Điểm danh'));
    var cm = state.cumulative || {};
    var tabs = el('div', 'kn-subtabs');
    [['month', 'Điểm danh tháng'], ['daily', 'Mỗi ngày tích lũy (1–24 ngày)'], ['spend', 'Tích Tiêu & Nạp Tích Luỹ']].forEach(function (p) {
      var b = el('button', 'kn-subtab' + (ddMode === p[0] ? ' on' : ''), p[1]);
      b.addEventListener('click', function () { ddMode = p[0]; render(); });
      tabs.appendChild(b);
    });
    body.appendChild(tabs);

    var scroll = el('div', 'kn-scroll');
    if (ddMode === 'month') {
      var qBox = el('div', 'kn-box'); qBox.style.textAlign = 'center';
      qBox.appendChild(el('div', 'kn-gold', 'Quà hôm nay · Ngày ' + (cm.signDay || new Date().getDate())));
      var qIcos = el('div', ''); qIcos.style.cssText = 'display:flex;justify-content:center;gap:12px;margin:8px 0 4px';
      [
        { icon: '/cdn/res/data/ico_jpg/icon_2468.jpg', name: 'Kim Sang Dược', n: '5' },
        { icon: '/cdn/res/data/ico_jpg/icon_2469.jpg', name: 'Nội Lực Đan', n: '5' },
      ].forEach(function (it) {
        var iw = el('div', 'kn-mcard-ico'); iw.appendChild(img(it.icon, it.name)); iw.appendChild(el('b', '', it.n)); qIcos.appendChild(iw);
      });
      qBox.appendChild(qIcos);
      qBox.appendChild(el('div', 'kn-muted', 'Kim Sang Dược × 5, Nội Lực Đan × 5')).style.marginBottom = '8px';
      var chk = el('button', 'kn-btn' + (cm.checkedToday ? '' : ' kn-btn-gold'), cm.checkedToday ? 'Đã nhận' : 'Điểm danh ngay');
      chk.disabled = !!cm.checkedToday;
      chk.addEventListener('click', function () { apiPost('/api/kyngo/cumulative/sign-check', {}); });
      qBox.appendChild(chk); scroll.appendChild(qBox);

      scroll.appendChild(el('div', 'kn-subhead', 'Đã điểm danh ' + (cm.signDays || 0) + ' ngày trong tháng'));
      var pb = el('div', 'kn-bar'); var pi = el('i'); pi.style.width = Math.min(100, Math.round(((cm.signDays || 0) / 28) * 100)) + '%'; pb.appendChild(pi);
      scroll.appendChild(pb);

      var mg = el('div', 'kn-grid4');
      (cm.monthMilestones || []).forEach(function (m) {
        var c = el('div', 'kn-mcard' + (m.ready ? ' ready' : ''));
        c.appendChild(el('div', 'kn-gold', m.day + ' ngày'));
        var it = m.items[0];
        var iw = el('div', 'kn-mcard-ico'); iw.appendChild(img(it.icon, it.name)); iw.appendChild(el('b', '', String(it.count))); c.appendChild(iw);
        c.appendChild(el('div', '', it.name + ' × ' + it.count));
        var b = el('button', 'kn-btn', m.claimed ? 'Đã nhận' : 'Nhận');
        b.disabled = !!m.claimed;
        b.addEventListener('click', function () { apiPost('/api/kyngo/diemdanh/claim', { day: m.day }); });
        c.appendChild(b); mg.appendChild(c);
      });
      scroll.appendChild(mg);
    } else if (ddMode === 'daily') {
      (cm.signMilestones || []).forEach(function (ms) {
        var row = el('div', 'kn-row');
        var left = el('div', '');
        left.appendChild(el('div', 'kn-gold', 'Tích lũy ' + ms.day + ' ngày'));
        var list = el('div', 'kn-items');
        ms.items.forEach(function (it) {
          var ch = el('span', 'kn-chip'); ch.appendChild(img(it.iconUrl, it.name)); ch.appendChild(el('span', '', it.name + ' ×' + it.count)); list.appendChild(ch);
        });
        left.appendChild(list);
        var b = el('button', 'kn-btn', ms.claimed ? 'Đã nhận' : 'Nhận');
        b.disabled = !!ms.claimed;
        b.addEventListener('click', function () { apiPost('/api/kyngo/cumulative/sign-claim', { day: ms.day }); });
        row.appendChild(left); row.appendChild(b); scroll.appendChild(row);
      });
    } else {
      (cm.lines || []).forEach(function (line) {
        var box = el('div', 'kn-box');
        box.appendChild(el('div', 'kn-box-h', line.name + ' (hiện: ' + fmt(line.progress) + ')'));
        (line.tiers || []).forEach(function (tier) {
          var row = el('div', 'kn-row');
          var left = el('div', '');
          left.appendChild(el('div', 'kn-gold', 'Mốc ' + fmt(tier.need) + ' Vàng'));
          var list = el('div', 'kn-items');
          (tier.rewards || []).forEach(function (rw) {
            var ch = el('span', 'kn-chip'); ch.appendChild(img('/cdn/res/data/ico_big/ico' + (rw.iconBig || 4036) + '.png', rw.name)); ch.appendChild(el('span', '', rw.name + ' ×' + rw.count)); list.appendChild(ch);
          });
          left.appendChild(list);
          var b = el('button', 'kn-btn', tier.claimed ? 'Đã nhận' : 'Nhận');
          b.disabled = !!tier.claimed;
          b.addEventListener('click', function () { apiPost('/api/kyngo/cumulative/claim', { lineId: line.id, order: tier.order }); });
          row.appendChild(left); row.appendChild(b); box.appendChild(row);
        });
        scroll.appendChild(box);
      });
    }
    body.appendChild(scroll);
  }

  // 5. Quà online (+ Giftcode, Đăng nhập, Năng động)
  function renderQuaOnline(body) {
    body.appendChild(el('div', 'kn-title', 'Quà online'));
    var g = state.gifts || {};
    var scroll = el('div', 'kn-scroll');
    var mins = g.onlineMinutes || 0, secs = (g.onlineSeconds || 0) % 60;
    var top = el('div', 'kn-box'); top.style.textAlign = 'center';
    top.appendChild(el('div', 'kn-gold', 'Thời gian online hôm nay · ' + mins + ' phút ' + secs + ' giây'));
    var pb = el('div', 'kn-bar'); var pi = el('i'); pi.style.width = Math.min(100, Math.round((mins / 120) * 100)) + '%'; pb.appendChild(pi);
    top.appendChild(pb);
    top.appendChild(el('div', 'kn-muted', 'Đủ thời gian, quà có thể nhận vào hành trang. Nếu túi đầy, dọn ô rồi bấm Kiểm tra.'));
    var grid = el('div', 'kn-grid4'); grid.style.marginTop = '8px';
    (g.onlineTiers || []).forEach(function (t) {
      var it = t.items[0];
      var c = el('div', 'kn-mcard' + (!t.claimed && t.ready ? ' ready' : ''));
      c.appendChild(el('div', 'kn-gold', t.minutes + ' phút'));
      var iw = el('div', 'kn-mcard-ico'); iw.appendChild(img(it.icon, it.name)); iw.appendChild(el('b', '', String(it.count))); c.appendChild(iw);
      c.appendChild(el('div', '', it.name + ' × ' + it.count));
      if (!t.claimed && !t.ready) c.appendChild(el('div', 'kn-muted', 'Còn ' + (t.minutes - mins) + ' phút'));
      var b = el('button', 'kn-btn', t.claimed ? 'Đã nhận' : 'Nhận');
      b.disabled = !!t.claimed;
      b.addEventListener('click', function () { apiPost('/api/kyngo/gift/online', { minutes: t.minutes }); });
      c.appendChild(b); grid.appendChild(c);
    });
    top.appendChild(grid);
    var chk = el('button', 'kn-btn', 'Kiểm tra'); chk.style.marginTop = '10px';
    chk.addEventListener('click', function () { apiPost('/api/kyngo/gift/online-check', {}); });
    top.appendChild(chk); scroll.appendChild(top);

    // Giftcode section
    var gcBox = el('div', 'kn-box');
    gcBox.appendChild(el('div', 'kn-box-h', 'Mã quà tặng (Giftcode)'));
    var form = el('div', ''); form.style.cssText = 'display:flex;gap:8px;margin-bottom:8px';
    var inp = el('input', 'kn-input'); inp.placeholder = 'Nhập mã quà (VD: VLCM1)...'; inp.style.flex = '1';
    var go = el('button', 'kn-btn kn-btn-gold', 'Đổi mã');
    go.addEventListener('click', function () { if (inp.value.trim()) apiPost('/api/kyngo/gift/code', { code: inp.value.trim() }); });
    form.appendChild(inp); form.appendChild(go); gcBox.appendChild(form);
    var gcg = el('div', 'kn-grid2');
    (g.codes || []).forEach(function (cd) {
      var r = el('div', 'kn-row');
      var l = el('div', ''); l.appendChild(el('div', 'kn-gold', cd.code + ' — ' + cd.title)); l.appendChild(el('div', 'kn-muted', cd.desc));
      var b = el('button', 'kn-btn', cd.redeemed ? 'Đã nhận' : 'Nhận'); b.disabled = cd.redeemed;
      b.addEventListener('click', function () { apiPost('/api/kyngo/gift/code', { code: cd.code }); });
      r.appendChild(l); r.appendChild(b); gcg.appendChild(r);
    });
    gcBox.appendChild(gcg); scroll.appendChild(gcBox);

    // Đăng nhập & Năng động
    var extra = el('div', 'kn-grid2');
    var lgBox = el('div', 'kn-box');
    lgBox.appendChild(el('div', 'kn-box-h', 'Đăng nhập liên tiếp (' + (g.loginTotal || 1) + ' ngày)'));
    (g.loginTiers || []).forEach(function (t) {
      var r = el('div', 'kn-row');
      r.appendChild(el('span', '', 'Ngày ' + t.day + ': ' + t.items.map(function (i) { return i.name + '×' + i.count; }).join(', ')));
      var b = el('button', 'kn-btn', t.claimed ? 'Đã nhận' : 'Nhận'); b.disabled = !!t.claimed;
      b.addEventListener('click', function () { apiPost('/api/kyngo/gift/login', { day: t.day }); });
      r.appendChild(b); lgBox.appendChild(r);
    });
    var acBox = el('div', 'kn-box');
    acBox.appendChild(el('div', 'kn-box-h', 'Rương Năng Động (' + (g.activeScore || 0) + ' điểm)'));
    (g.activeChests || []).forEach(function (c) {
      var r = el('div', 'kn-row');
      r.appendChild(el('span', '', c.score + ' điểm: ' + c.items.map(function (i) { return i.name + '×' + i.count; }).join(', ')));
      var b = el('button', 'kn-btn', c.claimed ? 'Đã mở' : 'Mở'); b.disabled = !!c.claimed;
      b.addEventListener('click', function () { apiPost('/api/kyngo/gift/active', { score: c.score }); });
      r.appendChild(b); acBox.appendChild(r);
    });
    extra.appendChild(lgBox); extra.appendChild(acBox); scroll.appendChild(extra);
    body.appendChild(scroll);
  }

  // 6. Bí kíp mới
  function renderBiKip(body) {
    body.appendChild(el('div', 'kn-title', 'Bí kíp mới'));
    var bk = state.bikip || {};
    var scroll = el('div', 'kn-scroll');
    var info = el('div', 'kn-ex-card');
    info.appendChild(img('/cdn/res/data/ico_jpg/icon_2918.jpg', 'Ghép bí kíp'));
    var infoTxt = el('div', 'kn-ex-info');
    infoTxt.appendChild(el('div', 'kn-ex-name', 'Ghép bí kíp · Lôi Đại Thiết (Tương Dương 26, 97)'));
    infoTxt.appendChild(el('div', 'kn-ex-meta', '3 mảnh cùng loại ghép 1 bí kíp võ công. Sách thú cưỡi và thú chiến cần 2 mảnh.'));
    info.appendChild(infoTxt);
    scroll.appendChild(info);

    scroll.appendChild(el('div', 'kn-subhead', 'Đổi Mảnh Bí Kíp · Có ' + (bk.fragments || 0) + ' mảnh'));
    var eg = el('div', 'kn-grid2');
    [
      { id: 58001, name: 'Phá Huyết Cuồng Sát' },
      { id: 58002, name: 'Ngưng Huyết Li Hồn' },
    ].forEach(function (t) {
      var c = el('div', 'kn-ex-card');
      c.appendChild(img('/cdn/res/data/ico_jpg/icon_4740.jpg', t.name));
      var inf = el('div', 'kn-ex-info'); inf.appendChild(el('div', 'kn-ex-name', t.name)); inf.appendChild(el('div', 'kn-ex-meta', '1 mảnh · Bí kíp khóa'));
      c.appendChild(inf);
      var b = el('button', 'kn-btn', 'Đổi');
      b.addEventListener('click', function () { apiPost('/api/kyngo/bikip/exchange', { target: t.id }); });
      c.appendChild(b); eg.appendChild(c);
    });
    scroll.appendChild(eg);

    scroll.appendChild(el('div', 'kn-subhead', 'Thuộc tính ẩn · Mỗi bộ kích hoạt một lần'));
    (bk.sets || []).forEach(function (s) {
      var c = el('div', 'kn-ex-card');
      c.appendChild(img(s.icon, s.name));
      var inf = el('div', 'kn-ex-info');
      inf.appendChild(el('div', 'kn-ex-name', s.name));
      inf.appendChild(el('div', 'kn-ex-meta', 'Thượng ' + s.topHave + '/' + s.need + ' · Hạ ' + s.botHave + '/' + s.need + ' · ' + s.desc));
      c.appendChild(inf);
      var b = el('button', 'kn-btn', s.active ? 'Đã kích hoạt' : 'Kích hoạt');
      b.disabled = !!s.active;
      b.addEventListener('click', function () { apiPost('/api/kyngo/bikip/activate', { setId: s.id }); });
      c.appendChild(b); scroll.appendChild(c);
    });
    body.appendChild(scroll);
  }

  // 7. Đổi môn phái
  function renderDoiPhai(body) {
    body.appendChild(el('div', 'kn-title', 'Đổi môn phái'));
    var dp = state.doiphai || {};
    var scroll = el('div', 'kn-scroll');
    var top = el('div', 'kn-ex-card');
    top.appendChild(img('/cdn/res/data/ico_jpg/icon_2940.jpg', 'Bùa Đổi Môn Phái'));
    var ti = el('div', 'kn-ex-info');
    ti.appendChild(el('div', 'kn-ex-name', 'Bùa Đổi Môn Phái × ' + (dp.buaCount || 0)));
    ti.appendChild(el('div', 'kn-ex-meta', 'Tháo trang bị theo phái trước khi đổi. Mỗi lần dùng 1 bùa.'));
    top.appendChild(ti); scroll.appendChild(top);

    var sg = el('div', 'kn-grid4');
    SECTS.forEach(function (s) {
      var cur = dp.current === s.id;
      var c = el('div', 'kn-sect-card' + (cur ? ' cur' : ''));
      c.appendChild(el('div', 'kn-gold', s.name)).style.fontSize = '16px';
      c.appendChild(img(s.img, s.name));
      var b = el('button', 'kn-btn', cur ? 'Hiện tại' : 'Đổi phái');
      b.disabled = cur;
      b.addEventListener('click', function () { apiPost('/api/kyngo/doiphai/change', { party: s.id }); });
      c.appendChild(b); sg.appendChild(c);
    });
    scroll.appendChild(sg);

    var wb = el('div', 'kn-box');
    var wh = el('div', 'kn-ex-card'); wh.style.border = 'none'; wh.style.background = 'transparent'; wh.style.padding = '0';
    wh.appendChild(img('/cdn/res/data/ico_jpg/icon_11345.jpg', 'Chuyển Chức Huyền Thiết'));
    var wi = el('div', 'kn-ex-info');
    wi.appendChild(el('div', 'kn-ex-name', 'Chuyển vũ khí trong túi · Cấp 60+'));
    wi.appendChild(el('div', 'kn-ex-meta', '1 Chuyển Chức Huyền Thiết (có ' + (dp.ironCount || 0) + ') và 100.000 đồng.'));
    wh.appendChild(wi);
    var goTt = el('button', 'kn-btn', 'Đến Tiền Trang');
    goTt.addEventListener('click', function () { activeNav = 'tientrang'; ttMode = 'bank'; render(); });
    wh.appendChild(goTt); wb.appendChild(wh);
    if ((dp.bagWeapons60 || []).length) {
      dp.bagWeapons60.forEach(function (w) {
        var r = el('div', 'kn-row');
        r.appendChild(el('span', '', w.name + ' (Cấp ' + w.level + ')'));
        var cb = el('button', 'kn-btn', 'Chuyển theo phái hiện tại');
        cb.addEventListener('click', function () { apiPost('/api/kyngo/doiphai/convert-weapon', { slot: w.slot, targetParty: dp.current }); });
        r.appendChild(cb); wb.appendChild(r);
      });
    } else wb.appendChild(el('div', 'kn-muted', 'Không có vũ khí cần chuyển trong túi đồ.')).style.marginTop = '6px';
    scroll.appendChild(wb);
    body.appendChild(scroll);
  }

  // 8. Hồn Hoàn
  function renderHonHoan(body) {
    body.appendChild(el('div', 'kn-title', 'Hồn Hoàn'));
    var hh = state.honhoan || {};
    var scroll = el('div', 'kn-scroll');
    var sb = el('div', 'kn-stats-bar'); sb.appendChild(el('b', '', 'Tổng cộng')); sb.appendChild(el('span', '', bonusSummary(state.bonuses)));
    scroll.appendChild(sb);

    var upBox = el('div', 'kn-ex-card');
    upBox.appendChild(img('/cdn/res/data/ico_jpg/icon_4847.jpg', 'Hồn Hoàn'));
    var ui = el('div', 'kn-ex-info');
    ui.appendChild(el('div', 'kn-ex-name', 'Hồn Hoàn · Cấp ' + (hh.lv || 0) + '/100'));
    ui.appendChild(el('div', 'kn-ex-meta', hh.atGate ? 'Đã chạm mốc đột phá! Cần Đột Phá Hồn Lực (có ' + hh.materials.break + ')' : 'Hồn Nguyên Đơn × 1 · Đang có ' + hh.materials.upgrade));
    var pb = el('div', 'kn-bar'); var pi = el('i'); pi.style.width = Math.min(100, hh.lv || 0) + '%'; pb.appendChild(pi); ui.appendChild(pb);
    upBox.appendChild(ui);
    if (hh.atGate) {
      var gl = el('label', 'kn-muted'); gl.style.cssText = 'display:flex;align-items:center;gap:4px;white-space:nowrap';
      var cb = el('input'); cb.type = 'checkbox'; cb.checked = hhGuard;
      cb.addEventListener('change', function () { hhGuard = cb.checked; });
      gl.appendChild(cb); gl.appendChild(el('span', '', 'Bảo vệ (' + hh.materials.guard + ')'));
      upBox.appendChild(gl);
      var br = el('button', 'kn-btn kn-btn-gold', 'Đột phá');
      br.addEventListener('click', function () { apiPost('/api/kyngo/honhoan/action', { op: 'break', guard: hhGuard }); });
      upBox.appendChild(br);
    } else {
      var ub = el('button', 'kn-btn', 'Nâng cấp');
      ub.disabled = hh.lv >= 100;
      ub.addEventListener('click', function () { apiPost('/api/kyngo/honhoan/action', { op: 'up' }); });
      upBox.appendChild(ub);
    }
    scroll.appendChild(upBox);

    scroll.appendChild(el('div', 'kn-subhead', 'Hồn Vực · Chọn một hiệu ứng'));
    var hg = el('div', 'kn-grid4');
    (hh.skills || []).forEach(function (s) {
      var c = el('div', 'kn-mcard' + (s.active ? ' ready' : ''));
      var iw = el('div', 'kn-mcard-ico'); iw.appendChild(img(s.icon, s.label)); c.appendChild(iw);
      c.appendChild(el('div', 'kn-gold', s.label));
      c.appendChild(el('div', 'kn-muted', 'Mở cấp ' + s.lv));
      var b = el('button', 'kn-btn', s.active ? 'Đang dùng' : 'Chọn');
      b.disabled = !!s.active;
      b.addEventListener('click', function () { apiPost('/api/kyngo/honhoan/action', { op: 'pick', skill: s.id }); });
      c.appendChild(b); hg.appendChild(c);
    });
    scroll.appendChild(hg);

    scroll.appendChild(el('div', 'kn-subhead', 'Hồn Cốt · Mỗi huân chương +20 công, +150 sinh lực (có ' + hh.materials.medal + ' Huân Chương, ' + hh.materials.unlock + ' Khải Giới)'));
    var cg = el('div', 'kn-grid3');
    (hh.cells || []).forEach(function (cell) {
      var c = el('div', 'kn-mcard' + (cell.inlaid ? ' ready' : ''));
      var iw = el('div', 'kn-mcard-ico'); iw.appendChild(img(cell.inlaid ? '/cdn/res/data/ico_jpg/icon_16742.jpg' : '/cdn/res/data/ico_jpg/icon_2229.jpg', 'Ô ' + cell.pos)); c.appendChild(iw);
      c.appendChild(el('div', 'kn-gold', 'Ô ' + cell.pos));
      c.appendChild(el('div', 'kn-muted', cell.open ? (cell.inlaid ? 'Đã khảm' : 'Đang trống') : (cell.reqLv ? 'Mở cấp ' + cell.reqLv : 'Cần Khải Giới')));
      var b = el('button', 'kn-btn', !cell.open ? (cell.pos >= 5 ? 'Mở khóa' : 'Khảm') : (cell.inlaid ? 'Tháo' : 'Khảm'));
      if (!cell.open && cell.pos >= 5) {
        b.addEventListener('click', function () { apiPost('/api/kyngo/honhoan/action', { op: 'unlock', pos: cell.pos }); });
      } else if (cell.inlaid) b.addEventListener('click', function () { apiPost('/api/kyngo/honhoan/action', { op: 'remove', pos: cell.pos }); });
      else {
        b.addEventListener('click', function () { apiPost('/api/kyngo/honhoan/action', { op: 'inlay', pos: cell.pos }); });
      }
      c.appendChild(b); cg.appendChild(c);
    });
    scroll.appendChild(cg);
    body.appendChild(scroll);
  }

  // 9. Lục Long
  function renderLucLong(body) {
    body.appendChild(el('div', 'kn-title', 'Lục Long'));
    var ll = state.luclong || {};
    var scroll = el('div', 'kn-scroll');
    var sb = el('div', 'kn-stats-bar'); sb.appendChild(el('b', '', 'Tổng cộng')); sb.appendChild(el('span', '', bonusSummary(state.bonuses)));
    scroll.appendChild(sb);
    var head = el('div', 'kn-ex-card');
    head.appendChild(img('/cdn/res/data/ico_jpg/icon_21012.jpg', 'Ấn Linh Thú'));
    var hi = el('div', 'kn-ex-info');
    hi.appendChild(el('div', 'kn-ex-name', 'Ấn Linh Thú × ' + (ll.seals || 0)));
    hi.appendChild(el('div', 'kn-ex-meta', 'Mỗi linh thú cần 3 ấn, hiệu lực vĩnh viễn.'));
    head.appendChild(hi);
    var gt = el('button', 'kn-btn', 'Đến Tiền Trang');
    gt.addEventListener('click', function () { activeNav = 'tientrang'; ttMode = 'bank'; render(); });
    head.appendChild(gt); scroll.appendChild(head);

    var g = el('div', 'kn-grid2');
    [
      { kind: 'long', name: 'Lục Long',       desc: 'Tấn công +120 · Bạo kích +60', img: '/cdn/art/program526/skin/ui.tse/ui.duanzaoroushen.long@8.png', cls: 'jade-dragon', on: ll.long },
      { kind: 'dieu', name: 'Kim Phụng Điêu', desc: 'Phòng thủ +90 · Sinh lực +800', img: '/cdn/res/ui/sishenshou/3.png', cls: '', on: ll.dieu },
    ].forEach(function (x) {
      var c = el('div', 'kn-beast-card' + (x.on ? ' on' : ''));
      c.appendChild(el('div', 'kn-gold', x.name)).style.fontSize = '18px';
      var im = img(x.img, x.name); if (x.cls) im.className = x.cls; c.appendChild(im);
      c.appendChild(el('div', '', x.desc));
      var b = el('button', 'kn-btn' + (!x.on && ll.seals >= 3 ? ' kn-btn-gold' : ''), x.on ? 'Đã kích hoạt' : 'Kích hoạt');
      b.disabled = !!x.on;
      b.addEventListener('click', function () { apiPost('/api/kyngo/luclong/activate', { kind: x.kind }); });
      c.appendChild(b); g.appendChild(c);
    });
    scroll.appendChild(g);
    body.appendChild(scroll);
  }

  // 10. Thiên Phú
  function renderThienPhu(body) {
    body.appendChild(el('div', 'kn-title', 'Thiên Phú'));
    var tp = state.thienphu || {};
    var meta = tp.heMeta || {};
    var scroll = el('div', 'kn-scroll');
    var sb = el('div', 'kn-stats-bar'); sb.appendChild(el('b', '', 'Tổng cộng')); sb.appendChild(el('span', '', bonusSummary(state.bonuses)));
    scroll.appendChild(sb);

    // 7-element Taiji slots
    scroll.appendChild(el('div', 'kn-subhead', '7 ô Thái Cực đang khảm'));
    var g7 = el('div', 'kn-grid7');
    (tp.heOrder || []).forEach(function (he) {
      var hm = meta[he] || {};
      var inlaid = (tp.inlay || []).find(function (o) { return o.he === he; });
      var c = el('div', 'kn-mcard' + (inlaid ? ' ready' : ''));
      c.style.padding = '7px 4px';
      var iw = el('div', 'kn-mcard-ico'); iw.appendChild(img(hm.icon, hm.name)); iw.firstChild.style.cssText = 'width:38px;height:38px'; c.appendChild(iw);
      c.appendChild(el('div', 'kn-gold', hm.short || hm.name)).style.fontSize = '12px';
      c.appendChild(el('div', 'kn-muted', inlaid ? 'Bậc ' + (inlaid.loai || 1) : 'Trống'));
      if (inlaid) {
        var rb = el('button', 'kn-btn', 'Tháo'); rb.style.cssText = 'font-size:11px;padding:2px 6px;min-height:22px';
        rb.addEventListener('click', function () { apiPost('/api/kyngo/thienphu/action', { op: 'remove', he: he }); });
        c.appendChild(rb);
      }
      g7.appendChild(c);
    });
    scroll.appendChild(g7);

    // Đoán mệnh controls
    var curMeta = meta[tp.curHe] || {};
    var dBox = el('div', 'kn-box');
    var dr = el('div', ''); dr.style.cssText = 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px';
    var dl = el('div', ''); dl.style.cssText = 'display:flex;align-items:center;gap:8px';
    dl.appendChild(img(curMeta.icon, curMeta.name)).style.cssText = 'width:36px;height:36px;border:1px solid #d4b86a';
    var dt = el('div', '');
    dt.appendChild(el('div', 'kn-gold', 'Hệ hiện tại: ' + (curMeta.name || '')));
    dt.appendChild(el('div', 'kn-muted', 'Đoán miễn phí: ' + tp.doanFree + ' · Đổi hệ miễn phí: ' + tp.moiFree + ' (sau đó 50 Vàng khóa)'));
    dl.appendChild(dt);
    var drBtns = el('div', ''); drBtns.style.cssText = 'display:flex;gap:6px';
    var bRef = el('button', 'kn-btn', 'Đổi hệ');
    bRef.addEventListener('click', function () { apiPost('/api/kyngo/thienphu/action', { op: 'refresh' }); });
    var bGuess = el('button', 'kn-btn kn-btn-gold', 'Đoán mệnh');
    bGuess.addEventListener('click', function () { apiPost('/api/kyngo/thienphu/action', { op: 'guess' }); });
    drBtns.appendChild(bRef); drBtns.appendChild(bGuess);
    dr.appendChild(dl); dr.appendChild(drBtns); dBox.appendChild(dr);
    if (tp.pending) {
      var pm = meta[tp.pending.he] || {};
      var pr = el('div', 'kn-row'); pr.style.marginTop = '8px';
      pr.appendChild(el('span', 'kn-gold', 'Vừa đoán trúng: ' + pm.name + ' Bậc ' + tp.pending.loai));
      var bCl = el('button', 'kn-btn kn-btn-gold', 'Nhận vào túi');
      bCl.addEventListener('click', function () { apiPost('/api/kyngo/thienphu/action', { op: 'claim' }); });
      pr.appendChild(bCl); dBox.appendChild(pr);
    }
    scroll.appendChild(dBox);

    // Túi Thiên Phú
    scroll.appendChild(el('div', 'kn-subhead', 'Túi Thiên Phú (' + (tp.talents || []).length + ')'));
    if (!(tp.talents || []).length) scroll.appendChild(el('div', 'kn-muted', 'Chưa có Thiên Phú trong túi. Bấm Đoán mệnh để quay.'));
    else {
      var bag = el('div', 'kn-grid2');
      tp.talents.forEach(function (t) {
        var hm = meta[t.he] || {};
        var sameCount = tp.talents.filter(function (x) { return x.he === t.he; }).length;
        var r = el('div', 'kn-ex-card');
        r.appendChild(img(hm.icon, hm.name));
        var inf = el('div', 'kn-ex-info');
        inf.appendChild(el('div', 'kn-ex-name', (hm.name || '') + ' · Bậc ' + (t.loai || 1)));
        inf.appendChild(el('div', 'kn-ex-meta', hm.perTier || ''));
        r.appendChild(inf);
        var bi = el('button', 'kn-btn', 'Khảm');
        bi.addEventListener('click', function () { apiPost('/api/kyngo/thienphu/action', { op: 'inlay', uid: t.uid || t.id }); });
        r.appendChild(bi);
        if (sameCount >= 3) {
          var bf = el('button', 'kn-btn kn-btn-gold', 'Ghép 3');
          bf.addEventListener('click', function () { apiPost('/api/kyngo/thienphu/action', { op: 'fuse', he: t.he }); });
          r.appendChild(bf);
        }
        bag.appendChild(r);
      });
      scroll.appendChild(bag);
    }
    body.appendChild(scroll);
  }

  // 11. Vạn Bảo Các
  function renderVanBao(body) {
    body.appendChild(el('div', 'kn-title', 'Vạn Bảo Các'));
    var vb = state.vanbao || {};
    var scroll = el('div', 'kn-scroll');
    var top = el('div', 'kn-ex-card');
    top.appendChild(img('/cdn/res/data/ico_jpg/icon_10675.jpg', 'Giám Bảo Lệnh'));
    var ti = el('div', 'kn-ex-info');
    ti.appendChild(el('div', 'kn-ex-name', 'Giám Bảo Lệnh × ' + (vb.tokens || 0) + ' · Đã đặt ' + (vb.totalBet || 0) + '/' + (vb.maxBet || 10)));
    ti.appendChild(el('div', 'kn-ex-meta', 'Mỗi lệnh đặt 1 cửa. Mở Khoáng Thạch trúng sẽ nhận Vàng khóa theo hệ số.'));
    top.appendChild(ti);
    var rollBtn = el('button', 'kn-btn kn-btn-gold', 'Mở Khoáng Thạch');
    rollBtn.addEventListener('click', function () { apiPost('/api/kyngo/vanbao/roll', {}); });
    top.appendChild(rollBtn); scroll.appendChild(top);

    if (vb.lastResult) {
      var res = el('div', 'kn-box'); res.style.textAlign = 'center';
      res.textContent = 'Kết quả kỳ trước: Viên ' + vb.lastResult.gem + ' · Đặt ' + vb.lastResult.totalBet + ' lệnh · ' + (vb.lastResult.win > 0 ? 'Thắng +' + fmt(vb.lastResult.win) + ' Vàng khóa!' : 'Không trúng');
      scroll.appendChild(res);
    }
    var g5 = el('div', 'kn-grid5');
    (vb.groups || []).forEach(function (gr) {
      var c = el('div', 'kn-mcard' + (gr.myBet > 0 ? ' ready' : ''));
      var iw = el('div', 'kn-mcard-ico'); iw.appendChild(img(gr.icon, gr.label)); c.appendChild(iw);
      c.appendChild(el('div', 'kn-gold', gr.label));
      c.appendChild(el('div', 'kn-muted', '×' + gr.mult + ' · ' + fmt(gr.payout) + ' khóa'));
      c.appendChild(el('div', '', 'Đã đặt: ' + gr.myBet));
      var b = el('button', 'kn-btn', 'Đặt +1');
      b.addEventListener('click', function () { apiPost('/api/kyngo/vanbao/bet', { group: gr.id, amount: 1 }); });
      c.appendChild(b); g5.appendChild(c);
    });
    scroll.appendChild(g5);
    body.appendChild(scroll);
  }

  // 12. Thú cưỡi Thần
  function renderThuCuoi(body) {
    body.appendChild(el('div', 'kn-title', 'Thú cưỡi Thần'));
    var tc = state.thucuoi || {};
    var scroll = el('div', 'kn-scroll');
    var top = el('div', 'kn-box');
    top.appendChild(el('div', 'kn-gold', 'Nguyên liệu tiến hóa: Long Thú Cân ×' + (tc.mats?.longThuCan || 0) + ' · Long Lân Đơn ×' + (tc.mats?.longLanDon || 0)));
    top.appendChild(el('div', 'kn-muted', 'Mỗi lần tiến hóa Truyền Thuyết tiêu tốn 1 Long Thú Cân hoặc Long Lân Đơn (+10 Tư chất, +2 Cấp).'));
    scroll.appendChild(top);
    if (!(tc.list || []).length) {
      scroll.appendChild(el('div', 'kn-box', 'Bạn chưa có thú cưỡi nào trong chuồng. Hãy nhận thú cưỡi khi lên cấp hoặc mua tại Tiền Trang / NPC Mã Lục.'));
    } else {
      tc.list.forEach(function (m) {
        var r = el('div', 'kn-ex-card');
        r.appendChild(img('/cdn/res/data/ico_jpg/icon_4585.jpg', m.name));
        var inf = el('div', 'kn-ex-info');
        inf.appendChild(el('div', 'kn-ex-name', m.name + ' (Bậc ' + m.grade + ' · Cấp ' + m.level + ')'));
        inf.appendChild(el('div', 'kn-ex-meta', 'Tư chất: ' + m.aptitude + ' · Truyền Thuyết: ★' + m.legendTier + '/5'));
        r.appendChild(inf);
        var b = el('button', 'kn-btn kn-btn-gold', m.legendTier >= 5 ? 'Tối đa' : 'Tiến hóa Truyền Thuyết');
        b.disabled = m.legendTier >= 5;
        b.addEventListener('click', function () { apiPost('/api/kyngo/thucuoi/evolve', { mountId: m.id }); });
        r.appendChild(b); scroll.appendChild(r);
      });
    }
    body.appendChild(scroll);
  }

  // 13. Thu mua đồ Thần
  function renderThuMua(body) {
    body.appendChild(el('div', 'kn-title', 'Thu mua đồ Thần'));
    var tm = state.thumua || {};
    var scroll = el('div', 'kn-scroll');
    var top = el('div', 'kn-box'); top.style.textAlign = 'center';
    top.appendChild(el('div', 'kn-gold', 'Thu mua giá cố định: ' + fmt(tm.price || 200000) + ' Vàng không khóa / món'));
    top.appendChild(el('div', 'kn-muted', 'Chỉ thu mua vật phẩm nằm trong túi đồ (chưa trang bị).'));
    scroll.appendChild(top);
    var rg = el('div', 'kn-grid4');
    (tm.refs || []).forEach(function (rf) {
      var c = el('div', 'kn-mcard');
      var iw = el('div', 'kn-mcard-ico'); iw.appendChild(img(rf.icon, rf.name)); c.appendChild(iw);
      c.appendChild(el('div', 'kn-gold', rf.name));
      rg.appendChild(c);
    });
    scroll.appendChild(rg);

    scroll.appendChild(el('div', 'kn-subhead', 'Đồ Thần trong túi của bạn (' + (tm.eligible || []).length + ')'));
    if (!(tm.eligible || []).length) scroll.appendChild(el('div', 'kn-muted', 'Hiện không có Đồ Thần nào đủ điều kiện thu mua trong túi đồ.'));
    else {
      (tm.eligible || []).forEach(function (it) {
        var r = el('div', 'kn-row');
        r.appendChild(el('span', 'kn-gold', it.name + ' ×' + it.count));
        var b = el('button', 'kn-btn kn-btn-gold', 'Bán (+200.000 Vàng)');
        b.addEventListener('click', function () { apiPost('/api/kyngo/thumua/sell', { slot: it.slot }); });
        r.appendChild(b); scroll.appendChild(r);
      });
    }
    body.appendChild(scroll);
  }

  function render() {
    if (!backdrop) return;
    renderSidebar(backdrop.querySelector('.kn-sidebar'));
    var body = backdrop.querySelector('.kn-body');
    var navObj = NAV.find(function (n) { return n.id === activeNav; }) || NAV[0];
    body.className = 'kn-body' + (navObj.mist ? ' mist' : '') + (navObj.soul ? ' soul' : '');
    body.textContent = '';

    var toast = el('div', 'kn-toast' + (msgText ? ' show' : '') + (msgErr ? ' err' : ''), msgText);
    body.appendChild(toast);

    var w = backdrop.querySelector('.kn-wallet');
    if (state) {
      w.textContent = 'Vàng ' + fmt(state.wallet.gold) + ' · Vàng khóa ' + fmt(state.wallet.locked) + ' · Đồng ' + fmt(state.wallet.copper);
    }
    if (!state) { body.appendChild(el('div', 'kn-muted', 'Đang tải dữ liệu Kỳ ngộ giang hồ...')); return; }

    var map = {
      tientrang: renderTienTrang,
      ngoaihinh: renderNgoaiHinh,
      doanchienthuong: renderDct,
      diemdanh: renderDiemDanh,
      quaonline: renderQuaOnline,
      bikipmoi: renderBiKip,
      doimonphai: renderDoiPhai,
      honhoan: renderHonHoan,
      luclong: renderLucLong,
      thienphu: renderThienPhu,
      vanbaocac: renderVanBao,
      thucuoithan: renderThuCuoi,
      thumuadothan: renderThuMua,
    };
    (map[activeNav] || renderTienTrang)(body);
  }
})();
