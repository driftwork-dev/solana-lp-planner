let currentPools = [];
let activePool = null;

const fmtUsd = (v) => {
  const n = Number(v || 0);
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(2)}`;
};

function calcFullRangeIL(r) {
  return (2 * Math.sqrt(r)) / (1 + r) - 1;
}

function calcClmmRatio(r, pct) {
  if (pct <= 0) return { valFactor: (2 * Math.sqrt(r)) / (1 + r), inRange: true, concMult: 1 };
  const pa = 1 - pct;
  const pb = 1 + pct;
  const sqrtPa = Math.sqrt(pa);
  const sqrtPb = Math.sqrt(pb);
  const sqrtP0 = 1;
  // Unit L so initial value at P0=1 is 1.0:
  const x0 = 1 / sqrtP0 - 1 / sqrtPb;
  const y0 = sqrtP0 - sqrtPa;
  const V0 = x0 * 1 + y0;
  let x, y, inRange = false;
  if (r <= pa) {
    x = 1 / sqrtPa - 1 / sqrtPb;
    y = 0;
  } else if (r >= pb) {
    x = 0;
    y = sqrtPb - sqrtPa;
  } else {
    inRange = true;
    const sr = Math.sqrt(r);
    x = 1 / sr - 1 / sqrtPb;
    y = sr - sqrtPa;
  }
  const V = x * r + y;
  // Capital efficiency multiplier relative to full-range AMM:
  const concMult = Math.min(8, 1 / (1 - Math.sqrt(pa / pb)));
  return { valFactor: V / V0, inRange, concMult };
}

function drawBacktestChart(lpSeries, hodlSeries) {
  const svg = document.getElementById('btSvg');
  const all = [...lpSeries, ...hodlSeries];
  if (all.length < 2) {
    svg.innerHTML = '<text x="10" y="70" fill="#8c9cb5" font-size="12">Insufficient OHLCV candles for this pool</text>';
    return;
  }
  const min = Math.min(...all) * 0.995;
  const max = Math.max(...all) * 1.005;
  const span = max - min || 1;
  const toPts = (arr) => arr.map((v, i) => {
    const x = (i / (arr.length - 1)) * 444 + 8;
    const y = 130 - ((v - min) / span) * 116;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  svg.innerHTML = `
    <polyline fill="none" stroke="#8c9cb5" stroke-width="2" stroke-dasharray="4 3" points="${toPts(hodlSeries)}" />
    <polyline fill="none" stroke="#38bdf8" stroke-width="2.5" points="${toPts(lpSeries)}" />
  `;
}

async function backtestPool(pool) {
  activePool = pool;
  const attr = pool.attributes || {};
  const poolAddr = attr.address;
  const dep = Math.max(10, Number(document.getElementById('depInp').value || 1000));
  const feeTier = Number(document.getElementById('feeInp').value || 0.0025);
  const rangePct = Number(document.getElementById('rangeInp').value || 0);

  document.getElementById('btTitle').textContent = `📊 30d Backtest: ${attr.name || poolAddr}`;
  document.getElementById('btSub').textContent = `Fetching CoinGecko/GeckoTerminal daily OHLCV for ${poolAddr}...`;

  try {
    const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/solana/pools/${poolAddr}/ohlcv/day?limit=30`);
    const j = await r.json();
    const ohlcv = (j?.data?.attributes?.ohlcv_list || []).slice().reverse(); // oldest -> newest
    if (ohlcv.length < 2) {
      drawBacktestChart([], []);
      return;
    }
    const p0 = Number(ohlcv[0][4]);
    const tvl = Math.max(1000, Number(attr.reserve_in_usd || 100000));
    const vol24 = Number(attr.volume_usd?.h24 || 0);
    const baseDailyYield = (vol24 * feeTier) / tvl;

    let cumFees = 0;
    let inRangeDays = 0;
    const lpSeries = [];
    const hodlSeries = [];

    for (let i = 0; i < ohlcv.length; i++) {
      const close = Number(ohlcv[i][4]);
      const dayVol = Number(ohlcv[i][5] || vol24);
      const ratio = close / p0;
      const hodlVal = dep * (0.5 * ratio + 0.5);
      let posVal, inRange, concMult;
      if (rangePct <= 0) {
        posVal = dep * ((2 * Math.sqrt(ratio)) / (1 + ratio));
        inRange = true;
        concMult = 1;
      } else {
        const res = calcClmmRatio(ratio, rangePct);
        posVal = dep * res.valFactor;
        inRange = res.inRange;
        concMult = res.concMult;
      }
      if (inRange) {
        inRangeDays++;
        const dayYield = dayVol > 0 ? Math.min(0.05, (dayVol * feeTier * concMult) / tvl) : baseDailyYield * concMult;
        cumFees += dep * dayYield;
      }
      lpSeries.push(posVal + cumFees);
      hodlSeries.push(hodlVal);
    }

    const finalLp = lpSeries[lpSeries.length - 1];
    const finalHodl = hodlSeries[hodlSeries.length - 1];
    const finalRatio = Number(ohlcv[ohlcv.length - 1][4]) / p0;
    const rawIlPct = calcFullRangeIL(finalRatio) * 100;
    const netDiff = finalLp - finalHodl;
    const inRangePct = Math.round((inRangeDays / ohlcv.length) * 100);

    document.getElementById('kLpVal').textContent = fmtUsd(finalLp);
    document.getElementById('kHodlVal').textContent = fmtUsd(finalHodl);
    document.getElementById('kFees').textContent = `+${fmtUsd(cumFees)}`;
    document.getElementById('kIl').textContent = `${rawIlPct.toFixed(2)}% / ${inRangePct}% in range`;

    const alphaEl = document.getElementById('kNetAlpha');
    alphaEl.textContent = `LP vs HODL: ${netDiff >= 0 ? '+' : ''}${fmtUsd(netDiff)}`;
    alphaEl.style.color = netDiff >= 0 ? '#22c55e' : '#ef4444';

    document.getElementById('btSub').textContent = `Simulated over ${ohlcv.length} real daily candles • TVL ${fmtUsd(tvl)} • 24h Vol ${fmtUsd(vol24)}`;
    drawBacktestChart(lpSeries, hodlSeries);
  } catch (e) {
    document.getElementById('btSub').textContent = 'Failed to load pool OHLCV.';
  }
}

async function loadPools(mint) {
  const status = document.getElementById('poolsStatus');
  const tbody = document.getElementById('poolsBody');
  const feeTier = Number(document.getElementById('feeInp').value || 0.0025);
  status.textContent = `Loading top pools for ${mint.slice(0,8)}...`;
  try {
    const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/solana/tokens/${mint}/pools?page=1`);
    const j = await r.json();
    currentPools = (j?.data || []).slice(0, 10);
    if (!currentPools.length) {
      tbody.innerHTML = '<tr><td colspan="4" class="muted">No pools found for this token.</td></tr>';
      return;
    }
    tbody.innerHTML = currentPools.map((p, idx) => {
      const a = p.attributes || {};
      const tvl = Number(a.reserve_in_usd || 0);
      const vol = Number(a.volume_usd?.h24 || 0);
      const apr = tvl > 0 ? ((vol * feeTier * 365) / tvl) * 100 : 0;
      const dex = p.relationships?.dex?.data?.id || 'dex';
      return `<tr class="pool-row ${idx === 0 ? 'active' : ''}" data-idx="${idx}">
        <td><b>${a.name || ''}</b><br><span class="muted" style="font-size:11px">${dex}</span></td>
        <td>${fmtUsd(tvl)}</td>
        <td>${fmtUsd(vol)}</td>
        <td style="color:#22c55e;font-weight:700">${apr.toFixed(1)}%</td>
      </tr>`;
    }).join('');
    tbody.querySelectorAll('.pool-row').forEach(row => {
      row.addEventListener('click', () => {
        tbody.querySelectorAll('.pool-row').forEach(x => x.classList.remove('active'));
        row.classList.add('active');
        backtestPool(currentPools[Number(row.getAttribute('data-idx'))]);
      });
    });
    status.textContent = `Found ${currentPools.length} active Solana pools via CoinGecko/GeckoTerminal.`;
    backtestPool(currentPools[0]);
  } catch (e) {
    status.textContent = 'Error loading pools.';
  }
}

document.getElementById('loadPoolsBtn').addEventListener('click', () => {
  const m = document.getElementById('mintInp').value.trim();
  if (m) loadPools(m);
});
['depInp', 'feeInp', 'rangeInp'].forEach(id => {
  document.getElementById(id).addEventListener('change', () => {
    if (activePool) backtestPool(activePool);
  });
});
document.querySelectorAll('.pill').forEach(el => {
  el.addEventListener('click', () => {
    const m = el.getAttribute('data-mint');
    document.getElementById('mintInp').value = m;
    loadPools(m);
  });
});
document.getElementById('connectBtn').addEventListener('click', async () => {
  const provider = window.solana || window.phantom?.solana || window.solflare;
  const badge = document.getElementById('walletBadge');
  if (!provider) {
    badge.textContent = 'No wallet extension found in browser';
    return;
  }
  try {
    const resp = await provider.connect();
    const addr = resp.publicKey.toString();
    const r = await fetch('https://api.mainnet-beta.solana.com', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [addr] })
    }).then(x => x.json());
    const sol = ((r?.result?.value || 0) / 1e9).toFixed(3);
    badge.textContent = `Connected: ${addr.slice(0,4)}...${addr.slice(-4)} (${sol} SOL)`;
  } catch { badge.textContent = 'Wallet connect cancelled'; }
});

loadPools(document.getElementById('mintInp').value.trim());
