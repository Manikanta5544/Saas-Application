import { createContext, useContext } from 'react';

export interface ToastOptions {
  kind?: 'ok' | 'error';
  action?: { label: string; onClick: () => void };
  ttl?: number;
}
export type PushToast = (text: string, options?: ToastOptions) => number;

export const ToastContext = createContext<PushToast>(() => 0);
export const useToast = () => useContext(ToastContext);
