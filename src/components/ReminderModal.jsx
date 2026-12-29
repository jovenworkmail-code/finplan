import { useState } from 'preact/hooks';
import { Modal } from './Modal.jsx';
import { getReminderGroupsForScope, buildGoogleCalendarUrl } from '../engine/reminders.js';
import { exportGoogleCalendarIcs } from '../store/export.js';
import { formatIDR, monthLabel, parseYm } from '../engine/format.js';

export function ReminderModal({ open, state, onClose, notify }) {
  const [scope, setScope] = useState('month');
  const [includeLiving, setIncludeLiving] = useState(false);
  const { year } = parseYm(state.activeMonth);
  const groups = open ? getReminderGroupsForScope(state, scope, includeLiving) : [];

  return (
    <Modal open={open} title="Reminder Google Calendar" onClose={onClose}>
      <div class="muted" style="margin-bottom:12px">
        Semua tagihan di tanggal jatuh tempo yang sama digabung jadi 1 event dengan 3 pengingat otomatis: <strong>H-7, H-3, dan H-1</strong>.
      </div>

      <div class="seg-control" style="margin-bottom:10px">
        <button
          type="button"
          class={`seg-btn ${scope === 'month' ? 'active' : ''}`}
          onClick={() => setScope('month')}
        >
          {monthLabel(state.activeMonth)}
        </button>
        <button
          type="button"
          class={`seg-btn ${scope === 'year' ? 'active' : ''}`}
          onClick={() => setScope('year')}
        >
          Setahun {year}
        </button>
      </div>

      <label class="row" style="font-size:12.5px;cursor:pointer;margin-bottom:12px">
        <input
          type="checkbox"
          checked={includeLiving}
          onChange={(e) => setIncludeLiving(e.target.checked)}
        />
        Sertakan pos Biaya Hidup (Bensin, Makan, Oli, Laundry)
      </label>

      <button
        type="button"
        class="btn primary full"
        style="margin-bottom:8px"
        disabled={groups.length === 0}
        onClick={() => {
          const count = exportGoogleCalendarIcs(state, scope, includeLiving);
          notify(`File .ics (${count} tanggal, alarm H-7/H-3/H-1) siap di-import ke Google Calendar`);
        }}
      >
        Unduh .ics untuk Google Calendar ({groups.length} tanggal)
      </button>

      <div class="muted" style="margin-bottom:12px">
        Cara cepat import semua sekaligus: buka <strong>calendar.google.com</strong> di akun Google-mu -> Setelan -> Impor & Ekspor -> pilih file `.ics` ini. Atau tap <strong>+ Google</strong> di bawah untuk tambah per tanggal langsung dari HP.
      </div>

      {groups.length === 0 ? (
        <div class="muted">Tidak ada tagihan jatuh tempo pada periode ini.</div>
      ) : (
        <div class="list" style="max-height:240px;overflow-y:auto">
          {groups.map((g) => (
            <div key={g.dateIso} class="list-item">
              <div class="item-body">
                <div class="item-title">
                  {g.day} {monthLabel(g.ym)} · {g.count} tagihan
                </div>
                <div class="item-sub">
                  {g.items.map((x) => x.name).join(', ')}
                </div>
              </div>
              <div class="row">
                <span class="item-amt">{formatIDR(g.totalAmount, state.settings.privacyMode)}</span>
                <a
                  class="link-btn"
                  href={buildGoogleCalendarUrl(g)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  + Google
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
