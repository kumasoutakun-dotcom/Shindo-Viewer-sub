export interface DataSourceStatus {
  id: string;
  label: string;
  state: 'connected' | 'disconnected' | 'error';
  updatedAt?: number;
  message?: string;
}

export interface DataSourceAdapter<T> {
  readonly id: string;
  connect(): Promise<void>;
  disconnect(): void;
  subscribe(listener: (value: T) => void): () => void;
  getStatus(): DataSourceStatus;
}
