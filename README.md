# Pegadaian WA Reminder & Konverter PDF

Aplikasi web progresif (PWA) untuk petugas unit Pegadaian: mengubah laporan jatuh tempo (PDF/Excel/CSV) menjadi tabel nasabah, lalu membuat dan mengirim pesan pengingat jatuh tempo lewat WhatsApp, satu per satu dan dengan checklist.

**Semua data diproses 100% lokal di browser.** Tidak ada server, tidak ada database cloud, dan aplikasi tidak memuat apa pun dari internet saat berjalan.

---

## Fitur

**Halaman 1 – Sumber Data Nasabah**
- Ekstraksi laporan PDF Pegadaian (`RPT_rptDaftarJatuhTempo_*.pdf`) berdasarkan koordinat teks; bisa beberapa file sekaligus
- Impor Excel/CSV atau tempel data langsung dari spreadsheet, dengan pemetaan kolom otomatis
- 3 jenis produk: **Gadai KCA**, **Gadai Fleksi**, **Gadai Tabungan Emas**, dikenali **otomatis** dari kode produk di No. Surat (`01` = KCA, `12` = Fleksi, `32` = Tabungan Emas) dan boleh dicampur dalam satu unggahan. Jika No. Surat tidak memuat kode produk, aplikasi memakai nama file (mis. `…Flexy…`, `…Emas…`), lalu Gadai KCA sebagai anggapan awal
- Ringkasan **Produk terdeteksi** (jumlah per produk) tampil setelah data dimuat
- Batas akhir pembayaran dihitung **otomatis per produk** (KCA +3 hari, Fleksi +15 hari, Tabungan Emas tanpa batas akhir) dan bisa diubah manual per baris di tabel pratinjau
- **Pemetaan Kolom** muncul otomatis saat data Excel/CSV/tempelan dimuat, untuk membetulkan kolom yang salah terbaca
- Ekspor data campuran diberi nama `Data_Jatuh_Tempo_CAMPURAN_<tanggal>`
- Tabel pratinjau yang bisa diedit, ekspor ke CSV / Excel

**Halaman 2 – Generator & Pengirim Pesan WA**
- Template pesan per produk dengan variabel: `{Sapaan}`, `{Nama}`, `{Unit}`, `{Produk}`, `{StatusJT}`, `{JatuhTempo}`, `{BatasAkhir}`, `{DaftarKredit}`
- Pengaturan **Batas Akhir Online**: *Otomatis per Produk* (bawaan), *Semua +N Hari*, atau *Tgl Tetap*; pilihan ini tetap dipertahankan saat data baru dipindahkan dari Halaman 1
- Penggabungan beberapa kredit milik nasabah yang sama menjadi satu pesan
- Deteksi nomor HP (format `08…`, `628…`, `+62…`), pilihan HP ke-2 (otomatis dipakai jika HP ke-1 bermasalah)
- Validasi nomor otomatis & tanda **Tidak ada WA** (lihat [Validasi nomor WhatsApp](#validasi-nomor-whatsapp))
- Tombol **Kirim WA** (membuka `wa.me`), **Salin**, dan checklist terkirim
- Filter status/produk, pencarian, urutan jatuh tempo, ekspor laporan Excel (termasuk kolom **Status Nomor** & **Catatan Nomor**)
- Impor/ekspor konfigurasi template (`.json`)

**Lainnya**
- **Tur Panduan** 8 langkah (nama unit → unggah PDF → kirim WhatsApp → laporan) yang muncul otomatis saat pertama kali dibuka dan bisa diulang lewat tombol **Panduan** di header
- Bisa dipasang di HP/desktop sebagai aplikasi (PWA) dan berjalan offline
- Progres tersimpan otomatis di perangkat (IndexedDB)

---

## Validasi nomor WhatsApp

Nomor dicek otomatis saat data dimuat. Nomor yang bermasalah masuk kategori **Nomor Bermasalah** dan tidak bisa dikirim. Alasannya tampil di tabel, pratinjau, dan ekspor Excel.

| Kondisi | Contoh | Hasil |
|---|---|---|
| Telp rumah/kantor | `021-7294123` | Tidak bisa dikirim |
| Nomor bebas pulsa / layanan | `0800 1234 567` | Tidak bisa dikirim |
| Panjang tidak wajar (HP Indonesia 10–13 digit dengan awalan 0) | `08123456` | Tidak bisa dikirim |
| Nomor contoh / palsu (angka berulang atau berurutan) | `081111111111`, `081234567890` | Tidak bisa dikirim |
| Ditandai **Tidak ada WA** oleh petugas | — | Tidak bisa dikirim |
| Awalan operator tidak dikenal | `0841…` | Bisa dikirim, diberi peringatan |
| Satu nomor dipakai beberapa nasabah berbeda | — | Bisa dikirim, diberi peringatan |

**Kenapa tidak bisa otomatis mengecek nomor terdaftar di WhatsApp?** WhatsApp tidak menyediakan API resmi untuk mengecek apakah sebuah nomor terdaftar. Cara tidak resmi berisiko membuat nomor WhatsApp unit diblokir, butuh server, dan mengharuskan data nasabah dikirim ke luar perangkat. Karena itu aplikasi ini memakai tanda manual yang diingat.

**Cara memakai tanda "Tidak ada WA":**
1. Tekan **Kirim WA**. Jika WhatsApp menampilkan pesan bahwa nomor tidak terdaftar, kembali ke aplikasi.
2. Tekan **Tidak ada WA** di baris nasabah atau di bawah pratinjau pesan.
3. Nomor itu langsung dilewati. Jika nasabah punya HP ke-2 yang valid, aplikasi otomatis beralih ke nomor tersebut.
4. Tanda diingat untuk laporan berikutnya, termasuk jika nomor yang sama ditulis dengan format lain (`+62 812-…`). Tanda tetap ada walau daftar dikosongkan.
5. Jika keliru, tekan **Batalkan tanda**.

> Tanda **Tidak ada WA** tersimpan per perangkat/browser. Tanda di HP tidak otomatis muncul di komputer, dan sebaliknya.

---

## Privasi & keamanan data

- File yang diunggah **tidak pernah dikirim** ke server mana pun; semua pemrosesan terjadi di browser.
- Data nasabah tersimpan di **IndexedDB browser perangkat yang dipakai**, tanpa enkripsi. Gunakan tombol **Kosongkan Daftar** setelah selesai, terutama di komputer/HP bersama.
- Daftar nomor bertanda **Tidak ada WA** (hanya nomor dan tanggal ditandai, tanpa nama) disimpan terpisah dan tidak ikut terhapus oleh **Kosongkan Daftar**. Untuk menghapusnya, hapus data situs di pengaturan browser.
- Pesan WhatsApp dikirim oleh pengguna sendiri lewat aplikasi WhatsApp (`wa.me`); aplikasi ini tidak mengirim pesan otomatis.
- Pembaca PDF dijalankan dengan `isEvalSupported: false` (mitigasi CVE-2024-4367).

---

## Struktur repositori

```
index.html                  Aplikasi utama (HTML + JavaScript)
sw.js                       Service worker: cache offline (CACHE_NAME = versi cache)
manifest.json               Manifest PWA (nama, warna, ikon)
icon-192.png, icon-512.png  Ikon aplikasi & favicon tab browser
assets/
  css/app.css               CSS hasil build Tailwind (JANGAN diedit langsung)
  fonts/                    Font Inter (woff2) + lisensi
  vendor/
    pdf.min.js              PDF.js 3.11.174
    pdf.worker.min.js       Worker PDF.js 3.11.174
    xlsx.full.min.js        SheetJS 0.20.3
tailwind/input.css          Sumber CSS (font + direktif Tailwind)
tailwind.config.js          Konfigurasi Tailwind (warna pegadaian, wa, font)
package.json                Skrip build CSS (hanya untuk pengembangan)
```

---

## Menjalankan

**Online (GitHub Pages):** aktifkan di *Settings → Pages → Deploy from a branch → `main` / root*. Aplikasi tersedia di alamat GitHub Pages repositori ini.

**Lokal:** jalankan server statis dari folder repositori, lalu buka `http://localhost:8000`:

```bash
python3 -m http.server 8000
```

> Membuka `index.html` langsung (dobel klik / `file://`) tetap bisa dipakai, tetapi fitur PWA (install & offline) dan worker PDF tidak aktif.

**Pasang di HP:** buka alamat aplikasi di Chrome (Android) atau Safari (iPhone), lalu tekan **Install di HP** di pojok kanan atas dan ikuti panduannya.

---

## Cara memperbarui aplikasi

| Yang diubah | File yang diunggah ulang | Wajib juga |
|---|---|---|
| Teks / logika / tampilan di `index.html` (tanpa kelas Tailwind baru) | `index.html` | Naikkan `CACHE_NAME` di `sw.js` |
| Menambah **kelas Tailwind baru** di `index.html` | `index.html`, `assets/css/app.css` | Build ulang CSS, naikkan `?v=` di link CSS & `CORE_ASSETS`, naikkan `CACHE_NAME` |
| Ikon aplikasi | `icon-192.png` / `icon-512.png` (nama file sama persis) | Naikkan `CACHE_NAME` |
| Library di `assets/vendor/` | file library yang diganti | Naikkan `CACHE_NAME` |

**Teks versi di footer:** perbarui juga baris `Versi … · diperbarui …` di footer `index.html` agar pengguna tahu versi yang sedang dipakai.

**Menaikkan versi cache:** di `sw.js`, ubah misalnya `pegadaian-wa-pwa-v13` → `pegadaian-wa-pwa-v14`. Tanpa ini, perangkat yang sudah memasang aplikasi bisa tetap memakai versi lama. Setelah update, tekan **Ctrl+Shift+R** sekali di browser.

### Build ulang CSS Tailwind

CSS tidak lagi dikompilasi di browser. Kelas Tailwind yang **baru ditambahkan** di `index.html` baru berfungsi setelah CSS di-build ulang (butuh Node.js):

```bash
npm install
npm run build:css
```

Lalu di `index.html` naikkan `?v=` pada `<link rel="stylesheet" href="./assets/css/app.css?v=12">`, samakan di `CORE_ASSETS` pada `sw.js`, dan naikkan `CACHE_NAME`.

> Jika `index.html` disusun dengan class yang dirangkai dari potongan string (mis. `'bg-' + warna`), Tailwind tidak bisa mendeteksinya. Selalu tulis nama kelas utuh.

---

## Library pihak ketiga

| Library | Versi | Fungsi | Lisensi |
|---|---|---|---|
| [PDF.js](https://github.com/mozilla/pdf.js) | 3.11.174 | Membaca teks & koordinat PDF | Apache-2.0 (`assets/vendor/LICENSE-pdfjs.txt`) |
| [SheetJS CE](https://sheetjs.com) | 0.20.3 | Baca & tulis Excel/CSV | Apache-2.0 |
| [Tailwind CSS](https://tailwindcss.com) | 3.4.19 | Gaya tampilan (build time) | MIT |
| [Inter](https://rsms.me/inter/) via Fontsource | 5.x | Font | SIL OFL 1.1 (`assets/fonts/LICENSE-Inter-OFL.txt`) |

Untuk memperbarui SheetJS, unduh file resminya dari `cdn.sheetjs.com` (mis. <https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js>) dan ganti `assets/vendor/xlsx.full.min.js`. Jangan memakai paket `xlsx` dari npm, karena versinya berhenti di 0.18.5 yang rentan.

---

Designed by faza_dh.
