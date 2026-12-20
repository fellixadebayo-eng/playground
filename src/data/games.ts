// ============================================================================
// DAFTAR GAME & ALAT BANTU MEJA — FELLIX'S PLAYGROUND
// ============================================================================
// Untuk menambahkan game baru di kemudian hari:
// 1. Tambahkan objek baru ke dalam array `GAMES_LIST` di bawah ini.
// 2. Pastikan `id` bersifat unik (huruf kecil & tanda hubung, contoh: 'tebak-gaya').
// 3. Pilih `icon` dari daftar: 'wheel' | 'dice' | 'counter' | 'puzzle' | 'plus'
//    (atau tambahkan ikon baru di `src/components/GameIcon.tsx`).
// 4. Hubungkan `id` tersebut ke komponen React game Anda di file:
//    `src/components/GameContainer.tsx` (lihat komentar di dalam fungsi renderGameContent).
// ============================================================================

export type GameStatus = 'ready' | 'coming-soon';
export type GameIconKey =
  | 'wheel'
  | 'dice'
  | 'counter'
  | 'werewolf'
  | 'undercover'
  | 'puzzle'
  | 'plus';

export interface GameItem {
  /** ID unik yang digunakan untuk routing sederhana (#game/<id>), mapping komponen, dan penyimpanan Cara Main */
  id: string;
  /** Nomor urut editorial (01, 02, dst.) */
  order: string;
  /** Nama ikon untuk kartu dan dropdown */
  icon: GameIconKey;
  /** Judul utama game (ditampilkan dengan font Serif) */
  title: string;
  /** Deskripsi singkat 1 baris mengenai fungsi alat/game saat nongkrong */
  description: string;
  /** Kategori singkat alat bantu */
  category: string;
  /** Status ketersediaan: 'ready' atau 'coming-soon' */
  status: GameStatus;
  /** Panduan bawaan sebelum disunting/disimpan ke Google Apps Script */
  defaultRules: string;
}

export const GAMES_LIST: GameItem[] = [
  {
    id: 'spinning-wheel',
    order: '01',
    icon: 'wheel',
    title: 'Spinning Wheel',
    description: 'Masukkan daftar nama lalu putar roda untuk menentukan giliran atau pilihan meja.',
    category: 'Penentu Giliran',
    status: 'ready',
    defaultRules:
      '- Ketik nama pemain atau pilihan di kolom input lalu tekan Tambah.\n  - Minimal masukkan 2 nama agar roda dapat diputar.\n  - Aktifkan opsi hapus otomatis jika tidak ingin nama yang sama terpilih dua kali.\n- Tekan Putar Roda dan jalankan hasil yang muncul secara langsung.',
  },
  {
    id: 'dadu',
    order: '02',
    icon: 'dice',
    title: 'Dadu',
    description: 'Pengganti dadu fisik dengan pilihan 1 hingga 6 dadu sekaligus.',
    category: 'Alat Meja',
    status: 'ready',
    defaultRules:
      '- Pilih jumlah dadu yang dibutuhkan (1 sampai 6 dadu).\n- Tekan Kocok Dadu secara bergantian di tengah meja.\n  - Total angka otomatis dijumlahkan di bawah dadu.\n  - Riwayat lemparan terakhir tercatat untuk memastikan giliran adil.',
  },
  {
    id: 'counter-poin',
    order: '03',
    icon: 'counter',
    title: 'Counter Poin',
    description: 'Penghitung skor 1–10 pemain serta mode khusus Badminton, Basket, Voli, dan lainnya.',
    category: 'Pencatat Skor',
    status: 'ready',
    defaultRules:
      '- Pilih mode permainan di bagian atas layar:\n  - Mode Bebas mendukung 1 sampai 10 pemain dengan nama yang bisa diubah.\n  - Mode Olahraga (Badminton, Basket, Voli, Tenis Meja, Futsal) otomatis menyesuaikan aturan skor dan set.\n- Gunakan tombol + atau - untuk mencatat poin langsung di lapangan atau meja.',
  },
  {
    id: 'segera-hadir-satu',
    order: '04',
    icon: 'werewolf',
    title: 'Werewolf',
    description: 'Permainan deduksi sosial P2P tanpa database dengan 5 peran inti dan timer.',
    category: 'Deduksi Sosial',
    status: 'ready',
    defaultRules:
      '- Buat room (Online P2P atau Simulasi Lokal) dan atur komposisi 5 peran (Werewolf, Guardian, Seer, Hunter, Villager).\n  - Minimal 3 pemain (jika di bawah 5 pemain, otomatis 1 Werewolf dan 1 Seer).\n  - Atur durasi Fase Malam serta pilih Voting Siang bertimer (Timed) atau bebas (Untimed).\n- Tahap Pembagian Peran:\n  - Tahan tombol Tahan untuk Lihat Peran agar tidak terintip teman di sebelah.\n- Fase Malam (Serentak):\n  - Werewolf berkoordinasi di chat khusus untuk memilih target atau memilih No-Kill (jika seri otomatis Tie-Skip).\n  - Guardian melindungi 1 pemain, dan Seer menerawang 1 pemain secara rahasia.\n- Fase Siang, Hunter Revenge, & Kondisi Menang:\n  - Jika Hunter gugur (malam/siang), Hunter menembak 1 pemain lain sebelum lanjut.\n  - Warga menang jika seluruh Werewolf tereliminasi; Werewolf menang jika jumlahnya >= warga tersisa.',
  },
  {
    id: 'undercover',
    order: '05',
    icon: 'undercover',
    title: 'Undercover',
    description: 'Tebak siapa pemegang kata berbeda atau Mr. White tanpa batas waktu.',
    category: 'Deduksi Kata',
    status: 'ready',
    defaultRules:
      '- Buat room lewat Kode Room (Online P2P via PeerJS atau Simulasi Lokal) dengan minimal 3 pemain.\n  - Pilih filter kategori dan level kata (diambil dari Google Sheets atau cache offline).\n  - Peran Mr. White otomatis terbuka jika total pemain minimal 6 orang (3–5 pemain terkunci di 0).\n  - Jumlah Undercover + Mr. White wajib lebih kecil dari jumlah Civilian.\n- Kata Rahasia & Diskusi (Tanpa Timer):\n  - Tahan atau ketuk tombol di HP masing-masing untuk melihat kata rahasia sendiri.\n  - Civilian dan Undercover hanya melihat katanya saja tanpa label peran.\n  - Mr. White tidak mendapat kata dan dijamin tidak mendapat urutan bicara pertama.\n- Voting & Tebakan Mr. White:\n  - Semua pemain hidup memilih 1 pemain secara rahasia (status sudah/belum memilih terlihat real-time).\n  - Jika seri, tidak ada yang tereliminasi dan kembali ke diskusi.\n  - Jika Mr. White tereliminasi, ia mendapat 1 kesempatan menebak kata Civilian untuk langsung menang.\n- Kondisi Menang:\n  - Civilian menang jika semua Undercover dan Mr. White tereliminasi.\n  - Undercover / Mr. White menang jika jumlah mereka >= jumlah Civilian tersisa, atau tebakan Mr. White benar.',
  },

  // // ... TAMBAHKAN GAME BARU DI SINI ...
  // {
  //   id: 'nama-game-baru',
  //   order: '05',
  //   icon: 'plus',
  //   title: 'Judul Game Baru',
  //   description: 'Deskripsi singkat 1 baris tentang cara alat ini dipakai bersama teman.',
  //   category: 'Kategori',
  //   status: 'ready',
  //   defaultRules: '- Langkah pertama\n  - Detail langkah pertama',
  // },
];
