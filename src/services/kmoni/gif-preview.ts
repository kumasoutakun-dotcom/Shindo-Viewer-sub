type KmoniImageKind = 'jma_s' | 'acmap_s';

interface KmoniGifPreviewElements {
  image: HTMLImageElement;
  badge: HTMLElement;
  message: HTMLElement;
  updatedAt: HTMLElement;
  refreshButton: HTMLButtonElement;
  intensityTab: HTMLButtonElement;
  accelerationTab: HTMLButtonElement;
}

const REFRESH_INTERVAL_MS = 2_000;
const MAX_LOOKBACK_SECONDS = 20;
const IMAGE_BASE_URL = 'https://www.lmoni.bosai.go.jp/img_svr/data/map_img/RealTimeImg/';

function getJstTimestamp(offsetSeconds = 0): string {
  // Calculate in JST regardless of the device's configured time zone.
  const date = new Date(Date.now() + 9 * 60 * 60 * 1000 + offsetSeconds * 1000);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  const hour = String(date.getUTCHours()).padStart(2, '0');
  const minute = String(date.getUTCMinutes()).padStart(2, '0');
  const second = String(Math.floor(date.getUTCSeconds() / 2) * 2).padStart(2, '0');
  return `${year}${month}${day}${hour}${minute}${second}`;
}

function formatTimestamp(timestamp: string): string {
  return `${timestamp.slice(0, 4)}/${timestamp.slice(4, 6)}/${timestamp.slice(6, 8)} ${timestamp.slice(8, 10)}:${timestamp.slice(10, 12)}:${timestamp.slice(12, 14)}`;
}

function imageUrl(timestamp: string, kind: KmoniImageKind): string {
  const day = timestamp.slice(0, 8);
  return `${IMAGE_BASE_URL}${kind}/${day}/${timestamp}.${kind}.gif`;
}

function timestampAgeSeconds(timestamp: string): number {
  const date = new Date(
    Date.UTC(
      Number(timestamp.slice(0, 4)),
      Number(timestamp.slice(4, 6)) - 1,
      Number(timestamp.slice(6, 8)),
      Number(timestamp.slice(8, 10)) - 9,
      Number(timestamp.slice(10, 12)),
      Number(timestamp.slice(12, 14)),
    ),
  );
  return Math.max(0, (Date.now() - date.getTime()) / 1000);
}

export class KmoniGifPreview {
  private timer: number | null = null;
  private loading = false;
  private displayedTimestamp: string | null = null;
  private imageKind: KmoniImageKind = 'jma_s';
  private requestId = 0;

  private readonly handleRefresh = () => {
    void this.refresh(true);
  };

  private readonly handleIntensity = () => {
    this.selectImageKind('jma_s');
  };

  private readonly handleAcceleration = () => {
    this.selectImageKind('acmap_s');
  };

  constructor(private readonly elements: KmoniGifPreviewElements) {}

  start(): void {
    if (this.timer !== null) return;

    this.elements.refreshButton.addEventListener('click', this.handleRefresh);
    this.elements.intensityTab.addEventListener('click', this.handleIntensity);
    this.elements.accelerationTab.addEventListener('click', this.handleAcceleration);

    void this.refresh();
    this.timer = window.setInterval(() => void this.refresh(), REFRESH_INTERVAL_MS);
  }

  stop(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }

    this.requestId += 1;
    this.elements.refreshButton.removeEventListener('click', this.handleRefresh);
    this.elements.intensityTab.removeEventListener('click', this.handleIntensity);
    this.elements.accelerationTab.removeEventListener('click', this.handleAcceleration);
  }

  private selectImageKind(kind: KmoniImageKind): void {
    if (this.imageKind === kind) return;
    this.imageKind = kind;

    const intensitySelected = kind === 'jma_s';
    this.elements.intensityTab.setAttribute('aria-pressed', String(intensitySelected));
    this.elements.accelerationTab.setAttribute('aria-pressed', String(!intensitySelected));
    this.elements.image.alt = intensitySelected
      ? '防災科研KMONIのリアルタイム震度画像'
      : '防災科研KMONIの最大加速度画像';

    void this.refresh(true);
  }

  private async refresh(force = false): Promise<void> {
    if (this.loading && !force) return;
    this.loading = true;
    const requestId = ++this.requestId;
    this.setStatus('画像確認中', '2秒間隔で最新のGIF画像を確認しています。');

    try {
      // Kwatch constructs the GIF path from JST rounded down to an even second.
      // The newest frame may not be published yet, so check a few preceding frames.
      for (let age = 0; age <= MAX_LOOKBACK_SECONDS; age += 2) {
        if (requestId !== this.requestId) return;
        const timestamp = getJstTimestamp(-age);
        if (timestamp === this.displayedTimestamp && !force) {
          this.updateFreshnessStatus(timestamp);
          return;
        }

        const loaded = await this.probeImage(imageUrl(timestamp, this.imageKind));
        if (requestId !== this.requestId) return;
        if (!loaded) continue;

        this.elements.image.src = imageUrl(timestamp, this.imageKind);
        this.elements.image.hidden = false;
        this.elements.message.hidden = true;
        this.displayedTimestamp = timestamp;
        this.elements.updatedAt.textContent = formatTimestamp(timestamp);
        this.updateFreshnessStatus(timestamp);
        return;
      }

      this.setStatus('画像取得エラー', '直近20秒分のGIFを確認しましたが、表示できる画像がありません。', true);
    } finally {
      if (requestId === this.requestId) this.loading = false;
    }
  }

  private probeImage(url: string): Promise<boolean> {
    return new Promise((resolve) => {
      const probe = new Image();
      const timeout = window.setTimeout(() => {
        probe.src = '';
        resolve(false);
      }, 3_000);
      probe.onload = () => {
        window.clearTimeout(timeout);
        resolve(true);
      };
      probe.onerror = () => {
        window.clearTimeout(timeout);
        resolve(false);
      };
      probe.referrerPolicy = 'no-referrer';
      probe.src = url;
    });
  }

  private updateFreshnessStatus(timestamp: string): void {
    const age = timestampAgeSeconds(timestamp);
    if (age > MAX_LOOKBACK_SECONDS) {
      this.setStatus('更新遅延', '表示画像の時刻が現在より20秒以上前です。', true);
      return;
    }

    this.setStatus('取得済み', 'KMONIのGIF画像を直接表示しています。');
  }

  private setStatus(label: string, message: string, warning = false): void {
    this.elements.badge.textContent = label;
    this.elements.badge.className = `status-label ${warning ? 'warning' : 'muted'}`;
    this.elements.message.textContent = message;
    this.elements.message.hidden = !warning && this.elements.image.hidden;
  }
}
