import { create } from 'zustand';

export interface Toast { id: number; text: string; action?: { label: string; run: () => void } }

interface ToastState { toast: Toast | null; show(text: string, action?: Toast['action']): void; hide(): void }

let count = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** One short message at a time, at the bottom. Used to confirm an action and to take it back. */
export const useToast = create<ToastState>((set) => ({
  toast: null,
  show(text, action) {
    clearTimeout(timer);
    set({ toast: { id: ++count, text, action } });
    // Long enough to read and reach for "Undo" without hurrying.
    timer = setTimeout(() => set({ toast: null }), action ? 9000 : 5000);
  },
  hide() { clearTimeout(timer); set({ toast: null }); },
}));
