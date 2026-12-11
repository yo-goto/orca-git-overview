# DESIGN

Git Overview のパネル（`panel/`）と diff エディタ（`editor/`）の見た目と操作の方針。型やテストで確かめられることはそちらに任せ、ここにはコードから読み取りにくい意図だけを書く。

## 前提

- パネルは Orca の右サイドバーに出る。幅は 300〜400px ほどで、高さも他のパネルと分け合う
- 一度に見たいのは「どの repo に何が起きているか」。1行に repo やファイル1つを置き、状態は小さなバッジと色で示す
- dark と light の両方で使う。Orca のテーマが変わると、パネルは読み直されずに CSS 変数だけが置き換わる

## 原則

- 情報を詰める。余白や文字の大きさは `panel/style.ts` の `--text-*`・`--radius*` から選び、新しい値を足さない
- 色は状態の意味で選ぶ。成功 `--c-ok`、注意 `--c-warn`、情報 `--c-info`、危険 `--c-danger`、衝突 `--c-conflict`。light 用の値は `:root[data-theme='light']` で上書きする
- 面と線は Orca の `--orca-background`・`--orca-foreground` から `color-mix` で作る（`--surface`、`--line`、`--hover`、`--sel`、`--dim`）。テーマに合わせて自動で変わる
- アクセント（`--accent`）は Orca の `--orca-primary` に任せる。既定のテーマでは白黒で、Orca 自身の UI と同じ見え方になる。独自の青などに固定しない
- 角丸は `--radius`（6px）を使い、Orca の `--orca-radius`（既定 10px）は使わない。詰めた行や小さいボタンには丸すぎるため
- データを読む画面は、読み込み中・失敗・空を区別して見せる。状態は `core/remote.ts` の `Remote<T>` で持ち、`remoteView` で描く
  - 再読み込みの間は前の内容を出し続ける（ちらつかせない）
  - 最初の読み込みの失敗はタブの中に、再読み込みの失敗はヘッダーに出す
- 操作の結果はその場で見せる。失敗したら理由を文で出し、黙って何もしない状態にしない

## 操作とアクセシビリティ

- アイコンだけのボタンは `iconBtn`（行の中は `rowBtn`）で作る。`title` と `aria-label` に同じ説明が入る
- クリックできる行は `h` に `onclick` を渡して作る。`role="button"`、`tabIndex`、Enter と Space での操作が付く
- tooltip は `title` 属性で書く。Orca のパネルでは標準の `title` が出ないので、`panel/tooltip.ts` が拾って表示する

## Do / Don't

| Do | Don't |
|---|---|
| 色はトークン（`var(--c-ok)` など）で書く | `color:#f00` のように直接書く（`tests/tokens.test.ts` が落ちる） |
| 新しい色が要るなら `:root` に意味の名前で足し、light の値も決める | dark だけを見て決める |
| tooltip は `title` 属性で付ける | 独自の tooltip の仕組みを別に作る |
| 新しい状態の画面を作ったら、プレビューのシナリオ（`tools/preview/fixtures.ts`）を足す | 正常系の画面だけを見て終える |
| オブジェクト型を含むユニオンは1行に1メンバーで書く（lint の `local/multiline-union`） | 状態を複数のフラグの組み合わせで持つ |

## 例外

- グラフの線の配色（`core/graph/layout.ts`）とファイルアイコンの配色（`core/fileicon/data.ts`）は、色そのものがデータなのでトークンにしない

## 確認のしかた

- 見た目は `nu scripts/preview.nu <worktree名> --shots <dir>` で dark / light を撮って見る
- 見た目を変えない変更は、前後の `--styles` が一致することを確かめる
- Orca のテーマ変数を使う変更は、プレビューに加えて実物の Orca でも見る（`tools/preview/fake-orca.ts` の値は、パネルが使う変数だけ Orca の既定のテーマに合わせてある）
