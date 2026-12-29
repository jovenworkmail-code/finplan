import { useState } from 'preact/hooks';
import { hashPin } from '../store/db.js';

export function PinGate({ pinHash, onUnlock }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  const handleDigit = async (digit) => {
    setError('');
    const next = (code + digit).slice(0, 6);
    setCode(next);
    if (next.length >= 4) {
      const h = await hashPin(next);
      if (h === pinHash) {
        onUnlock();
      } else if (next.length === 6) {
        setError('PIN salah, coba lagi');
        setCode('');
      }
    }
  };

  const checkManual = async () => {
    const h = await hashPin(code);
    if (h === pinHash) {
      onUnlock();
    } else {
      setError('PIN salah');
      setCode('');
    }
  };

  return (
    <div class="pin-screen">
      <div class="brand-dot" style="width:52px;height:52px;font-size:24px;border-radius:16px">F</div>
      <div>
        <h2 style="margin:0">FinPlan Terkunci</h2>
        <div class="muted">Masukkan PIN untuk membuka data keuanganmu</div>
      </div>
      <div class="pin-dots">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} class={`pin-dot ${i < code.length ? 'filled' : ''}`} />
        ))}
      </div>
      {error && <div style="color:var(--red);font-size:12px;font-weight:700">{error}</div>}
      <div class="pin-pad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} type="button" class="pin-key" onClick={() => handleDigit(d)}>{d}</button>
        ))}
        <button type="button" class="pin-key" style="font-size:14px" onClick={() => setCode('')}>Hapus</button>
        <button type="button" class="pin-key" onClick={() => handleDigit('0')}>0</button>
        <button type="button" class="pin-key" style="font-size:14px;color:var(--primary)" onClick={checkManual}>OK</button>
      </div>
    </div>
  );
}
