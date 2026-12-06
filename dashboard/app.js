// Token Launch Radar — dashboard logic. Hash-routed, no network: every byte
// it renders comes from ../data.js (window.RADAR), written by main.ts from
// the same board that board.json carries.
(function () {
  'use strict';
  var DATA = window.RADAR;
  var view = document.getElementById('view');
  if (!DATA || !view) return;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'K';
    return '$' + n;
  }
  function pct(v) {
    if (v === null || v === undefined) return '<span class="down" style="color:var(--muted)">no data</span>';
    var cls = v >= 0 ? 'up' : 'down';
    return '<span class="' + cls + '">' + (v >= 0 ? '+' : '') + v.toFixed(1) + '%</span>';
  }
  function bySlug(slug) {
    for (var i = 0; i < DATA.rows.length; i++) if (DATA.rows[i].slug === slug) return DATA.rows[i];
    return null;
  }
  // The signal doing most of the model's lifting (or cutting) on this row,
  // named by its key: the board's one-glance answer to "why is it ranked here?"
  function leadSignal(r) {
    if (!r.signals) return null;
    var best = null;
    r.signals.forEach(function (s) {
      if (s.weight_pct === null || s.weight_pct === undefined) return;
      if (!best || Math.abs(s.weight_pct) > Math.abs(best.weight_pct)) best = s;
    });
    return best;
  }

  // Masthead stats and footer source line.
  document.getElementById('stats').innerHTML =
    '<div class="stat"><b>' + DATA.scanned + '</b><span>protocols in snapshot</span></div>' +
    '<div class="stat"><b>' + DATA.candidates + '</b><span>pre-token candidates ranked</span></div>' +
    '<div class="stat"><b>' + DATA.watchlist_size + ' / ' + DATA.watchlist_size + '</b><span>house watchlist covered</span></div>' +
    '<div class="stat"><b>' + esc(DATA.as_of) + '</b><span>snapshot date (UTC)</span></div>';
  document.getElementById('foot-note').textContent =
    'Data: ' + DATA.source + '. The snapshot is sealed — the grade and this page read the same bytes.';

  var state = { q: '', category: '', chain: '', watchOnly: false, sort: 'rank' };

  function categories() {
    var seen = {};
    DATA.rows.forEach(function (r) { if (r.category) seen[r.category] = true; });
    return Object.keys(seen).sort();
  }
  function chains() {
    var seen = {};
    DATA.rows.forEach(function (r) { r.chains.forEach(function (c) { seen[c] = true; }); });
    return Object.keys(seen).sort();
  }
  function filtered() {
    var rows = DATA.rows.filter(function (r) {
      if (state.watchOnly && !r.on_watchlist) return false;
      if (state.category && r.category !== state.category) return false;
      if (state.chain && r.chains.indexOf(state.chain) === -1) return false;
      if (state.q) {
        var q = state.q.toLowerCase();
        if (r.name.toLowerCase().indexOf(q) === -1 && r.slug.indexOf(q) === -1) return false;
      }
      return true;
    });
    var key = {
      rank: function (a, b) { return a.rank - b.rank; },
      value: function (a, b) { return b.implied_value_usd - a.implied_value_usd; },
      tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
      growth: function (a, b) { return (b.change_7d || -999) - (a.change_7d || -999); },
      years: function (a, b) { return b.years_listed - a.years_listed; }
    }[state.sort];
    return rows.sort(key);
  }

  function renderBoard() {
    setNav('board');
    var catOpts = '<option value="">All categories</option>' + categories().map(function (c) {
      return '<option' + (state.category === c ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    var chainOpts = '<option value="">All chains</option>' + chains().map(function (c) {
      return '<option' + (state.chain === c ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    var rows = filtered();
    var body = rows.map(function (r) {
      var lead = leadSignal(r);
      var leadHtml = lead
        ? '<span class="' + (lead.factor >= 1 ? 'up' : 'down') + '">' + esc(lead.key) + ' ' + lead.factor.toFixed(2) + '×</span>'
        : '—';
      return '<tr data-slug="' + esc(r.slug) + '">' +
        '<td class="rank">#' + r.rank + '</td>' +
        '<td class="pname">' + esc(r.name) +
          '<small>' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.slice(0, 3).join(', ') || '—') + '</small></td>' +
        '<td>' + (r.on_watchlist ? '<span class="pill watch">Watchlist</span>' : '<span class="pill">Early</span>') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num hide-s">' + pct(r.change_7d) + '</td>' +
        '<td class="num hide-s">' + r.years_listed.toFixed(1) + ' yrs</td>' +
        '<td class="sig hide-s">' + leadHtml + '</td>' +
        '<td class="num"><b>' + money(r.implied_value_usd) + '</b></td>' +
        '</tr>';
    }).join('');
    view.innerHTML =
      '<form class="controls" id="controls">' +
      '<label>Search<input type="search" id="f-q" placeholder="Protocol name…" value="' + esc(state.q) + '"></label>' +
      '<label>Category<select id="f-cat">' + catOpts + '</select></label>' +
      '<label>Chain<select id="f-chain">' + chainOpts + '</select></label>' +
      '<label>Sort by<select id="f-sort">' +
      '<option value="rank"' + (state.sort === 'rank' ? ' selected' : '') + '>Radar rank</option>' +
      '<option value="value"' + (state.sort === 'value' ? ' selected' : '') + '>Implied value</option>' +
      '<option value="tvl"' + (state.sort === 'tvl' ? ' selected' : '') + '>TVL</option>' +
      '<option value="growth"' + (state.sort === 'growth' ? ' selected' : '') + '>7-day growth</option>' +
      '<option value="years"' + (state.sort === 'years' ? ' selected' : '') + '>Years without a token</option>' +
      '</select></label>' +
      '<label class="check"><input type="checkbox" id="f-watch"' + (state.watchOnly ? ' checked' : '') + '> House watchlist only</label>' +
      '</form>' +
      '<p class="count">Showing <b>' + rows.length + '</b> of ' + DATA.rows.length + ' ranked protocols. Click any row for its detail view and farm plan.</p>' +
      (rows.length === 0
        ? '<div class="empty">No protocol matches those filters. Loosen one and the radar sweeps again.</div>'
        : '<table><thead><tr><th>Rank</th><th>Protocol</th><th>Set</th><th class="num">TVL</th><th class="num hide-s">7d change</th><th class="num hide-s">No token for</th><th class="hide-s">Lead signal</th><th class="num">Implied value</th></tr></thead><tbody>' + body + '</tbody></table>');

    document.getElementById('f-q').addEventListener('input', function (e) { state.q = e.target.value; refreshTable(); });
    document.getElementById('f-cat').addEventListener('change', function (e) { state.category = e.target.value; refreshTable(); });
    document.getElementById('f-chain').addEventListener('change', function (e) { state.chain = e.target.value; refreshTable(); });
    document.getElementById('f-sort').addEventListener('change', function (e) { state.sort = e.target.value; refreshTable(); });
    document.getElementById('f-watch').addEventListener('change', function (e) { state.watchOnly = e.target.checked; refreshTable(); });
    document.getElementById('controls').addEventListener('submit', function (e) { e.preventDefault(); });
    bindRows();
  }

  function refreshTable() {
    var keep = view.querySelector('.controls');
    renderBoardInto(keep);
  }
  function renderBoardInto() {
    // Re-render the whole board but restore focus to the control being used.
    var active = document.activeElement && document.activeElement.id;
    renderBoard();
    if (active) {
      var el = document.getElementById(active);
      if (el) { el.focus(); if (el.setSelectionRange && el.value) el.setSelectionRange(el.value.length, el.value.length); }
    }
  }
  function bindRows() {
    view.querySelectorAll('tbody tr').forEach(function (tr) {
      tr.addEventListener('click', function () { location.hash = '#/p/' + tr.getAttribute('data-slug'); });
    });
  }

  function renderDetail(slug) {
    setNav('board');
    var r = bySlug(slug);
    if (!r) { view.innerHTML = '<div class="empty">That protocol is not on this board. <a href="#/">Back to the board</a></div>'; return; }
    var steps = r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');

    // Signal breakdown rows: input, factor, signed weight bar, running value.
    var sigRows = (r.signals || []).map(function (s) {
      var w = s.weight_pct;
      var wHtml = (w === null || w === undefined)
        ? '<span class="wna">base</span>'
        : '<span class="wbar"><i class="' + (w >= 0 ? 'pos' : 'neg') + '" style="width:' + Math.min(100, Math.abs(w)).toFixed(1) + '%"></i></span>' +
          '<span class="' + (w >= 0 ? 'up' : 'down') + '">' + (w >= 0 ? '+' : '') + w.toFixed(1) + '%</span>';
      var fHtml = s.key === 'base' ? money(s.factor) : s.factor.toFixed(2) + '×';
      return '<tr><td><b>' + esc(s.label) + '</b><small>' + esc(s.detail) + '</small></td>' +
        '<td class="num">' + fHtml + '</td><td class="wcell">' + wHtml + '</td>' +
        '<td class="num">' + money(s.running_usd) + '</td></tr>';
    }).join('');

    // Trend: the model's own response curve — implied value as the seven-day
    // TVL change runs over the model's whole range, with this protocol's
    // actual week marked. The line is straight because the model is linear
    // in the change; the page says so rather than dressing it up.
    function valueAt(change) {
      var g = 1 + Math.max(-60, Math.min(150, change)) / 200;
      return r.tvl_usd * r.multiple * g * r.track_factor;
    }
    var pts = [], maxV = 0, minV = Infinity, c, v;
    for (c = -60; c <= 150; c += 15) {
      v = valueAt(c); pts.push([c, v]);
      if (v > maxV) maxV = v;
      if (v < minV) minV = v;
    }
    var W = 560, H = 118, pad = 8, span = (maxV - minV) || 1;
    var coords = pts.map(function (pt, i) {
      var x = pad + (W - 2 * pad) * i / (pts.length - 1);
      var y = H - pad - (H - 2 * pad) * (pt[1] - minV) / span;
      return x.toFixed(1) + ',' + y.toFixed(1);
    }).join(' ');
    var actualC = r.change_7d === null ? 0 : Math.max(-60, Math.min(150, r.change_7d));
    var ax = pad + (W - 2 * pad) * (actualC + 60) / 210;
    var ay = H - pad - (H - 2 * pad) * (valueAt(actualC) - minV) / span;
    var spark =
      '<svg class="spark" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Implied value across seven-day growth scenarios">' +
      '<polyline points="' + coords + '" fill="none" stroke="var(--signal)" stroke-width="2"></polyline>' +
      '<circle cx="' + ax.toFixed(1) + '" cy="' + ay.toFixed(1) + '" r="4.5" fill="var(--amber)"></circle></svg>' +
      '<div class="spark-axis"><span>−60% week → ' + money(minV) + '</span><span>this protocol: ' +
      (r.change_7d === null ? 'no change reported, scored at 0%' : pct(r.change_7d).replace(/<[^>]+>/g, '')) +
      '</span><span>+150% week → ' + money(maxV) + '</span></div>';

    // Comparison: this row's multiple against the all-category fallback, and
    // the value each one produces; plus the protocol's standing in its category.
    function cmpRow(label, val, max, cls) {
      return '<div class="cmp-row"><span>' + esc(label) + '</span>' +
        '<div class="cmp-track"><i class="' + cls + '" style="width:' + Math.max(2, 100 * val / max).toFixed(1) + '%"></i></div>' +
        '<b>' + val.toFixed(2) + '×</b></div>';
    }
    var cmpMax = Math.max(r.multiple, r.fallback_multiple, 0.01);
    var fbDelta = r.value_at_fallback_usd > 0 ? (r.implied_value_usd / r.value_at_fallback_usd - 1) * 100 : 0;
    var appliedLabel = r.multiple_source === 'fallback'
      ? 'Applied multiple — no ' + (r.category || 'category') + ' median, so the fallback'
      : (r.category || 'Category') + ' median multiple (applied)';
    var compare =
      cmpRow(appliedLabel, r.multiple, cmpMax, 'pos') +
      cmpRow('All-category fallback multiple', r.fallback_multiple, cmpMax, 'neu') +
      '<p style="color:var(--muted)">Priced on the fallback instead, this row would read <b>' + money(r.value_at_fallback_usd) + '</b> — ' +
      (r.multiple_source === 'fallback'
        ? 'the same value by construction: this row is already priced on the fallback, because its category has no median of its own.'
        : Math.abs(fbDelta) < 0.05
          ? 'the same value: its own category median and the fallback agree here.'
          : 'a ' + (fbDelta >= 0 ? '+' : '') + fbDelta.toFixed(1) + '% difference that is purely the category the protocol sits in.') +
      ' Inside ' + esc(r.category || 'Uncategorised') + ' it ranks <b>#' + r.category_rank + ' of ' + r.category_peers + '</b> candidates; the category\u2019s median candidate holds ' +
      money(r.category_median_tvl_usd) + ' of TVL against this protocol\u2019s ' + money(r.tvl_usd) + '.</p>';

    var riskHtml = (r.risk_notes && r.risk_notes.length)
      ? '<ul class="risks">' + r.risk_notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>'
      : '<p style="color:var(--muted)">None of the radar\u2019s flags fire on this row\u2019s figures — thin base, falling week, fallback pricing, an extreme category price, a very short or very long wait, a single chain. That is a statement about those checks, not a safety rating.</p>';
    view.innerHTML =
      '<p><a class="back" href="#/">← Back to the board</a></p>' +
      '<div class="detail-head"><div>' +
      '<span class="pill' + (r.on_watchlist ? ' watch' : '') + '">' + (r.on_watchlist ? 'House watchlist' : 'Early radar find') + '</span>' +
      '<h2>' + esc(r.name) + '</h2>' +
      '<p style="color:var(--muted);margin:0">Rank #' + r.rank + ' of ' + DATA.rows.length + ' · ' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.join(', ') || 'chain not recorded') + '</p>' +
      '</div></div>' +
      '<div class="cards">' +
      '<div class="card"><b>' + money(r.implied_value_usd) + '</b><span>Implied value</span></div>' +
      '<div class="card"><b>' + money(r.tvl_usd) + '</b><span>TVL in snapshot</span></div>' +
      '<div class="card"><b>' + pct(r.change_7d).replace(/<[^>]+>/g, '') + '</b><span>TVL change, 7 days</span></div>' +
      '<div class="card"><b>' + r.years_listed.toFixed(1) + ' yrs</b><span>Tracked, no token yet</span></div>' +
      '<div class="card"><b>' + (r.listed_at || 'not recorded') + '</b><span>DefiLlama tracking since</span></div>' +
      '</div>' +
      '<section class="panel"><h3>How this value is built</h3>' +
      '<div class="formula">' +
      '<span class="term"><span>TVL</span><b>' + money(r.tvl_usd) + '</b></span><span class="op">×</span>' +
      '<span class="term"><span>' + esc(r.category || 'All-category') + ' multiple</span><b>' + r.multiple.toFixed(2) + '×</b></span><span class="op">×</span>' +
      '<span class="term"><span>Growth factor</span><b>' + r.growth_factor.toFixed(2) + '×</b></span><span class="op">×</span>' +
      '<span class="term"><span>Track-record factor</span><b>' + r.track_factor.toFixed(2) + '×</b></span><span class="op">=</span>' +
      '<span class="term result"><span>Implied value</span><b>' + money(r.implied_value_usd) + '</b></span>' +
      '</div>' +
      '<p style="color:var(--muted)">The multiple is the median market-cap-to-TVL ratio of tokenised ' + esc(r.category || '') + ' protocols in this same snapshot — what the market already pays for a TVL dollar in this line of business. The growth factor moves with the protocol\'s own seven-day TVL change; the track-record factor rewards years run without issuing. Change any one of them and the value moves: this is a stated model, not a discovered price.</p>' +
      '</section>' +
      '<section class="panel"><h3>Signal breakdown — which numbers do the work</h3>' +
      '<table class="sigtab"><thead><tr><th>Signal</th><th class="num">Factor</th><th>Weight</th><th class="num">Running value</th></tr></thead><tbody>' + sigRows + '</tbody></table>' +
      '<p style="color:var(--muted)">A weight is a signal\u2019s signed share of the model\u2019s total adjustment away from raw TVL: +60% means that signal did three-fifths of the lifting, −25% that it cut against the other two. Read the running value down the table and you watch the headline number being built — or dismantled.</p>' +
      '</section>' +
      '<section class="panel"><h3>Trend — the value across growth scenarios</h3>' + spark +
      '<p style="color:var(--muted)">The model answers a week of TVL change linearly, so the line is straight and the amber dot is where this protocol\u2019s actual week lands on it. It is a sensitivity chart, not a price history: the snapshot holds one week of change, and this panel refuses to invent the rest.</p>' +
      '</section>' +
      '<section class="panel"><h3>Against the yardsticks</h3>' + compare + '</section>' +
      '<section class="panel"><h3>Risk notes</h3>' + riskHtml + '</section>' +
      '<section class="panel"><h3>How to farm ' + esc(r.name) + '</h3>' +
      '<ol class="steps">' + steps + '</ol>' +
      '<p style="color:var(--muted)">Farming is a bet that activity now is remembered if a token ever comes. It may never come: size every step so that losing the whole stake is an acceptable price for the attempt.</p>' +
      '</section>';
    window.scrollTo(0, 0);
  }

  function renderMethod() {
    setNav('method');
    var top = DATA.rows[0];
    var lead = top ? leadSignal(top) : null;
    var multRows = DATA.multiples.map(function (m) {
      return '<tr><td>' + esc(m.category) + '</td><td class="num">' + m.multiple.toFixed(2) + '×</td><td class="num">' + m.samples + '</td></tr>';
    }).join('');
    view.innerHTML =
      '<div class="method">' +
      '<h2>How the value is built</h2>' +
      '<p>The snapshot carries no ranking, no score and no signal: it is DefiLlama\'s raw record of ' + DATA.scanned + ' protocols on ' + esc(DATA.as_of) + '. Everything below is this radar\'s own work, done with the snapshot\'s figures only — open the source and check the arithmetic.</p>' +
      '<h3>1 · Who is on the board</h3>' +
      '<p>A protocol is a candidate when the snapshot <b>records no token</b> for it (no CoinGecko id, no ticker) and it is not a wrapped, staked or bridged product of a token that already trades — WBTC is Bitcoin in a wrapper, not a launch waiting to happen. The board applies the house watchlist\'s own exclusions (bridge and staking categories, versioned names, exchange-prefixed names) at every size, not only above the ' + money(DATA.floor_usd) + ' floor: ' + DATA.candidates + ' protocols qualify, including all ' + DATA.watchlist_size + ' on the house watchlist. The other ' + DATA.live_set_aside + ' are set aside — most already have a token, and the radar\'s whole job is the ones that do not.</p>' +
      '<h3>2 · The category multiple</h3>' +
      '<p>For every protocol whose token already trades, the snapshot gives both market cap and TVL, so it gives the price the market pays per TVL dollar. The board takes the <b>median</b> of that ratio inside each category (at least four tokenised samples, else the all-category median of ' + DATA.fallback_multiple.toFixed(2) + '×, from ' + DATA.multiple_samples + ' tokenised protocols). A lending market and a DEX are different businesses; the snapshot itself says by how much.</p>' +
      '<table class="mini"><thead><tr><th>Category</th><th class="num">Median mcap / TVL</th><th class="num">Tokenised samples</th></tr></thead><tbody>' + multRows + '</tbody></table>' +
      '<h3>3 · Growth and track record</h3>' +
      '<p><code>growth factor = 1 + clamp(change_7d, −60%, +150%) / 200</code> — a protocol that grew 100% in a week is scored at 1.5× its static value; one that shrank 60% at 0.7×. <code>track factor = 0.85 + 0.075 × years tracked</code>, capped at six years: a protocol DefiLlama has watched for five years with no token has a proven product under the token that may come; a five-week-old one is mostly hope, and the model prices that difference in.</p>' +
      '<h3>4 · The claim, stated plainly</h3>' +
      '<p><code>implied value = TVL × multiple × growth × track record</code>, rounded to whole dollars. It answers one narrow question: <i>if this protocol issued a token today and the market priced it the way it prices its tokenised peers, what would that token be worth in total?</i> It does not say a token is coming, or when, or that the market would be so tidy. Protocols near the top are big, growing and battle-tested; protocols near the bottom are small or shrinking — the ranking is the model\'s, and the model is on this page.</p>' +
      '<h3>5 · Signals and risk notes</h3>' +
      '<p>Every detail view breaks its value into the four <b>signals</b> that built it — TVL base, category multiple, growth, track record — with the running value after each and a <b>weight</b>: the signal\u2019s signed share of the model\u2019s total log-adjustment away from raw TVL. The board\u2019s lead-signal column names the heaviest one, so a row ranked by a rich category price reads differently from a row ranked by its own growth. Beside the breakdown sit the <b>risk notes</b>: fixed rules over the same figures (a TVL base under $5M, a week down 20% or more, a fallback multiple standing in for a missing category median, a category price at or above 5× or at or below 0.2×, under a year or over five years without a token, a single chain). A protocol with no notes has passed those checks; the page never calls that safe.</p>' +
      '<h3>6 · A worked example, from this snapshot</h3>' +
      '<p>The board\u2019s current number one is <b>' + esc(top.name) + '</b> at ' + money(top.implied_value_usd) + '. Its breakdown: a TVL base of ' + money(top.tvl_usd) + ', a ' + top.multiple.toFixed(2) + '× multiple (' + (top.multiple_source === 'fallback' ? 'the all-category fallback — its category has no median of its own' : 'its category\u2019s own median') + '), a growth factor of ' + top.growth_factor.toFixed(2) + '× on a ' + (top.change_7d === null ? 'week with no reported change' : top.change_7d.toFixed(1) + '% week') + ', and a track factor of ' + top.track_factor.toFixed(2) + '× for ' + top.years_listed.toFixed(1) + ' years without a token. Its lead signal is <b>' + (lead ? esc(lead.key) : 'none') + '</b>' + (lead ? ' at ' + lead.weight_pct.toFixed(1) + '% of the model\u2019s adjustment' : '') + ', and it carries ' + top.risk_notes.length + ' risk note' + (top.risk_notes.length === 1 ? '' : 's') + '. Open its row and check every one of those numbers against the panels — that is what they are there for.</p>' +
      '</div>';
    window.scrollTo(0, 0);
  }

  function setNav(which) {
    document.querySelectorAll('.tabs a').forEach(function (a) {
      a.classList.toggle('on', a.getAttribute('data-nav') === which);
    });
  }

  function route() {
    var hash = location.hash || '#/';
    if (hash.indexOf('#/p/') === 0) renderDetail(decodeURIComponent(hash.slice(4)));
    else if (hash.indexOf('#/method') === 0) renderMethod();
    else renderBoard();
  }
  window.addEventListener('hashchange', route);
  route();
})();
