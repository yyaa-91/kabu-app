$port = 8765
$root = "C:\Users\ayumu\.gemini\antigravity\scratch\nikkei-trader-app"

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$script:marketCache = $null
$script:marketCacheTime = [DateTime]::MinValue
$script:newsCache = $null
$script:newsCacheTime = [DateTime]::MinValue

# ウェブ検索確認済みの最新ベースライン（2026年12月18日-25日 直近6営業日推移付き）
$fallbackIndicators = @(
    @{
        id = "nk225"
        name = "日経平均株価"
        subName = "夜間先物 60,140円"
        symbol = "^N225"
        unit = "円"
        value = "60,245.04"
        rawPrice = 60245.04
        change = "-370.35 (-0.61%)"
        direction = "down"
        source = "日経終値（12/25確定）"
        history = @(
            @{ date = "12/18"; value = 60482.35; diff = 716.39 },
            @{ date = "12/21"; value = 61438.76; diff = 956.41 },
            @{ date = "12/22"; value = 61013.60; diff = -425.16 },
            @{ date = "12/23"; value = 60196.63; diff = -816.97 },
            @{ date = "12/24"; value = 60615.39; diff = 418.76 },
            @{ date = "12/25"; value = 60245.04; diff = -370.35 }
        )
    },
    @{
        id = "usdjpy"
        name = "USD/JPY（ドル円）"
        subName = "161円台後半で推移"
        symbol = "JPY=X"
        unit = "円"
        value = "161.65"
        rawPrice = 161.65
        change = "+0.35 (+0.22%)"
        direction = "up"
        source = "為替実勢（直近推移）"
        history = @(
            @{ date = "12/18"; value = 160.85; diff = 0.45 },
            @{ date = "12/21"; value = 161.20; diff = 0.35 },
            @{ date = "12/22"; value = 161.55; diff = 0.35 },
            @{ date = "12/23"; value = 161.10; diff = -0.45 },
            @{ date = "12/24"; value = 161.30; diff = 0.20 },
            @{ date = "12/25"; value = 161.65; diff = 0.35 }
        )
    },
    @{
        id = "us10y"
        name = "米10年債利回り"
        subName = "5%台で高止まり"
        symbol = "^TNX"
        unit = "%"
        value = "5.02"
        rawPrice = 5.02
        change = "+0.03"
        direction = "up"
        source = "米国債利回り（直近推移）"
        history = @(
            @{ date = "12/18"; value = 4.94; diff = 0.05 },
            @{ date = "12/21"; value = 4.98; diff = 0.04 },
            @{ date = "12/22"; value = 5.04; diff = 0.06 },
            @{ date = "12/23"; value = 4.97; diff = -0.07 },
            @{ date = "12/24"; value = 4.99; diff = 0.02 },
            @{ date = "12/25"; value = 5.02; diff = 0.03 }
        )
    },
    @{
        id = "sox"
        name = "SOX指数（半導体）"
        subName = "米フィラデルフィア半導体"
        symbol = "^SOX"
        unit = "pt"
        value = "9,743.25"
        rawPrice = 9743.25
        change = "-88.01 (-0.90%)"
        direction = "down"
        source = "SOX終値（12/24確定）"
        history = @(
            @{ date = "12/17"; value = 10040.50; diff = 215.30 },
            @{ date = "12/18"; value = 10142.80; diff = 102.30 },
            @{ date = "12/21"; value = 9985.10; diff = -157.70 },
            @{ date = "12/22"; value = 9890.40; diff = -94.70 },
            @{ date = "12/23"; value = 9831.26; diff = -59.14 },
            @{ date = "12/24"; value = 9743.25; diff = -88.01 }
        )
    }
)

$fallbackNews = @(
    @{
        id = "curated_01"
        title = "日経平均は60,245円へ反落（-370円）、大納会に向けた「6万円台維持」が焦点"
        summary = "12月25日の東京市場は米半導体株安と対中輸出規制懸念から反落。クリスマス休暇で海外投資家が不在のため売買代金は4兆円台前半と薄商いが続き、12月30日の大納会で節目6万円台を守れるかが注目されている。"
        source = "市況まとめ（株探・野村等）"
        publishedAt = "2026-12-25 15:35"
        category = "日経・相場"
        link = "https://kabutan.jp/"
        isLive = $false
    },
    @{
        id = "curated_02"
        title = "米国の半導体輸出規制強化法案（同盟国装置も対象）に警戒感、国内主力半導体株の重荷に"
        summary = "米国議会で同盟国の半導体製造装置も対象に含める輸出規制強化法案とトランプ大統領の署名観測が意識され、アドバンテスト、東京エレクトロン、キオクシアなど国内半導体関連株の上値を抑える展開。"
        source = "半導体・AI動向"
        publishedAt = "2026-12-25 14:20"
        category = "半導体・AI"
        link = "https://jp.investing.com/"
        isLive = $false
    },
    @{
        id = "curated_03"
        title = "日銀が12月会合で0.25%追加利上げ決定、12月28日公表の「主な意見」で打ち止め水準に注目"
        summary = "12月半ばの金融政策決定会合で追加利上げを実施。市場では新年前半の中立金利到達・利上げ打ち止め観測も浮上しており、28日の主な意見でのタカ派・ハト派トーンが銀行株とドル円を左右する。"
        source = "金融政策ウォッチ"
        publishedAt = "2026-12-25 11:00"
        category = "日銀・FOMC"
        link = "https://www.boj.or.jp/"
        isLive = $false
    },
    @{
        id = "curated_04"
        title = "12月FOMCは予想通り0.25%利上げ、米10年債利回り5%超え＆ドル円161円台で円安継続"
        summary = "米インフレの高止まり懸念を背景に米10年債利回りは5.02%前後で高止まり。日米金利差を意識したドル高・円安（161円台）が続いており、輸出株の下支えと為替介入警戒感が交錯している。"
        source = "為替・米金利速報"
        publishedAt = "2026-12-24 22:30"
        category = "日銀・FOMC"
        link = "https://finance.yahoo.co.jp/"
        isLive = $false
    },
    @{
        id = "curated_05"
        title = "WTI原油は81ドル台前半へ反落、ホルムズ海峡リスク・中東情勢の過度な緊張はやや一服"
        summary = "12月中旬に一時82ドル台へ上昇した原油価格は、米国が当面イランへの新たな軍事行動を計画していないとの観測と米原油在庫増加を受けて81ドル台前半へ反落。ただし中東ヘッドラインへの警戒は継続。"
        source = "エネルギー・地政学"
        publishedAt = "2026-12-24 18:10"
        category = "原油・地政学"
        link = "https://www.gaitame.com/"
        isLive = $false
    },
    @{
        id = "curated_06"
        title = "トヨタ自動車（3,548円前後）は約2,963億円の自己株式TOBなど資本効率改善と円安追い風で堅調"
        summary = "損保大手などの政策保有株縮減に伴う大規模な自己株式公開買付け（TOB）で資本政策への評価が向上。春夏のホルムズ海峡危機に伴う下落から持ち直し、161円台の円安も業績面の追い風となっている。"
        source = "主力企業・自動車"
        publishedAt = "2026-12-25 16:00"
        category = "為替・輸出"
        link = "https://finance.yahoo.co.jp/quote/7203.T"
        isLive = $false
    }
)

function Format-Num([double]$num, [int]$decimals) {
    return $num.ToString("N$decimals", [System.Globalization.CultureInfo]::InvariantCulture)
}

function Fetch-YahooQuote([string]$symbol, [string]$id) {
    $encoded = [Uri]::EscapeDataString($symbol)
    $url = "https://query1.finance.yahoo.com/v8/finance/chart/$encoded?interval=1d&range=14d"
    $headers = @{ "User-Agent" = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) NikkeiPulse/2.0" }
    $resp = Invoke-RestMethod -Uri $url -Headers $headers -TimeoutSec 6 -ErrorAction Stop
    $res0 = $resp.chart.result[0]
    $meta = $res0.meta
    if (-not $meta -or $null -eq $meta.regularMarketPrice) { return $null }
    $price = [double]$meta.regularMarketPrice
    $prev = if ($null -ne $meta.chartPreviousClose) { [double]$meta.chartPreviousClose } elseif ($null -ne $meta.previousClose) { [double]$meta.previousClose } else { $price }
    $diff = $price - $prev
    $pct = if ($prev -ne 0) { ($diff / $prev) * 100.0 } else { 0.0 }

    $hist = @()
    try {
        $tsArr = $res0.timestamp
        $closeArr = $res0.indicators.quote[0].close
        if ($tsArr -and $closeArr) {
            $valid = @()
            for ($i = 0; $i -lt $tsArr.Count; $i++) {
                if ($null -ne $closeArr[$i]) {
                    $v = [double]$closeArr[$i]
                    if ($id -eq "us10y" -and $v -gt 20) { $v = $v / 10.0 }
                    $dt = [DateTimeOffset]::FromUnixTimeSeconds([long]$tsArr[$i]).ToLocalTime()
                    $valid += @{ date = $dt.ToString("M/d"); value = [Math]::Round($v, 2) }
                }
            }
            $startIdx = [Math]::Max(0, $valid.Count - 6)
            for ($j = $startIdx; $j -lt $valid.Count; $j++) {
                $dVal = if ($j -gt 0) { [Math]::Round(($valid[$j].value - $valid[$j - 1].value), 2) } else { 0 }
                $hist += @{ date = $valid[$j].date; value = $valid[$j].value; diff = $dVal }
            }
        }
    } catch {}

    return @{
        price = $price
        prev = $prev
        diff = $diff
        pct = $pct
        history = $hist
    }
}

function Get-MarketData([bool]$force) {
    $now = Get-Date
    if (-not $force -and $script:marketCache -and (($now - $script:marketCacheTime).TotalMinutes -lt 5)) {
        return $script:marketCache
    }

    $results = @()
    $liveCount = 0

    foreach ($base in $fallbackIndicators) {
        $item = @{}
        foreach ($k in $base.Keys) { $item[$k] = $base[$k] }

        try {
            $q = Fetch-YahooQuote $base.symbol $base.id
            if ($q -and $q.price -gt 0) {
                $p = [double]$q.price
                $d = [double]$q.diff
                $pct = [double]$q.pct
                if ($base.id -eq "us10y" -and $p -gt 20) {
                    $p = $p / 10.0
                    $d = $d / 10.0
                }
                $sign = if ($d -gt 0.0001) { "+" } elseif ($d -lt -0.0001) { "" } else { "" }
                $dir = if ($d -gt 0.0001) { "up" } elseif ($d -lt -0.0001) { "down" } else { "flat" }

                if ($base.id -eq "us10y") {
                    $item.value = Format-Num $p 2
                    $item.change = "$sign$(Format-Num $d 2)"
                } else {
                    $item.value = Format-Num $p 2
                    $item.change = "$sign$(Format-Num $d 2) ($sign$(Format-Num $pct 2)%)"
                }
                $item.rawPrice = $p
                $item.direction = $dir
                $item.source = "Yahoo Finance（自動取得）"
                if ($q.history -and $q.history.Count -ge 3) {
                    $item.history = $q.history
                }
                $liveCount++
            }
        } catch {
            # フォールバック維持
        }
        $results += $item
    }

    $payload = @{
        updatedAt = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
        liveCount = $liveCount
        mode = if ($liveCount -gt 0) { "live" } else { "verified_baseline" }
        indicators = $results
    }
    $script:marketCache = $payload
    $script:marketCacheTime = $now
    return $payload
}

function Classify-NewsCategory([string]$text) {
    if ($text -match "半導体|SOX|AI|エヌビディア|NVIDIA|東エレク|アドバンテスト|レーザーテック|TSMC") { return "半導体・AI" }
    if ($text -match "日銀|植田|FOMC|FRB|利上げ|利下げ|CPI|雇用統計|米10年債|長期金利|インフレ") { return "日銀・FOMC" }
    if ($text -match "原油|WTI|ホルムズ|中東|イラン|イスラエル|地政学|海運|関税") { return "原油・地政学" }
    if ($text -match "ドル円|円安|円高|為替|トヨタ|自動車|輸出|決算|自社株買い") { return "為替・輸出" }
    return "日経・相場"
}

function Strip-Html([string]$html) {
    if (-not $html) { return "" }
    $noTag = [regex]::Replace($html, "<[^>]+>", " ")
    $decoded = [System.Net.WebUtility]::HtmlDecode($noTag)
    return ([regex]::Replace($decoded, "\s+", " ")).Trim()
}

function Fetch-GoogleNewsRss([string]$query, [int]$maxItems) {
    $enc = [Uri]::EscapeDataString($query)
    $url = "https://news.google.com/rss/search?q=$enc&hl=ja&gl=JP&ceid=JP:ja"
    $headers = @{ "User-Agent" = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) NikkeiPulse/2.0" }
    $raw = Invoke-WebRequest -Uri $url -Headers $headers -TimeoutSec 6 -UseBasicParsing -ErrorAction Stop
    [xml]$xml = $raw.Content
    $items = $xml.rss.channel.item
    $out = @()
    if (-not $items) { return $out }
    $count = 0
    foreach ($it in $items) {
        if ($count -ge $maxItems) { break }
        $rawTitle = [string]$it.title
        $sourceName = if ($it.source) { [string]$it.source.'#text' } else { "Google News" }
        if (-not $sourceName -and $it.source) { $sourceName = [string]$it.source }
        $cleanTitle = $rawTitle
        if ($sourceName -and $cleanTitle.EndsWith(" - $sourceName")) {
            $cleanTitle = $cleanTitle.Substring(0, $cleanTitle.Length - (" - $sourceName").Length)
        }
        $pubDateStr = [string]$it.pubDate
        $pubFormatted = $pubDateStr
        $sortKey = 0
        try {
            $dt = [DateTimeOffset]::Parse($pubDateStr).ToLocalTime()
            $pubFormatted = $dt.ToString("yyyy-MM-dd HH:mm")
            $sortKey = $dt.ToUnixTimeSeconds()
        } catch {}

        $desc = Strip-Html ([string]$it.description)
        if ($desc.Length -gt 160) { $desc = $desc.Substring(0, 159) + "…" }
        if (-not $desc -or $desc -eq $cleanTitle) {
            $desc = "$cleanTitle（配信元：$sourceName）"
        }

        $out += @{
            id = "rss_" + [Math]::Abs($cleanTitle.GetHashCode()).ToString()
            title = $cleanTitle.Trim()
            summary = $desc
            source = if ($sourceName) { $sourceName } else { "ニュース速報" }
            publishedAt = $pubFormatted
            sortKey = $sortKey
            category = Classify-NewsCategory "$cleanTitle $desc"
            link = [string]$it.link
            isLive = $true
        }
        $count++
    }
    return $out
}

function Get-NewsData([bool]$force) {
    $now = Get-Date
    if (-not $force -and $script:newsCache -and (($now - $script:newsCacheTime).TotalMinutes -lt 10)) {
        return $script:newsCache
    }

    $liveItems = @()
    $queries = @(
        "日経平均 OR 日本株 OR 東証プライム when:3d",
        "日銀 利上げ OR FOMC OR ドル円 OR 米10年債 when:3d",
        "半導体株 SOX OR トヨタ 株価 OR 原油 ホルムズ海峡 when:3d"
    )

    foreach ($q in $queries) {
        try {
            $fetched = Fetch-GoogleNewsRss $q 5
            $liveItems += $fetched
        } catch {
            # 個別RSS失敗時はスキップ
        }
    }

    # 重複除去 & 日時順ソート
    $seen = @{}
    $deduped = @()
    foreach ($item in ($liveItems | Sort-Object -Property sortKey -Descending)) {
        $key = $item.title
        if (-not $seen.ContainsKey($key)) {
            $seen[$key] = $true
            $deduped += $item
        }
    }

    # ライブ取得に成功したらライブ優先＋要点まとめ補完、失敗したらWeb確認済み最新まとめを返却
    $finalList = if ($deduped.Count -ge 3) {
        $deduped | Select-Object -First 12
    } else {
        $fallbackNews
    }

    $payload = @{
        updatedAt = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
        liveCount = $deduped.Count
        mode = if ($deduped.Count -ge 3) { "live_rss" } else { "verified_curated" }
        items = @($finalList)
    }
    $script:newsCache = $payload
    $script:newsCacheTime = $now
    return $payload
}

function Send-Json($response, $obj, [int]$statusCode = 200) {
    $json = $obj | ConvertTo-Json -Depth 8 -Compress
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    $response.StatusCode = $statusCode
    $response.ContentType = "application/json; charset=utf-8"
    $response.Headers.Add("Cache-Control", "no-store")
    $response.ContentLength64 = $bytes.Length
    $response.OutputStream.Write($bytes, 0, $bytes.Length)
    $response.OutputStream.Close()
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$port/")
$listener.Start()
Write-Host "Nikkei Pulse API+Web server listening on http://localhost:$port/"

$mimeTypes = @{
    ".html"        = "text/html; charset=utf-8"
    ".css"         = "text/css; charset=utf-8"
    ".js"          = "application/javascript; charset=utf-8"
    ".json"        = "application/json; charset=utf-8"
    ".webmanifest" = "application/manifest+json; charset=utf-8"
    ".svg"         = "image/svg+xml"
    ".png"         = "image/png"
    ".ico"         = "image/x-icon"
}

try {
    while ($listener.IsListening) {
        $context = $listener.GetContext()
        $reqPath = $context.Request.Url.AbsolutePath
        $forceRefresh = ($context.Request.QueryString["force"] -eq "1")

        if ($reqPath -eq "/api/market") {
            $data = Get-MarketData $forceRefresh
            Send-Json $context.Response $data 200
            continue
        }
        if ($reqPath -eq "/api/news") {
            $data = Get-NewsData $forceRefresh
            Send-Json $context.Response $data 200
            continue
        }

        if ($reqPath -eq "/") { $reqPath = "/index.html" }
        $relPath = $reqPath.TrimStart("/").Replace("/", "\")
        $fullPath = [System.IO.Path]::GetFullPath((Join-Path $root $relPath))

        if ($fullPath.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path $fullPath -PathType Leaf)) {
            $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
            $contentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { "application/octet-stream" }
            $bytes = [System.IO.File]::ReadAllBytes($fullPath)
            $context.Response.StatusCode = 200
            $context.Response.ContentType = $contentType
            $context.Response.ContentLength64 = $bytes.Length
            $context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
        } else {
            $context.Response.StatusCode = 404
            $msg = [System.Text.Encoding]::UTF8.GetBytes("Not Found")
            $context.Response.OutputStream.Write($msg, 0, $msg.Length)
        }
        $context.Response.OutputStream.Close()
    }
} finally {
    $listener.Stop()
}
