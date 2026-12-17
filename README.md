# Multi Account AI

Aplikasi lintas platform (**Windows Desktop & Android APK**) buatan **RQSTUDIO** (**RAHMAD QURAISY**) untuk mengelola banyak akun asisten AI dalam satu tempat, lengkap dengan sesi terisolasi, grup kolaborasi multi-AI, proxy pool, sinkronisasi cadangan terenkripsi, dan pengecekan pembaruan GitHub langsung dari aplikasi.

Tersedia dalam **Bahasa Indonesia** (bawaan) dan **English**.

## Fitur Utama

- **Multi-Provider Penuh** — Mendukung preset **Muse · Meta**, **ChatGPT (GPT)**, **Claude**, **Gemini**, **Google Flow**, **DeepSeek**, serta **Situs Kustom**.
- **Sesi Web Terisolasi & Smart Switch Kuota (Windows Desktop)** — Setiap akun berjalan pada partisi sesi sendiri (`persist:acct_<id>`) dengan pencatatan sisa kuota (`%`), catatan waktu reset, dan tombol **Smart Switch** untuk langsung melompat ke akun dengan kuota tertinggi.
- **Impor & Ekspor Cookie (Windows Desktop)** — Mendukung format array JSON, Netscape `cookies.txt`, dan header `Cookie:`.
- **Grup AI Collab Akun Web** — Gabungkan akun web yang sudah masuk (Muse, Gemini, ChatGPT, dll., bisa pilih semua akun) dalam satu grup, dengan tugas bersama dan tombol **Teruskan ke Akun Berikutnya** untuk serah-terima tugas saat kuota habis (salin tugas, tempel di akun tujuan).
- **Proxy per Akun (HTTP / SOCKS5)** — Pilih lokasi egress (US, UK, SG, JP) dan verifikasi GeoIP sebelum memasang proxy pada akun terpilih, atau masukkan proxy manual. Pengaturan tiap akun terpisah.
- **Cadangan & Sinkronisasi Terenkripsi Lintas Perangkat (`.rqai`)** — Ekspor/impor data antar perangkat **Windows ↔ Android** menggunakan enkripsi **AES-256-GCM** (PBKDF2-SHA256).
- **In-App Updater GitHub** — Di menu **Pengaturan**, klik **Cek Pembaruan**; jika ada versi baru, klik **Unduh & Install** untuk mengunduh installer dari GitHub Releases dan memperbarui otomatis.

- **Tema Synthwave** — Tema neon ala VS Code SynthWave di menu **Pengaturan**, selain tema Gelap dan Terang.

## Instalasi

### Windows (`.exe`)

1. Buka tab **Releases** pada repositori GitHub ini (atau tab **Actions → Build Windows Installer & Android APK** → artefak `multi-account-ai-windows-x64`).
2. Unduh `Multi-Account-AI-Setup-1.5.0-x64.exe` lalu jalankan installer.
3. Jika Windows SmartScreen muncul, pilih **More info → Run anyway**.

### Android (`.apk`)

1. Buka tab **Releases** pada repositori GitHub ini (atau tab **Actions → Build Windows Installer & Android APK** → artefak `multi-account-ai-android-apk`).
2. Unduh `Multi-Account-AI-v1.5.0-android.apk` ke ponsel Android Anda lalu instal (aktifkan izin *Install unknown apps* jika diminta).

## Cara Menggunakan

1. **Akun Web & Smart Switch:** Buka **Akun Web → + Akun Baru**, pilih preset provider (Muse · Meta, ChatGPT (GPT), Claude, Gemini, Google Flow, DeepSeek, Situs Kustom), atur proxy dan sisa kuota, lalu klik **Simpan**. Gunakan tombol **Smart Switch** untuk berpindah cepat ke akun dengan kuota terbanyak.
2. **Grup AI Collab:** Buka **Grup AI → + Grup Baru**, pilih akun web yang sudah masuk (atau **Pilih Semua Akun**), tulis tugas bersama, lalu gunakan **Teruskan ke Akun Berikutnya** untuk serah-terima.
3. **Proxy:** Pilih negara lalu jalankan **Auto** untuk mencari dan memverifikasi proxy, atau pilih **Proxy Manual** untuk memasukkan endpoint sendiri. Gunakan **Disable** untuk kembali ke Direct.
4. **Tema Synthwave:** Buka **Pengaturan → Tema Tampilan → Synthwave (Neon)**, lalu Simpan.
5. **Sinkronisasi `.rqai` & Updater GitHub:** Buka **Pengaturan** untuk mengekspor/memulihkan file `.rqai` terenkripsi antar perangkat Windows ↔ Android serta mengecek rilis terbaru di GitHub.

## Build dari Source Code & GitHub Actions

```bash
npm install
npm start                # Menjalankan versi desktop
npm run build:win        # Build installer Windows x64 (.exe)
npm run prepare:web      # Menyiapkan aset web (www/) untuk Android
npx cap add android      # Membuat proyek Android (cukup sekali)
npm run build:android    # Build Android Debug APK
```

Di GitHub, buka **Actions → Build Windows Installer & Android APK → Run workflow** (atau push tag `v1.0.0`) untuk membangun `.exe` dan `.apk` sekaligus secara otomatis.

## Lisensi

Dirilis di bawah [MIT License](LICENSE). Hak Cipta © 2026 **RQSTUDIO** — Pembuat: **RAHMAD QURAISY** (`rqstudio11@gmail.com`).

## Changelog

- **v1.5.0** — Responsive desktop layout, concise Auto/Manual/Disable proxy controls, GeoIP-verified country proxy (US/UK/SG/JP), navigation hardening.
- **v1.3.0** — Proxy Intelligence with GeoIP verification.
