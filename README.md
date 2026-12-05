# Multi Account AI

Aplikasi lintas platform (**Windows Desktop & Android APK**) buatan **RQSTUDIO** (RAHMAD QURAISY) untuk mengelola akun AI berbasis web, agen API (OpenAI-compatible / Ollama), dan ruang grup multi-AI dalam satu tempat.

Tersedia dalam **Bahasa Indonesia** dan **English**.

## Fitur Utama

- **Sesi Web Terisolasi per Akun (Windows Desktop)** — Setiap akun AI web berjalan pada partisi sesi Electron sendiri (`persist:acct_<id>`), sehingga cookie, cache, dan sesi login tidak saling bercampur. Mendukung preset Muse, ChatGPT, Claude, Gemini, DeepSeek, maupun URL kustom.
- **Impor & Ekspor Cookie (Windows Desktop)** — Impor cookie sesi dari array JSON, Netscape `cookies.txt`, atau header `Cookie:`, serta salin cookie aktif kapan saja.
- **Proxy per Akun & Penguji IP** — Atur proxy HTTP, HTTPS, atau SOCKS5 terpisah untuk tiap akun di Windows Desktop dan uji koneksi langsung dari aplikasi.
- **Agen API OpenAI-Compatible (Windows & Android)** — Hubungkan OpenAI, DeepSeek, OpenRouter, Groq, atau Ollama lokal (`http://127.0.0.1:11434/v1` / IP LAN) dengan pencatatan latensi respons.
- **Grup Multi-AI (Windows & Android)** — Gabungkan beberapa agen API dalam satu ruang chat dengan mode **Paralel** (semua menjawab serentak) atau **Review** (menjawab berurutan dan saling mengoreksi), dukungan `@mention`, konteks bersama, serta ekspor percakapan ke `.md`.
- **Cadangan Terenkripsi Lintas Perangkat (`.rqai`)** — Ekspor dan pulihkan seluruh daftar akun, agen, grup, dan pengaturan menggunakan enkripsi **AES-256-GCM** (PBKDF2-SHA256) yang kompatibel penuh antara **Windows dan Android**.
- **Kenyamanan Desktop & Mobile** — Tema gelap/terang, tata letak responsif untuk ponsel Android, minimize ke System Tray (Windows), dan pintasan global `Ctrl+Shift+M` (Windows).

## Instalasi

### Windows (`.exe`)

1. Buka tab **Releases** pada repositori GitHub ini (atau tab **Actions → Build Windows Installer & Android APK** lalu pilih run terbaru yang berhasil).
2. Unduh file `Multi-Account-AI-Setup-1.0.0-x64.exe` (jika dari Actions, ekstrak arsip `multi-account-ai-windows-x64`).
3. Jalankan installer `.exe` dan ikuti panduan hingga selesai.
4. Jika Windows SmartScreen menampilkan peringatan *"Windows protected your PC"*, klik **More info → Run anyway**.

### Android (`.apk`)

1. Buka tab **Releases** pada repositori GitHub ini (atau tab **Actions → Build Windows Installer & Android APK** → artefak `multi-account-ai-android-apk`).
2. Unduh file `Multi-Account-AI-v1.0.0-android.apk` ke ponsel Android Anda.
3. Ketuk file `.apk` tersebut untuk menginstal (aktifkan izin **Install unknown apps / Instal aplikasi tidak dikenal** jika diminta oleh Android).
4. **Catatan platform Android:** Fitur **Agen API**, **Grup Multi-AI**, **Cadangan Terenkripsi `.rqai`**, **Bahasa**, dan **Tema** berjalan penuh di Android. Untuk **Akun Web**, tautan dibuka melalui browser sistem/tab karena isolasi partisi cookie WebView per-akun dan routing proxy per-akun hanya tersedia di versi Windows Desktop.

## Cara Menggunakan

### 1. Menambah & Mengelola Akun Web AI

1. Pilih menu **Akun Web** di bilah kiri, lalu klik **+ Akun Baru**.
2. Pilih **Preset Layanan** (Muse, ChatGPT, Claude, Gemini, DeepSeek, atau Custom URL), beri **Nama Akun**, dan isi **Proxy** jika diperlukan (Windows).
3. Klik **Simpan**. Di Windows, halaman web otomatis terbuka pada partisi sesi yang terpisah dari akun lain; di Android, Anda dapat membukanya langsung lewat tombol **Buka Layanan**.

### 2. Impor & Ekspor Cookie Sesi (Windows)

1. Pilih akun pada tab **Akun Web**, lalu klik tombol **Cookie** di bilah atas.
2. Untuk mengimpor: tempel cookie dari browser (array JSON seperti ekspor *Cookie-Editor*, Netscape `cookies.txt`, atau header `Cookie: nama=nilai; ...`), lalu klik **Impor Cookie**.
3. Untuk mengekspor: klik **Salin Cookie Aktif** agar cookie sesi tersalin ke clipboard dalam format JSON.

### 3. Menghubungkan Agen API (OpenAI, DeepSeek, OpenRouter, Ollama)

1. Buka menu **Agen API**, lalu klik **+ Agen API**.
2. Isi **Nama Agen**, **Base URL** (mis. `https://api.deepseek.com/v1`, `https://api.openai.com/v1`, atau `http://192.168.1.10:11434/v1` untuk Ollama di jaringan lokal), **API Key** (opsional untuk Ollama), **Nama Model**, dan **Instruksi Sistem**.
3. Klik **Simpan**, tulis pesan di kolom bawah, lalu tekan **Ctrl+Enter** atau klik **Kirim**. Klik **Ekspor .md** untuk mengunduh riwayat chat sebagai file Markdown.

### 4. Menggunakan Grup Multi-AI

1. Pastikan sudah ada minimal 1 agen di menu **Agen API**.
2. Buka menu **Grup AI**, klik **+ Grup Baru**, beri nama grup, pilih **Mode** (**Paralel** atau **Review**), centang anggota agen, isi **Konteks Bersama** (opsional), lalu klik **Simpan**.
3. Kirim pesan langsung untuk semua anggota, atau gunakan `@NamaAgen` agar hanya agen tertentu yang menjawab.

### 5. Mengatur & Menguji Proxy

1. Buka menu **Proxy** (atau klik **Ubah** pada akun di **Akun Web**), lalu masukkan alamat proxy seperti `http://127.0.0.1:7890` atau `socks5://user:pass@host:port`.
2. Gunakan kolom **Penguji Proxy & IP Keluar** lalu klik **Uji Proxy** untuk mengecek IP keluar dan latensi koneksi.

### 6. Cadangan Terenkripsi & Sinkronisasi Windows ↔ Android (`.rqai`)

1. Buka menu **Pengaturan → Cadangan Terenkripsi (AES-256-GCM)**.
2. Masukkan kata sandi enkripsi (minimal 4 karakter), lalu klik **Ekspor Cadangan (.rqai)**.
3. Pindahkan file `.rqai` ke perangkat lain (Windows maupun Android), masukkan kata sandi yang sama, lalu klik **Pulihkan Cadangan (.rqai)**.

### 7. Pengaturan & Pintasan Global

Buka menu **Pengaturan** untuk mengganti **Bahasa Antarmuka** (Bahasa Indonesia / English), **Tema Tampilan** (Gelap / Terang), **Pintasan Global** (Windows, bawaan `CommandOrControl+Shift+M`), dan opsi **Sembunyikan ke System Tray saat ditutup** (Windows).

## Build dari Source Code

Kebutuhan: **Node.js 20+** (disarankan Node.js 22), serta **Java 21 + Android SDK** jika ingin build APK secara lokal.

```bash
npm install
npm start                # Menjalankan versi desktop (Windows/macOS/Linux)
npm run build:win        # Build installer Windows x64 (.exe) di folder dist/
npm run prepare:web      # Menyiapkan aset web (www/) untuk Capacitor Android
npx cap add android      # Membuat proyek Android (cukup sekali di awal)
npm run build:android    # Sinkronisasi & build Android Debug APK
```

### Build Otomatis Windows `.exe` & Android `.apk` via GitHub Actions

1. Unggah proyek ini ke repositori GitHub Anda.
2. Buka tab **Actions → Build Windows Installer & Android APK → Run workflow**.
3. GitHub Actions akan otomatis membangun **installer Windows (`.exe`)** sekaligus **Android (`.apk`)**. Centang **Publish to GitHub Releases** (atau dorong tag `git tag v1.0.0 && git push origin v1.0.0`) untuk merilis keduanya sekaligus ke halaman **Releases**.

## Lisensi

Dirilis di bawah [MIT License](LICENSE). Hak Cipta © 2026 **RQSTUDIO** — Pembuat: **RAHMAD QURAISY** (`rqstudio11@gmail.com`).
