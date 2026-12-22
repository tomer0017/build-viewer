import { X, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { navigate } from '../app/router.ts';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: LucideIcon;
  look?: 'primary' | 'plain' | 'quiet' | 'danger';
  /** Icons that point somewhere turn around in Hebrew. */
  directional?: boolean;
};

export function Button({ icon: Icon, look = 'plain', directional, className = '', children, type = 'button', ...rest }: ButtonProps) {
  return (
    <button type={type} className={`button ${look} ${className}`} {...rest}>
      {Icon && <Icon aria-hidden className={directional ? 'directional' : undefined} size={22} strokeWidth={2} />}
      {children && <span>{children}</span>}
    </button>
  );
}

/** A square button with its name as a tooltip and for screen readers. */
export function IconButton({ icon: Icon, label, directional, className = '', size = 24, ...rest }: Omit<ButtonProps, 'children' | 'icon'> & { icon: LucideIcon; label: string; size?: number }) {
  return (
    <button type="button" className={`icon-button ${className}`} aria-label={label} title={label} {...rest}>
      <Icon aria-hidden className={directional ? 'directional' : undefined} size={size} strokeWidth={2} />
    </button>
  );
}

/** Icon above its name: the tools people learn by shape and keep using by place. */
export function ToolButton({ icon: Icon, label, active, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string; active?: boolean }) {
  return (
    <button type="button" className={`tool ${className}`} aria-pressed={active} {...rest}>
      <Icon aria-hidden size={24} strokeWidth={2} />
      <span>{label}</span>
    </button>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange, className = '' }: {
  label: string; value: T; options: { value: T; text: string; icon?: LucideIcon; lang?: string }[]; onChange: (value: T) => void; className?: string;
}) {
  return (
    <div className={`segmented ${className}`} role="group" aria-label={label}>
      {options.map(({ value: v, text, icon: Icon, lang }) => (
        <button key={v} type="button" aria-pressed={v === value} lang={lang} onClick={() => onChange(v)}>
          {Icon && <Icon aria-hidden size={20} strokeWidth={2} />}
          <span>{text}</span>
        </button>
      ))}
    </div>
  );
}

export function Check({ label, detail, checked, onChange }: { label: ReactNode; detail?: ReactNode; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="check-text">{label}</span>
      {detail !== undefined && <span className="check-detail">{detail}</span>}
    </label>
  );
}

/** The browser's own dialog: keeps focus inside, closes with Escape, and hands focus back. */
export function Dialog({ title, onClose, children, footer, className = '' }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; className?: string }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  return (
    <dialog
      ref={ref} className={`dialog ${className}`} aria-labelledby={heading}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="dialog-body">
        <header className="dialog-head">
          <h2 id={heading}>{title}</h2>
          <IconButton icon={X} label={t('common.close')} onClick={onClose} />
        </header>
        <div className="dialog-content">{children}</div>
        {footer && <footer className="dialog-foot">{footer}</footer>}
      </div>
    </dialog>
  );
}

/** A real link, so it can be opened in a new tab and announced as one. */
export function Link({ to, children, ...rest }: { to: string } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  const follow = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(to);
  };
  return <a href={to} onClick={follow} {...rest}>{children}</a>;
}

/**
 * A mark, drawn like the tag that hangs on the steel itself. Marks look like
 * this everywhere in the app and nothing else does, so they are easy to spot.
 */
export function MarkTag({ mark, size = 'small', selected = false }: { mark: string; size?: 'small' | 'large'; selected?: boolean }) {
  return <span className={`mark-tag ${size}${selected ? ' selected' : ''}`} dir="ltr" translate="no"><bdi>{mark}</bdi></span>;
}

/** Text that comes from a plan: never translated, and its direction never disturbs the sentence around it. */
export function Original({ children }: { children: string }) { return <bdi translate="no">{children}</bdi>; }

export function Progress({ value, label }: { value: number; label: string }) {
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div className="progress" role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
      <div className="progress-bar" style={{ inlineSize: `${percent}%` }} />
    </div>
  );
}
