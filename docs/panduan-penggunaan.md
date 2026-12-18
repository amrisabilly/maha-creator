# Buku Panduan Penggunaan Maha Creators CRM

## 1. Tentang aplikasi

Maha Creators CRM adalah aplikasi internal untuk mengelola data audiens,
riwayat pembelian tiket, analitik event, dan campaign WhatsApp atau email.

Alur kerja utama:

1. Admin membuat akun pengguna.
2. Operator membuat event.
3. Operator mengunggah file penjualan atau data peserta.
4. Sistem menggabungkan dan menghindari duplikasi data orang.
5. Tim menganalisis audiens melalui filter.
6. Tim mengekspor audiens atau membuat campaign.
7. Admin memantau koneksi, import, role, dan audit log.

> Panduan ini ditujukan untuk penggunaan aplikasi setelah Supabase dan login
> sudah dikonfigurasi. Untuk instalasi dan konfigurasi awal, lihat
> [panduan setup login](./auth-setup.md).

---

## 2. Peran pengguna

| Peran | Kegunaan |
|---|---|
| `viewer` | Melihat dashboard, event, orang, dan analitik |
| `operator` | Mengelola event, import data, dan aktivitas operasional |
| `admin` | Semua akses, termasuk role pengguna, penghapusan, dan pengaturan |
| `pending` | Belum disetujui; tidak dapat membuka CRM |

User tidak membuat akun sendiri dari aplikasi. Admin mengundang user melalui
Supabase, kemudian mengubah role pada tabel `profiles`.

---

## 3. Login dan keluar dari aplikasi

### Login dengan password

1. Buka alamat website.
2. Masukkan email kerja.
3. Masukkan password.
4. Klik **Sign in**.

### Login dengan link email

1. Pada halaman login, klik **Email me a sign-in link instead**.
2. Masukkan email yang sudah dibuat oleh admin.
3. Klik **Email me a sign-in link**.
4. Buka email dan klik link masuk.

Email yang belum diundang tidak dapat menggunakan login link.

### Logout

Gunakan tombol keluar pada bagian bawah navigasi. Setelah logout, halaman
CRM tidak dapat dibuka sebelum login kembali.

---

## 4. Navigasi aplikasi

Menu utama tersedia pada navigasi sisi kiri desktop atau menu mobile:

- **Dashboard**: ringkasan audiens, event, dan aktivitas utama.
- **People**: daftar orang dan penyaringan audiens.
- **Events**: event, ticket tier, harga, penjualan, dan analitik.
- **Import**: mengunggah file data penjualan atau peserta.
- **Campaigns**: melihat dan membuat campaign.
- **Settings**: koneksi, template, opt-out, user, import, dan audit log.

---

## 5. Dashboard

Dashboard dipakai sebagai titik awal untuk melihat kondisi CRM.

Gunakan dashboard untuk:

- Melihat jumlah audiens.
- Melihat ringkasan event.
- Membuka daftar orang dengan filter tertentu.
- Memeriksa metrik campaign atau pembelian.

Klik kartu atau angka yang tersedia untuk membuka daftar detail terkait.

Jika banner demo muncul, aplikasi belum terhubung ke database Supabase dan
data yang tampil hanya data contoh. Jangan gunakan data demo untuk keputusan
operasional.

---

## 6. Mengelola event

Buka menu **Events**.

### Membuat event

1. Klik **New event**.
2. Isi nama event.
3. Pilih kategori atau brand.
4. Isi tipe event dan kota jika tersedia.
5. Isi tanggal event.
6. Simpan.

Event harus dibuat sebelum file di-import. Event juga dapat dibuat langsung
dari halaman **Import** dengan tombol **New event**.

### Melihat ringkasan event

Setiap event dapat menampilkan:

- Jumlah buyer.
- Jumlah tiket.
- Total revenue.
- Rentang tanggal penjualan.
- Jumlah ticket tier.
- Status harga tier.

Klik **View analytics** untuk membuka analitik event.

### Mengisi harga ticket tier

Harga diperlukan agar sistem dapat menghitung buying-power dan metrik berbasis
nilai pembelian.

1. Buka **Events**.
2. Cari event dan tier yang belum memiliki harga.
3. Masukkan harga dalam rupiah.
4. Simpan perubahan.

Untuk file Artatix, harga biasanya tidak tersedia di file sehingga harus diisi
manual. Buying-power baru aktif jika semua tier yang diperlukan sudah memiliki
harga.

### Series analytics

Jika beberapa event memiliki brand atau series yang sama:

1. Buka halaman **Events**.
2. Pilih nama series pada bagian **Series analytics**.
3. Bandingkan performa antar-edisi event.

---

## 7. Mengimpor data

Menu **Import** digunakan untuk memasukkan file `.xlsx`.

### Persiapan file

Sebelum import:

- Pastikan file berasal dari sumber resmi.
- Pastikan file tidak sedang dibuka atau rusak.
- Pastikan event tujuan sudah tersedia.
- Jangan mengubah kolom identitas secara sembarangan.
- Simpan file asli sebagai arsip internal.

Data NIK digunakan untuk menghasilkan informasi demografi dan deduplikasi.
NIK mentah tidak disimpan oleh aplikasi.

### Menghubungkan Google Drive (setup admin)

Admin perlu mengonfigurasi Google Cloud satu kali sebelum tombol **Pilih file
dari Google Drive** tersedia:

1. Buat atau pilih project di Google Cloud, lalu aktifkan **Google Drive API**
   dan **Google Picker API**.
2. Buat OAuth client bertipe **Web application**. Tambahkan origin aplikasi
   (misalnya `http://localhost:3000` dan domain production) ke **Authorized
   JavaScript origins**.
3. Buat API key. Jika dibatasi berdasarkan website, tambahkan domain aplikasi
   dan `https://docs.google.com/*`. Batasi API key ke **Google Picker API**
   serta **Google Drive API**.
4. Ambil project number Google Cloud dan isi variabel berikut di `.env.local`
   atau environment deployment:

   ```dotenv
   NEXT_PUBLIC_GOOGLE_API_KEY=<api-key>
   NEXT_PUBLIC_GOOGLE_CLIENT_ID=<oauth-web-client-id>
   NEXT_PUBLIC_GOOGLE_PROJECT_NUMBER=<google-cloud-project-number>
   ```

5. Untuk OAuth consent screen berstatus **Testing**, tambahkan akun operator
   sebagai test user. Restart server lokal atau redeploy setelah mengubah
   environment.

API key, client ID, dan project number digunakan di browser. Batasi API key
berdasarkan origin; jangan menaruh client secret di aplikasi. Pengguna login
ke Google dan memilih file `.xlsx` atau Google Sheets yang memang bisa mereka
akses. Aplikasi hanya meminta izin `drive.file` untuk file yang dipilih.
File terpilih diunduh di browser lalu dikirim ke endpoint preview/commit yang
sama dengan upload lokal; token Google tidak dikirim ke server.

### Preview file

1. Buka menu **Import**.
2. Pilih event tujuan pada **Import into**.
3. Klik **Pilih file dari Google Drive** untuk memilih file Drive, atau klik
   area upload/tarik file `.xlsx` dari perangkat.
4. Tunggu proses pembacaan file.
5. Periksa preview:
   - Sumber file.
   - Nama event.
   - Jumlah baris.
   - Jumlah baris yang akan diimport.
   - Jumlah buyer atau peserta.
   - Jumlah NIK yang berhasil dibaca.
   - Ticket tier dan session.
   - Baris yang dilewati.
   - Error dan alasan baris dilewati.

Preview tidak mengubah database.

### Menjalankan import

1. Pastikan event tujuan benar.
2. Periksa jumlah baris yang akan diimport.
3. Periksa daftar error.
4. Klik **Import**.
5. Tunggu sampai muncul **Import complete**.

Hasil import menampilkan:

- Jumlah orang baru.
- Jumlah orang yang dicocokkan dengan data lama.

Jangan menutup halaman atau mengulang import hanya karena proses terlihat
lambat. Periksa menu **Settings → Recent imports** terlebih dahulu.

### Jika import gagal

1. Catat nama file dan pesan error.
2. Buka **Settings → Recent imports**.
3. Jika batch berstatus gagal atau terhenti, admin dapat menghapus batch
   tersebut menggunakan tombol **Undo**.
4. Perbaiki file sumber.
5. Import ulang hanya setelah batch bermasalah dibersihkan.

---

## 8. Mengelola data People

Buka menu **People** untuk melihat audiens terpusat.

### Mencari orang

Gunakan kolom pencarian untuk mencari berdasarkan data yang tersedia, seperti
nama atau kontak.

Klik baris orang untuk membuka detailnya, termasuk:

- Informasi dasar.
- Kontak.
- Riwayat event.
- Riwayat tiket dan pembelian.
- Status consent.
- Segmentasi dan skor jika tersedia.

### Menyaring audiens

Filter yang dapat digunakan antara lain:

- Event.
- Brand atau series.
- Event yang pernah atau belum pernah diikuti.
- Segment.
- Rentang usia.
- Buying-power band.
- Tipe event.
- Status kehadiran.
- Channel yang dapat dihubungi.
- Campaign sebelumnya.

Setelah filter digunakan:

- Jumlah hasil akan diperbarui.
- Klik **Clear filters** untuk menghapus filter.
- Gunakan **Save view** untuk menyimpan kombinasi filter pada browser.

Simpan view dengan nama yang mudah dikenali, misalnya:

```text
Buyer Get Real - usia 18 sampai 30 - WhatsApp
```

### Export CSV

1. Atur filter sampai audiens sesuai.
2. Periksa jumlah hasil.
3. Klik **Export CSV**.
4. Simpan file di lokasi kerja yang aman.

CSV berisi data audiens yang sedang ditampilkan oleh filter. Jangan mengirim
file export ke pihak yang tidak berwenang.

### Membuat campaign dari audiens

1. Atur filter pada halaman **People**.
2. Periksa jumlah audiens.
3. Klik **Create campaign from this audience**.
4. Sistem membawa filter tersebut ke halaman campaign baru.

---

## 9. Membuat dan menjalankan campaign

Buka menu **Campaigns** lalu klik **New campaign**.

### Membuat campaign

1. Isi nama campaign.
2. Pilih channel:
   - WhatsApp
   - Email
3. Pilih template.
4. Tentukan audiens menggunakan filter.
5. Periksa jumlah penerima.
6. Periksa estimasi biaya.

### Dry run

Selalu mulai dengan **dry run**.

Dry run digunakan untuk:

- Memastikan audiens benar.
- Memastikan jumlah penerima benar.
- Memeriksa estimasi biaya.
- Memeriksa isi pesan.
- Memastikan filter tidak terlalu luas.

Dry run tidak mengirim pesan.

### Pengiriman campaign

Pengiriman nyata hanya boleh dilakukan jika:

- Provider WhatsApp atau email sudah dikonfigurasi.
- Template sudah benar.
- Audiens sudah diperiksa.
- Operator memiliki persetujuan internal.
- Pengiriman test sudah berhasil.

Untuk campaign dengan biaya di atas ambang konfirmasi, aplikasi dapat meminta
konfirmasi teks sebelum melanjutkan.

### Memantau hasil

Pada halaman **Campaigns**, periksa:

- Channel.
- Status campaign.
- Jumlah penerima.
- Biaya.
- Waktu pengiriman.
- Jumlah penerima yang membeli dalam 14 hari.
- Revenue dari penerima tersebut.

Data konversi dapat bertambah setelah file penjualan baru di-import.

---

## 10. Template dan opt-out

### Template

Admin dapat membuka **Settings → Template library** untuk mengelola template
pesan.

Gunakan placeholder sesuai template yang tersedia, misalnya nama penerima,
event, atau tier. Selalu lakukan dry run untuk memastikan hasil personalisasi
benar.

### Opt-out

Jika seseorang meminta berhenti menerima pesan:

1. Buka **Settings → Opt-outs**.
2. Pilih orang dan channel yang diminta.
3. Simpan permintaan.

Penerima tersebut akan dilewati pada pengiriman channel tersebut berikutnya.
Simpan permintaan opt-out secara akurat untuk menjaga kepatuhan privasi.

---

## 11. Settings untuk admin

Menu **Settings** berisi:

### Connections

Memeriksa status:

- Database Supabase.
- WhatsApp Business.
- Email Resend.
- NIK hash salt.

Jika database belum terhubung, aplikasi berjalan menggunakan data demo.

### Event setup

Admin dapat mengelola:

- Kategori event.
- Tipe event.
- Kota.

Perubahan setup harus konsisten dengan penamaan event dan file import.

### Users and roles

Bagian ini menampilkan daftar user dan role mereka. Pembuatan user tetap
dilakukan melalui Supabase Authentication, sedangkan persetujuan role dilakukan
oleh admin.

### Recent imports

Bagian ini menampilkan riwayat import:

- Nama file.
- Total baris.
- Baris berhasil.
- NIK yang terbaca.
- Orang baru.
- Orang yang dicocokkan.
- Waktu import.

Hanya admin yang dapat membatalkan atau menghapus batch import.

### Erasure request

Gunakan fitur ini ketika ada permintaan penghapusan data pribadi yang sah.
Penghapusan orang juga menghapus order dan ticket terkait. Tindakan ini harus
disetujui dan dilakukan secara hati-hati.

### Audit log

Audit log mencatat aktivitas penting seperti:

- Export.
- Pengiriman campaign.
- Penghapusan.

Admin sebaiknya memeriksa audit log secara berkala.

---

## 12. Prosedur kerja yang disarankan

### Setiap ada event baru

1. Buat event.
2. Pastikan kategori, kota, dan tanggal benar.
3. Import file penjualan atau peserta.
4. Periksa hasil import.
5. Isi harga semua ticket tier.
6. Buka analitik event.
7. Periksa data People dan segmentasi.

### Sebelum mengirim campaign

1. Tentukan tujuan campaign.
2. Buat filter audiens.
3. Periksa jumlah penerima.
4. Pastikan consent dan opt-out dihormati.
5. Periksa template.
6. Jalankan dry run.
7. Kirim test ke tujuan internal.
8. Minta persetujuan internal.
9. Jalankan pengiriman.
10. Simpan dan pantau hasilnya.

### Setelah import besar

1. Periksa jumlah orang baru dan matched.
2. Periksa baris yang dilewati.
3. Periksa event dan ticket tier.
4. Periksa apakah ada batch gagal.
5. Catat hasil pada laporan internal.

---

## 13. Masalah umum

### Halaman menampilkan data demo

Environment Supabase belum terbaca. Periksa:

```text
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
```

Setelah memperbaiki environment, restart aplikasi.

### Account awaiting approval

Role masih `pending`. Minta admin mengubah role menjadi `viewer`, `operator`,
atau `admin`.

### Tidak bisa import

Periksa:

- Sudah login sebagai operator atau admin.
- Event tujuan sudah dipilih.
- `NIK_HASH_SALT` sudah diatur.
- File berformat `.xlsx`.
- File tidak rusak.

### Buying-power disabled

Buka **Events** dan isi harga semua tier yang belum memiliki harga.

### Campaign hanya bisa dry run

Credential provider belum dikonfigurasi atau koneksi belum aktif. Hubungi
admin sistem sebelum mengaktifkan pengiriman nyata.

### Data tidak sesuai setelah import

Jangan langsung import ulang. Periksa **Settings → Recent imports**, lalu minta
admin meng-undo batch yang salah sebelum melakukan perbaikan.

---

## 14. Keamanan dan privasi

- Jangan membagikan password, OTP, atau link login.
- Jangan memasukkan service role key ke browser atau file `.env` publik.
- Jangan mengirim CSV audiens ke pihak yang tidak berwenang.
- Gunakan hanya data yang diperlukan untuk campaign.
- Hormati consent dan permintaan opt-out.
- Jangan mengubah atau menghapus data tanpa alasan operasional yang jelas.
- Verifikasi ulang event dan audiens sebelum import atau pengiriman.

