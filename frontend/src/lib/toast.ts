import { M3eSnackbar } from '@m3e/react/snackbar';

/**
 * Imperative toast API backed by the M3E snackbar service.
 *
 * Keeps the `toast.success/error/info/warning/message` surface the app calls
 * everywhere, and serializes messages: `M3eSnackbar.open` appends a new
 * snackbar per call, so showing several at once would stack them on top of
 * each other.
 */
type ToastOptions = { duration?: number };

const queue: Array<{ message: string; duration?: number }> = [];
let showing = false;

const showNext = () => {
    if (showing || queue.length === 0) return;
    const item = queue.shift()!;
    showing = true;
    M3eSnackbar.open(item.message, item.duration !== undefined ? { duration: item.duration } : undefined);
    const bars = document.querySelectorAll('m3e-snackbar');
    const bar = bars[bars.length - 1];
    if (!bar) {
        showing = false;
        return;
    }
    bar.addEventListener('toggle', (event: any) => {
        if (event.newState === 'closed') {
            showing = false;
            showNext();
        }
    });
};

const enqueue = (message: unknown, options?: ToastOptions) => {
    queue.push({ message: String(message ?? ''), duration: options?.duration });
    showNext();
};

export const toast = {
    success: (message: unknown, options?: ToastOptions) => enqueue(message, options),
    error: (message: unknown, options?: ToastOptions) => enqueue(message, options),
    info: (message: unknown, options?: ToastOptions) => enqueue(message, options),
    warning: (message: unknown, options?: ToastOptions) => enqueue(message, options),
    message: (message: unknown, options?: ToastOptions) => enqueue(message, options),
};
