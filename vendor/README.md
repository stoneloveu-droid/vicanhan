# Local presentation dependencies
- Chart.js 4.4.0, UMD bundle (MIT; see chart.LICENSE). Loaded only when opening Báo cáo tháng.
- Three.js 0.187.0, bundled from the npm package (MIT; see three.LICENSE). The editable layer is src/wallet-scene.js. To rebuild, install pinned three and esbuild locally and run esbuild src/wallet-scene.js --bundle --minify --format=esm --legal-comments=inline --outfile=wallet-scene.js, then npm run version:assets.
- Both are presentation-only, do not use Firebase or send data, and do not affect how the ledger is calculated.
