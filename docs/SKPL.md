# Spesifikasi Kebutuhan Perangkat Lunak

## Maha Creators Audience CRM

| Informasi | Keterangan |
|---|---|
| Nama sistem | Maha Creators Audience CRM |
| Jenis dokumen | Spesifikasi Kebutuhan Perangkat Lunak (SKPL) |
| Versi dokumen | 1.0 — Draf |
| Tanggal | 24 Oktober 2026 |
| Status | Draf berdasarkan implementasi aplikasi yang tersedia |

## 1. Pendahuluan

### 1.1 Tujuan

Dokumen ini menjelaskan kebutuhan fungsional dan nonfungsional Maha Creators
Audience CRM sebagai acuan bagi pemilik produk, pengembang, penguji, dan
administrator sistem. Dokumen menggambarkan kemampuan aplikasi yang telah
teridentifikasi dari implementasi serta batasan operasional yang diketahui.

Dokumen ini bukan pernyataan sertifikasi keamanan, ketersediaan layanan, atau
kepatuhan terhadap regulasi tertentu.

### 1.2 Ruang lingkup

Maha Creators Audience CRM adalah aplikasi internal untuk mengimpor data
penjualan tiket dari Artatix dan Yesplis, mengelola serta menganalisis data
audiens dan event, membentuk segmen penerima, dan menyiapkan atau mengirim
kampanye melalui email dan WhatsApp.

Sistem mencakup autentikasi dan persetujuan akses berbasis peran, pemrosesan
impor, profil orang dan riwayat transaksi, analitik event, template pesan,
opt-out, kampanye, audit, dan ekspor data yang dibatasi berdasarkan peran.
Sistem tidak menyediakan pendaftaran akun publik.

### 1.3 Istilah dan singkatan

| Istilah | Arti |
|---|---|
| Audiens | Kumpulan orang yang tercatat pada CRM dan dapat dicari atau disegmentasi. |
| Artatix / Yesplis | Sumber file ekspor transaksi tiket yang didukung aplikasi. |
| Kampanye | Pengiriman pesan ke sekumpulan penerima melalui kanal yang dipilih. |
| Opt-out | Catatan bahwa seseorang tidak ingin menerima promosi. |
| RLS | Row-Level Security, pembatasan akses data pada tingkat baris di basis data. |
| Supabase | Layanan autentikasi dan basis data yang digunakan aplikasi. |
| Dry run | Simulasi kampanye untuk melihat penerima dan perkiraan biaya tanpa mengirim pesan. |
| NIK | Nomor Induk Kependudukan yang dapat muncul pada file sumber dan tidak disimpan mentah oleh sistem. |

### 1.4 Acuan

- [README proyek](../README.md)
- [Panduan setup login dan akses](./auth-setup.md)
- [Panduan rollout dan batasan operasional](./review-fixes-rollout.md)
- Skema basis data dan kebijakan akses pada `supabase/migrations/`

## 2. Gambaran umum sistem

### 2.1 Konteks produk

Sistem berbasis web dan menggunakan Supabase untuk autentikasi serta
penyimpanan data. Pengguna mengakses aplikasi melalui browser. File transaksi
diunggah melalui aplikasi untuk dipratinjau dan, setelah dikonfirmasi,
diterapkan ke basis data. Kampanye menggunakan layanan pihak ketiga untuk
pengiriman email dan WhatsApp.

Ketika konfigurasi Supabase tidak tersedia, aplikasi dapat berjalan dengan
data demo sintetis. Mode demo bukan lingkungan untuk menyimpan impor atau
mengirim kampanye sungguhan.

### 2.2 Kelas pengguna

| Peran | Hak akses utama |
|---|---|
| Viewer | Melihat data yang diizinkan. Tidak dapat melakukan operasi tulis staf. |
| Operator | Hak baca dan operasi staf, termasuk impor serta pengelolaan dan pengiriman kampanye sesuai izin aplikasi. Tidak dapat menghapus data yang dibatasi untuk admin. |
| Admin | Hak operator serta administrasi akses, operasi yang dibatasi untuk admin, ekspor, dan pembacaan audit sesuai kebijakan sistem. |
| Administrator infrastruktur | Mengelola konfigurasi Supabase, kredensial layanan, deployment, dan pemulihan operasional. Peran ini adalah tanggung jawab operasional, bukan role aplikasi tersendiri. |

Akun baru berstatus `pending` sampai admin memberikan role aplikasi yang
disetujui. Pengguna dengan role `pending` tidak memperoleh akses CRM.

### 2.3 Lingkungan operasi

- Aplikasi web Next.js yang dibuka melalui browser modern.
- Supabase Auth dan PostgreSQL dengan kebijakan RLS.
- Deployment dapat menggunakan Vercel.
- Layanan email Resend dan WhatsApp Business Cloud API digunakan untuk
  pengiriman kampanye setelah konfigurasi disediakan.
- Worker kampanye dapat berjalan melalui endpoint Cron atau proses worker
  terjadwal sesuai konfigurasi deployment.

### 2.4 Batasan dan ketergantungan

1. Autentikasi, penyimpanan produksi, dan operasi data membutuhkan konfigurasi
   Supabase yang benar.
2. Akun dibuat atau diundang oleh administrator melalui Supabase. Pendaftaran
   publik tidak digunakan.
3. Kampanye sungguhan membutuhkan kredensial provider dan konfigurasi template
   yang sesuai; template WhatsApp harus disetujui Meta.
4. Impor yang memproses NIK membutuhkan `NIK_HASH_SALT`. Nilai salt harus
   konsisten antara lingkungan yang mengakses basis data yang sama.
5. Harga tiket tidak selalu tersedia pada file sumber; harga tier perlu
   dilengkapi untuk mengaktifkan perhitungan daya beli yang bergantung pada
   harga.
6. Data kabupaten/kota yang belum tersedia pada seed dapat ditampilkan sebagai
   kode wilayah.
7. File impor dibatasi hingga 10 MB dan 20.000 baris tiket.
8. Ekspor data dan pengiriman aktual dibatasi oleh role, konfigurasi, serta
   ketersediaan layanan eksternal.

## 3. Kebutuhan fungsional

Kata **harus** pada kebutuhan berikut menyatakan perilaku yang diharapkan dari
sistem berdasarkan ruang lingkup dokumen ini.

### 3.1 Autentikasi dan otorisasi

| ID | Kebutuhan |
|---|---|
| KF-AUTH-01 | Sistem harus menyediakan login pengguna melalui Supabase Auth menggunakan email dan password. |
| KF-AUTH-02 | Sistem harus menyediakan opsi login melalui tautan email untuk akun yang telah terdaftar. |
| KF-AUTH-03 | Sistem tidak boleh membuat akun baru melalui form login atau pendaftaran publik. |
| KF-AUTH-04 | Profil pengguna baru harus berstatus `pending` sampai admin menyetujui akses. |
| KF-AUTH-05 | Sistem harus membatasi halaman dan tindakan berdasarkan role `viewer`, `operator`, dan `admin`. |
| KF-AUTH-06 | Sistem harus membatasi perubahan role pengguna kepada admin melalui jalur administrasi yang tepercaya. |
| KF-AUTH-07 | Sistem harus menerapkan pembatasan akses basis data melalui RLS selain pemeriksaan akses pada aplikasi. |

### 3.2 Dashboard dan analitik audiens

| ID | Kebutuhan |
|---|---|
| KF-DASH-01 | Sistem harus menampilkan ringkasan jumlah audiens dan metrik kontak yang tersedia. |
| KF-DASH-02 | Sistem harus menampilkan ringkasan event, data penjualan, daya beli, umur, dan kesehatan data apabila datanya tersedia. |
| KF-DASH-03 | Sistem harus menyediakan ringkasan berdasarkan tipe atau kategori event yang telah dikonfigurasi. |
| KF-DASH-04 | Sistem harus menyediakan navigasi dari metrik tertentu ke data yang relevan jika tautan/filter tersebut tersedia pada antarmuka. |

### 3.3 Pengelolaan dan pencarian audiens

| ID | Kebutuhan |
|---|---|
| KF-PEOPLE-01 | Sistem harus menyediakan daftar audiens dengan pencarian dan pemfilteran. |
| KF-PEOPLE-02 | Filter harus dapat mencakup atribut audiens, wilayah, kategori/tipe/event, pembelian, daya beli, kanal kontak, kampanye, dan kehadiran sejauh datanya tersedia. |
| KF-PEOPLE-03 | Sistem harus menyediakan halaman detail orang yang menampilkan demografi, segmen, skor, riwayat pesanan/tiket, dan status pemindaian jika tersedia. |
| KF-PEOPLE-04 | Sistem harus memungkinkan pengguna menyimpan tampilan filter di browser pengguna. Tampilan tersimpan ini disimpan secara lokal, bukan sebagai data bersama di basis data. |
| KF-PEOPLE-05 | Sistem tidak boleh menampilkan NIK mentah atau hash NIK pada daftar dan tampilan profil audiens. |
| KF-PEOPLE-06 | Sistem harus membatasi penghapusan data orang sesuai role admin dan mencatat operasi administratif yang relevan. |

### 3.4 Pengelolaan dan analitik event

| ID | Kebutuhan |
|---|---|
| KF-EVENT-01 | Sistem harus menampilkan daftar event, sesi, dan tier tiket yang tersimpan. |
| KF-EVENT-02 | Sistem harus menampilkan metrik penjualan dan analitik event yang dapat dihitung dari data tersimpan, termasuk tier, revenue, periode penjualan, sesi, demografi, dan gate scan jika tersedia. |
| KF-EVENT-03 | Sistem harus memungkinkan pengelolaan informasi event dan harga tier oleh pengguna dengan role yang sesuai. |
| KF-EVENT-04 | Sistem harus menyediakan perbandingan seri/edisi event, termasuk retensi, laju penjualan, dan peluang promosi silang jika data mendukung. |
| KF-EVENT-05 | Sistem harus mendukung pengelolaan kategori, tipe, dan kota event sesuai izin admin. |

### 3.5 Impor transaksi

| ID | Kebutuhan |
|---|---|
| KF-IMP-01 | Sistem harus menerima file ekspor yang didukung dari Artatix dan Yesplis. |
| KF-IMP-02 | Sistem harus memvalidasi dan mempratinjau hasil parsing sebelum data diterapkan ke basis data. |
| KF-IMP-03 | Sistem harus menunjukkan ringkasan impor dan kesalahan/baris yang ditolak agar operator dapat meninjau hasilnya. |
| KF-IMP-04 | Sistem harus meminta pengguna memilih event yang sesuai atau membuat event melalui alur impor apabila didukung. |
| KF-IMP-05 | Sistem harus menerapkan impor melalui transaksi yang konsisten sehingga kegagalan tidak meninggalkan sebagian perubahan impor. |
| KF-IMP-06 | Sistem harus menghindari duplikasi berdasarkan kunci identitas/transaksi yang tersedia dan mempertahankan konsistensi saat file diimpor ulang. |
| KF-IMP-07 | Sistem harus menolak proses impor yang memerlukan NIK apabila `NIK_HASH_SALT` tidak dikonfigurasi. |
| KF-IMP-08 | Sistem harus membatasi ukuran unggahan hingga 10 MB dan jumlah baris tiket hingga 20.000. |
| KF-IMP-09 | Sistem harus mengolah NIK hanya untuk ekstraksi atribut yang dibutuhkan dan deduplikasi berbasis hash berkunci; NIK mentah tidak boleh disimpan, dicatat pada log, atau disertakan dalam pesan kesalahan/laporan batch. |
| KF-IMP-10 | Sistem harus membatasi commit impor dan penghapusan batch berdasarkan role yang berwenang. |

### 3.6 Kampanye dan template

| ID | Kebutuhan |
|---|---|
| KF-CAMP-01 | Sistem harus memungkinkan staf membentuk audiens kampanye menggunakan filter yang tersedia. |
| KF-CAMP-02 | Sistem harus mendukung kanal email dan WhatsApp jika provider masing-masing telah dikonfigurasi. |
| KF-CAMP-03 | Sistem harus menyediakan pengelolaan template kampanye dengan variabel yang didukung aplikasi. |
| KF-CAMP-04 | Sebelum kampanye, sistem harus menghitung atau menampilkan estimasi jumlah penerima dan biaya jika informasi yang dibutuhkan tersedia. |
| KF-CAMP-05 | Sistem harus menyediakan dry run yang menunjukkan penerima dan estimasi tanpa mengirim pesan. |
| KF-CAMP-06 | Sistem harus mendukung pengiriman uji ke tujuan yang dikendalikan operator sebelum pengiriman kepada audiens sebenarnya. |
| KF-CAMP-07 | Sistem harus memeriksa opt-out sebelum penerima dimasukkan atau diklaim untuk pengiriman. |
| KF-CAMP-08 | Sistem harus menyediakan status kampanye dan hasil pengiriman per penerima yang relevan. |
| KF-CAMP-09 | Sistem harus meminta konfirmasi tambahan `SEND` untuk pengiriman yang melewati ambang penerima yang dikonfigurasi. |
| KF-CAMP-10 | Sistem harus mencegah pengiriman otomatis oleh Cron ketika worker dinonaktifkan atau konfigurasi provider belum siap. |
| KF-CAMP-11 | Hasil pengiriman yang tidak pasti harus berstatus `unknown` dan tidak boleh dikirim ulang otomatis tanpa rekonsiliasi dengan provider. |
| KF-CAMP-12 | Sistem harus menggunakan kunci idempotensi untuk permintaan pengiriman yang didukung dan menolak pemakaian ulang kunci yang sama untuk konten berbeda. |
| KF-CAMP-13 | Sistem harus membedakan kegagalan yang ditolak provider dari hasil yang tidak pasti akibat gangguan jaringan atau worker. |
| KF-CAMP-14 | Sistem harus mencatat hasil/counter worker tanpa mengungkapkan konten pesan atau data pribadi pada respons publik endpoint Cron. |

### 3.7 Opt-out, pengaturan, audit, dan ekspor

| ID | Kebutuhan |
|---|---|
| KF-SET-01 | Sistem harus menyediakan pengelolaan opt-out promosi oleh pengguna yang berwenang. |
| KF-SET-02 | Sistem harus menampilkan status koneksi dan konfigurasi penting yang aman ditampilkan kepada pengguna. |
| KF-SET-03 | Sistem harus menyediakan akses administrasi yang sesuai untuk template, role pengguna, impor terbaru, dan operasi penghapusan yang didukung. |
| KF-SET-04 | Sistem harus menyimpan audit operasi yang relevan dan membatasi pembacaan audit kepada admin. |
| KF-SET-05 | Sistem harus membatasi ekspor CSV kepada admin. |
| KF-SET-06 | Sistem harus memastikan data yang dihapus atau diubah melalui tindakan administratif hanya dapat diproses oleh role yang diizinkan. |

## 4. Kebutuhan antarmuka eksternal

### 4.1 Antarmuka pengguna

Antarmuka berupa aplikasi web yang menyediakan navigasi untuk Dashboard,
People, Events, Import, Campaigns, dan Settings. Form harus menyampaikan
validasi, status pemrosesan, dan kesalahan operasional yang dapat ditampilkan
tanpa membocorkan rahasia atau NIK mentah.

### 4.2 Antarmuka perangkat lunak

| Sistem eksternal | Penggunaan |
|---|---|
| Supabase Auth | Login email/password dan tautan email, serta identitas pengguna. |
| Supabase PostgreSQL | Penyimpanan data CRM, RLS, transaksi impor, fungsi basis data, dan antrean kampanye. |
| Meta WhatsApp Cloud API | Pengiriman pesan WhatsApp menggunakan konfigurasi akun dan template yang sesuai. |
| Resend | Pengiriman kampanye email dari domain yang telah diverifikasi. |
| Vercel Cron atau scheduler lain | Menjalankan worker pengiriman secara berkala jika diaktifkan. |
| File Artatix dan Yesplis | Sumber data transaksi tiket untuk proses impor. |

### 4.3 Antarmuka komunikasi

Browser berkomunikasi dengan aplikasi melalui HTTPS pada lingkungan
deployment. Aplikasi berkomunikasi dengan Supabase dan provider kampanye
melalui API masing-masing menggunakan kredensial yang sesuai. Kredensial
server, termasuk service-role key dan secret worker, tidak boleh dikirim ke
browser atau disimpan dengan awalan variabel `NEXT_PUBLIC_`.

## 5. Kebutuhan data dan aturan bisnis

### 5.1 Entitas data utama

Data utama mencakup profil pengguna, wilayah, event, sesi event, tier tiket,
orang, catatan consent, batch impor, pesanan, tiket, template kampanye,
kampanye, penerima kampanye, tampilan tersimpan, dan audit log.

### 5.2 Aturan bisnis

1. Akses CRM hanya diberikan kepada pengguna yang terautentikasi dan memiliki
   role aplikasi yang disetujui.
2. `pending` bukan role operasional yang dapat mengakses CRM.
3. Viewer hanya membaca data; operasi staf dibatasi kepada operator dan admin;
   operasi penghapusan/administrasi tertentu dibatasi kepada admin.
4. NIK mentah tidak menjadi bagian dari data persisten. Hash deduplikasi
   menggunakan salt konfigurasi; mengganti salt dapat membuat pencocokan
   terhadap hash yang ada tidak lagi konsisten.
5. Data turunan seperti umur, segmen, dan skor dihitung dari fakta sumber saat
   dibaca atau melalui mekanisme kalkulasi aplikasi/basis data; data tersebut
   bergantung pada kelengkapan data sumber.
6. Refund/pembatalan tidak dapat disimpulkan dari ekspor aktif yang tidak
   memuat status pembatalan per baris. Rekonsiliasi hanya dapat dilakukan bila
   sumber data menyediakan informasi pembatalan yang didukung.
7. Opt-out harus dihormati ketika kampanye disiapkan dan saat penerima diklaim
   untuk pengiriman.
8. Status hasil provider yang tidak dapat dipastikan tidak dianggap berhasil
   atau gagal secara pasti dan membutuhkan pemeriksaan sebelum pengiriman
   ulang.
9. WhatsApp tidak menjamin exactly-once delivery; sistem tidak boleh
   menyatakan jaminan tersebut.
10. Skor daya beli bergantung pada kelengkapan harga tier.

## 6. Kebutuhan nonfungsional

### 6.1 Keamanan dan privasi

- Semua tabel operasional yang sensitif harus dilindungi kebijakan RLS.
- Role harus divalidasi pada sisi aplikasi dan basis data untuk operasi yang
  sesuai.
- Kredensial provider dan service-role harus disimpan sebagai konfigurasi
  server/secret, bukan kode browser atau repository.
- NIK mentah tidak boleh dicatat di log, laporan, error, atau respons API.
- Endpoint worker harus memerlukan autentikasi secret server dan tidak boleh
  bergantung pada sesi browser.
- Data opt-out, consent, dan audit harus diperlakukan sesuai tujuan
  operasionalnya dan hanya dapat diakses oleh role yang tepat.

### 6.2 Integritas dan keandalan

- Proses impor harus atomik: seluruh perubahan transaksi diterapkan atau
  dibatalkan bila terjadi kegagalan.
- Operasi impor dan penghapusan batch harus menjaga konsistensi terhadap
  perubahan bersamaan.
- Pemrosesan antrean harus membatasi klaim penerima, memakai lease/lock yang
  tersedia, serta menyimpan hasil per penerima.
- Pengiriman yang hasilnya tidak pasti tidak boleh diulang otomatis.
- Pengulangan permintaan yang sama harus memanfaatkan idempotensi yang
  didukung agar tidak membuat kampanye duplikat.

### 6.3 Kinerja dan kapasitas

- Halaman daftar dan pencarian harus menggunakan pemuatan data terbatas atau
  paginasi untuk menghindari pemuatan seluruh tabel secara tidak perlu.
- Batas unggahan adalah 10 MB dan 20.000 baris tiket per proses impor.
- Worker Cron memproses paling banyak lima penerima dalam satu pass sesuai
  implementasi saat dokumen ini disusun; kapasitas aktual juga bergantung pada
  jadwal, paket hosting, dan provider.
- Target waktu respons numerik belum ditetapkan dalam dokumen ini.

### 6.4 Kemudahan penggunaan dan pemeliharaan

- Sistem harus menampilkan status demo apabila berjalan tanpa konfigurasi
  database agar pengguna tidak keliru menganggap data sintetis sebagai data
  produksi.
- Proses impor harus menyediakan pratinjau sebelum commit.
- Pesan kesalahan harus cukup jelas untuk tindakan koreksi, tetapi tidak
  memuat rahasia atau data identitas sensitif.
- Perubahan skema basis data harus disediakan sebagai migrasi baru dan tidak
  mengubah migrasi produksi yang telah diterapkan.

### 6.5 Kompatibilitas

Sistem diakses melalui browser web modern. Daftar browser minimum dan matriks
perangkat yang didukung belum ditentukan secara formal.

## 7. Alur operasional utama

### 7.1 Mengundang dan mengaktifkan pengguna

1. Administrator membuat atau mengundang pengguna melalui Supabase Auth.
2. Sistem membuat profil pengguna dengan status `pending`.
3. Admin memverifikasi identitas pengguna dan menetapkan role yang sesuai.
4. Pengguna login melalui password atau tautan email untuk akun terdaftar.
5. Sistem memberikan akses sesuai role; profil `pending` tetap ditolak.

### 7.2 Mengimpor transaksi

1. Operator memilih file dan event tujuan.
2. Sistem memvalidasi format, membaca file, dan menghitung hasil pratinjau.
3. Operator meninjau ringkasan serta baris yang gagal.
4. Operator mengonfirmasi commit.
5. Sistem menerapkan perubahan dalam transaksi dan menampilkan hasil impor.

### 7.3 Menyusun dan menjalankan kampanye

1. Operator memilih filter audiens, kanal, dan template.
2. Sistem menghitung penerima, memperhitungkan opt-out, serta menampilkan
   estimasi biaya apabila tersedia.
3. Operator menjalankan dry run atau test send ke tujuan yang dikendalikan.
4. Operator mengonfirmasi pengiriman nyata sesuai persyaratan sistem.
5. Sistem mengantrekan penerima dan worker mengirim pesan menggunakan provider.
6. Sistem menyimpan status per penerima dan menampilkan ringkasan kampanye.
7. Hasil `unknown` diperiksa terhadap provider sebelum tindakan lanjutan.

## 8. Kriteria penerimaan tingkat sistem

1. Pengguna tanpa autentikasi tidak dapat membuka data CRM produksi.
2. Pengguna `pending` tidak dapat menggunakan CRM, sedangkan role yang
   disetujui hanya dapat menjalankan tindakan sesuai hak aksesnya.
3. Viewer dapat membaca data tetapi tidak dapat melakukan operasi tulis staf
   atau penghapusan yang dilindungi.
4. File impor dapat dipratinjau sebelum commit; impor yang gagal tidak
   meninggalkan perubahan parsial.
5. NIK mentah tidak tersimpan atau muncul pada log, pesan error, ekspor, dan
   API yang disediakan aplikasi.
6. Hasil dry run tidak menghasilkan pengiriman eksternal.
7. Penerima yang telah opt-out tidak dikirimkan kampanye.
8. Worker yang dinonaktifkan tidak memproses antrean melalui jalur Cron.
9. Hasil pengiriman yang tidak pasti ditandai `unknown` dan tidak dikirim
   ulang otomatis.
10. Ekspor dan tindakan administratif hanya dapat dilakukan role yang
    berwenang.

## 9. Batasan yang diketahui dan hal yang perlu dikonfirmasi

Bagian ini perlu ditinjau pemilik sistem sebelum dokumen disahkan.

- Data refund tidak dapat diketahui dari ekspor aktif yang tidak menyediakan
  status batal per baris.
- Nama kabupaten/kota belum sepenuhnya tersedia; sebagian data dapat tampil
  sebagai kode wilayah.
- Kampanye sungguhan memerlukan verifikasi konfigurasi dan pengujian
  end-to-end dengan tujuan yang dikendalikan operator sebelum digunakan untuk
  audiens pelanggan.
- Email autentikasi Supabase dan email kampanye Resend adalah layanan serta
  konfigurasi yang berbeda.
- Target performa, ketersediaan, retensi data, pemulihan bencana, kebijakan
  backup, dan browser yang secara resmi didukung belum didefinisikan di sini.
- Persyaratan privasi dan retensi data perlu dikonfirmasi terhadap kebijakan
  organisasi dan regulasi yang berlaku sebelum dokumen ditetapkan sebagai
  spesifikasi final.

## 10. Persetujuan

| Peran | Nama | Tanggal | Persetujuan |
|---|---|---|---|
| Pemilik produk |  |  |  |
| Perwakilan operasional |  |  |  |
| Penanggung jawab teknis |  |  |  |
