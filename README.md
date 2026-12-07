# Multi Account AI

Aplikasi lintas platform (**Windows Desktop & Android APK**) buatan **RQSTUDIO** (**RAHMAD QURAISY**) untuk mengelola banyak akun asisten AI dalam satu tempat, lengkap dengan sesi terisolasi, grup kolaborasi multi-AI, proxy pool, sinkronisasi cadangan terenkripsi, dan pengecekan pembaruan GitHub langsung dari aplikasi.

Tersedia dalam **Bahasa Indonesia** (bawaan) dan **English**.

## Fitur Utama

- **Multi-Provider Penuh** — Mendukung preset **Muse · Meta**, **ChatGPT · Dot**, **Hark**, **Cue (`cue.im`)**, **Xiaodou**, **Claude**, **Gemini**, **DeepSeek**, serta **Situs Kustom** dan **Agen API OpenAI-Compatible** (OpenAI, DeepSeek, OpenRouter, Groq, Ollama lokal).
- **Sesi Web Terisolasi & Smart Switch Kuota (Windows Desktop)** — Setiap akun berjalan pada partisi sesi sendiri (`persist:acct_<id>`) dengan pencatatan sisa kuota (`%`), catatan waktu reset, dan tombol **Smart Switch** untuk langsung melompat ke akun dengan kuota tertinggi.
- **Impor & Ekspor Cookie (Windows Desktop)** — Mendukung format array JSON, Netscape `cookies.txt`, dan header `Cookie:`.
- **Grup Kolaborasi Multi-AI 3 Mode (Windows & Android)** — Gabungkan beberapa agen API dalam satu ruang obrolan dengan mode **Paralel**, **Tinjauan Beruntun (Review)**, dan **Estafet A2A** (balasan AI yang menyebut `@NamaAgen` otomatis memicu agen berikutnya), dukungan `@anggota`, `@semua`, *Konteks Bersama*, serta ekspor ke Markdown (`.md`).
- **Proxy Pool & Proxy Per-Akun (HTTP / SOCKS5)** — Kelola daftar node proxy (seperti Clash, NekoBox, v2rayNG lokal `127.0.0.1:7890` maupun server eksternal), uji IP keluar & latensi, dan hubungkan ke masing-masing akun.
- **Cadangan & Sinkronisasi Terenkripsi Lintas Perangkat (`.rqai`)** — Ekspor/impor data antar perangkat **Windows ↔ Android** menggunakan enkripsi **AES-256-GCM** (PBKDF2-SHA256).
- **In-App Updater GitHub** — Cek rilis versi terbaru langsung dari GitHub Releases melalui menu **Pengaturan**.

## Instalasi

### Windows (`.exe`)

1. Buka tab **Releases** pada repositori GitHub ini (atau tab **Actions → Build Windows Installer & Android APK** → artefak `multi-account-ai-windows-x64`).
2. Unduh `Multi-Account-AI-Setup-1.0.0-x64.exe` lalu jalankan installer.
3. Jika Windows SmartScreen muncul, pilih **More info → Run anyway**.

### Android (`.apk`)

1. Buka tab **Releases** pada repositori GitHub ini (atau tab **Actions → Build Windows Installer & Android APK** → artefak `multi-account-ai-android-apk`).
2. Unduh `Multi-Account-AI-v1.0.0-android.apk` ke ponsel Android Anda lalu instal (aktifkan izin *Install unknown apps* jika diminta).

## Cara Menggunakan

1. **Akun Web & Smart Switch:** Buka **Akun Web → + Akun Baru**, pilih preset provider (Muse · Meta, ChatGPT · Dot, Hark, Cue, Xiaodou, dll.), atur proxy dan sisa kuota, lalu klik **Simpan**. Gunakan tombol **Smart Switch** untuk berpindah cepat ke akun dengan kuota terbanyak.
2. **Agen API:** Buka **Agen API → + Agen API**, masukkan Base URL, API Key, nama model, serta peran/instruksi sistem, lalu mulai obrolan (`Ctrl+Enter` untuk kirim).
3. **Grup Multi-AI:** Buka **Grup AI → + Grup Baru**, pilih mode **Paralel**, **Tinjauan Beruntun (Review)**, atau **Estafet A2A**, pilih anggota agen, lalu ketik pesan (`@NamaAgen` atau `@semua`).
4. **Proxy & Proxy Pool:** Buka **Proxy** untuk menambah pool node HTTP/SOCKS5, menguji latensi & IP keluar, dan mengatur proxy tiap akun.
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
