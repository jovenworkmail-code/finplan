import { useEffect, useRef } from 'preact/hooks';

let openModalCount = 0;

export function Modal({ open, title, onClose, children }) {
  const sheet = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement;
    openModalCount += 1;
    document.body.style.overflow = 'hidden';
    sheet.current?.focus();
    const handleKey = (e) => {
      if (!sheet.current || !sheet.current.contains(document.activeElement)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close.current();
      }
      if (e.key !== 'Tab') return;
      const items = [...sheet.current.querySelectorAll('button, input, select, textarea, a[href], summary')]
        .filter((item) => !item.disabled && item.getClientRects().length);
      const first = items[0];
      const last = items.at(-1);
      if (e.shiftKey && (document.activeElement === first || document.activeElement === sheet.current)) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('keydown', handleKey);
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) {
        document.body.style.overflow = '';
      }
      if (previous?.isConnected) previous.focus();
    };
  }, [open]);
  if (!open) return null;
  return (
    <div class="modal-backdrop" onClick={onClose}>
      <div ref={sheet} class="modal-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <div class="modal-handle" />
        <div class="section-head">
          <h3 class="section-title">{title}</h3>
          <button type="button" class="link-btn muted-link" onClick={onClose}>Tutup</button>
        </div>
        {children}
      </div>
    </div>
  );
}
