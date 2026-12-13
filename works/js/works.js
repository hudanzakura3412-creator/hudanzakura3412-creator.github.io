/* =====================================================================
   MIRA MUSIC — 作品リスト
   ここに1作品ずつ追加していく。上から順に3D空間へ並ぶ。

   title        作品名（英字は太い見出し書体、日本語も可）
   sub          副題・日本語タイトル
   category     'mv'（ミュージックビデオ） / 'anime'（AIアニメ） / 'short'（ショート動画）
   orientation  'landscape'（横型 16:9） / 'portrait'（縦型 9:16）
   year         制作年
   tools        使用ツール
   desc         説明文（1〜2行）
   source       { type:'youtube', id:'動画ID' }  または  { type:'file', src:'assets/xxx.mp4' }
   startAt      再生を始める秒数（ハイライトの頭）。FULLボタンは常に0秒から
   thumb        サムネイル画像（省略時: YouTubeは自動取得 / それ以外は自動生成の仮ポスター）
   preview      3D空間のパネル上で無音ループさせる短いmp4（任意）
   link         外部リンク（省略時: YouTubeのURL）
   placeholder  true で「COMING SOON」の空き枠
   ===================================================================== */
/* 作品リストは js/works-list.js（自動生成）に移した。選定ページ http://localhost:8801/select で選ぶ → tools/build-works.py で作り直す。
   下の説明は works-list.js の各項目の意味。 */

/* 音量（0〜100）。volume = 全画面のシアター、hoverVolume = カーソルを当てたときの再生。
   作品ごとに変えたいときは、その作品に volume: 25 のように書く（両方に効く） */
window.MIRA_CONFIG = {
  volume: 40, hoverVolume: 30,
  // 本編の動画（assets/video/wNN.mp4）を置く別の置き場のURL。空のあいだはサイトと同じ場所から読む。
  // 例: 'https://pub-xxxxxxxx.r2.dev'  → 公開サイトでは https://pub-xxxxxxxx.r2.dev/w45.mp4 を読む（ローカルでは手元のファイルのまま）
  mediaBase: 'https://pub-e6f0d1b194164c3f872e142c656d1fec.r2.dev',  // Cloudflare R2 バケット mira-portfolio（2026-12-02）
};

/* プロフィール・リンク（最後のABOUTに表示） */
window.MIRA_PROFILE = {
  about: 'AIと音楽で映像をつくる。ミュージックビデオ、アニメーション、実験的なAI作品まで。',
  links: [
    { label: 'YouTube', url: 'https://www.youtube.com/@MIRA-Music369' },
    { label: 'X',       url: 'https://x.com/MiraMusic_AI' },
    { label: 'TikTok',  url: 'https://www.tiktok.com/@mira_music369' },
    { label: 'Links / Contact', url: 'https://hudanzakura3412-creator.github.io/links/' },
  ],
};
