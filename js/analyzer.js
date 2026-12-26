/**
 * Nikkei Pulse - 日本株トレーダー専属 高速分析エンジン
 * ローカル高速推論エンジン（APIキー不要・即時応答）＋ Gemini API 連携対応
 */
window.NikkeiApp = window.NikkeiApp || {};

window.NikkeiApp.Analyzer = (function () {
  function countMatches(text, patterns) {
    let score = 0;
    const matched = [];
    for (const p of patterns) {
      const re = p instanceof RegExp ? p : new RegExp(p, 'gi');
      const m = text.match(re);
      if (m && m.length > 0) {
        score += m.length;
        matched.push(m[0]);
      }
    }
    return { score, matched };
  }

  function extractFirstSentence(text) {
    const cleaned = text
      .replace(/^【[^】]+】\s*/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const parts = cleaned.split(/[。！？\n]/).filter((s) => s.trim().length > 4);
    const base = parts[0] || cleaned;
    return base.length > 96 ? base.slice(0, 95) + '…' : base;
  }

  function generateTitle(text, themes) {
    const clean = text.replace(/【[^】]+】/g, '').replace(/\s+/g, ' ').trim();
    const firstSentence = clean.split(/[。！？\n]/)[0].trim();
    const primary = themes[0] || '市場ヘッドライン';
    const compact = firstSentence.replace(/^複数の関係者によると、?/, '').trim();
    const snippet = compact.length > 28 ? compact.slice(0, 27) + '…' : compact;
    return `${primary}｜${snippet || firstSentence.slice(0, 26)}`;
  }

  function buildMarketSnapshotObj(indicators) {
    const snap = {};
    (indicators || []).forEach((ind) => {
      snap[ind.id] = `${ind.value}${ind.unit === '%' ? '%' : ''} (${ind.change})`;
    });
    return snap;
  }

  /**
   * ローカル高速分析エンジン（日本株・日経平均特化）
   */
  function analyzeLocal(rawText, options) {
    const text = (rawText || '').trim();
    const session = options.session || 'pre_market';
    const sourceType = options.sourceType || 'news';
    const indicators = options.indicators || [];

    // 1. テーマ検知
    const boj = countMatches(text, [
      '日銀', 'BOJ', '植田', '氷見野', '金融政策決定会合', '追加利上げ', '利上げ', 'YCC',
      '国債買入', '春闘', '賃上げ', '日本の長期金利', 'JGB', 'マイナス金利', '正常化',
    ]);
    const fomcUs = countMatches(text, [
      'FOMC', 'FRB', 'パウエル', 'CPI', '消費者物価', 'PCE', '雇用統計', 'NFP',
      '非農業部門', '失業率', 'ISM', '米10年債', '米金利', '米国債', '利下げ', '米インフレ',
    ]);
    const semi = countMatches(text, [
      'SOX', '半導体', 'AI', 'GPU', 'NVIDIA', 'エヌビディア', 'TSMC', 'ASML',
      'データセンター', 'HBM', '東エレク', '東京エレクトロン', 'アドバンテスト',
      'レーザーテック', 'ディスコ', '生成AI', '半導体規制', '対中規制', 'ナスダック',
    ]);
    const fxExport = countMatches(text, [
      'ドル円', 'USD/JPY', '円安', '円高', '為替', '為替介入', '自動車', 'トヨタ',
      'ホンダ', '日産', '輸出', '関税', 'トランプ', '北米', 'ハイブリッド', '想定為替',
    ]);
    const geo = countMatches(text, [
      '中東', 'ホルムズ海峡', 'イラン', 'イスラエル', '原油', 'WTI', '地政学',
      'ミサイル', '攻撃', '封鎖', 'タンカー', '紛争', '戦争', '有事', '台湾', '制裁',
    ]);
    const earnings = countMatches(text, [
      '決算', '上方修正', '下方修正', '自社株買い', '増配', '減配', 'ガイダンス',
      '営業利益', '経常利益', 'コンセンサス', 'PTS', '受注', '通期予想', '好決算', '赤字',
    ]);
    const domestic = countMatches(text, [
      '不動産', '小売', '内需', 'インバウンド', '訪日', '個人消費', '百貨店',
      'コンビニ', '外食', '賃金', '物価高', '電気代', '家計', '住宅ローン',
    ]);

    // 2. センチメント・方向性シグナル
    const hawkish = countMatches(text, [
      '利上げ', 'タカ派', '引き締め', 'インフレ再燃', '上振れ', '後ずれ', '高止まり',
      '金利上昇', '急上昇', '金利急騰', '正常化', 'QT', '減額', 'インフレ粘着',
    ]);
    const dovish = countMatches(text, [
      '利下げ', 'ハト派', '緩和継続', '下振れ', '鈍化', '金利低下', '利上げ見送り',
      '据え置き', '緩和的', 'ディスインフレ', '早期利下げ',
    ]);
    const yenWeak = countMatches(text, ['円安', 'ドル高', '155円', '156円', '157円', '158円', '160円', '円売り']);
    const yenStrong = countMatches(text, ['円高', 'ドル安', '円買い', '為替介入', '口先介入', 'レパトリ']);
    const positive = countMatches(text, [
      '上回る', '上方修正', '好決算', '急騰', '上昇', '自社株買い', '増配', '強い',
      '旺盛', '好調', '堅調', '買い優勢', '大幅増益', '最高益', '突破', '追い風',
    ]);
    const negative = countMatches(text, [
      '下回る', '下方修正', '急落', '下落', '懸念', '悪化', '緊迫', 'リスクオフ',
      '売り優勢', '減益', '赤字', '規制', '関税', '急騰.*原油', '警告', '失速', '暴落', 'ショック',
    ]);
    const highSurpriseWords = countMatches(text, [
      '大幅', '急騰', '急落', '速報', '予想を大幅に', '想定以上', '突発', '緊迫',
      'サプライズ', '10%超', '突破', '急激', '警告', '大規模', '初', '緊急',
    ]);

    // テーマ順位
    const themeScores = [
      { key: 'boj', label: '日銀・国内金利', score: boj.score },
      { key: 'fomc', label: '米指標・FOMC', score: fomcUs.score },
      { key: 'semi', label: '半導体・AI', score: semi.score },
      { key: 'geo', label: '地政学・原油', score: geo.score },
      { key: 'earnings', label: '主要決算・株主還元', score: earnings.score },
      { key: 'fx', label: '為替・輸出', score: fxExport.score },
      { key: 'domestic', label: '内需・消費', score: domestic.score },
    ].sort((a, b) => b.score - a.score);

    const activeThemes = themeScores.filter((t) => t.score > 0).map((t) => t.label);

    // 3. サプライズ度判定
    let surpriseLevel = '中';
    if (highSurpriseWords.score >= 2 || geo.score >= 2 || (earnings.score >= 2 && positive.score + negative.score >= 2)) {
      surpriseLevel = '高';
    } else if (highSurpriseWords.score === 0 && positive.score + negative.score <= 1) {
      surpriseLevel = '低';
    }

    // 4. 金融政策スタンス判定
    let monetaryStance = '該当なし';
    if (boj.score > 0 || fomcUs.score > 0) {
      if (hawkish.score > dovish.score) {
        monetaryStance = 'タカ派寄り';
      } else if (dovish.score > hawkish.score) {
        monetaryStance = 'ハト派寄り';
      } else {
        monetaryStance = '中立';
      }
    }

    // 5. セクター別温度感・理由の因果推論
    const sectors = {
      semiconductor: { stance: '様子見', reason: '直接材料は限定的。SOX指数と米10年債利回りの反応待ち' },
      bank: { stance: '様子見', reason: '日米長期金利の方向感が定まるまで中立スタンス' },
      export: { stance: '様子見', reason: 'USD/JPYの水準維持と外需モメンタムを確認' },
      domestic: { stance: '様子見', reason: '金利・為替の二次波及と内需資金フローを見極め' },
    };

    const routes = [];
    const checkpoints = [];
    const tags = new Set();
    activeThemes.slice(0, 3).forEach((t) => tags.add(t));
    tags.add(`サプライズ${surpriseLevel}`);

    // ケース別ロジックの重ね合わせ（優先度順に精密反映）
    // A. 地政学リスク・ホルムズ海峡
    if (geo.score >= 2) {
      tags.add('リスクオフ');
      sectors.semiconductor = {
        stance: '－',
        reason: 'リスクオフの指数先物売りに伴い高ベータの主力半導体が換金売り対象になりやすい',
      };
      sectors.bank = {
        stance: '－',
        reason: '安全資産買いによる長期金利低下・景気減速懸念が短期的な重荷',
      };
      sectors.export = {
        stance: '－',
        reason: '有事の円買い（円高）と物流・サプライチェーン混乱懸念が逆風',
      };
      sectors.domestic = {
        stance: '－',
        reason: '原油高によるエネルギーコスト増と消費者マインド悪化を警戒（ディフェンシブ一部のみ選別）',
      };
      routes.push('原油急騰・リスクオフ心理 → 安全資産の円買い＆米国債買い → 日経先物主導で全面安圧力（資源・海運のみ逆行高）');
      checkpoints.push('WTI原油先物の上げ幅拡大とUSD/JPYの下値ブレイクが同時進行するか（パニック売りの初動追随に注意）');
      checkpoints.push('日経先物のボラティリティ（日経VI）急騰下での安易な逆張り厳禁、ヘッドライン続報と前場安値の維持を確認');
    }

    // B. 日銀・国内金融政策
    if (boj.score >= 2) {
      tags.add(monetaryStance);
      if (monetaryStance === 'タカ派寄り') {
        sectors.bank = {
          stance: '＋',
          reason: '国内長期金利上昇と追加利上げ観測によりメガバンク・地銀の利ザヤ改善期待が直結',
        };
        sectors.export = {
          stance: '－',
          reason: '日米金利差縮小を意識した急激な円高進行が自動車など外需採算の逆風に',
        };
        sectors.domestic = {
          stance: '－',
          reason: '国内金利上昇は不動産・REITの調達コスト増要因（ただし円高メリット小売は一部底堅い）',
        };
        if (semi.score === 0) {
          sectors.semiconductor = {
            stance: '－',
            reason: '円高に伴う日経先物安と国内金利上昇がグロース系バリュエーションを圧迫',
          };
        }
        routes.push('日銀タカ派観測 → 日本国債利回り上昇＆急激な円高（USD/JPY下落） → 日経平均は先物・輸出主導で下押し、TOPIX銀行株は逆行高');
        checkpoints.push('USD/JPYの節目割れに伴う海外CTAの円買い・日経先物売り連動のスピードを警戒');
        checkpoints.push('銀行株のギャップアップ後の持続力と、不動産・自動車の下値サポート（前日安値/25日線）を確認');
      } else if (monetaryStance === 'ハト派寄り') {
        sectors.bank = {
          stance: '－',
          reason: '利上げ後ずれ観測により国内金利が低下し、銀行株は利益確定売りが優勢',
        };
        sectors.export = {
          stance: '＋',
          reason: '緩和継続姿勢を受けた円安進行が自動車・機械など輸出大手の業績追い風',
        };
        sectors.domestic = {
          stance: '＋',
          reason: '低金利環境の長期化観測が不動産・REIT中心に買い安心感を提供',
        };
        sectors.semiconductor = {
          stance: '＋',
          reason: '先物主導の株高と金利低下でハイテク・値がさ株へ買い戻しが波及',
        };
        routes.push('日銀ハト派維持 → 円安進行＆国内金利低下 → 日経平均先物にショートカバーが入り幅広く買い優勢');
        checkpoints.push('円安進行に対して財務省・政府からの為替口先介入ヘッドラインが出ないか警戒');
        checkpoints.push('日経平均が上値抵抗線を抜ける際の売買代金と、TOPIX対比（NT倍率）の拡大を確認');
      }
    }

    // C. 米指標・FOMC
    if (fomcUs.score >= 2 && geo.score < 2) {
      tags.add(monetaryStance);
      if (monetaryStance === 'タカ派寄り') {
        sectors.semiconductor = {
          stance: '－',
          reason: '米10年債利回り急騰がナスダック・SOXの高PER銘柄にバリュエーション調整圧力',
        };
        sectors.bank = {
          stance: '＋',
          reason: '米金利高止まりが国内金利にも波及し、金融セクターの相対優位を支える',
        };
        sectors.export = {
          stance: yenStrong.score > yenWeak.score ? '－' : '＋',
          reason:
            yenStrong.score > yenWeak.score
              ? '米景気減速懸念や円買いが重なり輸出株は上値が重い'
              : '日米金利差拡大によるドル高・円安が自動車など輸出株の下支え材料',
        };
        sectors.domestic = {
          stance: '－',
          reason: '金利上昇と円安由来の輸入インフレ懸念が不動産・内需小売の重荷になりやすい',
        };
        routes.push('米インフレ上振れ/タカ派化 → 米10年債利回り上昇＆ドル高円安 → SOX安が日経寄与度を圧迫する一方、円安で下値は限定的（NT倍率低下）');
        checkpoints.push('SOX安による半導体主力の寄り付き売りを、円安恩恵の自動車・銀行買いが吸収できるか（TOPIX優位か確認）');
        checkpoints.push('米10年債利回りが東京時間でも高止まりを続けるか、為替介入警戒ラインでのドル円挙動を監視');
      } else if (monetaryStance === 'ハト派寄り') {
        sectors.semiconductor = {
          stance: '＋',
          reason: '米金利低下がSOX指数・AIグロース株の強い追い風となり日経寄与度上位を牽引',
        };
        sectors.bank = {
          stance: '－',
          reason: '米金利低下の波及で利ザヤ拡大期待が一服し、銀行株は相対的に出遅れやすい',
        };
        sectors.export = {
          stance: yenStrong.score > 0 ? '－' : '様子見',
          reason: yenStrong.score > 0
            ? '米金利低下に伴う円高方向への振れが輸出株の上値を抑える'
            : '株高リスクオンは好感しつつも、為替の円高リスクを見極め',
        };
        sectors.domestic = {
          stance: '＋',
          reason: '金利低下と円高圧力緩和が不動産・円高メリット小売株の買い材料',
        };
        routes.push('米金利低下・利下げ期待前進 → ナスダック・SOX上昇 → 半導体値がさ株が日経平均を強力に牽引（円高の度合いが上値余地を左右）');
        checkpoints.push('USD/JPYの円高進行が急激すぎないか（円高加速なら指数全体の上値が重くなる）');
        checkpoints.push('半導体主力株への寄り付き資金集中後、後場にかけて内需グロースへ波及するか確認');
      }
    }

    // D. 半導体・AI固有材料（上書き優先）
    if (semi.score >= 2 && geo.score < 2) {
      const semiNeg = countMatches(text, ['規制', '下落', '急落', '下回る', '悪化', '下方修正', '関税', '懸念']);
      const semiPos = countMatches(text, ['好決算', '上回る', '急騰', '旺盛', '強い', '上昇', '上方修正', '最高']);
      if (semiPos.score > semiNeg.score) {
        sectors.semiconductor = {
          stance: '＋',
          reason: 'AI・データセンター需要の強さとSOX高から国内製造・検査装置へ直接的な連想買い',
        };
        if (fomcUs.score < 2 && boj.score < 2) {
          sectors.export = {
            stance: '＋',
            reason: 'リスクオン地合いの好転に伴い、輸出主力にも海外勢の指数買いが波及',
          };
          routes.push('SOX指数・米AI半導体急騰 → 値がさ半導体（東エレク・アドテスト等）の寄与度で日経平均が大幅高主導');
          checkpoints.push('半導体主力がギャップアップ後に寄り天（利食い売り）にならずVWAP上を維持できるか');
          checkpoints.push('日経平均の節目付近での先物アルゴ売りと、半導体以外のセクターへの広がり（騰落レシオ）を確認');
        }
      } else if (semiNeg.score > semiPos.score) {
        sectors.semiconductor = {
          stance: '－',
          reason: 'SOX軟調・規制懸念やガイダンス警戒から指数寄与度の大きい半導体株に売り圧力',
        };
        if (fomcUs.score < 2 && boj.score < 2) {
          routes.push('米半導体安・規制懸念 → 値がさ半導体株の急落が日経平均を直接押し下げ、先物売りを誘発');
          checkpoints.push('半導体主力の寄付き大幅安後、押し目買いが入るか二番底を探る展開か（最初の30分の出来高監視）');
          checkpoints.push('ハイテクから抜けた資金が銀行・内需バリュー株へローテーションしているか確認');
        }
      }
    }

    // E. 自動車・輸出・決算
    if ((fxExport.score >= 2 || earnings.score >= 2) && geo.score < 2 && boj.score < 2 && fomcUs.score < 2 && semi.score < 2) {
      if (positive.score >= negative.score) {
        if (fxExport.score > 0 || text.includes('自動車') || text.includes('トヨタ')) {
          sectors.export = {
            stance: '＋',
            reason: '上方修正・想定為替見直し・株主還元（自社株買い等）が外需バリュー再評価のトリガー',
          };
          routes.push('主力輸出株の好業績・株主還元＋円安追い風 → TOPIX・バリュー株中心に海外勢の買いが入り日経平均を下支え');
        } else {
          sectors.domestic = {
            stance: '＋',
            reason: '好決算・株主還元強化のモメンタムが同業・国内大型株へ波及',
          };
          routes.push('個別好決算・株主還元 → 関連セクターへ連想買いが波及し、指数全体の底堅さに寄与');
        }
        checkpoints.push('PTS高値付近での寄り付き後、材料出尽くし（セル・ザ・ファクト）の利食い売りをこなせるか');
        checkpoints.push('関連サプライヤー・同業他社への連想買いが前場中盤まで持続するか確認');
      } else {
        if (fxExport.score > 0) {
          sectors.export = {
            stance: '－',
            reason: '業績下方修正・関税懸念・円高逆風が輸出セクターの業績見通しを圧迫',
          };
        }
        routes.push('業績悪化・外部逆風材料 → 関連主力株への失望売りが指数センチメントを冷やす展開');
        checkpoints.push('寄り付き売り一巡後の下値模索リスクに警戒し、大陰線形成時は安易なナンピンを回避');
        checkpoints.push('同業他社への連想安が広がるか、個別悪材料として消化されるか出来高で判別');
      }
    }

    // フォールバック（上記に明確に当てはまらなかった一般メモ・ニュース）
    if (routes.length === 0) {
      if (yenWeak.score > yenStrong.score) {
        sectors.export = { stance: '＋', reason: '円安基調が輸出企業の採算改善思惑をサポート' };
        sectors.domestic = { stance: '－', reason: '輸入コスト増の懸念から一部内需小売には上値抑制' };
        routes.push('ドル高・円安方向への動き → 輸出主力中心に日経平均の下値を支える構図');
      } else if (yenStrong.score > yenWeak.score) {
        sectors.export = { stance: '－', reason: '円高進行が輸出株の業績下振れ警戒を招く' };
        sectors.domestic = { stance: '＋', reason: '円高メリット（輸入コスト低下）が内需小売に相対追い風' };
        routes.push('円高進行 → 輸出主力に売り圧力がかかり日経先物の上値を抑制');
      } else if (positive.score > negative.score) {
        sectors.semiconductor = { stance: '＋', reason: 'リスクオン地合いの改善により主力グロースへ資金流入' };
        sectors.export = { stance: '＋', reason: '全体相場の堅調さを受け主力大型株に買い安心感' };
        routes.push('ポジティブ材料を好感 → 日経平均先物に買いが先行し、主力株中心に底堅い推移');
      } else if (negative.score > positive.score) {
        sectors.semiconductor = { stance: '－', reason: 'リスク回避姿勢の強まりから値がさ株中心に売り優勢' };
        sectors.export = { stance: '－', reason: '景気・外部環境懸念が外需セクターの重荷' };
        routes.push('警戒材料の浮上 → 日経先物主導でリスクオフの調整売りが出やすい地合い');
      } else {
        routes.push('現時点では日経平均・USD/JPYともに方向感を見極める材料。先物と米金利の初動反応待ち');
      }
    }

    if (checkpoints.length === 0) {
      if (session === 'pre_market' || session === 'night_futures') {
        checkpoints.push('寄り付き9:00〜9:15の成行注文消化後、日経先物と主力株がVWAP上を維持できるか確認');
        checkpoints.push('USD/JPYと米10年債利回りの東京時間フロー（仲値9:55前後）での急変に警戒');
      } else if (session === 'post_market') {
        checkpoints.push('PTS夜間取引の反応と、欧州・米国時間（SOX先物・米10年債）への波及度合いをチェック');
        checkpoints.push('翌営業日の寄り付きギャップ幅と、海外勢の先物手口（夜間先物の高値・安値）を確認');
      } else {
        checkpoints.push('前場・後場の節目価格と出来高急増ポイントでのアルゴ反応（ブレイクかダマシか）を確認');
        checkpoints.push('日経平均とTOPIXの相対強度（NT倍率）から資金が半導体かバリューかを判別');
      }
    }

    // コンセンサスとのギャップ文言
    let consensusGap = '';
    if (surpriseLevel === '高') {
      consensusGap = `市場コンセンサスから明確に乖離する重要カタリスト（サプライズ度：高）。初動のボラティリティ拡大を前提に対応。`;
    } else if (surpriseLevel === '中') {
      consensusGap = `一定の織り込みはあるものの方向感を強める材料（サプライズ度：中）。価格の織り込み度合いを板・先物で確認。`;
    } else {
      consensusGap = `おおむね市場予想の範囲内（サプライズ度：低）。単体でのトレンド転換よりも既存トレンドの継続確認材料。`;
    }

    const sessionLabelMap = {
      pre_market: '寄り付き前',
      intraday: 'ザラ場',
      post_market: '引け後',
      night_futures: '夜間先物',
    };
    tags.add(sessionLabelMap[session] || '寄り付き前');

    // デフォルト仮説ドラフト
    const bullishSectors = Object.keys(sectors)
      .filter((k) => sectors[k].stance === '＋')
      .map((k) => window.NikkeiApp.Data.SECTORS.find((s) => s.id === k).shortLabel);
    const bearishSectors = Object.keys(sectors)
      .filter((k) => sectors[k].stance === '－')
      .map((k) => window.NikkeiApp.Data.SECTORS.find((s) => s.id === k).shortLabel);

    let scenario = '';
    if (bullishSectors.length > 0 && bearishSectors.length > 0) {
      scenario = `${bullishSectors.join('・')}の強さと${bearishSectors.join('・')}の弱さのコントラストを利用。強いセクターの押し目（VWAP反発）に順張り、弱いセクターの戻りは見送り/ショート検討。`;
    } else if (bullishSectors.length > 0) {
      scenario = `${bullishSectors.join('・')}主導の上昇シナリオ。寄り付き初動の押し目確認後に順張りエントリー。`;
    } else if (bearishSectors.length > 0) {
      scenario = `${bearishSectors.join('・')}中心の下押し警戒。安易な逆張りを避け、先物の下落一服・下ヒゲ確認までキャッシュ温存または戻り売り。`;
    } else {
      scenario = '方向感が出るまで様子見。先物・USD/JPYのレンジブレイク確認後に追随。';
    }

    const invalidation =
      '想定した波及ルートと逆行（例：強気想定なのにVWAP明確割れ＋USD/JPY・SOX先物が逆転）した場合は即座に仮説を棄却し撤退。';

    const nowIso = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 19) + '+09:00';

    return {
      id: 'log_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      createdAt: nowIso,
      session,
      sourceType,
      engine: 'local',
      title: generateTitle(text, activeThemes),
      rawInput: text,
      marketSnapshot: buildMarketSnapshotObj(indicators),
      summary: {
        whatHappened: extractFirstSentence(text),
        consensusGap,
        surpriseLevel,
        transmissionRoute: routes[0],
      },
      monetaryStance,
      sectors,
      checkpoints: checkpoints.slice(0, 2),
      hypothesis: {
        scenario,
        invalidation,
        tags: Array.from(tags),
      },
      verification: {
        status: 'pending',
        actualMove: '',
        lesson: '',
        updatedAt: null,
      },
      firestoreSynced: false,
    };
  }

  /**
   * Gemini API 連携分析（設定でAPIキーが登録されている場合）
   */
  async function analyzeWithGemini(rawText, options, settings) {
    const apiKey = (settings.geminiApiKey || '').trim();
    const model = (settings.geminiModel || 'gemini-2.5-flash').trim();
    if (!apiKey) {
      throw new Error('Gemini APIキーが未設定です。設定画面から入力するか「高速ローカル解析」をご利用ください。');
    }

    const snap = buildMarketSnapshotObj(options.indicators);
    const systemInstruction = `あなたは日本株（特に日経平均株価）のトレーダー専属のアナリスト兼ログ管理アシスタントです。
入力テキストと現在の主要指標スナップショットをもとに、売買判断のスピードを上げるための構造化JSONを厳密に返してください。

【前提・監視対象】
- 主要指標：日経平均・先物、USD/JPY、米10年債利回り、SOX指数（半導体）
- 注目イベント：日銀金融政策決定会合、FOMC、CPI、雇用統計、主要決算、地政学リスク（中東・ホルムズ海峡など）
- 注目セクター：半導体・AI、銀行・金融、輸出（自動車など）、内需・不動産・小売

必ず以下のJSONスキーマのみを返してください（Markdownコードブロック不要）：
{
  "title": "25文字以内の簡潔な見出し",
  "summary": {
    "whatHappened": "何が起きたか（1文・簡潔に）",
    "consensusGap": "コンセンサスとのギャップ説明（1文）",
    "surpriseLevel": "高" | "中" | "低",
    "transmissionRoute": "日経平均・為替への波及ルート（矢印→で具体的に）"
  },
  "monetaryStance": "タカ派寄り" | "ハト派寄り" | "中立" | "該当なし",
  "sectors": {
    "semiconductor": { "stance": "＋" | "－" | "様子見", "reason": "一言理由（35文字以内）" },
    "bank": { "stance": "＋" | "－" | "様子見", "reason": "一言理由（35文字以内）" },
    "export": { "stance": "＋" | "－" | "様子見", "reason": "一言理由（35文字以内）" },
    "domestic": { "stance": "＋" | "－" | "様子見", "reason": "一言理由（35文字以内）" }
  },
  "checkpoints": ["寄り付き前/引け後に警戒すべき値動き・材料1", "チェックポイント2"],
  "hypothesis": {
    "scenario": "この材料に基づく具体的トレード仮説・エントリー条件",
    "invalidation": "仮説が崩れる撤退条件",
    "tags": ["タグ1", "タグ2", "タグ3"]
  }
}`;

    const userPrompt = `【セッション】${options.session}
【入力ソース】${options.sourceType}
【現在の主要指標】${JSON.stringify(snap)}
【入力テキスト】
${rawText}`;

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.25,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Gemini API エラー (${res.status}): ${errBody.slice(0, 180)}`);
    }

    const data = await res.json();
    const rawJsonText =
      data &&
      data.candidates &&
      data.candidates[0] &&
      data.candidates[0].content &&
      data.candidates[0].content.parts &&
      data.candidates[0].content.parts[0] &&
      data.candidates[0].content.parts[0].text;

    if (!rawJsonText) {
      throw new Error('Gemini APIから有効な応答が得られませんでした。');
    }

    const cleanedJson = rawJsonText.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
    const parsed = JSON.parse(cleanedJson);

    const nowIso = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 19) + '+09:00';

    const normStance = (s) => (['＋', '－', '様子見'].includes(s) ? s : '様子見');

    return {
      id: 'log_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      createdAt: nowIso,
      session: options.session || 'pre_market',
      sourceType: options.sourceType || 'news',
      engine: 'gemini',
      title: parsed.title || 'AI分析レポート',
      rawInput: rawText.trim(),
      marketSnapshot: snap,
      summary: {
        whatHappened: (parsed.summary && parsed.summary.whatHappened) || '',
        consensusGap: (parsed.summary && parsed.summary.consensusGap) || '',
        surpriseLevel:
          parsed.summary && ['高', '中', '低'].includes(parsed.summary.surpriseLevel)
            ? parsed.summary.surpriseLevel
            : '中',
        transmissionRoute: (parsed.summary && parsed.summary.transmissionRoute) || '',
      },
      monetaryStance: ['タカ派寄り', 'ハト派寄り', '中立', '該当なし'].includes(parsed.monetaryStance)
        ? parsed.monetaryStance
        : '該当なし',
      sectors: {
        semiconductor: {
          stance: normStance(parsed.sectors && parsed.sectors.semiconductor && parsed.sectors.semiconductor.stance),
          reason: (parsed.sectors && parsed.sectors.semiconductor && parsed.sectors.semiconductor.reason) || '',
        },
        bank: {
          stance: normStance(parsed.sectors && parsed.sectors.bank && parsed.sectors.bank.stance),
          reason: (parsed.sectors && parsed.sectors.bank && parsed.sectors.bank.reason) || '',
        },
        export: {
          stance: normStance(parsed.sectors && parsed.sectors.export && parsed.sectors.export.stance),
          reason: (parsed.sectors && parsed.sectors.export && parsed.sectors.export.reason) || '',
        },
        domestic: {
          stance: normStance(parsed.sectors && parsed.sectors.domestic && parsed.sectors.domestic.stance),
          reason: (parsed.sectors && parsed.sectors.domestic && parsed.sectors.domestic.reason) || '',
        },
      },
      checkpoints:
        Array.isArray(parsed.checkpoints) && parsed.checkpoints.length > 0
          ? parsed.checkpoints.slice(0, 3)
          : ['寄り付き初動の板・先物フローとVWAP位置を確認'],
      hypothesis: {
        scenario: (parsed.hypothesis && parsed.hypothesis.scenario) || '',
        invalidation: (parsed.hypothesis && parsed.hypothesis.invalidation) || '',
        tags: (parsed.hypothesis && Array.isArray(parsed.hypothesis.tags) && parsed.hypothesis.tags) || [],
      },
      verification: {
        status: 'pending',
        actualMove: '',
        lesson: '',
        updatedAt: null,
      },
      firestoreSynced: false,
    };
  }

  return {
    analyzeLocal,
    analyzeWithGemini,
  };
})();
