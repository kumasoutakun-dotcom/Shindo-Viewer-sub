import type { KmoniObservationPoint } from './observation-points';

type KmoniImageKind = 'jma_s' | 'acmap_s';

interface KmoniGifPreviewElements {
  image: HTMLImageElement;
  stage: HTMLElement;
  badge: HTMLElement;
  message: HTMLElement;
  updatedAt: HTMLElement;
  refreshButton: HTMLButtonElement;
  intensityTab: HTMLButtonElement;
  accelerationTab: HTMLButtonElement;
  stationOverlay: SVGSVGElement;
  overlayToggle: HTMLButtonElement;
  overlayCount: HTMLElement;
  samplingStatus: HTMLElement;
  stationDetail: HTMLElement;
}

interface MappedObservationPoint {
  point: KmoniObservationPoint;
  x: number;
  y: number;
}

const REFRESH_INTERVAL_MS = 2_000;
const MAX_LOOKBACK_SECONDS = 20;
const IMAGE_BASE_URL = 'https://www.lmoni.bosai.go.jp/img_svr/data/map_img/RealTimeImg/';
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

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

function observationPointColor(type: string): string {
  if (type === 'k_NET') return '#c87536';
  if (type === 'kiK_net') return '#3979b8';
  return '#858995';
}

function networkName(type: string): string {
  if (type === 'k_NET') return 'K-NET';
  if (type === 'kiK_net') return 'KiK-net';
  return '種別不明';
}

export class KmoniGifPreview {
  private timer: number | null = null;
  private loading = false;
  private displayedTimestamp: string | null = null;
  private imageKind: KmoniImageKind = 'jma_s';
  private requestId = 0;
  private observationPoints: KmoniObservationPoint[] = [];
  private mappedPoints: MappedObservationPoint[] = [];
  private overlayVisible = true;
  private overlayRenderKey = '';
  private markerElements: SVGCircleElement[] = [];
  private readonly samplingCanvas = document.createElement('canvas');
  private readonly samplingContext = this.samplingCanvas.getContext('2d', { willReadFrequently: true });
  private samplingImage: HTMLImageElement | null = null;
  private samplingGeneration = 0;

  private readonly handleRefresh = () => {
    void this.refresh(true);
  };

  private readonly handleIntensity = () => {
    this.selectImageKind('jma_s');
  };

  private readonly handleAcceleration = () => {
    this.selectImageKind('acmap_s');
  };

  private readonly handleOverlayToggle = () => {
    this.overlayVisible = !this.overlayVisible;
    this.updateOverlayVisibility();
  };

  private readonly handleImageLoad = () => {
    this.elements.stage.hidden = false;
    this.elements.image.hidden = false;
    this.elements.message.hidden = true;
    this.renderObservationOverlay();
    this.sampleObservationColors();
  };

  private readonly handleOverlayClick = (event: MouseEvent) => {
    if (!this.overlayVisible || this.elements.stationOverlay.hasAttribute('hidden') || this.mappedPoints.length === 0) {
      return;
    }

    const bounds = this.elements.stationOverlay.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;

    const imageX = ((event.clientX - bounds.left) / bounds.width) * this.elements.image.naturalWidth;
    const imageY = ((event.clientY - bounds.top) / bounds.height) * this.elements.image.naturalHeight;
    const scaleX = bounds.width / this.elements.image.naturalWidth;
    const scaleY = bounds.height / this.elements.image.naturalHeight;

    let nearest: MappedObservationPoint | null = null;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const candidate of this.mappedPoints) {
      const dx = (candidate.x - imageX) * scaleX;
      const dy = (candidate.y - imageY) * scaleY;
      const distance = Math.hypot(dx, dy);
      if (distance < nearestDistance) {
        nearest = candidate;
        nearestDistance = distance;
      }
    }

    // Use a screen-space radius so the touch target remains usable on phones.
    if (!nearest || nearestDistance > 14) return;

    const point = nearest.point;
    const detail = [
      `${point.name}（${networkName(point.type)}・${point.code}）`,
      `${point.region}${point.subRegion ? `・${point.subRegion}` : ''}`,
      `緯度 ${point.latitude.toFixed(4)} / 経度 ${point.longitude.toFixed(4)}`,
      point.imagePoint ? `画像座標 ${point.imagePoint.x}, ${point.imagePoint.y}` : '',
    ].filter(Boolean);
    this.elements.stationDetail.textContent = detail.join('　');
    this.elements.stationDetail.hidden = false;
  };

  constructor(
    private readonly elements: KmoniGifPreviewElements,
    private readonly onSampledColors?: (colors: ReadonlyMap<string, string>) => void,
  ) {}

  start(): void {
    if (this.timer !== null) return;

    this.elements.refreshButton.addEventListener('click', this.handleRefresh);
    this.elements.intensityTab.addEventListener('click', this.handleIntensity);
    this.elements.accelerationTab.addEventListener('click', this.handleAcceleration);
    this.elements.overlayToggle.addEventListener('click', this.handleOverlayToggle);
    this.elements.image.addEventListener('load', this.handleImageLoad);
    this.elements.stationOverlay.addEventListener('click', this.handleOverlayClick);

    this.updateOverlayVisibility();
    void this.refresh();
    this.timer = window.setInterval(() => void this.refresh(), REFRESH_INTERVAL_MS);
  }

  stop(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }

    this.requestId += 1;
    this.samplingGeneration += 1;
    this.elements.refreshButton.removeEventListener('click', this.handleRefresh);
    this.elements.intensityTab.removeEventListener('click', this.handleIntensity);
    this.elements.accelerationTab.removeEventListener('click', this.handleAcceleration);
    this.elements.overlayToggle.removeEventListener('click', this.handleOverlayToggle);
    this.elements.image.removeEventListener('load', this.handleImageLoad);
    this.elements.stationOverlay.removeEventListener('click', this.handleOverlayClick);
  }

  setObservationPoints(points: KmoniObservationPoint[]): void {
    this.observationPoints = points;
    // imagePointはKMONI画像上のピクセル座標。表示サイズに合わせた再スケーリングはしない。
    this.mappedPoints = points
      .filter((point) => !point.isSuspended && point.imagePoint !== null)
      .map((point) => ({
        point,
        x: point.imagePoint?.x ?? 0,
        y: point.imagePoint?.y ?? 0,
      }));

    const activeCount = points.filter((point) => !point.isSuspended).length;
    this.elements.overlayCount.textContent =
      `画像配置 ${this.mappedPoints.length.toLocaleString('ja-JP')} / ${activeCount.toLocaleString('ja-JP')}地点`;
    this.elements.overlayToggle.disabled = this.mappedPoints.length === 0;
    this.overlayRenderKey = '';
    this.renderObservationOverlay();
    this.updateOverlayVisibility();
    // Station metadata can arrive after the first GIF has loaded.
    if (this.elements.image.complete && this.elements.image.naturalWidth > 0) {
      this.sampleObservationColors();
    }
  }

  private selectImageKind(kind: KmoniImageKind): void {
    if (this.imageKind === kind) return;
    this.imageKind = kind;
    this.samplingGeneration += 1;
    this.samplingImage = null;
    this.onSampledColors?.(new Map());
    this.elements.samplingStatus.textContent =
      kind === 'jma_s' ? '震度画像へ切替中…' : '加速度画像へ切替中…';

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
        this.elements.stage.hidden = false;
        this.elements.image.hidden = false;
        this.elements.message.hidden = true;
        this.displayedTimestamp = timestamp;
        this.elements.updatedAt.textContent = formatTimestamp(timestamp);
        this.updateFreshnessStatus(timestamp);
        if (this.elements.image.complete && this.elements.image.naturalWidth > 0) {
          this.renderObservationOverlay();
          this.sampleObservationColors(imageUrl(timestamp, this.imageKind));
        }
        return;
      }

      this.setStatus('画像取得エラー', '直近20秒分のGIFを確認しましたが、表示できる画像がありません。', true);
    } finally {
      if (requestId === this.requestId) this.loading = false;
    }
  }

  private renderObservationOverlay(): void {
    const width = this.elements.image.naturalWidth;
    const height = this.elements.image.naturalHeight;
    if (width <= 0 || height <= 0 || this.mappedPoints.length === 0) {
      this.elements.stationOverlay.replaceChildren();
      this.elements.stationOverlay.setAttribute('hidden', '');
      return;
    }

    const renderKey = `${width}x${height}:${this.mappedPoints.length}`;
    if (renderKey === this.overlayRenderKey) {
      this.updateOverlayVisibility();
      return;
    }

    this.overlayRenderKey = renderKey;
    this.elements.stationOverlay.setAttribute('viewBox', `0 0 ${width} ${height}`);
    const fragment = document.createDocumentFragment();
    this.markerElements = [];
    for (const entry of this.mappedPoints) {
      const marker = document.createElementNS(SVG_NAMESPACE, 'circle');
      marker.setAttribute('cx', String(entry.x));
      marker.setAttribute('cy', String(entry.y));
      marker.setAttribute('r', '2.5');
      marker.setAttribute('fill', observationPointColor(entry.point.type));
      marker.setAttribute('stroke', '#ffffff');
      marker.setAttribute('stroke-width', '0.8');
      marker.setAttribute('vector-effect', 'non-scaling-stroke');
      marker.setAttribute('pointer-events', 'none');
      fragment.append(marker);
      this.markerElements.push(marker);
    }
    this.elements.stationOverlay.replaceChildren(fragment);
    this.updateOverlayVisibility();
  }

  private sampleObservationColors(url = this.elements.image.currentSrc || this.elements.image.src): void {
    const generation = ++this.samplingGeneration;
    const imageKind = this.imageKind;
    if (!import.meta.env.DEV) {
      this.elements.samplingStatus.textContent = 'ローカル環境限定';
      this.onSampledColors?.(new Map());
      return;
    }
    if (!url || this.mappedPoints.length === 0 || !this.samplingContext) {
      this.elements.samplingStatus.textContent = '色取得対象外';
      this.onSampledColors?.(new Map());
      return;
    }

    // Do not leave colors from the previous GIF frame/image type on the overlay.
    this.markerElements.forEach((marker, index) => {
      const point = this.mappedPoints[index]?.point;
      if (point) marker.setAttribute('fill', observationPointColor(point.type));
    });
    this.elements.samplingStatus.textContent =
      imageKind === 'jma_s' ? '震度画像の色を取得中…' : '加速度画像の色を取得中…';
    const sampler = new Image();
    this.samplingImage = sampler;

    sampler.onload = () => {
      if (generation !== this.samplingGeneration || this.samplingImage !== sampler || this.imageKind !== imageKind) return;
      try {
        const width = sampler.naturalWidth;
        const height = sampler.naturalHeight;
        if (!width || !height) throw new Error('画像サイズを取得できません');
        this.samplingCanvas.width = width;
        this.samplingCanvas.height = height;
        const context = this.samplingContext;
        if (!context) throw new Error('Canvasを初期化できません');
        context.drawImage(sampler, 0, 0, width, height);
        const pixels = context.getImageData(0, 0, width, height).data;
        let sampled = 0;
        const sampledColors = new Map<string, string>();
        this.mappedPoints.forEach((entry, index) => {
          const marker = this.markerElements[index];
          const x = Math.floor(entry.x), y = Math.floor(entry.y);
          if (x < 0 || y < 0 || x >= width || y >= height) return;
          const offset = (y * width + x) * 4;
          if (pixels[offset + 3] === 0) return;
          const color = `rgb(${pixels[offset]}, ${pixels[offset + 1]}, ${pixels[offset + 2]})`;
          marker?.setAttribute('fill', color);
          sampledColors.set(`${entry.point.type}:${entry.point.code}`, color);
          sampled += 1;
        });
        this.onSampledColors?.(sampledColors);
        const imageLabel = imageKind === 'jma_s' ? '震度' : '加速度';
        this.elements.samplingStatus.textContent =
          `${imageLabel}画像色反映 ${sampled.toLocaleString('ja-JP')}地点（ローカル）`;
      } catch (error) {
        console.warn('KMONI image pixel sampling failed.', error);
        this.onSampledColors?.(new Map());
        this.elements.samplingStatus.textContent = '画像読取失敗';
      } finally {
        if (this.samplingImage === sampler) this.samplingImage = null;
      }
    };
    sampler.onerror = () => {
      if (generation !== this.samplingGeneration || this.imageKind !== imageKind) return;
      this.onSampledColors?.(new Map());
      this.elements.samplingStatus.textContent = 'ローカル中継取得失敗';
      if (this.samplingImage === sampler) this.samplingImage = null;
    };

    try {
      const remote = new URL(url, window.location.href);
      if (remote.hostname !== 'www.lmoni.bosai.go.jp') {
        this.onSampledColors?.(new Map());
        this.elements.samplingStatus.textContent = '対象外の画像URL';
        return;
      }
      // Vite dev-server proxy keeps the upstream request same-origin for Canvas.
      sampler.src = `/__local_kmoni${remote.pathname}${remote.search}`;
    } catch (error) {
      console.warn('Invalid KMONI image URL.', error);
      this.onSampledColors?.(new Map());
      this.elements.samplingStatus.textContent = '画像URL不正';
    }
  }

  private updateOverlayVisibility(): void {
    const hasPoints = this.mappedPoints.length > 0;
    // Intensity and acceleration GIFs use the same map coordinate layout.
    const visible = this.overlayVisible && hasPoints && this.elements.image.naturalWidth > 0;
    if (visible) this.elements.stationOverlay.removeAttribute('hidden');
    else this.elements.stationOverlay.setAttribute('hidden', '');
    this.elements.overlayToggle.setAttribute('aria-pressed', String(this.overlayVisible));
    this.elements.overlayToggle.textContent = this.overlayVisible ? '観測点を非表示' : '観測点を表示';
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
    this.elements.message.hidden = !warning && this.elements.stage.hidden;
  }
}
