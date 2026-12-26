/**
 * Nikkei Pulse - 市場データ定義・最新確認済みフォールバックデータ・プリセット・イベント
 */
window.NikkeiApp = window.NikkeiApp || {};

window.NikkeiApp.Data = (function () {
  const SECTORS = [
    {
      id: 'semiconductor',
      label: '半導体・AI',
      shortLabel: '半導体・AI',
      examples: '東エレク, アドバンテスト, レーザーテック, キオクシア',
      icon: '⚡',
    },
    {
      id: 'bank',
      label: '銀行・金融',
      shortLabel: '銀行・金融',
      examples: '三菱UFJ, 三井住友FG, みずほFG, 東京海上',
      icon: '🏦',
    },
    {
      id: 'export',
      label: '輸出（自動車など）',
      shortLabel: '輸出・自動車',
      examples: 'トヨタ, ホンダ, キーエンス, ファナック',
      icon: '🚗',
    },
    {
      id: 'domestic',
      label: '内需・不動産・小売',
      shortLabel: '内需・不動産',
      examples: '三井不, 住友不, ファーストリテ, ニトリ, JR',
      icon: '🏙️',
    },
  ];

  const SOURCE_TYPES = [
    { id: 'news', label: 'ニュース記事' },
    { id: 'sns', label: 'X / SNS投稿' },
    { id: 'indicator', label: '指標速報' },
    { id: 'earnings', label: '決算・適時開示' },
    { id: 'memo', label: '自分のメモ' },
  ];

  const SESSIONS = [
    { id: 'pre_market', label: '寄り付き前' },
    { id: 'intraday', label: '取引時間中（ザラ場）' },
    { id: 'post_market', label: '引け後' },
    { id: 'night_futures', label: '夜間・海外時間' },
  ];

  const NEWS_CATEGORIES = [
    'すべて',
    '日経・相場',
    '日銀・FOMC',
    '半導体・AI',
    '為替・輸出',
    '原油・地政学',
  ];

  // 2026年12月18日〜25日 直近6営業日の確認済みデータ（棒グラフ推移付き）
  const DEFAULT_INDICATORS = [
    {
      id: 'nk225',
      name: '日経平均株価',
      subName: '夜間先物 60,140円',
      unit: '円',
      value: '60,245.04',
      change: '-370.35 (-0.61%)',
      direction: 'down',
      source: '日経終値（12/25確定）',
      history: [
        { date: '12/18', value: 60482.35, diff: 716.39 },
        { date: '12/21', value: 61438.76, diff: 956.41 },
        { date: '12/22', value: 61013.60, diff: -425.16 },
        { date: '12/23', value: 60196.63, diff: -816.97 },
        { date: '12/24', value: 60615.39, diff: 418.76 },
        { date: '12/25', value: 60245.04, diff: -370.35 },
      ],
    },
    {
      id: 'usdjpy',
      name: 'USD/JPY（ドル円）',
      subName: '161円台後半で推移',
      unit: '円',
      value: '161.65',
      change: '+0.35 (+0.22%)',
      direction: 'up',
      source: '為替実勢（直近推移）',
      history: [
        { date: '12/18', value: 160.85, diff: 0.45 },
        { date: '12/21', value: 161.20, diff: 0.35 },
        { date: '12/22', value: 161.55, diff: 0.35 },
        { date: '12/23', value: 161.10, diff: -0.45 },
        { date: '12/24', value: 161.30, diff: 0.20 },
        { date: '12/25', value: 161.65, diff: 0.35 },
      ],
    },
    {
      id: 'us10y',
      name: '米10年債利回り',
      subName: '5%台で高止まり',
      unit: '%',
      value: '5.02',
      change: '+0.03',
      direction: 'up',
      source: '米国債利回り（直近推移）',
      history: [
        { date: '12/18', value: 4.94, diff: 0.05 },
        { date: '12/21', value: 4.98, diff: 0.04 },
        { date: '12/22', value: 5.04, diff: 0.06 },
        { date: '12/23', value: 4.97, diff: -0.07 },
        { date: '12/24', value: 4.99, diff: 0.02 },
        { date: '12/25', value: 5.02, diff: 0.03 },
      ],
    },
    {
      id: 'sox',
      name: 'SOX指数（半導体）',
      subName: '米フィラデルフィア半導体',
      unit: 'pt',
      value: '9,743.25',
      change: '-88.01 (-0.90%)',
      direction: 'down',
      source: 'SOX終値（12/24確定）',
      history: [
        { date: '12/17', value: 10040.50, diff: 215.30 },
        { date: '12/18', value: 10142.80, diff: 102.30 },
        { date: '12/21', value: 9985.10, diff: -157.70 },
        { date: '12/22', value: 9890.40, diff: -94.70 },
        { date: '12/23', value: 9831.26, diff: -59.14 },
        { date: '12/24', value: 9743.25, diff: -88.01 },
      ],
    },
  ];

  // API取得できない環境（file://直接起動など）でも表示される最新ニュース一覧
  const DEFAULT_DAILY_NEWS = [
    {
      id: 'curated_01',
      title: '日経平均は60,245円へ反落（-370円）、大納会に向けた「6万円台維持」が焦点',
      summary:
        '12月25日の東京市場は米半導体株安と対中輸出規制懸念から反落。クリスマス休暇で海外投資家が不在のため売買代金は4兆円台前半と薄商いが続き、12月30日の大納会で節目6万円台を守れるかが注目されている。',
      source: '市況まとめ（株探・野村等）',
      publishedAt: '2026-12-25 15:35',
      category: '日経・相場',
      link: 'https://kabutan.jp/',
      isLive: false,
    },
    {
      id: 'curated_02',
      title: '米国の半導体輸出規制強化法案（同盟国装置も対象）に警戒感、国内主力半導体株の重荷に',
      summary:
        '米国議会で同盟国の半導体製造装置も対象に含める輸出規制強化法案とトランプ大統領の署名観測が意識され、アドバンテスト、東京エレクトロン、キオクシアなど国内半導体関連株の上値を抑える展開。',
      source: '半導体・AI動向',
      publishedAt: '2026-12-25 14:20',
      category: '半導体・AI',
      link: 'https://jp.investing.com/',
      isLive: false,
    },
    {
      id: 'curated_03',
      title: '日銀が12月会合で0.25%追加利上げ決定、12月28日公表の「主な意見」で打ち止め水準に注目',
      summary:
        '12月半ばの金融政策決定会合で追加利上げを実施。市場では新年前半の中立金利到達・利上げ打ち止め観測も浮上しており、28日の主な意見でのタカ派・ハト派トーンが銀行株とドル円を左右する。',
      source: '金融政策ウォッチ',
      publishedAt: '2026-12-25 11:00',
      category: '日銀・FOMC',
      link: 'https://www.boj.or.jp/',
      isLive: false,
    },
    {
      id: 'curated_04',
      title: '12月FOMCは予想通り0.25%利上げ、米10年債利回り5%超え＆ドル円161円台で円安継続',
      summary:
        '米インフレの高止まり懸念を背景に米10年債利回りは5.02%前後で高止まり。日米金利差を意識したドル高・円安（161円台）が続いており、輸出株の下支えと為替介入警戒感が交錯している。',
      source: '為替・米金利速報',
      publishedAt: '2026-12-24 22:30',
      category: '日銀・FOMC',
      link: 'https://finance.yahoo.co.jp/',
      isLive: false,
    },
    {
      id: 'curated_05',
      title: 'WTI原油は81ドル台前半へ反落、ホルムズ海峡リスク・中東情勢の過度な緊張はやや一服',
      summary:
        '12月中旬に一時82ドル台へ上昇した原油価格は、米国が当面イランへの新たな軍事行動を計画していないとの観測と米原油在庫増加を受けて81ドル台前半へ反落。ただし中東ヘッドラインへの警戒は継続。',
      source: 'エネルギー・地政学',
      publishedAt: '2026-12-24 18:10',
      category: '原油・地政学',
      link: 'https://www.gaitame.com/',
      isLive: false,
    },
    {
      id: 'curated_06',
      title: 'トヨタ自動車（3,548円前後）は約2,963億円の自己株式TOBなど資本効率改善と円安追い風で堅調',
      summary:
        '損保大手などの政策保有株縮減に伴う大規模な自己株式公開買付け（TOB）で資本政策への評価が向上。春夏のホルムズ海峡危機に伴う下落から持ち直し、161円台の円安も業績面の追い風となっている。',
      source: '主力企業・自動車',
      publishedAt: '2026-12-25 16:00',
      category: '為替・輸出',
      link: 'https://finance.yahoo.co.jp/quote/7203.T',
      isLive: false,
    },
  ];

  const PRESETS = [
    {
      id: 'semi_reg',
      title: '米半導体規制強化＆SOX下落',
      sourceType: 'news',
      session: 'pre_market',
      text: '米国議会で同盟国の半導体製造装置も対象とする対中輸出規制強化法案と署名観測が浮上。SOX指数は9,743pt（-0.90%）へ反落し、東京市場でもアドバンテストや東京エレクトロンなど半導体主力株に売り圧力が意識される。',
    },
    {
      id: 'boj_opinions',
      title: '日銀「主な意見」利上げ継続トーン',
      sourceType: 'news',
      session: 'pre_market',
      text: '日銀が12月会合の「主な意見」を公表。0.25%の追加利上げ後も賃金・物価の好循環が続いており、中立金利に向けて段階的な追加利上げが適切とのタカ派寄りの意見が複数示された。日本の長期金利上昇と円高方向の反応に警戒。',
    },
    {
      id: 'us_rate_fx',
      title: '米10年債5%突破＆ドル円161円台',
      sourceType: 'indicator',
      session: 'night_futures',
      text: '米インフレ高止まり懸念から米10年債利回りが5.02%へ上昇。FOMCの引き締め長期化観測でドル円は161円台後半まで円安が進行。輸出株には追い風となる一方、ハイテク株のバリュエーション圧力と為替介入警戒感が強まる。',
    },
    {
      id: 'hormuz_oil',
      title: '中東・ホルムズ海峡 緊張再燃',
      sourceType: 'sns',
      session: 'intraday',
      text: '【地政学速報】中東情勢が再び緊迫化し、ホルムズ海峡周辺でのタンカー航行リスクが報じられた。WTI原油先物が81ドル台から急騰し、リスクオフから日経先物は急落、安全資産の円買いが加速。',
    },
    {
      id: 'toyota_buyback',
      title: 'トヨタ自社株買い＆円安追い風',
      sourceType: 'earnings',
      session: 'post_market',
      text: 'トヨタ自動車が約2,963億円規模の自己株式TOBなど資本効率改善を前進。161円台の円安基調と北米ハイブリッド販売の底堅さも追い風となり、自動車・バリュー株への見直し買いが意識される。',
    },
  ];

  const DEFAULT_WATCHLIST_CATALOG = [
    {
      id: 'toyota',
      name: 'トヨタ自動車',
      code: '7203',
      keywords: ['トヨタ', '自動車', 'ハイブリッド', 'ホンダ', '日産', '円安', '輸出', '7203'],
      defaultActive: true,
    },
    {
      id: 'mufg',
      name: '三菱UFJ',
      code: '8306',
      keywords: ['三菱UFJ', 'メガバンク', '銀行', '利上げ', '日銀', '長期金利', '債券', '利回り', '8306'],
      defaultActive: true,
    },
    {
      id: 'tel',
      name: '東京エレクトロン',
      code: '8035',
      keywords: ['東京エレクトロン', '東エレク', '半導体', 'SOX', '製造装置', 'アドバンテスト', 'AI', '8035'],
      defaultActive: true,
    },
    {
      id: 'sbg',
      name: 'ソフトバンクG',
      code: '9984',
      keywords: ['ソフトバンク', 'SBG', 'AI', 'エヌビディア', 'NVIDIA', '米国株', 'ハイテク', '9984'],
      defaultActive: false,
    },
    {
      id: 'fastretailing',
      name: 'ファーストリテ',
      code: '9983',
      keywords: ['ファーストリテイリング', 'ユニクロ', '小売', '内需', '日経平均', '9983'],
      defaultActive: false,
    },
    {
      id: 'nissan',
      name: '日産自動車',
      code: '7201',
      keywords: ['日産', '提携', '自動車', '再編', '7201'],
      defaultActive: false,
    },
  ];

  const COUNTDOWN_EVENTS = [
    {
      id: 'cd_boj_op',
      title: '日銀「主な意見」公表',
      date: '2026-12-28',
      category: '金融政策',
      consensus: '12月の0.25%追加利上げ後、次の利上げペースと中立金利への言及が焦点',
      watchScenario: 'タカ派記述が多い→円高・銀行株高・不動産安 / 慎重論が多い→円安・日経6万円台固め',
    },
    {
      id: 'cd_yearend',
      title: '東証 大納会',
      date: '2026-12-30',
      category: '主要イベント',
      consensus: '2026年の最終取引日。日経平均60,000円の大台を守って年越しできるか注目',
      watchScenario: '年末の薄商いの中で先物主導の振れ幅や利益確定売りに注意',
    },
    {
      id: 'cd_newyear',
      title: '東証 大発会（2027年初取引）',
      date: '2027-01-04',
      category: '主要イベント',
      consensus: '年始の海外投資家フロー再開と2027年相場への強気・弱気見通しの織り込み',
      watchScenario: '年末年始の米国株・ドル円の変動を一気に織り込むギャップに警戒',
    },
    {
      id: 'cd_nfp',
      title: '米雇用統計（12月分）',
      date: '2027-01-08',
      category: '重要指標',
      consensus: '米10年債利回り5%超えの中、インフレ粘着か景気減速かを見極める最重要指標',
      watchScenario: '強すぎ→米金利一段高・SOX安 / 適温着地→リスクオン株高',
    },
    {
      id: 'cd_boj_jan',
      title: '日銀 金融政策決定会合',
      date: '2027-01-22',
      category: '金融政策',
      consensus: '12月利上げ直後のため据え置き優勢だが、春闘賃上げと追加利上げ時期の発言に注目',
      watchScenario: '早期追加利上げ示唆→円高・メガバンク買 / 据え置きハト派→輸出・半導体買',
    },
  ];

  const DEFAULT_EVENTS = [
    {
      id: 'evt_boj_op',
      title: '日銀 12月会合「主な意見」公表',
      category: '金融政策',
      date: '2026-12-28',
      importance: 'high',
      consensus: '0.25%利上げ後の次の一手（利上げ打ち止め時期と中立金利水準）',
      watchScenario: 'タカ派記述多い→円高・銀行買・不動産売 / 慎重論多い→円安・日経6万円台固め',
    },
    {
      id: 'evt_yearend',
      title: '東証 大納会（2026年最終取引日）',
      category: '主要イベント',
      date: '2026-12-30',
      importance: 'medium',
      consensus: '日経平均60,000円の大台をキープして年越しできるかが焦点',
      watchScenario: '薄商いの中で先物主導の振れ幅拡大・利益確定売りに注意',
    },
    {
      id: 'evt_nfp',
      title: '米国 12月雇用統計・ISM製造業景気指数',
      category: '重要指標',
      date: '2027-01月上旬',
      importance: 'high',
      consensus: '米10年債5%超えの中、インフレ再燃か景気減速かの見極め',
      watchScenario: '強すぎ→米金利一段高・SOX安 / 適温→新年大発会後のリスクオン加速',
    },
    {
      id: 'evt_boj_jan',
      title: '日銀 金融政策決定会合（1月）',
      category: '金融政策',
      date: '2027-01月下旬',
      importance: 'high',
      consensus: '12月利上げ直後のため据え置き優勢だが、春闘見通し発言に注目',
      watchScenario: '追加利上げ前倒し示唆→メガバンク買・輸出株に急ブレーキ',
    },
    {
      id: 'evt_fomc_jan',
      title: 'FOMC 政策金利発表・議長会見',
      category: '金融政策',
      date: '2027-01月下旬',
      importance: 'high',
      consensus: '12月0.25%利上げ後のインフレ評価と2027年金利パス',
      watchScenario: '米10年債5.0%定着ならバリュー優位、低下に転じれば半導体・AI反撃',
    },
    {
      id: 'evt_geopolitics',
      title: '地政学リスク監視（中東・ホルムズ海峡・米半導体規制）',
      category: '地政学リスク',
      date: '常時監視',
      importance: 'high',
      consensus: 'WTI原油81ドル付近で一服中だが、対中半導体規制法案と中東続報を警戒',
      watchScenario: '規制強化署名や原油急騰時は半導体・指数先物の初動売りを追わず様子見徹底',
    },
  ];

  const SAMPLE_INITIAL_LOGS = [
    {
      id: 'log_20261225_01',
      createdAt: '2026-12-25T15:40:00+09:00',
      session: 'post_market',
      sourceType: 'news',
      engine: 'local',
      title: '半導体・AI｜米国の対中半導体輸出規制強化法案に警戒感',
      rawInput: PRESETS[0].text,
      marketSnapshot: {
        nk225: '60,245.04 (-0.61%)',
        usdjpy: '161.65 (+0.22%)',
        us10y: '5.02% (+0.03)',
        sox: '9,743.25 (-0.90%)',
      },
      summary: {
        whatHappened: '米国の同盟国装置を含む半導体輸出規制強化観測とSOX安を受け、日経平均は60,245円へ反落。',
        consensusGap: '年末薄商いの中で規制強化ヘッドラインが意識され、半導体主力に手仕舞い売り（サプライズ度：中）',
        surpriseLevel: '中',
        transmissionRoute: '米半導体規制懸念＆SOX下落 → 東エレク・アドテストなど値がさ株が日経平均を押し下げ。ただし161円台の円安が下値を支え6万円台を維持。',
      },
      monetaryStance: '該当なし',
      sectors: {
        semiconductor: { stance: '－', reason: '米対中輸出規制強化法案とSOX安が国内製造装置株の直接の重荷' },
        bank: { stance: '＋', reason: '日銀12月利上げ後の高金利環境と米10年債5%超えが下支え' },
        export: { stance: '＋', reason: 'ドル円161円台の円安基調とトヨタ自社株買いなど還元姿勢が追い風' },
        domestic: { stance: '様子見', reason: '年末薄商いで方向感に欠け、個別選別中心' },
      },
      checkpoints: [
        '12/28の日銀「主な意見」で161円台の円安が急反転（円高）しないか確認',
        '日経平均60,000円節目の攻防と、半導体から銀行・自動車への資金ローテーション継続を監視',
      ],
      hypothesis: {
        scenario: '半導体主力の押し目買いは規制法案の続報確認まで見送り。60,000円付近では銀行・自動車などバリュー系を優先。',
        invalidation: 'SOX指数が急反発し、規制観測が後退した場合は半導体ショート・弱気目線を即撤回。',
        tags: ['半導体・AI', '日経6万円台', '円安161円', '年末相場'],
      },
      verification: {
        status: 'pending',
        actualMove: '',
        lesson: '',
        updatedAt: null,
      },
      firestoreSynced: false,
    },
  ];

  return {
    SECTORS,
    SOURCE_TYPES,
    SESSIONS,
    NEWS_CATEGORIES,
    DEFAULT_WATCHLIST_CATALOG,
    COUNTDOWN_EVENTS,
    DEFAULT_INDICATORS,
    DEFAULT_DAILY_NEWS,
    PRESETS,
    DEFAULT_EVENTS,
    SAMPLE_INITIAL_LOGS,
  };
})();
