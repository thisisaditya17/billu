import type { BilluApi } from '../../shared/preloadApi';

declare global {
  interface Window {
    billu: BilluApi;
  }
}

export {};
