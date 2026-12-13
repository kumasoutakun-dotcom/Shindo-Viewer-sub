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

const LATEST_URL = 'https://www.kmoni.bosai.go.jp/webservice/server/pros/latest.json';
const REFRESH_INTERVAL_MS = 5_000;
const STALE_AFTER_MS = 45_000;

function extractTimestamp(value: unknown, depth = 0): string | null {
  if (depth > 7 || value === null || value === undefined) return null;

  if (typeof value === 'string' || typeof value === 'number') {
    const digits = String(value).replace(/\D/g, '');
    const match = digits.match(/20\d{12}/);
    return match?.[0] ?? null;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const timestamp = extractTimestamp(item, depth + 1);
      if (timestamp) return timestamp;
    }
    return null;
  }

  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    entries.sort(([left], [right]) => {
      const preferred = (key: string) => /latest|time|date|stamp/i.test(key) ? 0 : 1;
      return preferred(left) - preferred(right);
    });

    for (const [, item] of entries) {
      const timestamp = extractTimestamp(item, depth + 1);
      if (timestamp) return timestamp;
    }
  }

  return null;
}

function timestampToDate(timestamp: string): Date {
  return new Date(
    Number(timestamp.slice(0, 4)),
    Number(timestamp.slice(4, 6)) - 1,
    Number(timestamp.slice(6, 8)),
    Number(timestamp.slice(8, 10)),
    Number(timestamp.slice(10, 12)),
    Number(timestamp.slice(12, 14)),
  );
}

function formatTimestamp(timestamp: string): string {
  return `${timestamp.slice(0, 4)}/${timestamp.slice(4, 6)}/${timestamp.slice(6, 8)} ${timestamp.slice(8, 10)}:${timestamp.slice(10, 12)}:${timestamp.slice(12, 14)}`;
}

function imageUrl(timestamp: string, kind: KmoniImageKind): string {
  const day = timestamp.slice(0, 8);
  return `https://www.kmoni.bosai.go.jp/data/map_img/RealTimeImg/${kind}/${day}/${timestamp}.${kind}.gif`;
}

export class KmoniGifPreview {
  private timer: number | null = null;
  private loading = false;
  private latestTimestamp: string | null = null;
  private displayedTimestamp: string | null = null;
  private imageKind: KmoniImageKind = 'jma_s';

  private readonly handleRefresh = () => {
    void this.refresh();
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

    if (this.latestTimestamp) void this.loadLatestImage();
  }

  private async refresh(): Promise<void> {
    if (this.loading) return;
    this.loading = true;

    if (!this.latestTimestamp) {
      this.setStatus('時刻確認中', '最新の画像時刻を確認しています。');
    }

    try {
      // Prevent a stalled cross-origin request from leaving the preview in a checking state.
      const response = await fetch(LATEST_URL, {
        method: 'GET',
        cache: 'no-store',
        mode: 'cors',
        credentials: 'omit',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
      });

      if (!response.ok) {
        throw new Error(`最新時刻JSONの取得に失敗しました (HTTP ${response.status})`);
      }

      const payload: unknown = await response.json();
      const timestamp = extractTimestamp(payload);
      if (!timestamp) {
        throw new Error('最新時刻JSONから日時を読み取れませんでした。レスポンス形式が変わった可能性があります。');
      }

      const date = timestampToDate(timestamp);
      if (!Number.isFinite(date.getTime())) {
        throw new Error('取得した日時が不正です。');
      }

      this.latestTimestamp = timestamp;
      this.elements.updatedAt.textContent = formatTimestamp(timestamp);

      if (this.displayedTimestamp !== timestamp) {
        await this.loadLatestImage();
      } else {
        this.updateFreshnessStatus(date);
      }
    } catch (error) {
      const detail = error instanceof DOMException && error.name === 'TimeoutError'
        ? '最新時刻JSONの応答が10秒以内にありませんでした。通信先または通信環境を確認してください。'
        : error instanceof Error
          ? error.message
          : '原因不明のエラー';
      this.setStatus('取得エラー', detail, true);
    } finally {
      this.loading = false;
    }
  }

  private async loadLatestImage(): Promise<void> {
    const timestamp = this.latestTimestamp;
    if (!timestamp) return;

    const url = imageUrl(timestamp, this.imageKind);
    this.setStatus('画像読込中', '最新時刻に対応する画像を読み込んでいます。');

    try {
      await new Promise<void>((resolve, reject) => {
        const probe = new Image();
        probe.onload = () => resolve();
        probe.onerror = () => reject(new Error('対応するGIF画像を読み込めませんでした。'));
        probe.referrerPolicy = 'no-referrer';
        probe.src = url;
      });

      this.elements.image.src = url;
      this.elements.image.hidden = false;
      this.elements.message.hidden = true;
      this.displayedTimestamp = timestamp;
      this.updateFreshnessStatus(timestampToDate(timestamp));
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'GIF画像の読み込みに失敗しました。';
      this.setStatus('画像取得エラー', detail, true);
    }
  }

  private updateFreshnessStatus(date: Date): void {
    const age = Date.now() - date.getTime();
    if (age > STALE_AFTER_MS) {
      this.setStatus('更新停止の可能性', '画像のタイムスタンプが45秒以上前です。最新情報とは限りません。', true);
      return;
    }

    this.setStatus('取得済み', 'NIEDの画像を直接表示しています。');
  }

  private setStatus(label: string, message: string, warning = false): void {
    this.elements.badge.textContent = label;
    this.elements.badge.className = `status-label ${warning ? 'warning' : 'muted'}`;
    this.elements.message.textContent = message;
    this.elements.message.hidden = !warning && this.elements.image.hidden;
  }
}
