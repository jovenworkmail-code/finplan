export function Modal({ open, title, onClose, children }) {
  if (!open) return null;
  return (
    <div class="modal-backdrop" onClick={onClose}>
      <div class="modal-sheet" onClick={(e) => e.stopPropagation()}>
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
