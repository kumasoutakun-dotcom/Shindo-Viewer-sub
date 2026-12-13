# Shindo Viewer

Ranrog Lite を参考に、ブラウザーで動作する地震情報・震度監視Webアプリを開発するプロジェクトです。独自の画面・コードで実装し、元ソフトウェアの実行ファイルや同梱素材は複製しません。

## Stack

- Vite
- TypeScript
- Material Web
- GitHub Pages

## Data sources

- [Wolfx Open API](https://wolfx.jp/docs/open-api): 気象庁の緊急地震速報、地震情報、津波情報を取得します。速報は参考表示であり、公式の警報・避難情報を置き換えません。
- [P2P地震情報 JSON API v2](https://www.p2pquake.com/develop/json_api_v2/): 地震情報・津波予報・ユーザーの地震感知情報を取得します。緊急地震速報の情報は配信品質等の保証がないため、このアプリでは警報表示の主系統にしません。
- [OpenStreetMap](https://www.openstreetmap.org/copyright): 震源マップの背景地図。地図上に帰属表示を行い、タイルの利用条件に従います。

## Project principles

- データ取得と画面表示を分離し、データソースごとに独立したアダプターを設ける。
- 出所と接続状態を画面に表示する。
- データソースの利用条件を確認し、問題がある接続は個別に無効化できる構成にする。
- 実際に取得したデータだけを表示し、未接続機能を動作しているように見せない。
- 強震モニタのコンテンツは、防災科研の利用条件に従い、画像から観測点ごとの色を抽出・再配信しない。利用条件上認められる方法が確認できない限り、強震モニタ自体は公式サイトへのリンクで案内する。
- 震源マップは気象庁の地震情報に含まれる震源座標を表示するもので、強震モニタの観測点別リアルタイム震度ではない。
- 地震・津波情報は参考表示です。災害時は気象庁・自治体等の公式情報を優先してください。

## Development

```sh
npm install
npm run dev
npm run build
```

GitHub Pages is deployed from the `main` branch using GitHub Actions.
