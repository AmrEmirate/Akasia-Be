# 📦 AKASIA LOGISTIK Backend (REST API Server)

REST API Server untuk operasional loket gerai sub-agen **AKASIA LOGISTIK** (Dedicated ID Express Sub-Agent Counter POS). Dibangun dengan Express.js, TypeScript, Prisma ORM, PostgreSQL, dan background cron workers.

---

## 🚀 Fitur Backend

- **Health Check (`GET /api/health`)**: Status uptime, sistem, dan modul fitur yang aktif.
- **Kasir POS & Transaksi Drop-off (`/api/pos`)**:
  - Pembacaan sensor timbangan fisik COM3 (`/scale/read`).
  - Audit volumetrik otomatis vs berat aktual.
  - Pembuatan nomor resi otomatis ID Express (`IDX...`) & kalkulasi ongkos kirim.
  - Endpoint cetak label stiker thermal 100x150 mm (`/print-label`).
- **Manajemen Manifest Batch & Staging (`/api/manifest`)**:
  - Pengelompokan paket ke dalam bin sortir staging.
  - Verifikasi barcode scanning koli serah terima armada.
  - Eksekusi penyegelan batch dan penerbitan BAST resmi serah terima driver ID Express.
- **Rekonsiliasi Komisi Gerai (`/api/settlement`)**:
  - Rekapitulasi omset dan kalkulasi komisi otomatis berdasar volume tier mingguan/bulanan.
  - Pembagian komisi gerai (15% - 25%) vs setoran ID Express pusat.
- **Universal Multi-Search CS Gerai (`/api/search`)**:
  - Pencarian fleksibel 3-in-1 (Resi ID Express, Nomor HP Pengirim, Nama Penerima).
  - Pencatatan dan eskalasi tiket komplain pelanggan langsung dari gerai.

---

## 🛠️ Tech Stack

- **Runtime & Bahasa**: Node.js & TypeScript (v5.5.4)
- **Framework**: Express.js (v4.19.2)
- **Database**: PostgreSQL (Port 3015)
- **ORM**: Prisma ORM (v5.19.0)
- **Autentikasi**: JWT (`jsonwebtoken`) & `bcryptjs`
- **Scheduler**: `node-cron` (v3.0.3)

---

## 💻 Cara Menjalankan

### 1. Install Dependensi
```bash
npm install
```

### 2. Konfigurasi Database
Salin berkas `.env.example` ke `.env` dan sesuaikan koneksi PostgreSQL:
```bash
cp .env.example .env
```

Jalankan migrasi skema dan seed data:
```bash
npx prisma db push
npm run seed
```

### 3. Jalankan Development Server
```bash
npm run dev
```
Server berjalan di `http://localhost:5002`.

### 4. Build Production
```bash
npm run build
npm start
```
