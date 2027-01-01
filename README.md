
## みんなと共有する機能（Supabase）
1. Supabase の SQL Editor に `collecta.sql`、続けて `collecta3.sql` を全部貼って Run
2. Authentication → URL Configuration → Redirect URLs に、公開しているアプリのURLを追加
3. `config.js` には URL と publishable キーだけを入れる（secret キーは入れない）

標本は「公開する」を押したものだけが見えます。保管場所と標本番号は公開されません。位置は約10kmまで丸められます。
無料プランの目安は、データベース500MB・写真1GBです。公開は1人300件・写真600枚までにしています。

## 画面
ホーム／標本庫（一覧・分類・まとめ）／図鑑（公開標本の検索・種のページ）／みんな（投稿・同定相談・保存）／研究（測定値の分析・共同プロジェクト）

## 利用者の人数（管理者）
SQL Editor で `collecta4.sql` を実行すると、管理者の「マイページ」に人数が表示されます。
