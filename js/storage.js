/**
 * Nikkei Pulse - ローカル永続化 & Cloud Firestore REST API連携モジュール (v2)
 */
window.NikkeiApp = window.NikkeiApp || {};

window.NikkeiApp.Storage = (function () {
  const KEYS = {
    LOGS: 'nikkei_pulse_logs_v2',
    INDICATORS: 'nikkei_pulse_indicators_v3',
    NEWS: 'nikkei_pulse_news_v2',
    WATCHLIST: 'nikkei_pulse_watchlist_v1',
    EVENTS: 'nikkei_pulse_events_v2',
    SETTINGS: 'nikkei_pulse_settings_v2',
  };

  const DEFAULT_SETTINGS = {
    theme: 'light', // 'light' | 'dark'
    autoRefreshMinutes: 15, // 0 = 手動のみ
    engine: 'local', // 'local' | 'gemini'
    geminiApiKey: '',
    geminiModel: 'gemini-2.5-flash',
    firestoreEnabled: false,
    firestoreProjectId: '',
    firestoreApiKey: '',
    firestoreCollection: 'nikkei_hypothesis_logs',
    firestoreBearerToken: '',
    autoSyncFirestore: false,
  };

  function safeParse(raw, fallback) {
    if (!raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function loadLogs() {
    const stored = safeParse(localStorage.getItem(KEYS.LOGS), null);
    if (Array.isArray(stored)) return stored;
    const defaults = JSON.parse(JSON.stringify(window.NikkeiApp.Data.SAMPLE_INITIAL_LOGS));
    saveLogs(defaults);
    return defaults;
  }

  function saveLogs(logs) {
    localStorage.setItem(KEYS.LOGS, JSON.stringify(logs));
  }

  function loadIndicators() {
    const stored = safeParse(localStorage.getItem(KEYS.INDICATORS), null);
    if (Array.isArray(stored) && stored.length > 0) return stored;
    return JSON.parse(JSON.stringify(window.NikkeiApp.Data.DEFAULT_INDICATORS));
  }

  function saveIndicators(indicators) {
    localStorage.setItem(KEYS.INDICATORS, JSON.stringify(indicators));
  }

  function loadNewsCache() {
    const stored = safeParse(localStorage.getItem(KEYS.NEWS), null);
    if (stored && Array.isArray(stored.items) && stored.items.length > 0) return stored;
    return {
      updatedAt: '2026-12-26（最新確認済）',
      mode: 'verified_curated',
      items: JSON.parse(JSON.stringify(window.NikkeiApp.Data.DEFAULT_DAILY_NEWS)),
    };
  }

  function saveNewsCache(newsPayload) {
    localStorage.setItem(KEYS.NEWS, JSON.stringify(newsPayload));
  }

  function loadWatchlist() {
    const stored = safeParse(localStorage.getItem(KEYS.WATCHLIST), null);
    if (Array.isArray(stored)) return stored;
    const defaults = window.NikkeiApp.Data.DEFAULT_WATCHLIST_CATALOG.filter((x) => x.defaultActive).map((x) => ({
      id: x.id,
      name: x.name,
      code: x.code,
      keywords: x.keywords,
    }));
    saveWatchlist(defaults);
    return defaults;
  }

  function saveWatchlist(list) {
    localStorage.setItem(KEYS.WATCHLIST, JSON.stringify(list));
  }

  function loadEvents() {
    const stored = safeParse(localStorage.getItem(KEYS.EVENTS), null);
    if (Array.isArray(stored) && stored.length > 0) return stored;
    return JSON.parse(JSON.stringify(window.NikkeiApp.Data.DEFAULT_EVENTS));
  }

  function saveEvents(events) {
    localStorage.setItem(KEYS.EVENTS, JSON.stringify(events));
  }

  function loadSettings() {
    const stored = safeParse(localStorage.getItem(KEYS.SETTINGS), {});
    return Object.assign({}, DEFAULT_SETTINGS, stored);
  }

  function saveSettings(settings) {
    localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
  }

  function toFirestoreValue(val) {
    if (val === null || val === undefined) return { nullValue: null };
    if (typeof val === 'boolean') return { booleanValue: val };
    if (typeof val === 'number') {
      return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
    }
    if (typeof val === 'string') return { stringValue: val };
    if (Array.isArray(val)) {
      return { arrayValue: { values: val.map((item) => toFirestoreValue(item)) } };
    }
    if (typeof val === 'object') {
      const fields = {};
      Object.keys(val).forEach((k) => {
        if (val[k] !== undefined) fields[k] = toFirestoreValue(val[k]);
      });
      return { mapValue: { fields } };
    }
    return { stringValue: String(val) };
  }

  function fromFirestoreValue(v) {
    if (!v || typeof v !== 'object') return null;
    if ('nullValue' in v) return null;
    if ('booleanValue' in v) return v.booleanValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return Number(v.doubleValue);
    if ('stringValue' in v) return v.stringValue;
    if ('timestampValue' in v) return v.timestampValue;
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFirestoreValue);
    if ('mapValue' in v) {
      const obj = {};
      const fields = v.mapValue.fields || {};
      Object.keys(fields).forEach((k) => {
        obj[k] = fromFirestoreValue(fields[k]);
      });
      return obj;
    }
    return null;
  }

  function buildFirestoreDocument(log) {
    return {
      documentId: log.id,
      collection: loadSettings().firestoreCollection || 'nikkei_hypothesis_logs',
      createdAt: log.createdAt,
      session: log.session,
      sourceType: log.sourceType,
      title: log.title,
      surpriseLevel: log.summary.surpriseLevel,
      monetaryStance: log.monetaryStance,
      marketSnapshot: log.marketSnapshot,
      summary: {
        whatHappened: log.summary.whatHappened,
        consensusGap: log.summary.consensusGap,
        transmissionRoute: log.summary.transmissionRoute,
      },
      sectors: log.sectors,
      checkpoints: log.checkpoints,
      hypothesis: log.hypothesis,
      verification: log.verification,
      rawInput: log.rawInput,
    };
  }

  async function syncLogToFirestore(log, settingsOverride) {
    const settings = settingsOverride || loadSettings();
    if (!settings.firestoreProjectId) {
      throw new Error('Firestore Project ID が設定されていません。');
    }
    const collection = encodeURIComponent(settings.firestoreCollection || 'nikkei_hypothesis_logs');
    const docId = encodeURIComponent(log.id);
    let url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      settings.firestoreProjectId
    )}/databases/(default)/documents/${collection}/${docId}`;
    if (settings.firestoreApiKey) url += `?key=${encodeURIComponent(settings.firestoreApiKey)}`;

    const headers = { 'Content-Type': 'application/json' };
    if (settings.firestoreBearerToken) headers['Authorization'] = `Bearer ${settings.firestoreBearerToken}`;

    const docPayload = buildFirestoreDocument(log);
    const firestoreFields = toFirestoreValue(docPayload).mapValue.fields;

    const res = await fetch(url, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ fields: firestoreFields }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Firestore書込エラー (${res.status}): ${errText.slice(0, 200)}`);
    }
    return await res.json();
  }

  async function fetchLogsFromFirestore(settingsOverride) {
    const settings = settingsOverride || loadSettings();
    if (!settings.firestoreProjectId) {
      throw new Error('Firestore Project ID が設定されていません。');
    }
    const collection = encodeURIComponent(settings.firestoreCollection || 'nikkei_hypothesis_logs');
    let url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      settings.firestoreProjectId
    )}/databases/(default)/documents/${collection}?pageSize=100`;
    if (settings.firestoreApiKey) url += `&key=${encodeURIComponent(settings.firestoreApiKey)}`;

    const headers = {};
    if (settings.firestoreBearerToken) headers['Authorization'] = `Bearer ${settings.firestoreBearerToken}`;

    const res = await fetch(url, { method: 'GET', headers });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Firestore取得エラー (${res.status}): ${errText.slice(0, 200)}`);
    }
    const data = await res.json();
    const docs = data.documents || [];
    return docs.map((d) => {
      const obj = fromFirestoreValue({ mapValue: { fields: d.fields || {} } });
      return {
        id: obj.documentId || d.name.split('/').pop(),
        createdAt: obj.createdAt || new Date().toISOString(),
        session: obj.session || 'pre_market',
        sourceType: obj.sourceType || 'news',
        engine: obj.engine || 'firestore',
        title: obj.title || 'Firestore読込ログ',
        rawInput: obj.rawInput || '',
        marketSnapshot: obj.marketSnapshot || {},
        summary: {
          whatHappened: (obj.summary && obj.summary.whatHappened) || '',
          consensusGap: (obj.summary && obj.summary.consensusGap) || '',
          surpriseLevel: obj.surpriseLevel || '中',
          transmissionRoute: (obj.summary && obj.summary.transmissionRoute) || '',
        },
        monetaryStance: obj.monetaryStance || '該当なし',
        sectors: obj.sectors || {
          semiconductor: { stance: '様子見', reason: '' },
          bank: { stance: '様子見', reason: '' },
          export: { stance: '様子見', reason: '' },
          domestic: { stance: '様子見', reason: '' },
        },
        checkpoints: Array.isArray(obj.checkpoints) ? obj.checkpoints : [],
        hypothesis: obj.hypothesis || { scenario: '', invalidation: '', tags: [] },
        verification: obj.verification || { status: 'pending', actualMove: '', lesson: '', updatedAt: null },
        firestoreSynced: true,
      };
    });
  }

  function formatAsMarkdown(log) {
    const s = log.sectors;
    const cpLines = (log.checkpoints || []).map((cp, i) => `   ${i + 1}. ${cp}`).join('\n');
    const docJson = JSON.stringify(buildFirestoreDocument(log), null, 2);
    return `## ${log.title} (${log.createdAt})

1. **3行まとめ**
   - 何が起きたか：${log.summary.whatHappened}
   - コンセンサスとのギャップ（サプライズ度：${log.summary.surpriseLevel}）：${log.summary.consensusGap}
   - 日経平均・為替への波及ルート：${log.summary.transmissionRoute}

2. **セクター別 温度感**
   - 半導体・AI：${s.semiconductor.stance}（${s.semiconductor.reason}）
   - 銀行・金融：${s.bank.stance}（${s.bank.reason}）
   - 輸出（自動車など）：${s.export.stance}（${s.export.reason}）
   - 内需・不動産・小売：${s.domestic.stance}（${s.domestic.reason}）
   - 金融政策スタンス判定：${log.monetaryStance}

3. **寄り付き前／引け後 チェックポイント**
${cpLines}

4. **仮説検証ログ用ドラフト（Firestore/DB投入想定）**
\`\`\`json
${docJson}
\`\`\`
`;
  }

  function logsToCsv(logs) {
    const headers = [
      'id', 'createdAt', 'session', 'sourceType', 'title', 'surpriseLevel', 'monetaryStance',
      'semiconductor', 'bank', 'export', 'domestic', 'whatHappened', 'transmissionRoute',
      'hypothesisScenario', 'verificationStatus', 'actualMove',
    ];
    const esc = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    const rows = logs.map((l) =>
      [
        l.id, l.createdAt, l.session, l.sourceType, l.title, l.summary.surpriseLevel, l.monetaryStance,
        l.sectors.semiconductor.stance, l.sectors.bank.stance, l.sectors.export.stance, l.sectors.domestic.stance,
        l.summary.whatHappened, l.summary.transmissionRoute,
        (l.hypothesis && l.hypothesis.scenario) || '',
        (l.verification && l.verification.status) || 'pending',
        (l.verification && l.verification.actualMove) || '',
      ]
        .map(esc)
        .join(',')
    );
    return '\uFEFF' + [headers.join(','), ...rows].join('\n');
  }

  return {
    loadLogs,
    saveLogs,
    loadIndicators,
    saveIndicators,
    loadNewsCache,
    saveNewsCache,
    loadWatchlist,
    saveWatchlist,
    loadEvents,
    saveEvents,
    loadSettings,
    saveSettings,
    buildFirestoreDocument,
    syncLogToFirestore,
    fetchLogsFromFirestore,
    formatAsMarkdown,
    logsToCsv,
  };
})();
