import { useState, useEffect } from 'preact/hooks';
import { Modal } from './Modal.jsx';

const HELP_GUIDES = {
  home: {
    label: 'Beranda',
    summary: 'Ringkasan kondisi uangmu hari ini: saldo real di tangan, sisa tagihan, dan tombol catat pengeluaran 1-tap.',
    steps: [
      'Saat gaji masuk di tanggal gajian, tap "Belum gajian · Tap jika gaji masuk" supaya Sisa Uang Real langsung terisi.',
      'Setiap beli kebutuhan rutin (seperti Bensin atau Dada Ayam), cukup tap 1x tombol di Catat Cepat. Sisa jatahnya langsung terpotong otomatis.',
      'Untuk pengeluaran mendadak di luar rencana, tap "+ Catat" lalu pilih kategori atau buat kategori baru.'
    ],
    features: [
      { title: 'Sisa Uang Real', desc: 'Pemasukan yang sudah diterima dikurangi tagihan yang sudah lunas dan catatan di luar rencana.' },
      { title: 'Proyeksi Akhir', desc: 'Perkiraan sisa uang di akhir bulan setelah semua pemasukan dan pengeluaran terencana selesai.' },
      { title: 'Tombol Undo & Ikon Sampah', desc: 'Salah pencet Catat Cepat? Langsung tap Undo di notifikasi atas, atau hapus lewat ikon sampah di Catatan Terakhir.' },
      { title: 'Swipe Kiri / Kanan', desc: 'Geser layar ke kiri atau kanan dengan jari untuk pindah antar tab dengan cepat.' }
    ]
  },
  monthly: {
    label: 'Bulanan',
    summary: 'Daftar lengkap pemasukan, checklist tagihan bulanan, catatan harian, dan ringkasan setahun.',
    steps: [
      'Gunakan panah kiri/kanan di atas untuk melihat bulan lain, atau pindah ke tab "Tahun" untuk melihat tabel 12 bulan.',
      'Centang lingkaran di bagian Pemasukan saat uang benar-benar masuk, dan centang Pengeluaran saat tagihan sudah dibayar.',
      'Pakai filter "Belum Lunas" saat hari gajian agar fokus pada tagihan yang tersisa saja.'
    ],
    features: [
      { title: 'Drag-Tick (Geser Centang)', desc: 'Tahan dan geser jari melewati beberapa lingkaran centang sekaligus untuk melunasi banyak tagihan cepat.' },
      { title: 'Ubah Nominal Realisasi', desc: 'Tap nama tagihan (bukan lingkarannya) jika nominal bayar aktual berbeda dari rencana awal.' },
      { title: 'Pos Potong Jatah', desc: 'Saat jatah pos seperti Oli Motor atau Bensin habis dipakai lewat Catat Cepat, pos otomatis tercentang lunas.' },
      { title: 'Generate Report & Export', desc: 'Tap "Laporan" untuk membuat laporan bulanan/tahunan siap cetak PDF, salin teks, unduh HTML, Excel, atau CSV.' }
    ]
  },
  pockets: {
    label: 'Kantong',
    summary: 'Checklist panduan membagi uang gajian ke kantong-kantong terpisah di Bank Jago agar uang tidak tercampur.',
    steps: [
      'Saat gaji masuk ke Kantong Utama Bank Jago, buka tab Kantong ini.',
      'Tap ikon Salin di sebelah nominal tiap kantong, lalu paste di aplikasi Bank Jago saat memindahkan dana.',
      'Setelah dana dipindah, centang lingkarannya di FinPlan. Ulangi sampai semua kantong selesai.'
    ],
    features: [
      { title: 'Sisa di Kantong Utama', desc: 'Uang gajian yang belum dipindahkan. Akan turun mendekati Rp0 atau sisa Buffer Kas saat semua dicentang.' },
      { title: 'Pecahan Reksa Dana Otomatis', desc: 'Di kantong tabungan, sudah dihitung otomatis pembagian 70% Pasar Uang dan 30% Saham untuk dibeli di Bibit.' },
      { title: 'Aturan Uang Bebas Pakai & Tarik Duluan', desc: 'Atur porsi bebas pakai (20%, maks Rp500 rb) atau tarik duluan dari Tabungan yang otomatis memotong bulan depan.' },
      { title: 'Cocokkan Saldo Bank Jago', desc: 'Buka bagian Cocokkan Saldo untuk memasukkan saldo asli tiap kantong dan mendeteksi selisih yang lupa dicatat.' }
    ]
  },
  debt: {
    label: 'Tagihan',
    summary: 'Pantau target bebas utang, tren penurunan cicilan 6 bulan ke depan, dan simulasi sebelum tarik pinjaman baru.',
    steps: [
      'Cek kartu paling atas untuk melihat bulan target bebas utang (Rp0) dan total sisa cicilan.',
      'Gunakan filter provider di "Estimasi Limit Kembali" untuk tahu berapa pokok limit (misalnya GoPay Pinjam) yang kembali bulan ini.',
      'Buka "Kalkulator Pinjaman Baru" sebelum meminjam lagi agar tahu potongan provisi, bunga, dan biaya totalnya.'
    ],
    features: [
      { title: 'Timeline 6 Bulan', desc: 'Grafik bar yang menunjukkan penurunan total cicilan dari bulan ke bulan sampai lunas.' },
      { title: 'Estimasi Limit Kembali', desc: 'Menghitung porsi pokok dari cicilan bulan ini (karena bunga dan biaya layanan tidak mengembalikan limit).' },
      { title: 'Daftar Pinjaman', desc: 'Menampilkan tenor, periode aktif, pokok per bulan, dan sisa cicilan tiap pinjaman.' }
    ]
  },
  target: {
    label: 'Tabungan',
    summary: 'Simulasi tabungan Reksa Dana, checklist setoran Bibit bulanan, Budget Trip, dan pantauan harga tiket.',
    steps: [
      'Di sub-tab "Reksa Dana", centang Checklist Setoran Bibit tiap selesai beli reksa dana agar Saldo Aktual bertambah otomatis.',
      'Geser slider alokasi Pasar Uang vs Saham dan pilih skenario (Konservatif, Moderat, Optimis, Pesimis) untuk melihat proyeksi akhir.',
      'Buka "Budget Trip" untuk cek estimasi biaya dalam Rupiah & Yen (JPY), dan "Tiket" untuk mencatat harga pesawat.'
    ],
    features: [
      { title: 'Checklist Setoran Bibit', desc: 'Centang tiap bulan yang sudah dibeli di Bibit untuk mengisi Saldo Aktual secara otomatis.' },
      { title: 'Aktual vs Proyeksi', desc: 'Persentase progres memakai saldo aktual milikmu, sedangkan proyeksi akhir dihitung dari jadwal setoran bulanan.' },
      { title: 'Status Budget Trip', desc: 'Tap badge status (Belum, DP, Lunas, Opsional) di tiap item untuk mengganti status pembayaran.' },
      { title: 'Kurs Real-Time Manual', desc: 'Ubah angka kurs 1 JPY (Rp) kapan saja untuk otomatis menghitung ulang seluruh budget dalam Yen.' }
    ]
  },
  settings: {
    label: 'Setelan',
    summary: 'Pengaturan gaji, kategori custom, tema, keamanan PIN, serta backup dan pindah data antar perangkat.',
    steps: [
      'Lakukan "Backup JSON" secara berkala (minimal seminggu sekali) agar data aman tersimpan di perangkat.',
      'Untuk menyamakan data antara iPhone dan laptop, kirim file hasil Backup JSON lalu klik "Import JSON" di perangkat tujuan.',
      'Aktifkan PIN Kunci Aplikasi jika ingin melindungi catatan keuangan saat HP dipinjam orang lain.'
    ],
    features: [
      { title: '100% Lokal & Privat', desc: 'Semua data tersimpan di penyimpanan lokal browser/HP, tidak dikirim ke server mana pun.' },
      { title: 'Kategori Fleksibel', desc: 'Tambah atau hapus kategori pengeluaran sesuai kebutuhanmu sendiri.' },
      { title: 'Mode Privasi (Ikon Mata)', desc: 'Sembunyikan semua angka nominal menjadi Rp •••••• saat membuka aplikasi di tempat umum.' }
    ]
  }
};

const GUIDE_ORDER = ['home', 'monthly', 'pockets', 'debt', 'target', 'settings'];

export function HelpModal({ open, activeTab, onClose }) {
  const [selected, setSelected] = useState(activeTab || 'home');

  useEffect(() => {
    if (open) {
      setSelected(HELP_GUIDES[activeTab] ? activeTab : 'home');
    }
  }, [open, activeTab]);

  const guide = HELP_GUIDES[selected] || HELP_GUIDES.home;

  return (
    <Modal open={open} title={`Panduan · ${guide.label}`} onClose={onClose}>
      <div class="row pill-scroll" style="gap:4px;margin:-2px 0 14px;padding-bottom:2px">
        {GUIDE_ORDER.map((id) => (
          <button
            key={id}
            type="button"
            class={`filter-tab ${selected === id ? 'active' : ''}`}
            onClick={() => setSelected(id)}
          >
            {HELP_GUIDES[id].label}
          </button>
        ))}
      </div>

      <p class="help-summary">{guide.summary}</p>

      <div class="help-block">
        <div class="help-heading">Cara Pakai</div>
        <div class="help-steps">
          {guide.steps.map((step, i) => (
            <div key={i} class="help-step">
              <span class="help-step-num">{i + 1}</span>
              <span>{step}</span>
            </div>
          ))}
        </div>
      </div>

      <div class="help-block">
        <div class="help-heading">Fitur Utama</div>
        <div class="list">
          {guide.features.map((f) => (
            <div key={f.title} class="help-feature">
              <div class="help-feature-title">{f.title}</div>
              <div class="help-feature-desc">{f.desc}</div>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
