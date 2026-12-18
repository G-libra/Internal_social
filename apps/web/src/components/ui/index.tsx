'use client';
import { forwardRef, useEffect, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { AlertTriangle, Inbox, Loader2, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { initials } from '@/lib/format';
import { useUi } from '@/stores/ui';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; loading?: boolean }>(
  ({ className, variant = 'primary', size = 'md', loading, disabled, children, ...p }, ref) => (
    <button
      ref={ref} disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'px-2.5 py-1 text-sm' : 'px-4 py-2 text-sm',
        variant === 'primary' && 'bg-primary text-primary-fg hover:opacity-90',
        variant === 'secondary' && 'border border-line bg-card hover:bg-subtle',
        variant === 'ghost' && 'hover:bg-subtle',
        variant === 'danger' && 'bg-danger text-white hover:opacity-90',
        className,
      )}
      {...p}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  ),
);
Button.displayName = 'Button';

const field = 'w-full rounded-lg border border-line bg-card px-3 py-2 text-sm placeholder:text-muted focus:border-primary';
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => <input ref={ref} className={cn(field, className)} {...p} />);
Input.displayName = 'Input';
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => <textarea ref={ref} className={cn(field, 'min-h-[80px]', className)} {...p} />);
Textarea.displayName = 'Textarea';
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...p }, ref) => <select ref={ref} className={cn(field, className)} {...p} />);
Select.displayName = 'Select';

export function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {error && <span role="alert" className="block text-xs text-danger">{error}</span>}
    </label>
  );
}

export const Card = ({ className, children, ...p }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('rounded-xl border border-line bg-card shadow-sm', className)} {...p}>{children}</div>
);

export function Badge({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'ok' | 'warn' | 'danger' | 'primary' }) {
  const t = { muted: 'bg-subtle text-muted', ok: 'bg-ok/15 text-ok', warn: 'bg-warn/15 text-warn', danger: 'bg-danger/15 text-danger', primary: 'bg-primary/15 text-primary' }[tone];
  return <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', t)}>{children}</span>;
}

export function Avatar({ name, src, size = 40, online }: { name: string; src?: string | null; size?: number; online?: boolean }) {
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full rounded-full object-cover" loading="lazy" />
      ) : (
        <span aria-hidden className="flex h-full w-full items-center justify-center rounded-full bg-primary/15 font-semibold text-primary" style={{ fontSize: size * 0.38 }}>{initials(name)}</span>
      )}
      {online !== undefined && <span className={cn('absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-card', online ? 'bg-ok' : 'bg-muted/50')} aria-label={online ? 'Đang online' : 'Offline'} />}
    </span>
  );
}

export const Skeleton = ({ className }: { className?: string }) => <div className={cn('skeleton', className)} aria-hidden />;
export const Spinner = () => <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted" aria-label="Đang tải" />;

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-muted">
      <Inbox className="h-8 w-8" aria-hidden />
      <p className="font-medium text-fg">{title}</p>
      {hint && <p className="text-sm">{hint}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-4 py-8 text-center">
      <AlertTriangle className="h-8 w-8 text-danger" aria-hidden />
      <p className="text-sm">{message}</p>
      {onRetry && <Button variant="secondary" size="sm" onClick={onRetry}>Thử lại</Button>}
    </div>
  );
}

/** Accessible modal / drawer (Esc closes, focus is moved inside, backdrop click closes). */
export function Modal({ open, onClose, title, children, drawer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; drawer?: boolean; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; prev?.focus(); };
  }, [open]);
  if (!open) return null;
  return (
    <div className={cn('fixed inset-0 z-50 flex bg-black/50', drawer ? 'justify-end' : 'items-end justify-center sm:items-center sm:p-4')} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}
        className={cn('flex max-h-[92vh] w-full flex-col bg-card shadow-xl outline-none', drawer ? 'h-full max-h-none max-w-lg' : cn('rounded-t-2xl sm:rounded-2xl', wide ? 'max-w-3xl' : 'max-w-xl'))}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Đóng" className="rounded p-1 hover:bg-subtle"><X className="h-5 w-5" /></button>
        </div>
        <div className="overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: string }[] }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-line">
      {items.map((i) => (
        <button
          key={i.id} role="tab" aria-selected={value === i.id} onClick={() => onChange(i.id)}
          className={cn('whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium', value === i.id ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-fg')}
        >{i.label}</button>
      ))}
    </div>
  );
}

export function Toaster() {
  const { toasts, dismiss } = useUi();
  return (
    <div className="pointer-events-none fixed bottom-20 right-4 z-[60] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2 lg:bottom-4" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} role="status" className={cn('pointer-events-auto flex items-start gap-2 rounded-lg border px-3 py-2 text-sm shadow-lg', t.kind === 'error' ? 'border-danger/40 bg-card text-danger' : t.kind === 'success' ? 'border-ok/40 bg-card' : 'border-line bg-card')}>
          <span className="flex-1">{t.text}</span>
          <button onClick={() => dismiss(t.id)} aria-label="Ẩn" className="text-muted"><X className="h-4 w-4" /></button>
        </div>
      ))}
    </div>
  );
}
