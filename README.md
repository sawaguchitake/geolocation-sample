# Geolocation API サンプル

ブラウザの [Geolocation API](https://developer.mozilla.org/ja/docs/Web/API/Geolocation_API) (`navigator.geolocation`) を使い、
`watchPosition()` で位置情報を**連続監視**するサンプルです。
位置が更新されるたびに `GeolocationPosition` の**全項目**を 1 行ずつテーブルに追記します。

プレーンな HTML / CSS / JavaScript のみで、ビルドや依存パッケージは不要です。

## ファイル構成

```
geolocation-sample/
├── index.html   # 画面（ボタン + テーブル + ステータス表示）
├── style.css    # スタイル
├── app.js       # watchPosition の制御・行追記・エラー処理
└── README.md    # このファイル
```

## 起動方法

Geolocation API は**セキュアコンテキスト（HTTPS または localhost）必須**です。
`index.html` を `file://` で直接開くと、多くのブラウザで位置情報がブロックされます。
そのため `localhost` 経由で配信してください。

このディレクトリで次のいずれかを実行します（ポート: **23080**）。

```bash
# Python がある場合
python -m http.server 23080

# Node.js がある場合
npx serve -l 23080
```

ブラウザで <http://localhost:23080/> を開きます。

## 使い方

1. ページを開き、ブラウザの位置情報の利用許可を**許可**します。
2. **監視開始** … `watchPosition()` を開始します。位置が取得されるたびにテーブルへ 1 行追記されます（最新行がハイライトされます）。
3. **監視停止** … `clearWatch()` で監視を止めます。再度「監視開始」で再開できます。
4. **行をクリア** … 取得済みの行をすべて消去します。

## 取得・表示する項目（`GeolocationPosition`）

| 列         | プロパティ                | 内容                                       | 単位  |
| ---------- | ------------------------- | ------------------------------------------ | ----- |
| #          | （連番）                  | レコード番号                               | -     |
| 取得時刻   | `timestamp`               | 測位時刻                                   | -     |
| 緯度       | `coords.latitude`         | 緯度                                       | 度    |
| 経度       | `coords.longitude`        | 経度                                       | 度    |
| 位置精度   | `coords.accuracy`         | 緯度・経度の精度                           | m     |
| 高度       | `coords.altitude`         | 海抜高度                                   | m     |
| 高度精度   | `coords.altitudeAccuracy` | 高度の精度                                 | m     |
| 進行方位   | `coords.heading`          | 進行方向（北 = 0、時計回り）               | 度    |
| 速度       | `coords.speed`            | 移動速度                                   | m/s   |

値が取得できない項目は `–`（ハイフン）で表示されます。

## 注意点

- **高度・高度精度・進行方位・速度**はデバイス／環境に依存します。
  PC（Wi-Fi 測位）では多くが `–`（`null`）になり、スマートフォンの GPS では値が入りやすくなります。
  特に `heading` と `speed` は端末が移動している間のみ値が得られることが多いです。
- 初回アクセス時にブラウザの位置情報許可ダイアログが表示されます。拒否すると `PERMISSION_DENIED` エラーになります。
- `enableHighAccuracy: true` を指定しているため、対応端末では高精度測位（GPS 等）が要求されます。
