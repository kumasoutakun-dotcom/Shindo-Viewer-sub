import '@material/web/all.js';
import './style.css';
import { initializePwa } from './services/pwa';
import { AppStore } from './services/store';
import { WolfxClient } from './services/wolfx/client';
import { P2PQuakeClient } from './services/p2pquake/client';
import { EarthquakeMap } from './components/earthquake-map';
import { KmoniGifPreview } from './services/kmoni/gif-preview';
import { loadKmoniObservationPoints } from './services/kmoni/observation-points';
import type { KmoniObservationPoint } from './services/kmoni/observation-points';
import type {
  AppState,
  ConnectionState,
  EewEvent,
  QuakeEvent,
  SourceStatus,
  TsunamiSnapshot,
} from './services/types';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('Application root element was not found.');

app.innerHTML = `
  <header class="top-app-bar">
    <div class="brand">
      <div class="brand-mark" aria-hidden="true">震</div>
      <div>
        <div class="brand-title">Shindo Viewer</div>
        <div class="brand-subtitle">EARTHQUAKE MONITOR</div>
      </div>
    </div>
    <div class="header-right">
      <button id="install-app-button" class="install-button" type="button" hidden>アプリをインストール</button>
      <div class="connection-pill" id="wolfx-header"><span class="status-dot"></span> Wolfx 接続中</div>
      <div class="connection-pill" id="p2p-header"><span class="status-dot"></span> P2P 接続中</div>
      <div class="clock" id="clock">--:--:--</div>
    </div>
  </header>

  <main class="dashboard">
    <section class="welcome">
      <div>
        <p class="eyebrow">REAL-TIME EARTHQUAKE INFORMATION</p>
        <h1>地震の状況を、ひと目で。</h1>
        <p class="welcome-copy">緊急地震速報・地震情報・津波情報をリアルタイムに確認します。</p>
      </div>
      <div class="live-indicator"><span class="pulse"></span> LIVE DATA</div>
    </section>

    <section class="alert-panel panel" id="eew-panel" aria-labelledby="alert-title">
      <div class="section-heading">
        <div>
          <p class="eyebrow">EARLY EARTHQUAKE WARNING · WOLFX</p>
          <h2 id="alert-title">緊急地震速報</h2>
        </div>
        <span class="status-label" id="eew-badge">待機中</span>
      </div>
      <div id="eew-content" class="empty-state">
        速報データを取得しています。接続状態を確認してください。
      </div>
      <p class="source-note">速報データはWolfx API経由の参考表示です。公式の警報・避難情報を必ず優先してください。</p>
    </section>

    <div class="content-grid">
      <section class="panel map-panel" aria-labelledby="map-title">
        <div class="section-heading">
          <div>
            <p class="eyebrow">EARTHQUAKE HYPOCENTERS</p>
            <h2 id="map-title">震源マップ</h2>
          </div>
          <div class="map-heading-tools">
            <span class="status-label muted" id="kmoni-station-status">観測点情報を取得中</span>
            <span class="status-label muted" id="kmoni-map-color-status">画像色取得待機中</span>
            <button
              class="station-toggle-button"
              id="toggle-kmoni-stations"
              type="button"
              aria-pressed="false"
              disabled
            >観測点を表示</button>
          </div>
        </div>
        <div class="epicenter-map" id="epicenter-map" role="application" aria-label="最新の地震情報に含まれる震源位置の地図"></div>
        <div class="map-legend">
          <span><i class="legend-dot intensity-1"></i> 震度1</span>
          <span><i class="legend-dot intensity-2"></i> 震度2</span>
          <span><i class="legend-dot intensity-3"></i> 震度3</span>
          <span><i class="legend-dot intensity-4"></i> 震度4</span>
          <span><i class="legend-dot intensity-5"></i> 震度5弱</span>
          <span><i class="legend-dot intensity-6"></i> 震度6弱</span>
          <span><i class="legend-dot intensity-7"></i> 震度7</span>
          <span><i class="legend-dot station-knet"></i> K-NET</span>
          <span><i class="legend-dot station-kiknet"></i> KiK-net</span>
          <span><i class="legend-dot station-unknown"></i> 種別不明</span>
        </div>
        <p class="map-caption">大きな丸印は地震情報の震源座標です。小さな点は観測点の位置です。通常はK-NET／KiK-netの種別色で表示し、ローカル開発環境でKMONI画像色を取得できた場合は、その色を地図上の各地点に反映します。画像色は参考表示であり、公式の震度数値ではありません。地図 © OpenStreetMap contributors。</p>
      </section>

      <div class="side-column">
        <section class="panel info-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">EARTHQUAKE INFORMATION</p>
              <h2>最新の地震情報</h2>
            </div>
            <span class="count-label" id="quake-count">0件</span>
          </div>
          <div id="quake-list" class="quake-list">
            <p class="empty-state compact">地震情報を取得しています。</p>
          </div>
        </section>

        <section class="panel info-panel tsunami-panel" id="tsunami-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">TSUNAMI INFORMATION</p>
              <h2>津波情報</h2>
            </div>
            <span class="status-label muted" id="tsunami-badge">未取得</span>
          </div>
          <div id="tsunami-content" class="empty-state compact">
            津波情報を取得しています。
          </div>
        </section>

        <section class="panel info-panel userquake-panel" aria-labelledby="userquake-title">
          <div class="section-heading">
            <div>
              <p class="eyebrow">COMMUNITY SHAKING REPORTS · P2P</p>
              <h2 id="userquake-title">地震感知情報</h2>
            </div>
            <span class="status-label muted" id="userquake-badge">未取得</span>
          </div>
          <div id="userquake-content" class="empty-state compact">
            P2P地震情報の感知報告の解析結果を取得しています。
          </div>
          <p class="source-note">
            P2P参加者による感知報告の集計です。KMONIの観測点データ、気象庁発表の震度、地震発生確率ではありません。
          </p>
        </section>

        <section class="panel info-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">DATA CONNECTIONS</p>
              <h2>データソース</h2>
            </div>
          </div>
          <ul class="source-list" id="source-list"></ul>
          <p class="source-note">接続中でも、情報の網羅性・遅延の有無・安全性を保証するものではありません。</p>
        </section>

        <section class="panel info-panel kmoni-panel" aria-labelledby="kmoni-title">
          <div class="section-heading">
            <div>
              <p class="eyebrow">NIED · OFFICIAL MONITOR</p>
              <h2 id="kmoni-title">強震モニタ（KMONI）</h2>
            </div>
            <span class="status-label muted">公式サイト</span>
          </div>
          <p class="kmoni-description">
            防災科研が公開する、日本全国の現在の揺れを確認できる公式モニタです。
          </p>
          <a
            class="external-link-button"
            href="https://www.kmoni.bosai.go.jp/"
            target="_blank"
            rel="noopener noreferrer"
          >KMONI公式画面を開く <span aria-hidden="true">↗</span></a>
          <div class="kmoni-gif-preview" aria-label="個人用KMONI画像プレビュー">
            <div class="kmoni-preview-heading">
              <div>
                <p class="eyebrow">NIED LIVE IMAGE</p>
                <h3>KMONI GIFプレビュー</h3>
              </div>
              <span class="status-label muted" id="kmoni-preview-badge">起動待ち</span>
            </div>
            <div class="kmoni-preview-toolbar">
              <div class="kmoni-preview-tabs" role="group" aria-label="表示画像">
                <button class="kmoni-preview-tab" id="kmoni-intensity-tab" type="button" aria-pressed="true">リアルタイム震度</button>
                <button class="kmoni-preview-tab" id="kmoni-acceleration-tab" type="button" aria-pressed="false">最大加速度</button>
              </div>
              <div class="kmoni-preview-actions">
                <button class="kmoni-preview-tab" id="kmoni-overlay-toggle" type="button" aria-pressed="true" disabled>観測点を非表示</button>
                <button class="kmoni-refresh-button" id="kmoni-refresh-button" type="button">更新</button>
              </div>
            </div>
            <div class="kmoni-preview-meta">
              <span>データ時刻 <time id="kmoni-preview-time">---</time></span>
              <span id="kmoni-overlay-count">観測点データ取得中</span>
              <span id="kmoni-sampling-status">ローカル環境限定</span>
            </div>
            <div class="kmoni-image-frame">
              <div id="kmoni-image-stage" class="kmoni-image-stage" hidden>
                <img id="kmoni-preview-image" alt="防災科研KMONIの公式画像" />
                <svg
                  id="kmoni-station-overlay"
                  class="kmoni-station-overlay"
                  viewBox="0 0 400 400"
                  preserveAspectRatio="none"
                  role="img"
                  aria-label="K-NETとKiK-netの観測点位置。マーカーをタップすると地点情報を表示します。"
                ></svg>
              </div>
              <p id="kmoni-preview-message">最新時刻を確認しています。</p>
            </div>
            <p id="kmoni-station-detail" class="kmoni-station-detail" aria-live="polite" hidden></p>
            <p class="source-note">
              NIEDの画像を直接表示します。観測点マーカーの画像色取得はローカル開発環境のみで動作し、GitHub Pagesでは実行しません。観測点の位置・画像座標データは <a href="https://github.com/ingen084/kyoshin-monitor-observation-points" target="_blank" rel="noopener noreferrer">ingen084/kyoshin-monitor-observation-points</a> を参照しています（MIT License）。ローカル環境で表示する色は画像から読み取った参考値であり、観測点別の公式数値ではありません。
            </p>
          </div>
        </section>
      </div>
    </div>
    <footer>
      <span>Shindo Viewer · Development Build</span>
      <span>Unofficial viewer · Not an emergency alert service</span>
    </footer>
  </main>
`;

initializePwa();

const store = new AppStore();
let loadedKmoniObservationPoints: KmoniObservationPoint[] = [];
let kmoniGifPreview: KmoniGifPreview | null = null;
const earthquakeMap = new EarthquakeMap('epicenter-map');
earthquakeMap.initialize();

const stationToggle = document.querySelector<HTMLButtonElement>('#toggle-kmoni-stations');
const stationStatus = document.querySelector<HTMLElement>('#kmoni-station-status');
const stationColorStatus = document.querySelector<HTMLElement>('#kmoni-map-color-status');
if (stationColorStatus && !import.meta.env.DEV) {
  stationColorStatus.textContent = '画像色取得はローカル限定';
}
if (stationToggle && stationStatus) {
  stationToggle.addEventListener('click', () => {
    const visible = stationToggle.getAttribute('aria-pressed') !== 'true';
    earthquakeMap.setKmoniStationsVisible(visible);
    stationToggle.setAttribute('aria-pressed', String(visible));
    stationToggle.textContent = visible ? '観測点を非表示' : '観測点を表示';
  });

  const stationController = new AbortController();
  const stationTimeout = window.setTimeout(() => stationController.abort(), 12_000);
  void loadKmoniObservationPoints(stationController.signal)
    .then((points) => {
      loadedKmoniObservationPoints = points;
      kmoniGifPreview?.setObservationPoints(points);
      const count = earthquakeMap.updateKmoniObservationPoints(points);
      stationStatus.textContent = `観測点 ${count.toLocaleString('ja-JP')}地点`;
      stationToggle.disabled = count === 0;
    })
    .catch((error: unknown) => {
      console.warn('KMONI observation points could not be loaded.', error);
      stationStatus.textContent = '観測点情報を取得できません';
      stationToggle.disabled = true;
    })
    .finally(() => window.clearTimeout(stationTimeout));
}

{
  const image = document.querySelector<HTMLImageElement>('#kmoni-preview-image');
  const badge = document.querySelector<HTMLElement>('#kmoni-preview-badge');
  const message = document.querySelector<HTMLElement>('#kmoni-preview-message');
  const updatedAt = document.querySelector<HTMLElement>('#kmoni-preview-time');
  const refreshButton = document.querySelector<HTMLButtonElement>('#kmoni-refresh-button');
  const intensityTab = document.querySelector<HTMLButtonElement>('#kmoni-intensity-tab');
  const accelerationTab = document.querySelector<HTMLButtonElement>('#kmoni-acceleration-tab');
  const stage = document.querySelector<HTMLElement>('#kmoni-image-stage');
  const stationOverlay = document.querySelector<SVGSVGElement>('#kmoni-station-overlay');
  const overlayToggle = document.querySelector<HTMLButtonElement>('#kmoni-overlay-toggle');
  const overlayCount = document.querySelector<HTMLElement>('#kmoni-overlay-count');
  const samplingStatus = document.querySelector<HTMLElement>('#kmoni-sampling-status');
  const stationDetail = document.querySelector<HTMLElement>('#kmoni-station-detail');

  if (
    image && badge && message && updatedAt && refreshButton && intensityTab &&
    accelerationTab && stage && stationOverlay && overlayToggle && overlayCount && samplingStatus && stationDetail
  ) {
    const preview = new KmoniGifPreview({
      image,
      stage,
      badge,
      message,
      updatedAt,
      refreshButton,
      intensityTab,
      accelerationTab,
      stationOverlay,
      overlayToggle,
      overlayCount,
      samplingStatus,
      stationDetail,
    }, (colors) => {
      const count = earthquakeMap.updateKmoniObservationColors(colors);
      if (stationColorStatus) {
        stationColorStatus.textContent = count > 0
          ? `画像色反映 ${count.toLocaleString('ja-JP')}地点`
          : '画像色未取得';
      }
    });
    preview.setObservationPoints(loadedKmoniObservationPoints);
    kmoniGifPreview = preview;
    preview.start();
    window.addEventListener('pagehide', () => preview.stop(), { once: true });
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const replacements: Record<string, string> = {
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    };
    return replacements[character] ?? character;
  });
}

function displayTime(value: string): string {
  if (!value) return '時刻不明';
  return value.replace(/-/g, '/');
}

function statusText(state: ConnectionState): string {
  const values: Record<ConnectionState, string> = {
    connecting: '接続中', connected: '接続済み', disconnected: '切断',
    error: 'エラー',
  };
  return values[state];
}

function renderSource(status: SourceStatus): void {
  const headerId = status.id === 'wolfx' ? 'wolfx-header' : 'p2p-header';
  const header = document.querySelector<HTMLDivElement>(`#${headerId}`);
  if (header) {
    header.className = `connection-pill state-${status.state}`;
    header.innerHTML = `<span class="status-dot"></span> ${escapeHtml(status.label)} ${statusText(status.state)}`;
  }
}

function renderEew(event: EewEvent | null): void {
  const panel = document.querySelector<HTMLElement>('#eew-panel');
  const badge = document.querySelector<HTMLElement>('#eew-badge');
  const content = document.querySelector<HTMLElement>('#eew-content');
  if (!panel || !badge || !content) return;

  if (!event) {
    panel.classList.remove('has-warning', 'has-cancel');
    badge.textContent = '待機中';
    badge.className = 'status-label';
    content.className = 'empty-state';
    content.textContent = '速報データを取得しています。接続状態を確認してください。';
    return;
  }

  const label = event.isCancel ? '取消' : event.isTraining ? '訓練' : event.isWarning ? '警報' : '予報';
  panel.classList.toggle('has-warning', event.isWarning && !event.isCancel);
  panel.classList.toggle('has-cancel', event.isCancel);
  badge.textContent = label;
  badge.className = `status-label ${event.isCancel ? 'cancel' : event.isWarning ? 'warning' : ''}`;

  const areas = event.areas.slice(0, 6).map((area) => `
    <div class="eew-area">
      <span>${escapeHtml(area.name)}</span>
      <strong>${escapeHtml(area.upperIntensity)}${area.lowerIntensity !== '不明' ? `〜${escapeHtml(area.lowerIntensity)}` : ''}</strong>
    </div>
  `).join('');

  content.className = 'eew-content';
  content.innerHTML = `
    <div class="eew-main">
      <div class="eew-place">${escapeHtml(event.hypocenter)}</div>
      <div class="eew-intensity">
        <span>最大予測震度</span>
        <strong>${escapeHtml(event.maxIntensity)}</strong>
      </div>
    </div>
    <div class="eew-meta">
      <span>M ${escapeHtml(event.magnitude)}</span>
      <span>深さ ${escapeHtml(event.depth)} km</span>
      <span>第${event.serial ?? '?'}報</span>
      ${event.isFinal ? '<span>最終報</span>' : ''}
      ${event.isAssumption ? '<span>仮定震源要素</span>' : ''}
    </div>
    <div class="eew-times">
      <span>発表 ${escapeHtml(displayTime(event.issuedAt) || '時刻不明')}</span>
      <span>発生 ${escapeHtml(displayTime(event.originTime) || '時刻不明')}</span>
    </div>
    ${areas ? `<div class="eew-area-list">${areas}</div>` : ''}
    ${event.isTraining ? '<p class="training-note">これは訓練情報です。</p>' : ''}
    ${event.isCancel ? '<p class="cancel-note">気象庁から取消情報が配信されました。</p>' : ''}
  `;
}

function quakeRow(quake: QuakeEvent): string {
  return `
    <button class="quake-row" type="button" data-quake-key="${escapeHtml(quake.canonicalKey)}" aria-label="${escapeHtml(quake.location)}の震源を地図で表示">
      <div class="quake-intensity"><span>${escapeHtml(quake.intensity)}</span></div>
      <div class="quake-details">
        <strong>${escapeHtml(quake.location)}</strong>
        <span>${escapeHtml(displayTime(quake.time))} · M ${escapeHtml(quake.magnitude)} · ${escapeHtml(quake.depth)}</span>
      </div>
      <span class="source-tag source-${quake.source.toLowerCase()}">${quake.source}</span>
    </button>
  `;
}

function renderQuakes(quakes: QuakeEvent[]): void {
  const list = document.querySelector<HTMLElement>('#quake-list');
  const count = document.querySelector<HTMLElement>('#quake-count');
  if (!list || !count) return;
  count.textContent = `${quakes.length}件`;
  list.innerHTML = quakes.length
    ? quakes.slice(0, 9).map(quakeRow).join('')
    : '<p class="empty-state compact">現在、表示できる地震情報はありません。</p>';
}

function tsunamiLevel(level: string): string {
  const levels: Record<string, string> = {
    major_warning: '大津波警報', warning: '津波警報', advisory: '津波注意報',
    forecast: '津波予報', cleared: '解除', none: '津波なし',
    MajorWarning: '大津波警報', Warning: '津波警報', Watch: '津波注意報',
    Unknown: '不明',
  };
  return levels[level] ?? level;
}

function renderTsunami(snapshot: TsunamiSnapshot | null): void {
  const panel = document.querySelector<HTMLElement>('#tsunami-panel');
  const badge = document.querySelector<HTMLElement>('#tsunami-badge');
  const content = document.querySelector<HTMLElement>('#tsunami-content');
  if (!panel || !badge || !content) return;

  if (!snapshot) {
    badge.textContent = '未取得';
    badge.className = 'status-label muted';
    content.textContent = '津波情報を取得しています。';
    return;
  }

  const labels: Record<string, string> = {
    uninitialized: '未取得',
    unknown: '状態不明',
    active: '警報・注意報あり',
    forecast_only: '津波予報',
    cleared: '解除報',
    expired: '期限終了',
    none_reported: '津波なし',
  };
  const expiry = snapshot.validUntil ? Date.parse(snapshot.validUntil) : Number.NaN;
  const trustIsCurrent = snapshot.trusted && Number.isFinite(expiry) && Date.now() < expiry;
  const active = snapshot.status === 'active';
  const uncertain = snapshot.status === 'unknown' || snapshot.status === 'uninitialized' ||
    snapshot.status === 'expired' || !trustIsCurrent;
  const badgeLabel = active && !trustIsCurrent
    ? '前回受信: 警報等あり'
    : !trustIsCurrent && snapshot.status === 'none_reported'
      ? '現況未確認'
      : labels[snapshot.status] ?? '状態不明';
  badge.textContent = badgeLabel;
  badge.className = `status-label ${active ? 'warning' : uncertain ? 'muted' : ''}`;
  panel.classList.toggle('has-warning', active);

  const areas = snapshot.areas.slice(0, 8).map((area) => `
    <div class="tsunami-area">
      <span>${escapeHtml(area.name)}</span>
      <strong>${escapeHtml(tsunamiLevel(area.level))}</strong>
      <small>${area.maxWave ? `予想高さ ${escapeHtml(area.maxWave)}` : ''}</small>
    </div>
  `).join('');

  let note = '';
  if (snapshot.status === 'unknown' || snapshot.status === 'uninitialized') {
    note = '状態を確認できません。津波の危険がないことを意味しません。';
  } else if (snapshot.status === 'expired') {
    note = '情報の有効期限が終了しています。解除を意味しません。最新の公式発表を確認してください。';
  } else if (snapshot.status === 'cleared') {
    note = '解除情報を受信しました。海岸付近では公式の避難・解除情報に従ってください。';
  } else if (!trustIsCurrent && active) {
    note = '前回受信した警報・注意報情報です。信頼期限を過ぎたか、現在の公式状態との照合条件を満たしていません。最新の公式発表を確認してください。';
  } else if (!trustIsCurrent) {
    note = '現在の公式状態との照合条件を確認できません。津波の危険がないことを意味しません。最新の公式発表を確認してください。';
  } else if (snapshot.status === 'none_reported') {
    note = 'API上で「津波なし」と分類された状態です。安全を保証する表示ではありません。';
  }

  content.innerHTML = `
    ${areas || '<p class="empty-inline">表示対象の予報区情報はありません。</p>'}
    ${note ? `<p class="tsunami-note">${escapeHtml(note)}</p>` : ''}
    ${snapshot.issuedAt ? `<p class="updated-time">発表時刻: ${escapeHtml(snapshot.issuedAt)}</p>` : ''}
  `;
}

function renderUserquakeEvaluation(
  evaluation: AppState['userquakeEvaluation'],
): void {
  const badge = document.querySelector<HTMLElement>('#userquake-badge');
  const content = document.querySelector<HTMLElement>('#userquake-content');
  if (!badge || !content) return;

  if (!evaluation) {
    badge.textContent = '未取得';
    badge.className = 'status-label muted';
    content.className = 'empty-state compact';
    content.textContent = 'P2P地震情報の感知報告の解析結果を取得しています。';
    return;
  }

  badge.textContent = evaluation.count > 0 ? '感知報告あり' : '報告なし';
  badge.className = `status-label ${evaluation.count > 0 ? 'warning' : 'muted'}`;

  const confidenceText = `${(evaluation.confidence * 100).toFixed(2)}%`;
  const updated = evaluation.updatedAt || evaluation.evaluatedAt || evaluation.startedAt;
  content.className = 'userquake-content';
  content.innerHTML = `
    <div class="userquake-stats">
      <div class="userquake-stat">
        <strong>${evaluation.count.toLocaleString('ja-JP')}</strong>
        <span>感知報告件数</span>
      </div>
      <div class="userquake-stat">
        <strong>${evaluation.confidence > 0 ? escapeHtml(confidenceText) : '—'}</strong>
        <span>解析の適合率指標</span>
      </div>
    </div>
    ${updated ? `<p class="updated-time">最終評価更新: ${escapeHtml(displayTime(updated))}</p>` : ''}
  `;
}

function renderSources(state: AppState): void {
  const list = document.querySelector<HTMLElement>('#source-list');
  if (!list) return;
  const sources = [state.sources.wolfx, state.sources.p2pquake];
  list.innerHTML = sources.map((source) => `
    <li class="source-item">
      <span class="source-name"><i class="source-indicator state-${source.state}"></i>${escapeHtml(source.label)}</span>
      <span class="source-state state-text-${source.state}">${statusText(source.state)}</span>
      <small>${source.lastMessageAt ? `最終受信 ${new Intl.DateTimeFormat('ja-JP', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(source.lastMessageAt)}` : escapeHtml(source.detail ?? '未受信')}</small>
    </li>
  `).join('');
  sources.forEach(renderSource);
}

function render(state: AppState): void {
  renderEew(state.eew);
  renderQuakes(state.earthquakes);
  earthquakeMap.update(state.earthquakes);
  renderTsunami(state.tsunami);
  renderUserquakeEvaluation(state.userquakeEvaluation);
  renderSources(state);
}

store.subscribe(render);

document.querySelector<HTMLElement>('#quake-list')?.addEventListener('click', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const row = target.closest<HTMLButtonElement>('[data-quake-key]');
  const key = row?.dataset.quakeKey;
  if (!key) return;
  const quake = store.getState().earthquakes.find((item) => item.canonicalKey === key);
  if (quake) earthquakeMap.focus(quake);
});

const wolfx = new WolfxClient({
  onStatus: (status) => store.setSource(status),
  onEew: (event) => store.setEew(event),
  onQuakes: (events) => store.setWolfxQuakes(events),
  onTsunami: (snapshot) => store.setTsunami(snapshot),
});

const p2p = new P2PQuakeClient({
  onStatus: (status) => store.setSource(status),
  onQuake: (quake) => store.addP2PQuake(quake),
  onSeed: (quakes) => store.seedP2PQuakes(quakes),
  onTsunami: (_areas, _cancelled) => {
    // P2P tsunami events are retained as a separate source signal.
    // The displayed national snapshot remains the richer Wolfx/JMA feed.
  },
  onUserquakeEvaluation: (evaluation) => store.setUserquakeEvaluation(evaluation),
  onDetection: () => {
    const current = store.getState().sources.p2pquake;
    store.setSource({
      ...current,
      detail: '緊急地震速報の発表検出を受信',
      lastMessageAt: Date.now(),
    });
  },
});

wolfx.start();
p2p.start();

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
window.setInterval(() => renderTsunami(store.getState().tsunami), 30_000);

window.addEventListener('pagehide', () => {
  wolfx.stop();
  p2p.stop();
});
