# Shindo Viewer

Ranrog Lite を参考に、ブラウザーで動作する地震情報・震度監視Webアプリを開発するプロジェクトです。独自の画面・コードで実装し、元ソフトウェアの実行ファイルや同梱素材は複製しません。

## Stack

- Vite
- TypeScript
- Material Web
- GitHub Pages

## Data sources

- [Wolfx Open API](https://wolfx.jp/docs/open-api): 気象庁の緊急地震速報、地震情報、津波情報を取得します。速報は参考表示であり、公式の警報・避難情報を置き換えません。
- [P2P地震情報 JSON API v2](https://www.p2pquake.com/develop/json_api_v2/): 地震情報・津波予報・ユーザーの地震感知情報とその解析結果を取得します。緊急地震速報の情報は配信品質等の保証がないため、このアプリでは警報表示の主系統にしません。
- [OpenStreetMap](https://www.openstreetmap.org/copyright): 震源マップの背景地図。地図上に帰属表示を行い、タイルの利用条件に従います。

## Project principles

- データ取得と画面表示を分離し、データソースごとに独立したアダプターを設ける。
- 出所と接続状態を画面に表示する。
- データソースを独立アダプター化し、取得方式や接続先を画面表示から切り離す。
- 実際に取得したデータだけを表示し、未接続機能を動作しているように見せない。
- リアルタイム震度の表示レイヤーと数値データプロバイダーのインターフェースを分離する。数値フィードは接続先とデータ形式が確定した時点で個別アダプターとして追加する。
- 震源マップと観測点別リアルタイム震度は別レイヤーとして扱う。
- 地震・津波情報は参考表示です。災害時は気象庁・自治体等の公式情報を優先してください。

## Realtime intensity status

- The map layer and provider interface are prepared, but no realtime station-value feed is connected yet.
- NIED's current [Kyoshin Monitor usage guidance](https://www.kyoshin.bosai.go.jp/ja/about_kmoni/) asks users not to extract individual station values from monitor colors and publish or redistribute the processed values. This project does not use image-color extraction.
- A [2023 NIED technical presentation](https://www.data.jma.go.jp/eqev/data/study-panel/eew-hyoka/r01/shiryou3-2.pdf#page=8) describes a numerical Web API for observation values by time and station code. It does not provide a current public endpoint or general access instructions, so the provider remains disconnected pending a verified access route.
- The [JMA high-frequency XML feed](https://xml.kishou.go.jp/xmlpull) is a public PULL feed updated every minute. It distributes JMA bulletins, not continuous one-second station measurements, so it is not treated as a substitute for realtime intensity.
- The Qiita article [強震モニタの画像から震度と地点を特定するまで](https://qiita.com/ingen084/items/7e91f8da2996972ac586) is retained as a technical reference for observation-point coordinate matching and color-table concepts. The article notes that its legacy smartphone API is not recommended; this project does not depend on that API or implement extraction and redistribution of station values from KMONI imagery.
- The app links to the [official KMONI viewer](https://www.kmoni.bosai.go.jp/) for the public GitHub Pages build.
- The KMONI GIF preview is included in both the local Vite development environment and the public GitHub Pages build. It reads the latest timestamp from KMONI's `latest.json` endpoint and displays the original `jma_s` (realtime intensity) or `acmap_s` (maximum acceleration) GIF directly from the NIED host. It does not proxy, store, decode, or redistribute the image. Because GitHub Pages is public, anyone who can access the site can also view this preview.
- These image URLs are service-internal endpoints rather than a documented public numerical-data API. NIED's [KMONI usage guidance](https://www.kyoshin.bosai.go.jp/ja/about_kmoni/) should be checked before changing how the content is used. The preview does not extract observation-point values from image colors.

## Progressive Web App

- The app includes a web manifest, an install action when the browser supports it, and a service worker.
- The service worker caches the app shell and same-origin built assets so the interface can reopen offline after the app has been loaded online.
- External data feeds and OpenStreetMap tiles are not cached. Offline use therefore does not provide current earthquake data or offline map tiles.
- The service worker does not keep the app running after it is closed and does not provide background monitoring or push alerts.

## Development

```sh
npm install
npm run dev
npm run build
```

GitHub Pages is deployed from the `main` branch using GitHub Actions.


## Community shaking reports

- P2P API code 9611 provides evaluation results for user-submitted shaking reports. The app displays the report count, the API's precision metric, and its last evaluation update time.
- This is a community report signal. It is not a KMONI station measurement, an official JMA seismic intensity announcement, or an earthquake probability.
- The initial history lookup uses the documented `codes=9611` filter, and subsequent updates arrive through the existing P2P WebSocket connection.
