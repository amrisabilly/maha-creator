# RANCANG BANGUN SISTEM INFORMASI *CUSTOMER RELATIONSHIP MANAGEMENT* (CRM) BERBASIS WEB UNTUK PENGELOLAAN AUDIENS DAN KAMPANYE PEMASARAN MENGGUNAKAN MODEL WATERFALL PADA MAHA CREATORS

## (Studi Kasus: Maha Creators Audience CRM)

# BAB I
# PENDAHULUAN

## 1.1 Latar Belakang

Maha Creators Audience CRM merupakan sistem informasi berbasis web yang
digunakan untuk mengelola data audiens dan aktivitas pemasaran terkait event.
Data audiens dapat berasal dari transaksi tiket yang diekspor melalui platform
penjualan tiket, termasuk Artatix dan Yesplis. Data tersebut menjadi dasar
untuk melihat informasi audiens, riwayat pembelian, karakteristik event, serta
menyusun kampanye pemasaran melalui kanal email dan WhatsApp.

Pengelolaan audiens event memerlukan data yang konsisten agar informasi dari
berbagai transaksi dapat ditelusuri dan dimanfaatkan kembali. Data hasil
ekspor perlu diproses sebelum digunakan, antara lain melalui pemeriksaan
format, pencocokan data, penghindaran duplikasi, dan pengaitan transaksi
dengan event yang sesuai. Apabila proses tersebut tidak dikelola secara
terstruktur, pengguna dapat mengalami kesulitan dalam memperoleh gambaran
audiens yang akurat dan membentuk kelompok penerima kampanye berdasarkan
kriteria yang dibutuhkan. Kondisi operasional sebelum penggunaan sistem ini
perlu dikonfirmasi melalui wawancara atau observasi agar uraian masalah
penelitian menggambarkan proses kerja organisasi secara tepat.

Sistem yang menjadi studi kasus menyediakan proses impor dengan tahap
pratinjau sebelum data diterapkan, serta menghubungkan data orang, pesanan,
tiket, dan event. Sistem juga menyediakan dashboard dan analitik event,
pencarian serta pemfilteran audiens, profil orang, pengelolaan template,
opt-out, dan penyusunan kampanye email maupun WhatsApp. Kampanye dapat
ditinjau melalui simulasi (*dry run*) sebelum pengiriman. Hak akses pengguna
dibedakan menjadi *viewer*, *operator*, dan *admin*, sedangkan akun baru
memerlukan persetujuan administrator sebelum memperoleh akses.

Selain kebutuhan pengelolaan data dan kampanye, perlindungan informasi
pribadi menjadi perhatian dalam pemrosesan file transaksi. File sumber dapat
memuat Nomor Induk Kependudukan (NIK). Sistem memproses informasi tersebut
untuk kebutuhan tertentu, seperti memperoleh atribut demografis dan
mencocokkan data, kemudian menggunakan hash bersalt untuk deduplikasi tanpa
menyimpan NIK mentah. Pembatasan akses berbasis peran dan pencatatan operasi
administratif juga menjadi bagian dari pengelolaan sistem.

Berdasarkan kebutuhan tersebut, pengembangan sistem informasi CRM berbasis
web dapat membantu menyatukan pengelolaan data audiens, analisis event, dan
penyusunan kampanye dalam satu aplikasi. Sistem ini diharapkan membantu
pengguna menelusuri data secara lebih terstruktur, membentuk audiens
berdasarkan kriteria yang tersedia, dan meninjau kampanye sebelum pengiriman.
Namun, klaim mengenai peningkatan efisiensi atau kondisi proses sebelum
sistem diterapkan perlu didukung dengan data observasi, wawancara, atau hasil
pengujian yang dikumpulkan dalam penelitian.

Penelitian ini berfokus pada rancang bangun dan evaluasi sistem informasi
Maha Creators Audience CRM. Model Waterfall dicantumkan sebagai metode
pengembangan mengikuti pola judul acuan dan harus disesuaikan apabila metode
yang benar-benar digunakan berbeda. Uraian penelitian terdahulu dan sitasi
ilmiah perlu ditambahkan berdasarkan sumber yang telah dibaca dan diverifikasi
sebelum dokumen ini ditetapkan sebagai naskah final.

## 1.2 Rumusan Masalah

Berdasarkan latar belakang tersebut, rumusan masalah dalam penelitian ini
adalah sebagai berikut:

1. Bagaimana merancang dan membangun sistem informasi CRM berbasis web untuk
   mengelola data audiens dan transaksi tiket dari sumber yang didukung?
2. Bagaimana menyediakan fitur pencarian, pemfilteran, dan analitik audiens
   serta event untuk mendukung penyusunan sasaran kampanye pemasaran?
3. Bagaimana menerapkan pengelolaan kampanye email dan WhatsApp yang
   memperhatikan role pengguna, status opt-out, dan peninjauan sebelum
   pengiriman?
4. Bagaimana menguji fungsi utama sistem agar sesuai dengan kebutuhan
   pengguna dan batasan operasional yang ditetapkan?

## 1.3 Batasan Masalah

Berdasarkan rumusan masalah tersebut, batasan masalah penelitian ini adalah
sebagai berikut:

1. Penelitian berfokus pada sistem informasi Maha Creators Audience CRM
   berbasis web untuk pengelolaan audiens, transaksi tiket, event, analitik,
   dan kampanye pemasaran.
2. Sumber file transaksi yang dibahas adalah format ekspor Artatix dan
   Yesplis yang didukung oleh sistem.
3. Fungsi pengelolaan audiens mencakup impor dan pratinjau data, pencarian,
   pemfilteran, tampilan profil, riwayat transaksi, dan analitik yang
   tersedia pada aplikasi.
4. Fungsi kampanye dibatasi pada penyusunan audiens, pengelolaan template,
   simulasi, pengiriman uji, dan pengiriman melalui email atau WhatsApp
   apabila akun serta kredensial layanan eksternal telah dikonfigurasi.
5. Penelitian membahas pembatasan akses berdasarkan role *viewer*,
   *operator*, dan *admin*, serta persetujuan akses akun baru.
6. Pembahasan perlindungan data NIK dibatasi pada mekanisme sistem yang tidak
   menyimpan NIK mentah dan menggunakan hash bersalt untuk deduplikasi.
   Penelitian ini tidak menyatakan sertifikasi kepatuhan hukum atau audit
   keamanan independen.
7. Integrasi pembayaran tiket, pengelolaan refund yang tidak tersedia pada
   sumber ekspor, dan pengiriman promosi melalui kanal selain email dan
   WhatsApp tidak termasuk dalam ruang lingkup.
8. Model pengembangan yang digunakan adalah Waterfall hanya apabila tahapan
   penelitian benar-benar mengikuti model tersebut. Jika tidak, metode pada
   judul dan isi harus diganti agar sesuai dengan pelaksanaan penelitian.

## 1.4 Tujuan

Tujuan penelitian ini adalah:

1. Merancang dan membangun sistem informasi CRM berbasis web untuk
   pengelolaan data audiens, transaksi tiket, dan event pada Maha Creators.
2. Menyediakan fitur pencarian, pemfilteran, profil, serta analitik audiens
   dan event yang dapat membantu pengguna memahami data yang dikelola.
3. Menyediakan sarana untuk menyusun dan meninjau kampanye pemasaran melalui
   kanal email dan WhatsApp dengan memperhatikan role pengguna dan status
   opt-out.
4. Melakukan pengujian terhadap fungsi utama sistem berdasarkan skenario dan
   kriteria penerimaan yang ditetapkan.

## 1.5 Manfaat

Manfaat yang diharapkan dari penelitian ini adalah sebagai berikut:

### 1.5.1 Bagi Maha Creators

1. Menyediakan sistem terpusat untuk melihat data audiens, transaksi, dan
   event yang telah diimpor.
2. Mendukung pembentukan kelompok audiens berdasarkan filter yang tersedia
   untuk kebutuhan kampanye.
3. Membantu pengguna meninjau jumlah penerima, status opt-out, dan simulasi
   kampanye sebelum pengiriman.
4. Mendukung pengelolaan akses pengguna sesuai tanggung jawabnya.

### 1.5.2 Bagi pengguna sistem

1. Memudahkan pencarian dan peninjauan riwayat audiens serta transaksi.
2. Memberikan alur impor yang menyertakan pratinjau sebelum perubahan
   diterapkan.
3. Menyediakan informasi kampanye dan hasil pengiriman dalam satu aplikasi.

### 1.5.3 Bagi peneliti

1. Menambah pengalaman dalam menganalisis kebutuhan dan mengembangkan sistem
   informasi berbasis web.
2. Menjadi sarana penerapan pengetahuan mengenai pengelolaan basis data,
   autentikasi, pembatasan akses, pemrosesan file, dan integrasi layanan
   eksternal.
3. Menjadi bahan evaluasi untuk pengembangan sistem CRM sejenis pada masa
   mendatang.

## Catatan untuk penyempurnaan naskah

- Pastikan nama resmi perusahaan/organisasi yang dicantumkan pada judul adalah
  **Maha Creators** atau ganti dengan nama badan usaha yang benar.
- Konfirmasikan apakah penelitian benar-benar menggunakan model Waterfall.
- Lengkapi latar belakang dengan hasil observasi atau wawancara yang
  mencantumkan narasumber dan tanggal secara akurat.
- Tambahkan penelitian terdahulu, sitasi, dan daftar pustaka dari sumber
  ilmiah yang benar-benar telah diverifikasi.
- Sesuaikan manfaat, rumusan masalah, dan metode pengujian dengan pedoman
  kampus serta kegiatan penelitian yang benar-benar dilakukan.
