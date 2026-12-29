import { useRef, useEffect } from 'preact/hooks';

export function useDragTick(group, onSet) {
  const dragRef = useRef({ active: false, targetValue: true, visited: new Set() });
  const cbRef = useRef(onSet);
  cbRef.current = onSet;

  useEffect(() => {
    const handleMove = (e) => {
      if (!dragRef.current.active) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const hit = el && el.closest ? el.closest(`[data-drag-group="${group}"]`) : null;
      if (!hit) return;
      const id = hit.getAttribute('data-drag-id');
      if (!id || dragRef.current.visited.has(id)) return;
      dragRef.current.visited.add(id);
      cbRef.current(id, dragRef.current.targetValue);
    };

    const handleEnd = () => {
      dragRef.current.active = false;
      dragRef.current.visited.clear();
    };

    window.addEventListener('pointermove', handleMove, { passive: true });
    window.addEventListener('pointerup', handleEnd);
    window.addEventListener('pointercancel', handleEnd);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleEnd);
      window.removeEventListener('pointercancel', handleEnd);
    };
  }, [group]);

  const bindRow = (id) => ({
    'data-drag-group': group,
    'data-drag-id': id
  });

  const bindCheck = (id, currentChecked) => ({
    'data-drag-group': group,
    'data-drag-id': id,
    onPointerDown: (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      const targetValue = !currentChecked;
      dragRef.current = {
        active: true,
        targetValue,
        visited: new Set([id])
      };
      cbRef.current(id, targetValue);
    },
    onKeyDown: (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        cbRef.current(id, !currentChecked);
      }
    }
  });

  return { bindRow, bindCheck };
}
