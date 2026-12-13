import type { QuakeEvent, SourceStatus, TsunamiArea, UserquakeEvaluation } from '../types';

type JsonRecord = Record<string, unknown>;
const HTTP_URL = 'https://api.p2pquake.net/v2/history?codes=551&limit=10';
const SOCKET_URL = 'wss://api.p2pquake.net/v2/ws';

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
  if (typeof value === 'string' && value.trim()) {
    const result = Number(value);
    return Number.isFinite(result) ? result : null;
  }
  return null;
}

function parseTime(value: string): number {
  if (!value) return 0;
  const normalized = value.replace(/\//g, '-').replace(' ', 'T');
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized);
  const result = Date.parse(hasZone ? normalized : `${normalized}+09:00`);
  return Number.isFinite(result) ? result : 0;
}

function intensity(value: unknown): string {
  const scale = numeric(value);
  const values: Record<number, string> = {
    [-1]: '不明', 0: '0', 10: '1', 20: '2', 30: '3', 40: '4',
    45: '5弱', 50: '5強', 55: '6弱', 60: '6強', 70: '7',
  };
  return scale === null ? '不明' : values[scale] ?? '不明';
}

function userquakeEvaluationFromP2P(value: unknown): UserquakeEvaluation | null {
  const raw = record(value);
  if (numeric(raw.code) !== 9611) return null;

  const count = numeric(raw.count);
  const confidence = numeric(raw.confidence);
  if (
    count === null || !Number.isInteger(count) || count < 0 ||
    confidence === null || confidence < 0 || confidence > 1
  ) return null;

  return {
    count,
    confidence,
    startedAt: text(raw.started_at),
    updatedAt: text(raw.updated_at),
    evaluatedAt: text(raw.time),
  };
}

function quakeFromP2P(value: unknown): QuakeEvent | null {
  const raw = record(value);
  if (numeric(raw.code) !== 551) return null;

  const earthquake = record(raw.earthquake);
  const hypocenter = record(earthquake.hypocenter);
  const time = text(earthquake.time, text(raw.time));
  const location = text(hypocenter.name, '震源調査中');
  const id = text(raw.id, `${time}-${location}`);
  if (!time) return null;

  const latitude = numeric(hypocenter.latitude);
  const longitude = numeric(hypocenter.longitude);
  const canonicalTime = time.replace(/-/g, '/').slice(0, 16);

  return {
    id,
    canonicalKey: `${canonicalTime}|${location}`,
    time,
    timestamp: parseTime(time),
    location,
    magnitude: text(hypocenter.magnitude, '不明'),
    depth: hypocenter.depth === undefined ? '不明' : `${text(hypocenter.depth)}km`,
    intensity: intensity(earthquake.maxScale),
    ...(latitude !== null && latitude > -100 ? { latitude } : {}),
    ...(longitude !== null && longitude > -100 ? { longitude } : {}),
    source: 'P2P',
  };
}

export interface P2PHandlers {
  onStatus(status: SourceStatus): void;
  onQuake(quake: QuakeEvent): void;
  onSeed(quakes: QuakeEvent[]): void;
  onTsunami(areas: TsunamiArea[], cancelled: boolean): void;
  onUserquakeEvaluation(evaluation: UserquakeEvaluation): void;
  onDetection(): void;
}

export class P2PQuakeClient {
  private socket: WebSocket | null = null;
  private retryTimer = 0;
  private retryDelay = 5_000;
  private stopped = true;
  private recentIds = new Set<string>();

  constructor(private readonly handlers: P2PHandlers) {}

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.setStatus('connecting', '履歴取得・WebSocket接続中');
    void this.loadHistory();
    void this.loadUserquakeHistory();
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    window.clearTimeout(this.retryTimer);
    this.socket?.close();
    this.socket = null;
  }

  private setStatus(state: SourceStatus['state'], detail: string, at?: number): void {
    this.handlers.onStatus({
      id: 'p2pquake',
      label: 'P2P地震情報',
      state,
      detail,
      ...(at ? { lastMessageAt: at } : {}),
    });
  }

  private async loadHistory(): Promise<void> {
    try {
      const response = await fetch(HTTP_URL, { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data: unknown = await response.json();
      if (!Array.isArray(data)) return;
      const quakes = data
        .map(quakeFromP2P)
        .filter((item): item is QuakeEvent => item !== null);
      this.handlers.onSeed(quakes);
    } catch (error) {
      this.setStatus('error', error instanceof Error ? error.message : '履歴取得エラー');
    }
  }

  private async loadUserquakeHistory(): Promise<void> {
    try {
      const response = await fetch(
        'https://api.p2pquake.net/v2/history?codes=9611&limit=10',
        { cache: 'no-store' },
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data: unknown = await response.json();
      if (!Array.isArray(data)) return;

      const evaluations = data
        .map(userquakeEvaluationFromP2P)
        .filter((item): item is UserquakeEvaluation => item !== null);
      if (!evaluations.length) return;

      evaluations.sort((a, b) =>
        parseTime(b.evaluatedAt) - parseTime(a.evaluatedAt)
      );
      this.handlers.onUserquakeEvaluation(evaluations[0]);
    } catch {
      // This optional history feed must not mark the main P2P connection as failed.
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
        this.setStatus('connected', '地震・津波情報を待機中', Date.now());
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
        const code = numeric(raw.code);
        const id = text(raw.id);

        if (id && this.recentIds.has(id)) return;
        if (id) {
          this.recentIds.add(id);
          if (this.recentIds.size > 500) {
            const oldest = this.recentIds.values().next().value as string | undefined;
            if (oldest) this.recentIds.delete(oldest);
          }
        }

        if (code === 551) {
          const quake = quakeFromP2P(raw);
          if (quake) this.handlers.onQuake(quake);
        } else if (code === 552) {
          const areasRaw = Array.isArray(raw.areas) ? raw.areas : [];
          const areas: TsunamiArea[] = areasRaw.map((item) => {
            const area = record(item);
            const first = record(area.firstHeight);
            const max = record(area.maxHeight);
            return {
              name: text(area.name, '予報区不明'),
              level: text(area.grade, 'Unknown'),
              firstWave: text(first.arrivalTime, text(first.condition)),
              maxWave: text(max.description),
            };
          });
          this.handlers.onTsunami(areas, raw.cancelled === true);
        } else if (code === 554) {
          this.handlers.onDetection();
        } else if (code === 9611) {
          const evaluation = userquakeEvaluationFromP2P(raw);
          if (evaluation) this.handlers.onUserquakeEvaluation(evaluation);
        }

        const details: Record<number, string> = {
          551: '地震情報を受信',
          552: '津波情報を受信',
          554: '緊急地震速報の発表検出',
          561: '地震感知情報を受信',
          9611: '地震感知情報の解析結果を受信',
        };
        this.setStatus(
          'connected',
          code ? (details[code] ?? `情報コード ${code} を受信`) : 'データ受信',
          Date.now(),
        );
      };

      socket.onerror = () => this.setStatus('error', 'WebSocket通信エラー');
      socket.onclose = () => {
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
