# PSB Kanaan Kubu Raya

Website informasi dan biaya Penerimaan Siswa Baru **Sekolah Kristen Kanaan Kubu Raya** untuk tahun ajaran 2027/2028.

Halaman statis, tanpa framework, siap dipasang di GitHub Pages. Harga dibaca langsung dari Google Sheets milik sekolah.

## Menjalankan lokal

```bash
npm install
npm start
```

Buka `http://127.0.0.1:3000`.

Untuk sekadar membuka versi statis:

```bash
npx serve public
```

## Sumber harga

- Spreadsheet: `1s7ZDikVp7EdQbaVtmUH-UaM1LWG5mgTc9gkTiLBLpg0`
- Alamat ekspor: `https://docs.google.com/spreadsheets/d/1s7ZDikVp7EdQbaVtmUH-UaM1LWG5mgTc9gkTiLBLpg0/export?format=xlsx`
- Browser mengambil file XLSX, lalu `public/pricing.js` mengurai semua tab (PG, TK A, TK B, SD, SMP).
- Tidak ada server API. Ini yang membuat situs bisa berjalan di GitHub Pages.
- Perubahan sel di spreadsheet ikut terlihat saat halaman dimuat ulang atau saat pembaruan otomatis berikutnya (60 detik).
- Spreadsheet harus bisa diakses publik (minimal “siapa saja yang memiliki link”) agar browser dapat mengunduhnya.
- `public/data/fallback.json` adalah cadangan terakhir bila Google sedang tidak dapat diakses.

## Gelombang

Tanggal gelombang tidak ada di spreadsheet. Jadwalnya diatur di `public/app.js` pada `WAVE_WINDOWS`:

| Gelombang | Rentang |
|---|---|
| Early Bird | 1 Agustus – 31 Oktober 2026 |
| Khusus | November 2026 |
| Year End | Desember 2026 |
| Gel 1 | Januari – Februari 2027 |
| Normal | Maret – Juli 2027 |

Gelombang yang aktif dipilih otomatis dari tanggal perangkat pengunjung. Semua gelombang tetap bisa dipilih.

## Deploy GitHub Pages

Workflow `.github/workflows/pages.yml` mengunggah isi `public/` setiap push ke `main`.

1. Buat repositori `gyspnk/PSBKKR` (public).
2. Push kode ke `main`.
3. Buka **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. Tunggu workflow selesai.

Alamat proyek: `https://gyspnk.github.io/PSBKKR/`.

Alamat `psbkkr.gyspnk.github.io` bukan alamat standar untuk project Pages. Untuk memakainya perlu DNS/custom domain tersendiri; alamat kanonis di atas tetap yang dipakai situs ini.

## Struktur

```
public/
  index.html          halaman utama
  styles.css          desain dan layout
  app.js              render, pemilihan gelombang, polling 60 detik
  pricing.js          parser spreadsheet (dipakai browser dan Node)
  vendor/             SheetJS
  data/fallback.json  cadangan harga
  assets/             logo, foto, font
lib/sheet.js           re-export parser untuk server/tests
server.js              server statis lokal opsional
test/                  tes parser
```

## Lisensi

Kode berlisensi MIT. Logo, foto sekolah, dan identitas Kanaan tidak termasuk lisensi MIT; lihat [ASSETS.md](ASSETS.md). Lisensi pihak ketiga ada di [THIRD_PARTY.md](THIRD_PARTY.md).

Kontak pemeliharaan: `staff.pas.kkr@kanaan.sch.id`.
