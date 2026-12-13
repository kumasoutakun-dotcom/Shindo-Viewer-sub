import type {
  EewArea,
  EewEvent,
  QuakeEvent,
  SourceStatus,
  TsunamiArea,
  TsunamiSnapshot,
  TsunamiState,
} from '../types';

type JsonRecord = Record<string, unknown>;

const HTTP_BASE = 'https://api.wolfx.jp';
const SOCKET_URL =
  'wss://ws-api.wolfx.jp/all_eew?exclude=sc_eew,fj_eew,cq_eew,cenc_eew,cenc_eqlist';

function record(value: unknown): JsonRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : {};
}

function text(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return fallback;
}

function numeric(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function timestamp(value: string): number {
  if (!value) return 0;
  const normalized = value.trim().replace(/\//g, '-').replace(' ', 'T');
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized);
  const result = Date.parse(hasZone ? normalized : `${normalized}+09:00`);
  return Number.isFinite(result) ? result : 0;
}

function formatIntensity(value: unknown): string {
  const result = text(value, '不明');
  if (result === '5-' || result === '5+') return result === '5-' ? '5弱' : '5強';
  if (result === '6-' || result === '6+') return result === '6-' ? '6弱' : '6強';
  return result;
}

function normalizeCanonicalTime(value: string): string {
  return value.replace(/-/g, '/').slice(0, 16);
}

export function parseEew(value: unknown): EewEvent | null {
  const raw = record(value);
  if (!raw.EventID && raw.isCancel !== true && !raw.Title) return null;

  const issue = record(raw.Issue);
  const areasRaw = Array.isArray(raw.WarnArea) ? raw.WarnArea : [];
  const areas: EewArea[] = areasRaw.map((item) => {
    const area = record(item);
    return {
      name: text(area.Chiiki, '地域不明'),
      upperIntensity: formatIntensity(area.Shindo1),
      lowerIntensity: formatIntensity(area.Shindo2),
      arrival: text(area.Time),
      type: text(area.Type),
    };
  });

  return {
    eventId: text(raw.EventID, 'ID不明'),
    serial: numeric(raw.Serial),
    issuedAt: text(raw.AnnouncedTime),
    originTime: text(raw.OriginTime),
    hypocenter: text(raw.Hypocenter, '震源情報なし'),
    magnitude: text(raw.Magnitude, '不明'),
    depth: raw.Depth === null || raw.Depth === undefined ? '不明' : text(raw.Depth, '不明'),
    maxIntensity: formatIntensity(raw.MaxIntensity),
    isWarning: raw.isWarn === true,
    isFinal: raw.isFinal === true,
    isCancel: raw.isCancel === true || /cancel|取消/i.test(text(issue.Status)),
    isTraining: raw.isTraining === true,
    isAssumption: raw.isAssumption === true,
    areas,
  };
}

export function parseQuakeList(value: unknown): QuakeEvent[] {
  const raw = record(value);
  const result: QuakeEvent[] = [];

  for (const [key, value] of Object.entries(raw)) {
    if (!/^No\d+$/.test(key)) continue;
    const item = record(value);
    const eventId = text(item.EventID);
    const time = text(item.time_full, text(item.time));
    const location = text(item.location, '震源調査中');
    if (!eventId && !time && !location) continue;
    if (!eventId && !time) continue;

    const latitude = numeric(item.latitude);
    const longitude = numeric(item.longitude);
    const stableTime = normalizeCanonicalTime(time);

    result.push({
      id: eventId || `${time}-${location}`,
      canonicalKey: `${stableTime}|${location}`,
      time,
      timestamp: timestamp(time),
      location,
      magnitude: text(item.magnitude, '不明'),
      depth: text(item.depth, '不明'),
      intensity: formatIntensity(item.shindo),
      ...(latitude !== null ? { latitude } : {}),
      ...(longitude !== null ? { longitude } : {}),
      source: 'Wolfx',
    });
  }

  return result.sort((a, b) => b.timestamp - a.timestamp);
}

export function parseTsunami(value: unknown): TsunamiSnapshot | null {
  const raw = record(value);
  if (!raw.status) return null;

  const areasRaw = Array.isArray(raw.areas) ? raw.areas : [];
  const areas: TsunamiArea[] = areasRaw.map((item) => {
    const area = record(item);
    const first = record(area.firstWave);
    const max = record(area.maxWave);
    const firstTime = text(first.text, text(first.time));
    const maxHeight = text(max.text, text(max.height ? `${max.height}m` : ''));
    const level = text(area.level, 'unknown');
    return {
      name: text(area.name, '予報区不明'),
      level,
      firstWave: firstTime,
      maxWave: maxHeight,
    };
  });

  const allowed: TsunamiState[] = [
    'uninitialized', 'unknown', 'active', 'forecast_only', 'cleared', 'expired', 'none_reported',
  ];
  const statusText = text(raw.status) as TsunamiState;

  return {
    status: allowed.includes(statusText) ? statusText : 'unknown',
    trusted: raw.trusted === true,
    validUntil: text(raw.validUntil),
    issuedAt: text(record(raw.report).time),
    areas,
  };
}

export interface WolfxHandlers {
  onStatus(status: SourceStatus): void;
  onEew(event: EewEvent | null): void;
  onQuakes(events: QuakeEvent[]): void;
  onTsunami(snapshot: TsunamiSnapshot): void;
}

export class WolfxClient {
  private socket: WebSocket | null = null;
  private retryTimer = 0;
  private pingTimer = 0;
  private retryDelay = 5_000;
  private stopped = true;

  constructor(private readonly handlers: WolfxHandlers) {}

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.setStatus('connecting', 'HTTPスナップショット取得中');
    void this.loadSnapshots();
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    window.clearTimeout(this.retryTimer);
    window.clearInterval(this.pingTimer);
    this.socket?.close();
    this.socket = null;
  }

  private setStatus(state: SourceStatus['state'], detail: string, at?: number): void {
    this.handlers.onStatus({
      id: 'wolfx',
      label: 'Wolfx API',
      state,
      detail,
      ...(at ? { lastMessageAt: at } : {}),
    });
  }

  private async getJson(path: string): Promise<unknown> {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12_000);
    try {
      const response = await fetch(`${HTTP_BASE}/${path}`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json() as unknown;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  private async loadSnapshots(): Promise<void> {
    const jobs = [
      this.getJson('jma_eew.json').then((data) => {
        const event = parseEew(data);
        if (event) this.handlers.onEew(event);
      }),
      this.getJson('jma_eqlist.json').then((data) => {
        this.handlers.onQuakes(parseQuakeList(data));
      }),
      this.getJson('jma_tsunami.json').then((data) => {
        const snapshot = parseTsunami(data);
        if (snapshot) this.handlers.onTsunami(snapshot);
      }),
    ];

    const results = await Promise.allSettled(jobs);
    const failed = results.filter((item) => item.status === 'rejected').length;
    if (failed > 0 && this.socket?.readyState !== WebSocket.OPEN) {
      this.setStatus('error', `初期取得に失敗: ${failed}/3`);
    }
  }

  private connect(): void {
    if (this.stopped) return;
    this.setStatus('connecting', 'WebSocket接続中');

    try {
      const socket = new WebSocket(SOCKET_URL);
      this.socket = socket;

      socket.onopen = () => {
        this.retryDelay = 5_000;
        this.setStatus('connected', 'リアルタイム配信を受信中', Date.now());
        socket.send('query_jmaeew');
        socket.send('query_jmaeqlist');
        socket.send('query_jmatsunami');
        window.clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) socket.send('ping');
        }, 30_000);
      };

      socket.onmessage = (message) => {
        if (typeof message.data !== 'string') return;
        let payload: unknown;
        try {
          payload = JSON.parse(message.data) as unknown;
        } catch {
          return;
        }

        const raw = record(payload);
        const type = text(raw.type);
        if (type === 'heartbeat' || type === 'pong') {
          this.setStatus('connected', 'サーバー応答あり', Date.now());
          return;
        }
        if (type === 'jma_eew') {
          const event = parseEew(raw);
          if (event) this.handlers.onEew(event);
        } else if (type === 'jma_eqlist') {
          this.handlers.onQuakes(parseQuakeList(raw));
        } else if (type === 'jma_tsunami') {
          const snapshot = parseTsunami(raw);
          if (snapshot) this.handlers.onTsunami(snapshot);
        }
        this.setStatus('connected', type ? `${type}を受信` : 'データ受信', Date.now());
      };

      socket.onerror = () => {
        this.setStatus('error', 'WebSocket通信エラー');
      };

      socket.onclose = () => {
        window.clearInterval(this.pingTimer);
        if (this.socket === socket) this.socket = null;
        if (this.stopped) return;
        this.setStatus('disconnected', '切断。再接続を試みます');
        this.scheduleReconnect();
      };
    } catch (error) {
      this.setStatus('error', error instanceof Error ? error.message : '接続エラー');
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.retryTimer) return;
    const wait = this.retryDelay;
    this.retryDelay = Math.min(this.retryDelay * 2, 60_000);
    this.retryTimer = window.setTimeout(() => {
      this.retryTimer = 0;
      this.connect();
    }, wait);
  }
}
