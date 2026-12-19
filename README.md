# PASTI JAKSEL — Pelayanan Anjungan Statistik Terpadu BPS Jakarta Selatan

Sistem antrian pengunjung KIOSK berbasis web (HTML5, CSS3, Vanilla JS, Python 3 + SQLite) untuk Pelayanan Statistik Terpadu (PST) **BPS Kota Administrasi Jakarta Selatan**. Dirancang agar berjalan ringan, responsif, mendukung mode offline pada aset utama (grafik, tanda tangan, QR code), dan dilengkapi panggilan suara berbasis AI berbahasa Indonesia.

---

## 1. Menjalankan Secara Lokal

### Prasyarat
- Python 3.10+ (disarankan Python 3.12 / 3.14)

### Langkah Cepat (Windows / Linux / macOS)
```bash
pip install -r requirements.txt
python server.py 8080
```
Atau di Windows, jalankan langsung **`start_kiosk.bat`**.

Akses aplikasi melalui browser:
- **Kiosk Pengunjung**: `http://localhost:8080/index.html`
- **Layar Antrian (Monitor Kedua)**: `http://localhost:8080/display.html`
- **Portal Pengunjung (QR Mobile)**: `http://localhost:8080/visitor.html`
- **Login Operator / Admin**: `http://localhost:8080/login.html`

> Saat pertama kali dijalankan, `server.py` otomatis membuat database SQLite `data/pasti_jaksel.db` beserta data awal petugas, jadwal piket hari ini, indikator penilaian, riwayat demo 1 minggu, dan akun login bawaan.

---

## 2. Daftar Halaman & Fitur Utama

| Halaman | Fungsi Utama |
|---|---|
| `index.html` | Landing page Kiosk bernuansa biru muda & aksen putih-hijau, logo BPS, BerAKHLAK, dan Reformasi Birokrasi; 3 layanan (**A. Perpustakaan Digital**, **B. Konsultasi Statistik**, **C. Rekomendasi Kegiatan Statistik**); popup tiket digital + QR Code (`js/qrcode.js`) + tombol manual **`Cetak Tiket di Counter`**; running text jam operasional; bubble chatbot **Tanya PASTI** (`js/chatbot.js`); tombol Login & Extend Layar. |
| `display.html` | Layar antrian 16:9 untuk monitor kedua (`Loket 1`, nomor dilayani, durasi layanan live, nama & foto petugas hari ini, sisa antrian A/B/C, area video promosi slideshow/lokal/YouTube, dan audio panggilan). |
| `visitor.html` | Laman eksternal hasil pindai QR Code pada tiket (tampilan pantauan antrian + status tiket pribadi `?ticket=...` tanpa video promosi, serta tautan ke Buku Tamu & Penilaian Pelayanan). |
| `buku-tamu.html` | Form biodata pengunjung: Nama Lengkap, Nomor WhatsApp, Alamat, Jenis Kelamin (`Laki-laki`/`Perempuan`), Usia, Pekerjaan (dropdown standar), Jenis Keperluan, dan kanvas Tanda Tangan Digital; otomatis kembali ke `visitor.html` setelah terkirim. |
| `penilaian.html` | Form penilaian layanan 1–5 bintang berdasarkan indikator aktif dari menu Admin; otomatis kembali ke `visitor.html`. |
| `login.html` | Halaman login terdedikasi (tanpa modal) yang langsung mengarahkan sesuai role (`operator.html` / `admin.html`). |
| `operator.html` | **Dashboard** (KPI, grafik kunjungan harian, **Line Chart** tren 1 minggu, grafik keperluan/JK/pekerjaan/usia + **Unduh CSV** per grafik), **Antrian & Pelayanan** (wajib isi biodata pada siklus 17.00 berjalan sebelum dipanggil + panggilan suara AI Bahasa Indonesia `id-ID-GadisNeural` / `id-ID-ArdiNeural`), **Penilaian Layanan** (filter tanggal, pencarian, jumlah baris per halaman). |
| `admin.html` | **Petugas** (CRUD petugas, tombol `+ Tambah Petugas`, unggah **Foto Petugas** 256×256 px, multi-role `Operator`/`Admin`), **Jadwal & Matrik Piket** (kalender interaktif 2 petugas/hari, ekspor/impor `.xlsx`, penggantian petugas hari ini beserta alasan), **Pengingat WA Piket** (pengingat operator bertugas besok dari nomor WhatsApp Bisnis BPS Jaksel via WA Web/App, Meta Cloud API, atau Gateway Custom + riwayat log & template pesan), **Akses Penilaian Layanan**, **Rekap Petugas Terbaik** (penilaian bulanan lengkap dengan Podium Top 3, indeks kinerja berbobot, grafik perbandingan, dan ekspor CSV), **Database Pengunjung** (+ ekspor CSV), dan **Pengaturan Layar & Printer**. |

---

## 3. Aturan Bisnis & Arsitektur Penting

- **Auto-Reset Harian Pukul 17.00 WIB**: Siklus antrian (`cycleKey`) berganti setiap pukul **17:00 waktu setempat** melalui pengecekan server & daemon background (`check_and_reset_1700_loop`).
- **Biodata Gate per Siklus**: Operator tidak dapat memanggil nomor antrian sebelum pengunjung mengisi Buku Tamu pada siklus 17.00 yang sedang berjalan.
- **Panggilan Suara AI (`POST /api/tts`, `GET /api/tts/status`)**: Menggunakan `edge-tts` suara Neural Bahasa Indonesia (`id-ID-GadisNeural` dan `id-ID-ArdiNeural`) dengan cache disk atomik di `data/tts_cache/`, fallback TTS HTTP, dan cadangan `window.speechSynthesis`.
- **Database**: SQLite di `data/pasti_jaksel.db` (diabaikan oleh Git agar tidak terjadi konflik file biner antar PC).

---

## 4. Akun Login Bawaan (`users`)

| Username | Password | Role |
|---|---|---|
| `admin` | `admin123` | Admin |
| `operator1` | `operator123` | Operator |
| `operator2` | `operator123` | Operator |
| `supervisor` | `bpsjaksel` | Admin & Operator (Multi-Role) |
| `petugas` | `bpsjaksel` | Admin & Operator (Multi-Role) |

> **Penting:** Ganti kata sandi bawaan pada database produksi sebelum dipakai di internet publik.

---

## 5. Sinkronisasi Antar PC (Antigravity Rumah <-> PC Kantor)

1. Push repository ini ke **GitHub Repository** Anda:
   ```bash
   git remote add origin https://github.com/dimasfuu/PASTI-JAKSEL-V.2.0.git
   git branch -M main
   git push -u origin main
   ```
2. Di PC kantor, jalankan sekali:
   ```bash
   git clone https://github.com/dimasfuu/PASTI-JAKSEL-V.2.0.git
   cd PASTI-JAKSEL-V.2.0
   pip install -r requirements.txt
   python server.py 8080
   ```
3. Buka folder `PASTI-JAKSEL-V.2.0` di **Antigravity** PC kantor. Setiap selesai bekerja di satu PC, jalankan `git add . && git commit -m "..." && git push`, dan jalankan `git pull` di PC lainnya.

---

## 6. Panduan Singkat Deploy ke Server Hosting

Aplikasi membutuhkan lingkungan **Python 3** dengan penyimpanan persisten (VPS Linux, Railway/Render dengan Persistent Volume, atau Docker):

- **Environment Variable Wajib**: `TZ=Asia/Jakarta` (agar reset pukul 17.00 WIB akurat).
- **Docker**: Gunakan `Dockerfile` yang tersedia dan mount volume ke `/app/data`:
  ```bash
  docker build -t pasti-jaksel .
  docker run -d -p 8080:8080 -e TZ=Asia/Jakarta -v $(pwd)/data:/app/data --name pasti-jaksel pasti-jaksel
  ```
- **Setelah Online**: Buka `Admin -> Pengaturan Layar & Printer -> Link Dasar QR Code` dan isi dengan URL domain publik Anda (mis. `https://pasti-jaksel.bps.go.id`).
