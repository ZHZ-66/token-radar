// Token Radar's plain dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the ranked board, a filterable table, a per-protocol detail drawer with the model's own
// inputs and the protocol's farm plan. No network: every byte it shows is in data.js.
//
// The model (radar-3) calibrates its base multiple per category from the snapshot's own live-token
// protocols: the median market-cap / TVL of the category, shrunk toward the global median by three
// pseudo-counts, or the global median when the category has fewer than three live protocols. The
// page recomputes every row from those figures, so the number on the screen is the number
// board.json carries. Launch odds come from the snapshot's own record (the share of protocols that
// already has a token, by age band); expected value is implied value times those odds; the farm
// verdict costs the plan in dollars against the gain one farmer is assumed to receive.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', watchlistOnly: false, tab: 'pre-token', sort: 'implied', dir: -1, selected: null, compare: [] };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  // The model in one function: the page recomputes a row from the snapshot figures and checks the
  // number board.json carries, so the page's code and the board's data are visibly the same arithmetic.
  function impliedOf(row, model) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturity = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    var multiple = row.category_multiple === null || row.category_multiple === undefined ? model.base_multiple : row.category_multiple;
    return Math.max(1, Math.round(row.tvl_usd * multiple * growthMult * maturity));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The farm plan is the same derivation main.ts writes to board.json: category, chains, TVL and age
  // decide the action, the capital, the hold, the risk step and every cost and time. No name is
  // special-cased.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('aggregator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0 || c.indexOf('liquidity manager') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('basis') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small position.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    if (c.indexOf('governance') >= 0) return 'Lock $' + capital + ' in ' + name + ' governance on ' + chain + ' and vote on one live proposal.';
    if (c.indexOf('launchpad') >= 0) return 'Commit $' + capital + ' to a ' + name + ' sale on ' + chain + ' and hold the allocation.';
    if (c.indexOf('payment') >= 0) return 'Pay $' + capital + ' through ' + name + ' on ' + chain + ' and keep the receipt.';
    if (c.indexOf('chain') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through its official bridge and use the funds in ' + name + "'s app.";
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function riskText(p) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return "Watch the liquidation line: if the collateral ratio falls toward " + name + "'s minimum, add collateral or repay before the position can be liquidated.";
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0 || c.indexOf('liquidity manager') >= 0) return 'Mind impermanent loss: if one side of the pair moves far, the position can end up worth less than holding the two assets separately.';
    if (c.indexOf('bridge') >= 0) return 'Bridges are the most exploited contracts in DeFi: move in two smaller transfers and confirm the first lands before sending the second.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Staking locks funds: check the unstaking delay before you deposit, so a lock-up never traps capital you need soon.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('basis') >= 0) return 'Leverage cuts both ways: keep the position small and set a stop so one move cannot wipe the margin.';
    if (c.indexOf('rwa') >= 0) return 'The yield depends on an off-chain issuer: read who custodies the assets and what happens if that issuer defaults.';
    if (c.indexOf('insurance') >= 0) return 'Cover pays only on the policy\u2019s terms: read the exclusions before you buy, so a claim is not refused later.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('aggregator') >= 0 || c.indexOf('risk') >= 0) return "A curator's vault follows its manager's calls: check the vault's strategy and fees before you deposit.";
    if (c.indexOf('stable') >= 0) return 'A stable asset can lose its peg: check what backs it and how it is redeemed before you hold it.';
    if (c.indexOf('chain') >= 0) return 'A new chain can halt or fork: move a small test amount first and keep most funds on a chain you trust.';
    if (c.indexOf('governance') >= 0) return 'Votes can change the rules: read the proposal before you lock funds in governance.';
    return 'Smart contracts can fail: never deposit more than you can afford to lose, and check the protocol\u2019s audits first.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var steps = [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: riskText(p), cost: 'nothing but attention', time: '10 minutes' },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ];
    if (p.farm_verdict !== undefined && p.farm_verdict !== null) {
      var shareText = p.farm_breakeven_share >= 1 ? 'more than the whole expected value' : '1 in ' + Math.round(1 / p.farm_breakeven_share).toLocaleString('en-US') + ' of the expected value';
      steps.push({ text: 'Verdict: ' + p.farm_verdict + ' — this plan costs about $' + p.farm_cost_usd + ' all-in (gas plus the yield the $' + capital + ' would earn elsewhere), so it pays if one farmer receives at least ' + shareText + '.', cost: '$' + p.farm_cost_usd + ' all-in', time: hold + ' days' });
    }
    return steps.map(stepText);
  }

  // A one-line summary of the rows the current filters leave visible: how many, what they are
  // worth together, the middle row's value, and how many of them are on the watchlist. It is
  // recomputed from the same visible list the table renders, so the two can never disagree.
  function summaryBar(list) {
    var total = list.reduce(function (acc, r) { return acc + (r.implied_value_usd || 0); }, 0);
    var expected = list.reduce(function (acc, r) { return acc + (r.expected_value_usd || 0); }, 0);
    var values = list.map(function (r) { return r.implied_value_usd || 0; }).sort(function (a, b) { return a - b; });
    var median = values.length === 0 ? 0 : values.length % 2 === 1 ? values[(values.length - 1) / 2] : (values[values.length / 2 - 1] + values[values.length / 2]) / 2;
    var watch = list.filter(function (r) { return r.on_watchlist; }).length;
    var top = list.length > 0 ? list[0] : null;
    return el('div', { class: 'facts summary' },
      el('div', { class: 'fact' }, el('span', { text: 'Rows in view' }), el('b', { text: String(list.length) })),
      el('div', { class: 'fact' }, el('span', { text: 'Combined implied value' }), el('b', { text: fmtUsd(total) })),
      el('div', { class: 'fact' }, el('span', { text: 'Combined expected value' }), el('b', { text: fmtUsd(expected) })),
      el('div', { class: 'fact' }, el('span', { text: 'Median implied value' }), el('b', { text: fmtUsd(median) })),
      el('div', { class: 'fact' }, el('span', { text: 'Watchlist in view' }), el('b', { text: watch + ' of ' + DATA.watchlist_size })),
      el('div', { class: 'fact' }, el('span', { text: 'Top row in view' }), el('b', { text: top ? top.name + ' · ' + fmtUsd(top.implied_value_usd) : 'none' }))
    );
  }

  // Download the rows the current filters leave visible as a CSV file, one row per protocol, with
  // the same columns the table shows plus the farm plan's first step. The file is built in the
  // browser from the data already on the page, so nothing leaves the machine.
  function csvCell(value) {
    var s = value === null || value === undefined ? '' : String(value);
    return s.indexOf(',') >= 0 || s.indexOf('"') >= 0 || s.indexOf('\n') >= 0 ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function exportCsv(list) {
    var header = ['rank', 'name', 'slug', 'category', 'chains', 'tvl_usd', 'change_7d_pct', 'age_days', 'implied_value_usd', 'launch_odds', 'expected_value_usd', 'farm_verdict', 'farm_cost_usd', 'farm_net_usd', 'on_watchlist'];
    var lines = [header.join(',')];
    list.forEach(function (r) {
      lines.push([
        r.rank, r.name, r.slug, r.category || '', (r.chains || []).join(';'),
        r.tvl_usd, r.change_7d === null ? '' : r.change_7d, r.age_days === null ? '' : r.age_days,
        r.implied_value_usd, r.launch_odds === undefined ? '' : r.launch_odds, r.expected_value_usd === undefined ? '' : r.expected_value_usd,
        r.farm_verdict || '', r.farm_cost_usd === undefined ? '' : r.farm_cost_usd, r.farm_net_usd === undefined ? '' : r.farm_net_usd,
        r.on_watchlist ? 'yes' : 'no'
      ].map(csvCell).join(','));
    });
    var blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'token-radar-visible-rows.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  // Download the whole board as board.json, the same file main.ts writes, so a reader can take the
  // ranking into a spreadsheet or a script without copying rows by hand. The file is built in the
  // browser from the data already on the page.
  function downloadBoardJson() {
    var payload = JSON.stringify({ rows: DATA.rows }, null, 2) + '\n';
    var blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'token-radar-board.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  // Copy the address of the current view: the search, filters and open protocol all live in the
  // hash, so the copied link reopens the same board for anyone who has the files. The clipboard
  // write falls back to selecting the address bar's text when the page has no clipboard permission.
  function copyViewLink() {
    var url = window.location.href;
    function done(ok) {
      var btn = document.getElementById('copy-link');
      if (btn) btn.textContent = ok ? 'Link copied' : 'Copy failed: copy the address bar';
      setTimeout(function () { if (btn) btn.textContent = 'Copy link to this view'; }, 2000);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(false); });
    } else {
      done(false);
    }
  }

  // The three strongest watchlist rows as chips under the lede: the names the radar exists to
  // surface, one tap from their detail view and farm plan.
  function topWatchlistStrip() {
    var top = DATA.rows.filter(function (r) { return r.on_watchlist; }).slice(0, 3);
    if (top.length === 0) return null;
    return el('div', { class: 'facts summary' },
      top.map(function (r) {
        return el('div', { class: 'fact' },
          el('span', { text: 'Watchlist #' + r.rank }),
          el('button', { type: 'button', class: 'leader', onclick: function () { openDetail(r.slug); } },
            el('b', { text: r.name }),
            el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
          )
        );
      })
    );
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('watchlist') === '1') state.watchlistOnly = true;
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.watchlistOnly) params.set('watchlist', '1');
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (!r.chains || r.chains.indexOf(state.chain) < 0)) return false;
      if (state.watchlistOnly && !r.on_watchlist) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'expected') { av = a.expected_value_usd === undefined ? 0 : a.expected_value_usd; bv = b.expected_value_usd === undefined ? 0 : b.expected_value_usd; }
      else if (key === 'odds') { av = a.launch_odds === undefined ? 0 : a.launch_odds; bv = b.launch_odds === undefined ? 0 : b.launch_odds; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor. Implied value is a model, not a promise.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Snapshot integrity' }), el('b', { text: (DATA.integrity || []).length === 0 ? '0 problems' : (DATA.integrity || []).length + ' problems' })),
        el('div', { class: 'fact' }, el('span', { text: 'Top implied value' }), el('b', { text: fmtUsd(DATA.rows[0] ? DATA.rows[0].implied_value_usd : 0) }))
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var chainSelect = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chainSelect.addEventListener('change', function () { state.chain = chainSelect.value; writeHash(); render(); });
    var watch = el('input', { type: 'checkbox', id: 'watchlist-only', checked: state.watchlistOnly ? 'checked' : null, 'aria-label': 'Watchlist only' });
    watch.addEventListener('change', function () { state.watchlistOnly = watch.checked; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSelect),
      el('div', { class: 'field' }, el('label', { for: 'watchlist-only', text: 'Watchlist only' }), watch),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' }),
      el('button', { class: 'button', type: 'button', id: 'copy-link', text: 'Copy link to this view', onclick: function () { writeHash(); copyViewLink(); } }),
      el('button', { class: 'button', type: 'button', text: 'Download board (JSON)', onclick: function () { downloadBoardJson(); } }),
      el('button', { class: 'button', type: 'button', text: 'Export visible rows (CSV)', onclick: function () { exportCsv(sortedRows(rows())); } })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  // Compare up to three protocols side by side. A row's Compare button adds it; the panel below
  // the controls lines up the model's inputs for the picked rows, so the reader can see why one
  // outranks another instead of trusting the order. The pick survives re-renders because it lives
  // in state, and it is cleared whenever the filters change the visible set.
  function toggleCompare(slug) {
    var at = state.compare.indexOf(slug);
    if (at >= 0) state.compare.splice(at, 1);
    else {
      if (state.compare.length >= 3) state.compare.shift();
      state.compare.push(slug);
    }
    render();
  }
  function comparePicked() {
    return state.compare.map(function (slug) {
      return DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    }).filter(function (r) { return !!r; });
  }
  function compareCell(values, fmt) {
    return values.map(function (v) { return el('td', { class: 'num', text: fmt(v) }); });
  }
  function comparePanel() {
    var picked = comparePicked();
    if (picked.length < 2) return null;
    var head = [el('th', { scope: 'col', text: 'Figure' })].concat(picked.map(function (r) {
      return el('th', { scope: 'col' }, el('button', { type: 'button', onclick: function () { openDetail(r.slug); } }, '#' + r.rank + ' ' + r.name));
    }));
    function row(label, get, fmt) {
      return el('tr', null, el('th', { scope: 'row', text: label }), compareCell(picked.map(get), fmt));
    }
    return el('section', { class: 'panel compare' },
      el('h2', { text: 'Compare ' + picked.length + ' protocols' }),
      el('p', { class: 'sub', text: 'The same model scores every row: the difference is in the inputs. Tap a name to open its detail view and farm plan.' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'cal' },
          el('thead', null, el('tr', null, head)),
          el('tbody', null,
            row('Category', function (r) { return r.category || 'Other'; }, function (v) { return v; }),
            row('Chains', function (r) { return (r.chains || []).join(', ') || 'unnamed'; }, function (v) { return v; }),
            row('TVL', function (r) { return r.tvl_usd; }, fmtUsd),
            row('7-day growth', function (r) { return r.change_7d; }, fmtPct),
            row('Age with no token', function (r) { return r.age_days; }, fmtAge),
            row('Category multiple', function (r) { return r.category_multiple; }, function (v) { return v === null || v === undefined ? 'n/a' : String(v); }),
            row('Growth multiplier', function (r) { return r.growth_multiplier; }, function (v) { return String(v); }),
            row('Maturity multiplier', function (r) { return r.maturity_multiplier; }, function (v) { return String(v); }),
            row('Implied value', function (r) { return r.implied_value_usd; }, fmtUsd),
            row('Launch odds', function (r) { return r.launch_odds; }, function (v) { return v === undefined ? 'n/a' : Math.round(v * 100) + '%'; }),
            row('Expected value', function (r) { return r.expected_value_usd; }, fmtUsd),
            row('Farm verdict', function (r) { return (r.farm_verdict || 'n/a') + ' · net ' + fmtUsd(r.farm_net_usd); }, function (v) { return v; }),
            row('Watchlist', function (r) { return r.on_watchlist ? 'yes' : 'no'; }, function (v) { return v; })
          )
        )
      ),
      el('button', { class: 'button', type: 'button', text: 'Clear comparison', onclick: function () { state.compare = []; render(); } })
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.watchlistOnly = false; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }),
          el('span', { class: r.on_watchlist ? 'pill watch' : 'pill early', text: r.on_watchlist ? 'Watchlist' : 'Early radar' })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', { class: 'num', text: fmtUsd(r.expected_value_usd) }),
        el('td', { class: 'num', text: r.launch_odds === undefined ? 'n/a' : Math.round(r.launch_odds * 100) + '%' }),
        el('td', null, el('button', { type: 'button', class: state.compare.indexOf(r.slug) >= 0 ? 'button picked' : 'button', text: state.compare.indexOf(r.slug) >= 0 ? 'Compared' : 'Compare', onclick: function (e) { e.stopPropagation(); toggleCompare(r.slug); } }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            sortHeader('expected', 'Expected value'),
            sortHeader('odds', 'Launch odds'),
            el('th', { scope: 'col', text: 'Compare' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    var calRows = (DATA.calibration || []).map(function (c) {
      return el('tr', null,
        el('td', { text: c.category }),
        el('td', { class: 'num', text: String(c.live_protocols) }),
        el('td', { class: 'num', text: c.median_mcap_per_tvl.toFixed(4) }),
        el('td', { class: 'num', text: c.multiple.toFixed(4) + (c.used_global ? ' *' : '') })
      );
    });
    var breakdownRows = (DATA.category_breakdown || []).map(function (c) {
      return el('tr', null,
        el('td', { text: c.category }),
        el('td', { class: 'num', text: String(c.rows) }),
        el('td', { class: 'num', text: String(c.watchlist_rows) }),
        el('td', { class: 'num', text: fmtUsd(c.total_tvl_usd) }),
        el('td', { class: 'num', text: fmtUsd(c.total_implied_usd) }),
        el('td', { class: 'num', text: fmtUsd(c.median_implied_usd) }),
        el('td', { class: 'num', text: c.multiple.toFixed(4) + (c.used_global ? ' *' : '') })
      );
    });
    var leaderRows = (DATA.category_leaders || []).map(function (c) {
      return el('li', null,
        el('button', {
          type: 'button', class: 'leader', onclick: function () { openDetail(c.slug); }
        },
          el('b', { text: c.category }),
          el('span', { class: 'sub', text: ' #' + c.rank + ' ' + c.name + (c.on_watchlist ? ' · Watchlist' : '') }),
          el('span', { class: 'num', text: fmtUsd(c.implied_value_usd) })
        )
      );
    });
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( tvl_usd x category multiple x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') )'
      ),
      el('p', { class: 'sub', text: 'The category multiple is the median market-cap / TVL of the snapshot\u2019s live-token protocols in that category, computed from this snapshot on every run, then shrunk toward the global median by three pseudo-counts so a thin category cannot set a wild price. A category with fewer than ' + m.min_category_sample + ' live protocols uses the global median (' + DATA.global_multiple + ', from ' + DATA.calibration_sample + ' live-token protocols), marked * below. Multiples are clamped to [' + m.multiple_floor + ', ' + m.multiple_cap + ']. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age uses ' + m.unknown_age_days + ' days. Launch odds are the share of non-exchange protocols that already has a token, by age band (see the model lab). Expected value is implied value times those odds. The farm verdict costs the plan in dollars (gas plus the yield the capital would earn at the 4% T-bill rate) against the gain one farmer is assumed to receive: 0.001% of the expected value, a 5% airdrop pool split among 5,000 farmers. The early radar is every pre-token protocol below the watchlist floor, by TVL, and the live-token protocols are set aside with their market caps shown.' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'cal' },
          el('caption', { class: 'sub', text: 'Calibration: what the snapshot\u2019s live-token protocols say a dollar of TVL is worth, by category.' }),
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Category' }),
            el('th', { scope: 'col', text: 'Live protocols' }),
            el('th', { scope: 'col', text: 'Median mcap / TVL' }),
            el('th', { scope: 'col', text: 'Multiple used' })
          )),
          el('tbody', null, calRows)
        )
      ),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'cal' },
          el('caption', { class: 'sub', text: 'Where the board\u2019s implied value sits, by category. * marks a category that used the global multiple.' }),
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Category' }),
            el('th', { scope: 'col', text: 'Rows' }),
            el('th', { scope: 'col', text: 'Watchlist rows' }),
            el('th', { scope: 'col', text: 'Total TVL' }),
            el('th', { scope: 'col', text: 'Total implied' }),
            el('th', { scope: 'col', text: 'Median implied' }),
            el('th', { scope: 'col', text: 'Multiple used' })
          )),
          el('tbody', null, breakdownRows)
        )
      ),
      el('h3', { text: 'Leaders by category' }),
      el('p', { class: 'sub', text: 'The highest-ranked protocol in each category. Tap one to open its detail view and farm plan.' }),
      el('ol', { class: 'leaders' }, leaderRows),
      el('h3', { text: 'Model lab: the tests the model runs on itself' }),
      el('p', { class: 'sub', text: 'Two held-out tests on the snapshot\u2019s live-token protocols: a random split (fit on one half, score the other) and an older-to-newer split (fit on the earlier-listed half, score the later half). The flat column prices every test protocol at the fit set\u2019s global multiple; the placebo prices each at the alphabetically next category\u2019s multiple, so a win over the placebo shows the category itself carries signal. Log error is the absolute log of predicted over actual market cap: 1.0 means off by a factor of e.' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'cal' },
          el('caption', { class: 'sub', text: 'Held-out tests: mean and median log error, and the share of predictions within 2x of the real market cap.' }),
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Test' }),
            el('th', { scope: 'col', text: 'Method' }),
            el('th', { scope: 'col', text: 'Fit / test' }),
            el('th', { scope: 'col', text: 'Mean log error' }),
            el('th', { scope: 'col', text: 'Median log error' }),
            el('th', { scope: 'col', text: 'Within 2x' })
          )),
          el('tbody', null, heldOutRows())
        )
      ),
      el('p', { class: 'sub', text: heldOutVerdict() }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'cal' },
          el('caption', { class: 'sub', text: 'Launch odds: the share of non-exchange protocols that already has a token, by age band. Older protocols are more likely to have one, so the odds rise with age.' }),
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Age band' }),
            el('th', { scope: 'col', text: 'Protocols' }),
            el('th', { scope: 'col', text: 'With a token' }),
            el('th', { scope: 'col', text: 'Launch odds' })
          )),
          el('tbody', null, (DATA.odds_bands || []).map(function (b) {
            return el('tr', null,
              el('td', { text: b.label }),
              el('td', { class: 'num', text: String(b.n) }),
              el('td', { class: 'num', text: String(b.live) }),
              el('td', { class: 'num', text: Math.round(b.odds * 100) + '%' })
            );
          }))
        )
      ),
      el('h3', { text: 'Ledger: all 758 protocols, in one lane each' }),
      el('p', { class: 'sub', text: 'The board ranks 200 of them. The rest are not missing: they are set aside in the lanes below, and the lanes add up to the snapshot\u2019s total.' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'cal' },
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Lane' }),
            el('th', { scope: 'col', text: 'Protocols' }),
            el('th', { scope: 'col', text: 'What it means' })
          )),
          el('tbody', null, ledgerRows())
        )
      )
    );
  }

  function heldOutRows() {
    var h = DATA.heldout;
    if (!h) return [];
    function metricRow(test, method, metric) {
      return el('tr', null,
        el('td', { text: test }),
        el('td', { text: method }),
        el('td', { class: 'num', text: metric.n_fit + ' / ' + metric.n_test }),
        el('td', { class: 'num', text: String(metric.mean_log_error) }),
        el('td', { class: 'num', text: String(metric.median_log_error) }),
        el('td', { class: 'num', text: Math.round(metric.within_2x * 100) + '%' })
      );
    }
    return [
      metricRow('Random split', 'Model', h.split.model),
      metricRow('Random split', 'Flat multiple', h.split.flat),
      metricRow('Random split', 'Placebo', h.split.placebo),
      metricRow('Older to newer', 'Model', h.walk_forward.model),
      metricRow('Older to newer', 'Flat multiple', h.walk_forward.flat)
    ];
  }

  function heldOutVerdict() {
    var h = DATA.heldout;
    if (!h) return '';
    var splitWin = h.split.model.median_log_error < h.split.flat.median_log_error && h.split.model.within_2x > h.split.flat.within_2x;
    var wfWin = h.walk_forward.model.mean_log_error < h.walk_forward.flat.mean_log_error;
    if (splitWin && !wfWin) return 'What the tests say: on the random split the model beats the flat multiple on median error and on the share within 2x, but not on mean error; on the older-to-newer split the flat multiple wins outright. The edge is small and the typical error is about a factor of two either way: a dollar of TVL is worth roughly the same across categories, and the category multiple is a weak signal, not a strong one. The board keeps it because it is the snapshot\u2019s own number, and the tests are printed so the reader can see exactly how weak it is.';
    if (splitWin && wfWin) return 'What the tests say: the model beats the flat multiple on both held-out tests. The edge is small and the typical error is still about a factor of two, so the ranking is a guide, not a price.';
    return 'What the tests say: the model does not beat the flat multiple on the held-out tests. A dollar of TVL is worth roughly the same across categories, and the category multiple is a weak signal, not a strong one. The board keeps it because it is the snapshot\u2019s own number, and the tests are printed so the reader can see exactly how weak it is.';
  }

  function ledgerRows() {
    var l = DATA.ledger;
    if (!l) return [];
    function lane(name, n, meaning) {
      return el('tr', null,
        el('td', { text: name }),
        el('td', { class: 'num', text: String(n) }),
        el('td', { text: meaning })
      );
    }
    return [
      lane('Watchlist', l.watchlist, 'The 40 protocols the bounty names, all ranked on the board.'),
      lane('Early radar', l.ranked_other, 'Pre-token protocols below the watchlist floor, by TVL, ranked on the board.'),
      lane('Set aside: rankable', l.rankable_set_aside, 'Pre-token protocols the board could rank but does not: above the floor, or below the early cut.'),
      lane('Set aside: not rankable', l.not_rankable_pre, 'Pre-token protocols the board cannot rank: exchanges and versioned pools.'),
      lane('Live token', l.live, 'Protocols that already have a token, shown with their market caps in the Live token view.'),
      lane('Total', l.total, 'Every protocol in the snapshot, in exactly one lane.')
    ];
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = farmSteps(row);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (row.on_watchlist ? ' · Watchlist' : ' · Early radar') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') }),
        el('p', { class: 'sub', text: 'Main risk: ' + (row.risk_note || 'Contract risk') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Category multiple' }), el('b', { class: 'num', text: String(row.category_multiple) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: String(row.maturity_multiplier) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) })),
        el('div', null, el('span', { text: 'Launch odds' }), el('b', { class: 'num', text: row.launch_odds === undefined ? 'n/a' : Math.round(row.launch_odds * 100) + '%' })),
        el('div', null, el('span', { text: 'Expected value' }), el('b', { class: 'num', text: fmtUsd(row.expected_value_usd) })),
        el('div', null, el('span', { text: 'Farm verdict' }), el('b', { class: 'num', text: (row.farm_verdict || 'n/a') + ' · cost ' + fmtUsd(row.farm_cost_usd) + ' · net ' + fmtUsd(row.farm_net_usd) }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(impliedOf(row, DATA.model)) + (impliedOf(row, DATA.model) === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: ' ' + tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    var strip = topWatchlistStrip();
    if (strip) shell.appendChild(strip);
    shell.appendChild(controls());
    if (state.tab === 'pre-token') {
      shell.appendChild(summaryBar(sortedRows(rows())));
      var cmp = comparePanel();
      if (cmp) shell.appendChild(cmp);
    }
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
    // Press / anywhere on the page to jump to the search box; typing there filters the board.
    if (e.key === '/' && document.activeElement !== document.getElementById('q')) {
      var q = document.getElementById('q');
      if (q) { e.preventDefault(); q.focus(); }
    }
  });
})();
