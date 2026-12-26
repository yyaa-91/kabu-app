/**
 * Nikkei Pulse v4 — 主要指標・セクター温度感(シミュレーター付)・最新ニュース(注目銘柄付)・1行イベントカウントダウン
 */
(function () {
  const Data = window.NikkeiApp.Data;
  const Storage = window.NikkeiApp.Storage;
  const Analyzer = window.NikkeiApp.Analyzer;

  const state = {
    activeTab: 'market', // 'market' | 'sector'
    newsCategory: 'すべて',
    watchlistOnly: false,
    showAllNews: false,
    chartMode: 'price', // 'price' | 'diff'
    indicators: Storage.loadIndicators(),
    marketMeta: { updatedAt: '2026-12-26（最新確認済）', mode: 'verified_baseline' },
    newsPayload: Storage.loadNewsCache(),
    watchlist: Storage.loadWatchlist(),
    tseStocks: [], // [code, name, sector, market]
    searchResults: [],
    searchHighlightIdx: -1,
    settings: Storage.loadSettings(),
    sim: { fx: 0, rate: 0, sox: 0 },
  };

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(message, type = 'info') {
    const container = $('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 2800);
  }

  function applyTheme(theme) {
    const t = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    $('theme-icon').textContent = t === 'dark' ? '☀️' : '🌙';
  }

  function getJstNow() {
    const now = new Date();
    return new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Tokyo' }));
  }

  function updateClock() {
    const jst = getJstNow();
    const hh = String(jst.getHours()).padStart(2, '0');
    const mm = String(jst.getMinutes()).padStart(2, '0');
    $('live-clock').textContent = `${hh}:${mm} JST`;

    const y = jst.getFullYear();
    const mo = jst.getMonth() + 1;
    const d = jst.getDate();
    const weekdays = ['日', '月', '火', '水', '木', '金', '土'];
    $('today-date-label').textContent = `${y}年${mo}月${d}日（${weekdays[jst.getDay()]}）`;

    const mins = jst.getHours() * 60 + jst.getMinutes();
    const day = jst.getDay();
    let label = '夜間・休場';
    if (day === 0 || day === 6) label = '週末・休場';
    else if (mins >= 450 && mins < 540) label = '寄り付き前';
    else if (mins >= 540 && mins < 690) label = '東証 前場';
    else if (mins >= 690 && mins < 750) label = '昼休み';
    else if (mins >= 750 && mins < 930) label = '東証 後場';
    else if (mins >= 930 && mins < 990) label = '引け後';
    else label = '夜間先物';
    $('live-session-badge').textContent = label;
  }

  // ==================== 機能⑤: 1行イベント・カウントダウンバー ====================
  function renderCountdownBar() {
    const jst = getJstNow();
    const todayStart = new Date(jst.getFullYear(), jst.getMonth(), jst.getDate());
    const events = Data.COUNTDOWN_EVENTS || [];

    const upcoming = events
      .map((evt) => {
        const parts = evt.date.split('-').map(Number);
        const evtDate = new Date(parts[0], parts[1] - 1, parts[2]);
        const diffDays = Math.round((evtDate - todayStart) / (1000 * 60 * 60 * 24));
        const shortDate = `${parts[1]}/${parts[2]}`;
        return Object.assign({}, evt, { diffDays, shortDate });
      })
      .filter((e) => e.diffDays >= 0)
      .sort((a, b) => a.diffDays - b.diffDays)
      .slice(0, 4);

    const wrap = $('countdown-items');
    wrap.innerHTML = upcoming
      .map((evt) => {
        const dayText =
          evt.diffDays === 0 ? '本日！' : evt.diffDays === 1 ? '明日' : `あと${evt.diffDays}日`;
        const soonCls = evt.diffDays <= 3 ? 'soon' : '';
        return `
          <button type="button" class="countdown-pill" data-cd-id="${escapeHtml(evt.id)}">
            <span class="cd-date mono">${escapeHtml(evt.shortDate)}</span>
            <span>${escapeHtml(evt.title)}</span>
            <span class="cd-days ${soonCls}">${dayText}</span>
          </button>
        `;
      })
      .join('');

    wrap.querySelectorAll('.countdown-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = upcoming.find((e) => e.id === btn.dataset.cdId);
        if (target) openEventModal(target);
      });
    });
  }

  function openEventModal(evt) {
    $('modal-news-title').textContent = `📅 ${evt.title}（${evt.date}）`;
    const dayLabel = evt.diffDays === 0 ? '本日' : evt.diffDays === 1 ? '明日' : `あと ${evt.diffDays} 日`;
    $('modal-news-body').innerHTML = `
      <div class="detail-block">
        <h4>イベント概要（${escapeHtml(evt.category)}・${dayLabel}）</h4>
        <div class="detail-row"><strong>事前の注目ポイント：</strong>${escapeHtml(evt.consensus)}</div>
        <div class="detail-row"><strong>想定される値動きシナリオ：</strong>${escapeHtml(evt.watchScenario)}</div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-primary" data-close="modal-news-detail">閉じる</button>
      </div>
    `;
    $('modal-news-detail').classList.remove('hidden');
    $('modal-news-body')
      .querySelector('[data-close="modal-news-detail"]')
      .addEventListener('click', () => $('modal-news-detail').classList.add('hidden'));
  }

  // ==================== 最新株価＆最新ニュース自動取得 ====================
  async function fetchJsonWithFallback(urls) {
    for (const url of urls) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (res && res.ok) {
          return await res.json();
        }
      } catch (e) {
        // 次のURLへフォールバック
      }
    }
    return null;
  }

  async function fetchLiveAll(force = false, silent = false) {
    if (window.location.protocol === 'file:') {
      renderAll();
      return;
    }

    const icon = $('refresh-icon');
    const btn = $('btn-refresh-all');
    if (icon) icon.classList.add('spinning');
    if (btn) btn.disabled = true;

    const isLocalHost =
      window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    const bust = `t=${Date.now()}`;
    const apiQ = force ? `?force=1&${bust}` : `?${bust}`;

    const marketUrls = isLocalHost
      ? [`/api/market${apiQ}`, `./data/market.json?${bust}`]
      : [`./data/market.json?${bust}`];
    const newsUrls = isLocalHost
      ? [`/api/news${apiQ}`, `./data/news.json?${bust}`]
      : [`./data/news.json?${bust}`];

    try {
      const [mData, nData] = await Promise.all([
        fetchJsonWithFallback(marketUrls),
        fetchJsonWithFallback(newsUrls),
      ]);

      if (mData && Array.isArray(mData.indicators) && mData.indicators.length > 0) {
        state.indicators = mData.indicators;
        state.marketMeta = {
          updatedAt: mData.updatedAt || '',
          mode: mData.mode || 'verified_baseline',
        };
        Storage.saveIndicators(state.indicators);
      }

      if (nData && Array.isArray(nData.items) && nData.items.length > 0) {
        state.newsPayload = nData;
        Storage.saveNewsCache(nData);
      }

      renderAll();
      if (!silent) toast('最新の株価・ニュースに更新しました', 'success');
    } catch (e) {
      if (!silent) toast('保存済みの最新データを表示しています', 'info');
    } finally {
      if (icon) icon.classList.remove('spinning');
      if (btn) btn.disabled = false;
    }
  }

  // ==================== 1. 主要マーケット指標（折れ線グラフ付き） ====================
  function formatCompactChartVal(id, val) {
    const n = Number(val);
    if (isNaN(n)) return '';
    if (id === 'nk225' || id === 'sox') return Math.round(n).toLocaleString();
    if (id === 'us10y') return n.toFixed(2) + '%';
    return n.toFixed(2);
  }

  function formatCompactDiff(id, diff) {
    const n = Number(diff);
    if (isNaN(n)) return '0';
    const sign = n > 0 ? '+' : '';
    if (id === 'nk225' || id === 'sox') return sign + Math.round(n).toLocaleString();
    return sign + n.toFixed(2);
  }

  function buildLineChartHtml(ind) {
    const fallbackDef = (Data.DEFAULT_INDICATORS || []).find((d) => d.id === ind.id);
    const hist =
      Array.isArray(ind.history) && ind.history.length > 0
        ? ind.history
        : (fallbackDef && fallbackDef.history) || [];

    if (hist.length === 0) return '';

    const W = 440;
    const H = 148;
    const padL = 34;
    const padR = 34;
    const padT = 26;
    const padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const count = hist.length;
    const stepX = count > 1 ? plotW / (count - 1) : 0;

    const isDiffMode = state.chartMode === 'diff';
    const series = hist.map((h) => (isDiffMode ? Number(h.diff) || 0 : Number(h.value)));

    let minY, maxY;
    if (isDiffMode) {
      const maxAbs = Math.max(...series.map((v) => Math.abs(v)), 0.01);
      minY = -maxAbs * 1.15;
      maxY = maxAbs * 1.15;
    } else {
      const rawMin = Math.min(...series);
      const rawMax = Math.max(...series);
      const margin = (rawMax - rawMin) * 0.18 || Math.abs(rawMax) * 0.01 || 1;
      minY = rawMin - margin;
      maxY = rawMax + margin;
    }

    const toX = (i) => padL + i * stepX;
    const toY = (v) => padT + ((maxY - v) / (maxY - minY || 1)) * plotH;

    const pts = hist.map((pt, i) => ({
      x: Number(toX(i).toFixed(1)),
      y: Number(toY(series[i]).toFixed(1)),
      pt,
      idx: i,
    }));

    const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
    const baseY = isDiffMode ? Number(toY(0).toFixed(1)) : H - padB;
    const areaD = `${lineD} L ${pts[pts.length - 1].x} ${baseY} L ${pts[0].x} ${baseY} Z`;

    const isTrendUp = isDiffMode
      ? (Number(hist[hist.length - 1].diff) || 0) >= 0
      : Number(hist[hist.length - 1].value) >= Number(hist[0].value);
    const strokeCls = isDiffMode ? 'lc-path-accent' : isTrendUp ? 'lc-path-up' : 'lc-path-down';
    const gradColor = isDiffMode ? '#0284c7' : isTrendUp ? '#10b981' : '#ef4444';
    const gradId = `grad_${ind.id}_${state.chartMode}`;

    const gridLinesHtml = isDiffMode
      ? `
        <line x1="${padL - 10}" y1="${padT}" x2="${W - padR + 10}" y2="${padT}" class="lc-grid-line" />
        <line x1="${padL - 10}" y1="${baseY}" x2="${W - padR + 10}" y2="${baseY}" class="lc-zero-line" />
        <line x1="${padL - 10}" y1="${H - padB}" x2="${W - padR + 10}" y2="${H - padB}" class="lc-grid-line" />
      `
      : `
        <line x1="${padL - 10}" y1="${padT}" x2="${W - padR + 10}" y2="${padT}" class="lc-grid-line" />
        <line x1="${padL - 10}" y1="${(padT + H - padB) / 2}" x2="${W - padR + 10}" y2="${(padT + H - padB) / 2}" class="lc-grid-line" />
        <line x1="${padL - 10}" y1="${H - padB}" x2="${W - padR + 10}" y2="${H - padB}" class="lc-grid-line" />
      `;

    const pointsHtml = pts
      .map((p) => {
        const diff = Number(p.pt.diff) || 0;
        const dirCls = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';
        const isLatest = p.idx === pts.length - 1;
        const valText = isDiffMode
          ? formatCompactDiff(ind.id, diff)
          : formatCompactChartVal(ind.id, p.pt.value);
        const readout = `${p.pt.date}：${formatCompactChartVal(ind.id, p.pt.value)}（前日比 ${formatCompactDiff(ind.id, diff)}）`;
        const labelY = p.y - 11 < 13 ? p.y + 18 : p.y - 11;

        return `
          <g class="lc-point-group ${isLatest ? 'latest active' : ''}" data-ind-id="${escapeHtml(ind.id)}" data-readout="${escapeHtml(readout)}">
            <rect x="${p.x - 28}" y="0" width="56" height="${H}" fill="transparent" />
            <line x1="${p.x}" y1="${padT - 4}" x2="${p.x}" y2="${H - padB}" class="lc-hover-guide" />
            <circle cx="${p.x}" cy="${p.y}" r="${isLatest ? 6 : 5}" class="lc-dot ${dirCls}" />
            <text x="${p.x}" y="${labelY}" class="lc-val-text mono ${dirCls}">${escapeHtml(valText)}</text>
            <text x="${p.x}" y="${H - 6}" class="lc-date-text mono">${escapeHtml(p.pt.date)}</text>
          </g>
        `;
      })
      .join('');

    const last = hist[hist.length - 1];
    const defaultReadout = `${last.date}：${formatCompactChartVal(ind.id, last.value)}（前日比 ${formatCompactDiff(ind.id, last.diff)}）`;

    return `
      <div class="line-chart-box">
        <div class="line-chart-head">
          <span>${isDiffMode ? '前日比の推移（点線＝±0）' : '直近6営業日の折れ線推移（点の色：緑＝上昇 / 赤＝下落）'}</span>
          <span class="line-hover-readout mono" id="readout-${escapeHtml(ind.id)}">${escapeHtml(defaultReadout)}</span>
        </div>
        <svg class="line-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(ind.name)}の折れ線グラフ">
          <defs>
            <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${gradColor}" stop-opacity="0.24" />
              <stop offset="100%" stop-color="${gradColor}" stop-opacity="0.02" />
            </linearGradient>
          </defs>
          ${gridLinesHtml}
          <path d="${areaD}" fill="url(#${gradId})" />
          <path d="${lineD}" class="${strokeCls}" />
          ${pointsHtml}
        </svg>
      </div>
    `;
  }

  function renderIndicators() {
    const modeLabel =
      state.marketMeta.mode === 'live'
        ? 'リアルタイム自動取得'
        : 'Web検索確認済の最新データ';
    $('market-sync-meta').textContent = `${modeLabel}（更新: ${state.marketMeta.updatedAt || '最新'}）｜点にカーソルを合わせると日別詳細を表示`;

    document.querySelectorAll('#chart-mode-switch .chart-mode-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === state.chartMode);
    });

    const grid = $('indicator-grid');
    grid.innerHTML = state.indicators
      .map(
        (ind) => `
      <article class="indicator-card">
        <div class="ind-top">
          <span class="ind-name">${escapeHtml(ind.name)}</span>
          <span class="ind-source">${escapeHtml(ind.subName || ind.source || '')}</span>
        </div>
        <div class="ind-value-row">
          <span class="ind-value mono">${escapeHtml(ind.value)}<span class="ind-unit">${escapeHtml(ind.unit)}</span></span>
          <span class="ind-change mono ${escapeHtml(ind.direction)}">${escapeHtml(ind.change)}</span>
        </div>
        ${buildLineChartHtml(ind)}
      </article>
    `
      )
      .join('');

    grid.querySelectorAll('.lc-point-group').forEach((grp) => {
      const activatePoint = () => {
        const indId = grp.dataset.indId;
        const out = $(`readout-${indId}`);
        if (out) out.textContent = grp.dataset.readout;
        const svg = grp.closest('svg');
        if (svg) {
          svg.querySelectorAll('.lc-point-group').forEach((g) => g.classList.remove('active'));
          grp.classList.add('active');
        }
      };
      grp.addEventListener('mouseenter', activatePoint);
      grp.addEventListener('click', activatePoint);
    });
  }

  // ==================== 2. セクター別 温度感 ＋ 機能① かんたんシミュレーター ====================
  function parseNum(str, fallback) {
    const n = parseFloat(String(str || '').replace(/,/g, ''));
    return isNaN(n) ? fallback : n;
  }

  function isSimulating() {
    return state.sim.fx !== 0 || state.sim.rate !== 0 || state.sim.sox !== 0;
  }

  function syncSimulatorLabels() {
    const fxBase = parseNum((state.indicators.find((i) => i.id === 'usdjpy') || {}).value, 161.65);
    const rateBase = parseNum((state.indicators.find((i) => i.id === 'us10y') || {}).value, 5.02);

    const fxD = state.sim.fx;
    const rateD = state.sim.rate;
    const soxD = state.sim.sox;

    $('sim-fx').value = fxD;
    $('sim-rate').value = rateD;
    $('sim-sox').value = soxD;

    $('sim-fx-val').textContent =
      fxD === 0
        ? `±0.0円（現在 ${fxBase.toFixed(2)}円）`
        : `${fxD > 0 ? '+' : ''}${fxD.toFixed(1)}円 → ${(fxBase + fxD).toFixed(2)}円`;

    $('sim-rate-val').textContent =
      rateD === 0
        ? `±0.00%（現在 ${rateBase.toFixed(2)}%）`
        : `${rateD > 0 ? '+' : ''}${rateD.toFixed(2)}% → ${(rateBase + rateD).toFixed(2)}%`;

    $('sim-sox-val').textContent =
      soxD === 0 ? '±0.0%（現在値）' : `${soxD > 0 ? '+' : ''}${soxD.toFixed(1)}%`;

    const active = isSimulating();
    $('simulator-box').classList.toggle('simulating', active);
    $('sim-active-badge').classList.toggle('hidden', !active);
  }

  function renderSectors() {
    syncSimulatorLabels();

    const nk = state.indicators.find((i) => i.id === 'nk225') || {};
    const fx = state.indicators.find((i) => i.id === 'usdjpy') || {};
    const us10 = state.indicators.find((i) => i.id === 'us10y') || {};
    const sox = state.indicators.find((i) => i.id === 'sox') || {};

    const simulating = isSimulating();
    const impactPill = $('sim-nikkei-impact');

    let weather;
    let moodTitle;
    let moodDesc;

    if (simulating) {
      const { fx: dFx, rate: dRate, sox: dSox } = state.sim;
      const fxNow = (parseNum(fx.value, 161.65) + dFx).toFixed(2);
      const rateNow = (parseNum(us10.value, 5.02) + dRate).toFixed(2);

      // セクター別スコア算出（実務的な感応度モデル）
      const semiScore = dSox * 1.4 - dRate * 9.0 + dFx * 0.25;
      const bankScore = dRate * 12.0 - Math.max(0, -dSox - 2) * 0.3;
      const exportScore = dFx * 1.5 + dSox * 0.25;
      const domScore = -dRate * 8.0 - dFx * 0.45 + (dSox > 1.5 ? 0.5 : 0);

      const toStance = (sc) => (sc >= 0.8 ? '＋' : sc <= -0.8 ? '－' : '様子見');

      // 日経平均の概算インパクト（円）
      const estPoints = Math.round(dFx * 165 + dSox * 195 - dRate * 680);
      const sign = estPoints > 0 ? '+' : '';
      impactPill.classList.remove('hidden', 'up', 'down', 'flat');
      impactPill.classList.add(estPoints >= 120 ? 'up' : estPoints <= -120 ? 'down' : 'flat');
      impactPill.textContent = `日経平均 想定インパクト：${sign}${estPoints.toLocaleString()}円前後`;

      const semiSt = toStance(semiScore);
      const bankSt = toStance(bankScore);
      const exportSt = toStance(exportScore);
      const domSt = toStance(domScore);

      weather = {
        semiconductor: {
          stance: semiSt,
          reason:
            semiSt === '＋'
              ? `SOX ${dSox >= 0 ? '+' : ''}${dSox.toFixed(1)}%${dRate < 0 ? '・米金利低下' : ''}が追い風となり、東エレク・アドテストなど主力半導体に買いが波及しやすい想定です。`
              : semiSt === '－'
              ? `${dSox < 0 ? `SOX ${dSox.toFixed(1)}%安` : ''}${dRate > 0 ? `${dSox < 0 ? 'と' : ''}米金利上昇（${rateNow}%）` : ''}がハイテク株の割高感を意識させ、売り圧力がかかりやすい想定です。`
              : 'SOXと米金利の綱引きで、半導体株は方向感を見極める展開になりやすい想定です。',
        },
        bank: {
          stance: bankSt,
          reason:
            bankSt === '＋'
              ? `米長期金利の上昇（${rateNow}%）が国内金利にも波及し、メガバンクなど金融株の利ザヤ改善期待が高まります。`
              : bankSt === '－'
              ? `長期金利の低下（${rateNow}%）により、銀行・金融セクターには利益確定売りが出やすい想定です。`
              : '金利変化が限定的なため、銀行株はもみ合い・様子見になりやすい想定です。',
        },
        export: {
          stance: exportSt,
          reason:
            exportSt === '＋'
              ? `ドル円 ${fxNow}円への円安進行が、自動車・機械など輸出大手の業績上振れ期待につながります。`
              : exportSt === '－'
              ? `ドル円 ${fxNow}円への円高進行が、自動車など輸出企業の採算悪化懸念として重荷になります。`
              : '為替の振れが小さく、輸出株は個別材料しだいの展開になりやすい想定です。',
        },
        domestic: {
          stance: domSt,
          reason:
            domSt === '＋'
              ? `${dRate < 0 ? '金利低下による不動産の買い安心感' : ''}${dFx < 0 ? `${dRate < 0 ? 'と' : ''}円高による輸入コスト低下` : ''}が内需・小売に追い風です。`
              : domSt === '－'
              ? `${dRate > 0 ? '金利上昇（不動産の調達コスト増）' : ''}${dFx > 0 ? `${dRate > 0 ? 'や' : ''}円安による輸入コスト高` : ''}が内需・不動産の上値を抑えやすい想定です。`
              : '金利・為替の直接影響は中立的で、内需株は個別選別になりやすい想定です。',
        },
      };

      if (estPoints >= 300) {
        moodTitle = '🎛️【シミュレーション】全面高・強いリスクオン想定';
      } else if (estPoints <= -300) {
        moodTitle = '🎛️【シミュレーション】リスクオフ・下落警戒想定';
      } else {
        moodTitle = '🎛️【シミュレーション】セクター二極化・選別相場想定';
      }
      moodDesc = `もし USD/JPYが ${fxNow}円（${dFx >= 0 ? '+' : ''}${dFx.toFixed(1)}円）、米10年債が ${rateNow}%（${dRate >= 0 ? '+' : ''}${dRate.toFixed(2)}%）、SOX指数が ${dSox >= 0 ? '+' : ''}${dSox.toFixed(1)}% 動いた場合の、日本株4セクターへの波及イメージです。`;
    } else {
      impactPill.classList.add('hidden');

      weather = {
        semiconductor: {
          stance: sox.direction === 'up' ? '＋' : sox.direction === 'down' ? '－' : '様子見',
          reason:
            sox.direction === 'up'
              ? `米SOX指数が上昇（${sox.change}）しており、国内の半導体・AI関連株に追い風ムードです。`
              : sox.direction === 'down'
              ? `米SOX指数の軟調（${sox.change}）に加え、輸出規制懸念や米金利高止まりが上値の重荷です。`
              : '米SOX指数の方向感が出るまで様子見ムードです。',
        },
        bank: {
          stance: us10.direction === 'up' ? '＋' : us10.direction === 'down' ? '－' : '様子見',
          reason:
            us10.direction === 'up'
              ? `日銀の利上げ姿勢と米10年債利回りの高止まり（${us10.value}%）が、銀行の利ザヤ改善期待につながっています。`
              : '長期金利の上昇一服により、銀行・金融株は押し目待ちの展開です。',
        },
        export: {
          stance: fx.direction === 'up' ? '＋' : fx.direction === 'down' ? '－' : '様子見',
          reason:
            fx.direction === 'up'
              ? `ドル円 ${fx.value}円台の円安基調が、自動車など輸出企業の業績下支え要因になっています。`
              : `円高方向への動き（${fx.change}）が自動車など輸出株の上値を抑えやすい状況です。`,
        },
        domestic: {
          stance: '様子見',
          reason:
            us10.direction === 'up'
              ? '金利高止まりで不動産はやや慎重。小売・内需株は好材料のある個別銘柄が選別されやすい地合いです。'
              : '金利上昇圧力が和らぐ局面では、不動産・内需小売に見直し買いが入りやすい環境です。',
        },
      };

      moodTitle = '☁️ 様子見・セクター選別相場';
      moodDesc = `日経平均は ${nk.value}円（${nk.change}）。`;
      if (nk.direction === 'up' && sox.direction === 'up') {
        moodTitle = '☀️ 追い風ムード・半導体＆主力株が相場を牽引';
        moodDesc += `SOX指数の上昇（${sox.change}）とドル円 ${fx.value}円台が日本株全体を後押ししています。`;
      } else if (nk.direction === 'down' && sox.direction === 'down' && fx.direction === 'up') {
        moodTitle = '⛅ 半導体は向かい風・円安と高金利が輸出・銀行を下支え';
        moodDesc += `SOX安（${sox.change}）と米10年債 ${us10.value}% の高止まりが半導体株の重荷となる一方、${fx.value}円台の円安と金利高が輸出・銀行株を支える二極化相場です。`;
      } else if (nk.direction === 'down' && fx.direction === 'down') {
        moodTitle = '🌧️ 警戒ムード・株安と円高の同時進行に注意';
        moodDesc += 'リスク回避の売りが出やすい地合いです。下の最新ニュースで悪材料の広がりを確認しましょう。';
      } else {
        moodDesc += `ドル円 ${fx.value}円・米10年債 ${us10.value}%・SOX ${sox.value}pt の動きを見ながら、追い風セクター中心に見極める地合いです。`;
      }
    }

    $('daily-mood-title').textContent = moodTitle;
    $('daily-mood-desc').textContent = moodDesc;

    $('sector-weather-grid').innerHTML = Data.SECTORS.map((sec) => {
      const w = weather[sec.id] || { stance: '様子見', reason: '' };
      const cls = w.stance === '＋' ? 'w-plus' : w.stance === '－' ? 'w-minus' : 'w-wait';
      const label = w.stance === '＋' ? '☀️ 追い風（＋）' : w.stance === '－' ? '🌧️ 向かい風（－）' : '☁️ 様子見';
      return `
        <article class="sector-card ${cls}">
          <div class="sector-top">
            <div class="sector-title-group">
              <span class="sector-name">${sec.icon} ${escapeHtml(sec.label)}</span>
              <span class="sector-examples">代表例：${escapeHtml(sec.examples)}</span>
            </div>
            <span class="weather-badge">${label}</span>
          </div>
          <p class="sector-reason">${escapeHtml(w.reason)}</p>
        </article>
      `;
    }).join('');
  }

  // ==================== 東証上場企業マスター読込＆検索 ====================
  function normalizeQuery(str) {
    if (!str) return '';
    // 全角英数字・記号を半角化、大文字→小文字、ひらがな→カタカナ変換
    return String(str)
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[\u3041-\u3096]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0x60))
      .replace(/\s+/g, '');
  }

  async function loadTseStocks() {
    try {
      const res = await fetch(`./data/tse_stocks.json?t=${Date.now()}`, { cache: 'no-store' });
      if (res && res.ok) {
        const data = await res.json();
        if (Array.isArray(data.stocks) && data.stocks.length > 0) {
          state.tseStocks = data.stocks.map((row) => ({
            code: String(row[0] || ''),
            name: String(row[1] || ''),
            sector: String(row[2] || ''),
            market: String(row[3] || ''),
            normCode: normalizeQuery(row[0] || ''),
            normName: normalizeQuery(row[1] || ''),
            normSector: normalizeQuery(row[2] || ''),
          }));
          const badge = $('tse-count-badge');
          if (badge) {
            badge.textContent = `東証 ${state.tseStocks.length.toLocaleString()}社から検索`;
          }
          return;
        }
      }
    } catch (e) {
      // フォールバック
    }
    state.tseStocks = (Data.DEFAULT_WATCHLIST_CATALOG || []).map((c) => ({
      code: c.code || '',
      name: c.name,
      sector: '',
      market: 'プライム',
      normCode: normalizeQuery(c.code || ''),
      normName: normalizeQuery(c.name),
      normSector: '',
    }));
  }

  function buildKeywordsForTseStock(stock) {
    const kws = new Set();
    kws.add(stock.name);
    if (stock.code) kws.add(stock.code);
    const nfkcName = stock.name.normalize('NFKC');
    kws.add(nfkcName);

    // 社名から短縮呼称を自動抽出（例：「三菱UFJフィナンシャル・グループ」→「三菱UFJ」）
    const shortName = nfkcName
      .replace(/(ホールディングス|フィナンシャル・グループ|フィナンシャルグループ|グループ|コーポレーション|ジャパン|株式会社)$/g, '')
      .replace(/・$/, '')
      .trim();
    if (shortName && shortName.length >= 2) kws.add(shortName);

    // プリセット辞書に一致すればそれも追加
    const catalogMatch = (Data.DEFAULT_WATCHLIST_CATALOG || []).find(
      (c) => (stock.code && c.code === stock.code) || c.name === stock.name
    );
    if (catalogMatch && Array.isArray(catalogMatch.keywords)) {
      catalogMatch.keywords.forEach((k) => kws.add(k));
    }
    return Array.from(kws);
  }

  function searchTseStocks(rawQuery) {
    const q = normalizeQuery(rawQuery);
    if (!q) return [];
    const scored = [];
    for (const s of state.tseStocks) {
      let score = 0;
      if (s.normCode === q) score = 100;
      else if (s.normCode.startsWith(q)) score = 90;
      else if (s.normName === q) score = 85;
      else if (s.normName.startsWith(q)) score = 75;
      else if (s.normName.includes(q)) score = 60;
      else if (s.normSector && s.normSector.includes(q)) score = 35;
      if (score > 0) {
        // プライム上場を同点時にやや優先
        if (s.market === 'プライム') score += 3;
        scored.push({ stock: s, score });
      }
    }
    scored.sort((a, b) => b.score - a.score || a.stock.code.localeCompare(b.stock.code));
    return scored.slice(0, 12).map((x) => x.stock);
  }

  function addTseStockToWatchlist(stock) {
    const already = state.watchlist.some(
      (w) => (stock.code && w.code === stock.code) || w.name === stock.name
    );
    if (already) {
      toast(`「${stock.name}」はすでに注目銘柄に登録されています`, 'info');
      closeSearchDropdown();
      return;
    }
    state.watchlist.push({
      id: `tse_${stock.code || Date.now().toString(36)}`,
      name: stock.name,
      code: stock.code,
      sector: stock.sector,
      market: stock.market,
      keywords: buildKeywordsForTseStock(stock),
    });
    Storage.saveWatchlist(state.watchlist);
    $('input-add-watch').value = '';
    closeSearchDropdown();
    toast(`「${stock.name} (${stock.code})」を注目銘柄に追加しました`, 'success');
    renderNews();
  }

  function closeSearchDropdown() {
    const dd = $('watch-search-dropdown');
    const inp = $('input-add-watch');
    if (dd) dd.classList.add('hidden');
    if (inp) inp.setAttribute('aria-expanded', 'false');
    state.searchResults = [];
    state.searchHighlightIdx = -1;
  }

  function renderSearchDropdown(rawQuery) {
    const dd = $('watch-search-dropdown');
    const inp = $('input-add-watch');
    const trimmed = (rawQuery || '').trim();
    if (!trimmed) {
      closeSearchDropdown();
      return;
    }

    const matches = searchTseStocks(trimmed);
    state.searchResults = matches;
    state.searchHighlightIdx = matches.length > 0 ? 0 : -1;

    if (matches.length === 0) {
      dd.innerHTML = `<div class="watch-search-empty">「${escapeHtml(trimmed)}」に一致する東証上場企業が見つかりませんでした（銘柄コード4桁やカタカナでも検索できます）</div>`;
    } else {
      dd.innerHTML = matches
        .map((s, idx) => {
          const isAdded = state.watchlist.some(
            (w) => (s.code && w.code === s.code) || w.name === s.name
          );
          const mCls =
            s.market === 'プライム' ? 'prime' : s.market === 'スタンダード' ? 'standard' : 'growth';
          return `
            <button type="button" class="watch-search-item ${idx === state.searchHighlightIdx ? 'highlighted' : ''}" data-idx="${idx}" role="option">
              <div class="watch-search-left">
                <span class="stock-code-pill mono">${escapeHtml(s.code)}</span>
                <span class="stock-name-main">${escapeHtml(s.name)}</span>
                <span class="stock-meta-tags">
                  <span class="market-tag ${mCls}">${escapeHtml(s.market)}</span>
                  <span>${escapeHtml(s.sector)}</span>
                </span>
              </div>
              <span class="watch-add-status ${isAdded ? 'added' : 'addable'}">${isAdded ? '✓ 登録済' : '＋ 追加'}</span>
            </button>
          `;
        })
        .join('');

      dd.querySelectorAll('.watch-search-item').forEach((btn) => {
        btn.addEventListener('click', () => {
          const picked = state.searchResults[Number(btn.dataset.idx)];
          if (picked) addTseStockToWatchlist(picked);
        });
      });
    }

    dd.classList.remove('hidden');
    inp.setAttribute('aria-expanded', 'true');
  }

  // ==================== 機能④: お気に入り銘柄パネル＆ニュースマッチング ====================
  function getMatchedWatchlist(item) {
    const hay = `${item.title || ''} ${item.summary || ''} ${item.category || ''}`.toLowerCase();
    const matched = [];
    for (const w of state.watchlist) {
      const kws = Array.isArray(w.keywords) && w.keywords.length > 0 ? w.keywords : [w.name];
      if (kws.some((kw) => kw && hay.includes(String(kw).toLowerCase()))) {
        matched.push(w.name);
      }
    }
    return matched;
  }

  function renderWatchlistPanel(matchCount) {
    $('watchlist-match-count').textContent = String(matchCount);
    $('chk-watchlist-only').checked = state.watchlistOnly;

    const activeWrap = $('watchlist-active-chips');
    if (state.watchlist.length === 0) {
      activeWrap.innerHTML = `<span style="font-size:14px;color:var(--text-muted);">注目銘柄が未登録です。下のおすすめや入力欄から追加できます。</span>`;
    } else {
      activeWrap.innerHTML = state.watchlist
        .map(
          (w) => `
        <span class="watch-chip">
          <span>⭐ ${escapeHtml(w.name)}${w.code ? ` (${escapeHtml(w.code)})` : ''}</span>
          <button type="button" class="watch-chip-del" data-watch-del="${escapeHtml(w.id)}" title="削除">&times;</button>
        </span>
      `
        )
        .join('');
      activeWrap.querySelectorAll('.watch-chip-del').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.watchlist = state.watchlist.filter((x) => x.id !== btn.dataset.watchDel);
          Storage.saveWatchlist(state.watchlist);
          renderNews();
        });
      });
    }

    const activeNames = new Set(state.watchlist.map((w) => w.name));
    const suggestions = (Data.DEFAULT_WATCHLIST_CATALOG || []).filter((c) => !activeNames.has(c.name));
    const sugWrap = $('watchlist-suggestions');
    if (suggestions.length > 0) {
      sugWrap.innerHTML =
        `<span>人気銘柄をワンクリック追加：</span>` +
        suggestions
          .map(
            (s) =>
              `<button type="button" class="suggest-btn" data-add-cat="${escapeHtml(s.id)}">＋ ${escapeHtml(s.name)}</button>`
          )
          .join('');
      sugWrap.querySelectorAll('.suggest-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const found = Data.DEFAULT_WATCHLIST_CATALOG.find((c) => c.id === btn.dataset.addCat);
          if (!found) return;
          state.watchlist.push({ id: found.id, name: found.name, code: found.code, keywords: found.keywords });
          Storage.saveWatchlist(state.watchlist);
          toast(`「${found.name}」を注目銘柄に追加しました`, 'success');
          renderNews();
        });
      });
    } else {
      sugWrap.innerHTML = '';
    }
  }

  // ==================== 3. 最新ニュースまとめ ====================
  function renderNews() {
    const catWrap = $('news-category-pills');
    catWrap.innerHTML = Data.NEWS_CATEGORIES.map(
      (c) =>
        `<button type="button" class="pill-btn ${state.newsCategory === c ? 'active' : ''}" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`
    ).join('');
    catWrap.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.newsCategory = btn.dataset.cat;
        renderNews();
      });
    });

    const items = (state.newsPayload && state.newsPayload.items) || [];
    const statusText =
      state.newsPayload && state.newsPayload.mode === 'live_rss'
        ? `最新ニュースを自動収集（${items.length}件・最終更新 ${state.newsPayload.updatedAt}）`
        : `日経平均に影響する重要トピック（${items.length}件・更新 ${state.newsPayload.updatedAt || '最新'}）`;
    $('news-sync-status').textContent = statusText;

    // 注目銘柄とのマッチングを付与し、関連ニュースを優先的に上位表示
    const enriched = items.map((it) => ({
      item: it,
      matchedStocks: getMatchedWatchlist(it),
    }));

    const totalWatchMatches = enriched.filter((x) => x.matchedStocks.length > 0).length;
    renderWatchlistPanel(totalWatchMatches);

    let filtered = enriched.filter((x) => {
      if (state.newsCategory !== 'すべて' && x.item.category !== state.newsCategory) return false;
      if (state.watchlistOnly && x.matchedStocks.length === 0) return false;
      return true;
    });

    // 注目銘柄に関連するニュースを上部に自動ピン留め
    filtered.sort((a, b) => (b.matchedStocks.length > 0 ? 1 : 0) - (a.matchedStocks.length > 0 ? 1 : 0));

    const INITIAL_NEWS_LIMIT = 6;
    const moreWrap = $('news-more-wrap');
    const moreBtn = $('btn-news-toggle-more');
    const shouldTruncate = !state.showAllNews && filtered.length > INITIAL_NEWS_LIMIT;
    const visibleList = shouldTruncate ? filtered.slice(0, INITIAL_NEWS_LIMIT) : filtered;

    if (filtered.length > INITIAL_NEWS_LIMIT) {
      moreWrap.classList.remove('hidden');
      moreBtn.textContent = state.showAllNews
        ? '▲ ニュースを6件表示に戻す'
        : `▼ さらにニュースを見る（残り ${filtered.length - INITIAL_NEWS_LIMIT} 件）`;
    } else {
      moreWrap.classList.add('hidden');
    }

    const grid = $('daily-news-grid');
    if (visibleList.length === 0) {
      grid.innerHTML = `<div class="section-sub" style="padding:20px;">条件に一致するニュースがありません。フィルタを解除するか「最新に更新」をお試しください。</div>`;
      return;
    }

    grid.innerHTML = visibleList
      .map(({ item, matchedStocks }) => {
        const quick = Analyzer.analyzeLocal(`${item.title}。${item.summary}`, {
          session: 'pre_market',
          sourceType: 'news',
          indicators: state.indicators,
        });
        const surCls =
          quick.summary.surpriseLevel === '高'
            ? 'badge-high'
            : quick.summary.surpriseLevel === '中'
            ? 'badge-mid'
            : 'badge-low';
        const isHit = matchedStocks.length > 0;

        return `
        <article class="news-card ${isHit ? 'watch-hit' : ''}">
          ${
            isHit
              ? `<div class="watch-hit-banner">⭐ 注目銘柄に関連：${escapeHtml(matchedStocks.join('・'))}</div>`
              : ''
          }
          <div class="news-meta">
            <div class="news-tags">
              <span class="news-cat">${escapeHtml(item.category || '日経・相場')}</span>
              <span class="badge ${surCls}">影響度：${escapeHtml(quick.summary.surpriseLevel)}</span>
              ${item.isLive ? '<span class="badge badge-live">最新</span>' : ''}
            </div>
            <span class="news-time mono">${escapeHtml(item.publishedAt || '')}</span>
          </div>

          <h3 class="news-title">${escapeHtml(item.title)}</h3>
          <p class="news-summary">${escapeHtml(item.summary || '')}</p>

          <div class="news-impact-box">
            <strong>日経・為替への影響：</strong>${escapeHtml(quick.summary.transmissionRoute)}
          </div>

          <div class="news-footer">
            <span class="news-source">${escapeHtml(item.source || 'ニュース')}</span>
            <div class="news-actions">
              <button type="button" class="btn btn-soft btn-sm btn-news-detail" data-news-id="${escapeHtml(item.id)}">
                📋 3行要点を見る
              </button>
              ${
                item.link
                  ? `<a class="btn btn-ghost btn-sm" href="${escapeHtml(item.link)}" target="_blank" rel="noopener noreferrer">🔗 元記事</a>`
                  : ''
              }
            </div>
          </div>
        </article>
      `;
      })
      .join('');

    grid.querySelectorAll('.btn-news-detail').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = items.find((x) => x.id === btn.dataset.newsId);
        if (target) openNewsDetailModal(target);
      });
    });
  }

  function openNewsDetailModal(item) {
    const analysis = Analyzer.analyzeLocal(`${item.title}。${item.summary}`, {
      session: 'pre_market',
      sourceType: 'news',
      indicators: state.indicators,
    });

    $('modal-news-title').textContent = item.title;

    const sectorItemsHtml = Data.SECTORS.map((sec) => {
      const s = analysis.sectors[sec.id] || { stance: '様子見', reason: '' };
      const tag = s.stance === '＋' ? '☀️ 追い風（＋）' : s.stance === '－' ? '🌧️ 向かい風（－）' : '☁️ 様子見';
      return `
        <div class="detail-sector-item">
          <div style="font-weight:800;margin-bottom:4px;">${sec.icon} ${escapeHtml(sec.label)}：${tag}</div>
          <div style="color:var(--text-secondary);">${escapeHtml(s.reason)}</div>
        </div>
      `;
    }).join('');

    const cpHtml = (analysis.checkpoints || []).map((cp) => `<li>${escapeHtml(cp)}</li>`).join('');

    $('modal-news-body').innerHTML = `
      <div class="detail-block">
        <h4>1. 3行まとめ（サプライズ度：${escapeHtml(analysis.summary.surpriseLevel)}）</h4>
        <div class="detail-row"><strong>何が起きたか：</strong>${escapeHtml(analysis.summary.whatHappened)}</div>
        <div class="detail-row"><strong>市場予想とのギャップ：</strong>${escapeHtml(analysis.summary.consensusGap)}</div>
        <div class="detail-row"><strong>日経平均・為替への波及：</strong>${escapeHtml(analysis.summary.transmissionRoute)}</div>
      </div>

      <div class="detail-block">
        <h4>2. このニュースによるセクター別 温度感${analysis.monetaryStance !== '該当なし' ? `（金融政策：${escapeHtml(analysis.monetaryStance)}）` : ''}</h4>
        <div class="detail-sector-list">${sectorItemsHtml}</div>
      </div>

      <div class="detail-block">
        <h4>3. 注目チェックポイント</h4>
        <ul style="margin:0;padding-left:20px;font-size:15px;">${cpHtml}</ul>
      </div>

      <div class="modal-footer">
        ${
          item.link
            ? `<a class="btn btn-primary" href="${escapeHtml(item.link)}" target="_blank" rel="noopener noreferrer">🔗 元記事を開く</a>`
            : ''
        }
        <button type="button" class="btn btn-ghost" data-close="modal-news-detail">閉じる</button>
      </div>
    `;

    $('modal-news-detail').classList.remove('hidden');
    $('modal-news-body')
      .querySelector('[data-close="modal-news-detail"]')
      .addEventListener('click', () => $('modal-news-detail').classList.add('hidden'));
  }

  function renderAll() {
    renderCountdownBar();
    renderIndicators();
    renderSectors();
    renderNews();
  }

  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll('.simple-tab-btn').forEach((btn) => {
      const isAct = btn.dataset.tab === tabId;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', String(isAct));
    });
    document.querySelectorAll('.tab-view').forEach((v) => {
      v.classList.toggle('active', v.id === `view-${tabId}`);
    });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function bindEvents() {
    document.querySelectorAll('.simple-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    $('btn-news-toggle-more').addEventListener('click', () => {
      state.showAllNews = !state.showAllNews;
      renderNews();
    });

    $('btn-refresh-all').addEventListener('click', () => fetchLiveAll(true, false));

    $('btn-toggle-theme').addEventListener('click', () => {
      state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
      Storage.saveSettings(state.settings);
      applyTheme(state.settings.theme);
    });

    // シミュレーター操作
    $('sim-fx').addEventListener('input', (e) => {
      state.sim.fx = parseFloat(e.target.value) || 0;
      renderSectors();
    });
    $('sim-rate').addEventListener('input', (e) => {
      state.sim.rate = parseFloat(e.target.value) || 0;
      renderSectors();
    });
    $('sim-sox').addEventListener('input', (e) => {
      state.sim.sox = parseFloat(e.target.value) || 0;
      renderSectors();
    });
    $('btn-sim-reset').addEventListener('click', () => {
      state.sim = { fx: 0, rate: 0, sox: 0 };
      renderSectors();
      toast('現在の実際の市場データに戻しました', 'info');
    });
    document.querySelectorAll('.sim-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.sim = {
          fx: parseFloat(btn.dataset.fx) || 0,
          rate: parseFloat(btn.dataset.rate) || 0,
          sox: parseFloat(btn.dataset.sox) || 0,
        };
        renderSectors();
      });
    });

    // マイ注目銘柄（東証上場企業オートコンプリート検索）
    $('chk-watchlist-only').addEventListener('change', (e) => {
      state.watchlistOnly = e.target.checked;
      renderNews();
    });

    const searchInput = $('input-add-watch');
    searchInput.addEventListener('input', (e) => {
      renderSearchDropdown(e.target.value);
    });
    searchInput.addEventListener('focus', (e) => {
      if ((e.target.value || '').trim()) {
        renderSearchDropdown(e.target.value);
      }
    });
    searchInput.addEventListener('keydown', (e) => {
      const dd = $('watch-search-dropdown');
      if (dd.classList.contains('hidden') || state.searchResults.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        state.searchHighlightIdx = (state.searchHighlightIdx + 1) % state.searchResults.length;
        dd.querySelectorAll('.watch-search-item').forEach((el, i) =>
          el.classList.toggle('highlighted', i === state.searchHighlightIdx)
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        state.searchHighlightIdx =
          (state.searchHighlightIdx - 1 + state.searchResults.length) % state.searchResults.length;
        dd.querySelectorAll('.watch-search-item').forEach((el, i) =>
          el.classList.toggle('highlighted', i === state.searchHighlightIdx)
        );
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const picked =
          state.searchResults[state.searchHighlightIdx >= 0 ? state.searchHighlightIdx : 0];
        if (picked) addTseStockToWatchlist(picked);
      } else if (e.key === 'Escape') {
        closeSearchDropdown();
      }
    });

    document.addEventListener('click', (e) => {
      const wrap = $('watchlist-search-wrap');
      if (wrap && !wrap.contains(e.target)) {
        closeSearchDropdown();
      }
    });

    // 棒グラフ表示モード切替（金額推移 / 前日比の上下）
    document.querySelectorAll('#chart-mode-switch .chart-mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.chartMode = btn.dataset.mode;
        renderIndicators();
      });
    });

    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = btn.dataset.close;
        if (tid) $(tid).classList.add('hidden');
      });
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    });
  }

  function init() {
    applyTheme(state.settings.theme);
    updateClock();
    setInterval(updateClock, 1000);
    renderAll();
    bindEvents();
    fetchLiveAll(false, true);
    loadTseStocks();
    setInterval(() => fetchLiveAll(true, true), 15 * 60 * 1000);

    // PWA Service Worker 登録（HTTP/HTTPS環境のみ）
    if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
