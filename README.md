# Solana LP Position Planner & DEX Pool Backtester

**Live Web App:** https://driftwork-dev.github.io/solana-lp-planner/

Compare Raydium, Orca, and Meteora liquidity pools side-by-side and backtest Full-Range AMM vs. Concentrated Liquidity (CLMM) positions against **real historical Solana pool OHLCV & volume** before committing capital.

## How CoinGecko API Is Used
- **Solana Pool Discovery (`/onchain/networks/solana/tokens/{mint}/pools`)**: Fetches top pools across Raydium, Orca, Meteora, and PumpSwap with real TVL (`reserve_in_usd`), 24h volume, and base/quote token prices.
- **Historical Pool OHLCV Backtesting (`/onchain/networks/solana/pools/{pool}/ohlcv/day`)**: Pulls 30-day daily OHLCV candles to simulate exact price-path Impermanent Loss, time-in-range %, estimated swap fee accrual, and Net LP PnL vs. 50/50 HODL.

## How Solana Is Used
- **Wallet Connect & SOL/SPL Balance Check**: Connect Phantom/Solflare (or inspect any Solana address via Mainnet JSON-RPC `getBalance` + `getTokenAccountsByOwner`) to size LP deposits directly from your wallet.
- **DEX-Native Pool Analytics**: Evaluates active pools across Solana AMMs/CLMMs (Raydium, Orca Whirlpools, Meteora DLMM).

## Setup
Open `docs/index.html` locally with any static server (`npx serve docs`) or visit the live deployment at https://driftwork-dev.github.io/solana-lp-planner/.

## Screenshots
![SOL Pool Backtest](docs/screenshot-sol.png)
![JUP CLMM Backtest](docs/screenshot-jup.png)
