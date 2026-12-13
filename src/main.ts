import '@material/web/all.js';
import './style.css';

const app = document.querySelector<HTMLDivElement>('#app');

if (!app) {
  throw new Error('Application root element was not found.');
}

app.innerHTML = `
  <header class="top-app-bar">
    <div class="brand">
      <div class="brand-mark" aria-hidden="true">震</div>
      <div>
        <div class="brand-title">Shindo Viewer</div>
        <div class="brand-subtitle">EARTHQUAKE MONITOR</div>
      </div>
    </div>
    <div class="connection-status"><span class="status-dot"></span> 接続待機中</div>
  </header>

  <main class="dashboard">
    <section class="welcome">
      <div>
        <p class="eyebrow">REAL-TIME EARTHQUAKE INFORMATION</p>
        <h1>地震の状況を、ひと目で。</h1>
        <p class="welcome-copy">地震情報・緊急地震速報・リアルタイム震度をまとめて確認できます。</p>
      </div>
      <div class="clock" id="clock">--:--:--</div>
    </section>

    <section class="alert-panel panel" aria-labelledby="alert-title">
      <div class="section-heading">
        <div>
          <p class="eyebrow">EARLY WARNING</p>
          <h2 id="alert-title">緊急地震速報</h2>
        </div>
        <span class="status-label">待機中</span>
      </div>
      <p class="empty-state">現在、表示する緊急地震速報はありません。</p>
    </section>

    <div class="content-grid">
      <section class="panel map-panel" aria-labelledby="map-title">
        <div class="section-heading">
          <div>
            <p class="eyebrow">SEISMIC INTENSITY</p>
            <h2 id="map-title">震度マップ</h2>
          </div>
          <span class="status-label muted">データ未接続</span>
        </div>
        <div class="map-placeholder">
          <div class="map-grid" aria-hidden="true"></div>
          <div class="map-message">
            <span class="map-symbol" aria-hidden="true">◎</span>
            <strong>観測データの接続準備中</strong>
            <span>データソースを設定すると、ここに震度情報を表示します。</span>
          </div>
        </div>
        <div class="map-legend">
          <span><i class="legend-dot intensity-1"></i> 震度1</span>
          <span><i class="legend-dot intensity-2"></i> 震度2</span>
          <span><i class="legend-dot intensity-3"></i> 震度3</span>
          <span><i class="legend-dot intensity-4"></i> 震度4</span>
          <span><i class="legend-dot intensity-5"></i> 震度5弱以上</span>
        </div>
      </section>

      <div class="side-column">
        <section class="panel info-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">EARTHQUAKE</p>
              <h2>最新の地震情報</h2>
            </div>
          </div>
          <p class="empty-state compact">地震情報を取得していません。</p>
        </section>
        <section class="panel info-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">TSUNAMI</p>
              <h2>津波情報</h2>
            </div>
          </div>
          <p class="empty-state compact">津波情報を取得していません。</p>
        </section>
        <section class="panel info-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">SYSTEM</p>
              <h2>システム状態</h2>
            </div>
          </div>
          <ul class="source-list">
            <li><span>地震情報</span><span class="source-pending">未接続</span></li>
            <li><span>緊急地震速報</span><span class="source-pending">未接続</span></li>
            <li><span>強震モニタ</span><span class="source-pending">未接続</span></li>
          </ul>
        </section>
      </div>
    </div>
    <footer>Shindo Viewer <span>初期開発版 · 0.1.0</span></footer>
  </main>
`;

const clock = document.querySelector<HTMLDivElement>('#clock');
const updateClock = () => {
  if (clock) {
    clock.textContent = new Intl.DateTimeFormat('ja-JP', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date());
  }
};

updateClock();
window.setInterval(updateClock, 1000);
