# BAB III
# METODOLOGI PENELITIAN

Penelitian ini menggunakan model **Waterfall** menurut Sommerville (2011) karena
kebutuhan Maha Creators Audience CRM telah ditetapkan sejak awal melalui
Spesifikasi Kebutuhan Perangkat Lunak (SKPL), pengamatan alur kerja, dan
pengembangan aplikasi internal. Model Waterfall dipilih untuk memberikan urutan
perancangan yang terstruktur, sehingga kebutuhan dapat ditetapkan terlebih
dahulu sebelum desain, implementasi, dan pengujian dilakukan.

Pelaksanaan penelitian mencakup empat tahap utama, yaitu:

1. *Requirements Analysis and Definition*.
2. *System and Software Design*.
3. *Implementation and Unit Testing*.
4. *Integration and System Testing*.

Tahap *Operation and Maintenance* tidak dilaksanakan secara penuh karena sistem
masih merupakan prototipe fungsional internal yang belum menjadi layanan produksi
yang dipelihara melalui kontrak operasional jangka panjang. Tahapan tersebut
tetap dicatat sebagai tahap lanjutan setelah sistem digunakan, dievaluasi,
ditinjau ulang, dan dipelihara di lingkungan organisasi.

## Gambar 3.1 Bagan Tahapan Penelitian

```mermaid
flowchart LR
    A[Analisis Kebutuhan] --> B[Perancangan Sistem]
    B --> C[Implementasi dan Pengujian Unit]
    C --> D[Integrasi dan Pengujian Sistem]
    D -. tahap lanjutan .-> E[Pemeliharaan Operasional]
```

Pada tahap analisis kebutuhan, peneliti mengumpulkan data melalui wawancara,
observasi langsung, studi literatur, dan analisis terhadap SKPL serta implementasi
sistem. Hasilnya digunakan untuk menetapkan aktor, kebutuhan fungsional,
kebutuhan nonfungsional, dan aturan bisnis. Pada tahap perancangan, kebutuhan
diterjemahkan menjadi arsitektur aplikasi, UML, desain basis data, dan antarmuka.
Pada tahap implementasi, rancangan diwujudkan menjadi kode program. Pada tahap
akhir, komponen diintegrasikan dan diuji menggunakan metode *Black Box Testing*
untuk memastikan sistem memenuhi kebutuhan yang telah ditetapkan.

---

## 3.1 *Requirements Analysis and Definition*

Tahap *Requirements Analysis and Definition* merupakan tahap awal model
Waterfall. Pada penelitian ini, tahap ini mencakup wawancara, observasi,
studi dokumen dan literatur, penyusunan kebutuhan fungsional, penyusunan
kebutuhan nonfungsional, serta penetapan aktor dan aturan bisnis.

Data primer diperoleh dari wawancara dan observasi terhadap proses pengelolaan
audien dan kampanye, sedangkan data sekunder diperoleh dari SKPL, buku panduan
penggunaan, rancangan basis data, dokumentasi konfigurasi, dan implementasi
kode program. Analisis diarahkan pada proses pengelolaan data penjualan tiket,
pengelompokan audiens, pengelolaan event, pengiriman kampanye, pembatasan akses,
serta perlindungan data identitas.

### 3.1.1 Wawancara

Wawancara digunakan untuk menggali gambaran proses operasional, kendala
pengelolaan data audiens, kebutuhan pelaporan, harapan terhadap kampanye, dan
perlu tidaknya pembatasan akses pengguna. Wawancara dilakukan secara
semi-terstruktur sehingga pertanyaan dapat dikembangkan berdasarkan jawaban
narasumber. Topik wawancara meliputi:

1. Asal dan bentuk file ekspor transaksi tiket.
2. Perangkat atau proses yang saat ini digunakan untuk mengelola data transaksi.
3. Kendala pencarian, penggabungan, dan pencocokan data audiens.
4. Data yang dibutuhkan untuk analisis event dan kampanye.
5. Kanal pemasaran yang digunakan, yaitu email atau WhatsApp.
6. Pentingnya status opt-out dan proses peninjauan sebelum pengiriman.
7. Pembagian tanggung jawab antara administrator, operator, dan pengguna dengan
   akses pembaca.
8. Harapan terhadap pelindungan data identitas, khususnya NIK.

Untuk menjaga akurasi laporan, nama narasumber, jabatan, tanggal, dan lampiran
ringkasan wawancara perlu disesuaikan dengan data lapangan yang benar-benar
dilaksanakan. Identitas berikut dapat digunakan sebagai format pencatatan:

| No | Narasumber | Peran/Jabatan | Tanggal | Topik Wawancara |
|---|---|---|---|---|
| 1 | Pemilik atau pengelola operasional Maha Creators | Menentukan kebutuhan bisnis dan laporan | Diisi sesuai pelaksanaan | Gambaran operasional dan tujuan sistem |
| 2 | Administrator atau staf yang mengelola akun | Mengelola pengguna dan hak akses | Diisi sesuai pelaksanaan | Login, persetujuan akun, role, dan audit |
| 3 | Operator CRM | Mengimpor data, menganalisis audiens, dan menyusun kampanye | Diisi sesuai pelaksanaan | Import, filter audiens, event, dan kampanye |
| 4 | Pengguna dengan akses viewer | Membaca laporan dan data yang diizinkan | Diisi sesuai pelaksanaan | Kemudahan pencarian dan pembacaan laporan |

Tabel tersebut belum menyatakan bahwa wawancara telah dilaksanakan apabila
dokumen pendukung belum tersedia. Sebelum dokumen final dicetak, nama,
jabatan, tanggal, catatan, dan bukti persetujuan narasumber harus dilengkapi
serta dicantumkan pada lampiran.

### 3.1.2 Observasi

Observasi dilakukan terhadap alur penggunaan aplikasi, struktur menu, proses
impor file, tampilan dashboard, pencarian audiens, pengelolaan event, pengaturan
kampanye, pembatasan role, dan mode demo. Hasil observasi dapat dirangkum sebagai
berikut:

1. Pengelolaan transaksi diawali dengan memilih file ekspor dan event tujuan
   pada halaman impor.
2. Sistem harus menampilkan pratinjau sebelum data diterapkan ke basis data.
3. Pengguna perlu meninjau jumlah baris yang diterima, baris yang dilewati,
   kesalahan, dan ringkasan pembacaan file.
4. Dashboard digunakan sebagai halaman awal untuk melihat ringkasan audiens,
   event, penjualan, dan data kesehatan.
5. Data orang dikelola melalui pencarian, filter, detail profil, dan riwayat
   pesanan atau tiket.
6. Analitik event mencakup tier tiket, pendapatan, periode penjualan, sesi,
   demografi, dan status pemindaian apabila datanya tersedia.
7. Kampanye disusun dengan memilih audiens, kanal, dan template. Hasil simulasi
   atau *dry run* harus dapat ditinjau sebelum pengiriman nyata.
8. Status opt-out harus diperlakukan sebagai pembatas penerima kampanye.
9. Hak akses dibedakan menjadi *viewer*, *operator*, dan *admin*, sedangkan
   akun baru harus berstatus `pending` hingga disetujui.
10. Pada kondisi konfigurasi basis data tidak tersedia, aplikasi menampilkan
    status demo agar data sintetis tidak disalahartikan sebagai data produksi.

Observasi terhadap implementasi juga menunjukkan bahwa alur utama telah
dirancang untuk mendukung file Artatix dan Yesplis, meskipun detail format
sumber perlu diuji menggunakan sampel file yang diizinkan organisasi.

### 3.1.3 Studi Literatur dan Studi Dokumen

Studi literatur digunakan untuk menelaah konsep *Customer Relationship
Management* (CRM), model pengembangan Waterfall, analisis kebutuhan,
pemodelan sistem, *Black Box Testing*, serta perlindungan data identitas.
Studi dokumen dilakukan terhadap dokumen SKPL, BAB I, buku panduan penggunaan,
dokumentasi konfigurasi autentikasi dan email, serta migrasi basis data
Supabase.

Dokumen SKPL menjadi sumber utama kebutuhan sistem. SKPL memuat kebutuhan
autentikasi, role pengguna, dashboard, pencarian dan filter audiens, pengelolaan
event, impor transaksi, kampanye, template, opt-out, audit, ekspor, privasi,
integritas, kinerja, dan kompatibilitas.

### 3.1.4 Analisis PIECES

Analisis PIECES digunakan untuk mengelompokkan masalah berdasarkan kinerja,
informasi, ekonomi, kendali, efisiensi, dan layanan. Analisis yang digunakan
dalam penelitian ini tidak memuat diagram BPMN as-is maupun BPMN to-be.

| Aspek | Kondisi/Kebutuhan yang Diamati | Sasaran Sistem |
|---|---|---|
| *Performance* | Pencarian dan pengolahan dapat melibatkan data transaksi dalam jumlah besar | Menggunakan paginasi, kueri terbatas, dan proses impor yang terkontrol |
| *Information* | Data berasal dari beberapa ekspor dan memerlukan pencocokan serta pemeriksaan konsistensi | Menyediakan pratinjau, ringkasan, riwayat, profil, dan analitik terpusat |
| *Economic* | Pengiriman kampanye memerlukan perkiraan biaya dan pembatasan pengiriman besar | Menampilkan estimasi penerima dan biaya serta konfirmasi tambahan |
| *Control* | Terdapat risiko akses tidak sah dan penggunaan NIK mentah | Menggunakan autentikasi, pembatasan role, Supabase RLS, dan hash NIK bersalt |
| *Efficiency* | Data dan proses kampanye dapat tersebar pada aplikasi atau spreadsheet yang terpisah | Menyatukan impor, segmen audiens, dry run, antrean, dan hasil pengiriman |
| *Service* | Pengguna memerlukan pencarian, pelaporan, dan pengelolaan kampanye yang dapat dipahami | Menyediakan antarmuka peran dan status hasil yang jelas |

Analisis tersebut digunakan sebagai dasar untuk menetapkan kebutuhan sistem
dan memastikan bahwa fitur tidak hanya berorientasi pada tampilan, tetapi juga
pada keamanan, konsistensi data, dan kendali operasional.

### 3.1.5 Aktor Sistem

Aktivitas sistem melibatkan administrator, operator, viewer, serta proses
otomatis seperti worker kampanye. Administrator infrastruktur mengelola
konfigurasi Supabase dan penyedia layanan, tetapi bukan merupakan role aplikasi
tersendiri.

| Aktor | Hak dan Tanggung Jawab |
|---|---|
| Admin | Mengelola pengguna dan role, mengakses administrasi, menghapus data yang diizinkan, membaca audit, ekspor, serta menjalankan operasi yang tersedia bagi staf |
| Operator | Melihat dan mengelola data operasional, melakukan impor, mengelola event, menyusun kampanye, dan mengirimkan kampanye sesuai konfigurasi |
| Viewer | Melihat dashboard, audiens, event, analitik, dan data yang diizinkan tanpa operasi tulis staf |
| Pending | Akun yang belum disetujui; tidak memperoleh akses ke fungsi CRM |
| Worker kampanye | Memproses antrean pengiriman menggunakan kredensial server tanpa sesi browser |

### 3.1.6 Kebutuhan Fungsional

Kebutuhan fungsional disusun berdasarkan SKPL dan perilaku aplikasi aktual.

| ID | Kebutuhan Fungsional |
|---|---|
| KF-01 | Sistem menyediakan autentikasi email/password atau tautan email untuk akun terdaftar |
| KF-02 | Sistem membedakan role `viewer`, `operator`, `admin`, dan status `pending` |
| KF-03 | Sistem menampilkan dashboard ringkasan audiens, event, penjualan, dan kesehatan data |
| KF-04 | Sistem menyediakan pencarian serta filter audiens berdasarkan data yang tersedia |
| KF-05 | Sistem menampilkan detail orang, demografi, segmen, riwayat pesanan/tiket, dan status pemindaian |
| KF-06 | Sistem mengelola event, sesi, tier tiket, harga, kategori, tipe, dan kota sesuai izin |
| KF-07 | Sistem menerima file ekspor Artatix dan Yesplis untuk pratinjau dan commit |
| KF-08 | Sistem menampilkan ringkasan hasil impor, baris diterima, baris dilewati, dan kesalahan |
| KF-09 | Sistem mencegah duplikasi tiket dan menjaga konsistensi import ulang |
| KF-10 | Sistem mengolah NIK untuk kebutuhan demografi dan hash deduplikasi tanpa menyimpan NIK mentah |
| KF-11 | Sistem membentuk audiens kampanye berdasarkan filter dan mengevaluasi opt-out |
| KF-12 | Sistem mengelola template dan mendukung kanal email serta WhatsApp |
| KF-13 | Sistem menyediakan dry run, estimasi penerima dan biaya, serta pengiriman uji |
| KF-14 | Sistem memerlukan konfirmasi tambahan untuk pengiriman melewati ambang yang ditentukan |
| KF-15 | Sistem menyimpan status kampanye dan hasil pengiriman per penerima |
| KF-16 | Sistem membatasi ekspor, penghapusan, administrasi, dan pembacaan audit sesuai role |
| KF-17 | Sistem mencatat audit untuk operasi administratif yang relevan |

### 3.1.7 Kebutuhan Nonfungsional

| Aspek | Kebutuhan |
|---|---|
| Keamanan | Menggunakan autentikasi, pembatasan role pada aplikasi dan Supabase RLS, serta rahasia server yang tidak ditampilkan ke browser |
| Privasi | NIK mentah tidak disimpan pada basis data maupun dicatat pada log, laporan, error, atau respons API |
| Integritas | Import bersifat atomik; kegagalan tidak meninggalkan perubahan parsial |
| Keandalan | Worker menggunakan klaim/lease, idempotensi, dan status hasil `queued`, `sent`, `delivered`, `read`, `failed`, atau `unknown` |
| Kinerja | Data daftar menggunakan pembatasan atau paginasi; unggahan dibatasi 10 MB dan 20.000 baris tiket |
| Kemudahan | Import menyediakan pratinjau, pesan error dapat dipahami, dan status demo ditampilkan bila konfigurasi database tidak tersedia |
| Pemeliharaan | Perubahan basis data ditempatkan pada migrasi baru dan tidak mengubah migrasi produksi yang telah diterapkan |
| Kompatibilitas | Aplikasi dapat diakses melalui peramban web modern pada desktop maupun perangkat mobile |

Kebutuhan nonfungsional tidak menetapkan target waktu respons numerik sebelum
pengukuran beban di lingkungan produksi, karena dokumen SKPL belum menetapkan
service-level agreement. Perangkat pengujian dapat mencatat waktu respons secara
operasional sebagai data pendukung.

---

## 3.2 *System and Software Design*

Tahap *System and Software Design* diterjemahkan dari kebutuhan fungsional
dan nonfungsional menjadi rancangan arsitektur, UML, struktur basis data,
keamanan, dan antarmuka.

### 3.2.1 Arsitektur Sistem

Aplikasi dibangun sebagai aplikasi web Next.js dengan React dan TypeScript.
Antarmuka dan proses server dijalankan dalam satu repositori Next.js. Supabase
Auth digunakan untuk autentikasi, Supabase PostgreSQL digunakan untuk penyimpanan
dan Row-Level Security, Resend digunakan untuk email, dan WhatsApp Business
Cloud API digunakan untuk kampanye WhatsApp.

Vercel dapat digunakan sebagai hosting Next.js serta menjalankan endpoint Cron.
Worker mengakses basis data menggunakan kredensial server yang tidak ditempatkan
di variabel `NEXT_PUBLIC_` atau dikirim ke browser. Kunci penyimpanan dan
kredensial provider dipisahkan sebagai rahasia lingkungan.

## Gambar 3.2 Arsitektur Sistem Maha Creators Audience CRM

```mermaid
flowchart LR
    U[Pengguna browser] --> N[Next.js dan React]
    N --> A[Supabase Auth]
    N --> D[(Supabase PostgreSQL)]
    N --> R[Resend]
    N --> W[WhatsApp Cloud API]
    C[Vercel Cron atau Scheduler] --> K[Worker Kampanye]
    K --> D
    K --> R
    K --> W
    F[File Artatix atau Yesplis] --> N
```

### 3.2.2 Unified Modeling Language

Unified Modeling Language (UML) digunakan untuk memodelkan interaksi aktor,
alur proses utama, struktur komponen, dan urutan pertukaran pesan.

#### 3.2.2.1 *Use Case Diagram*

Use case diagram dibangun berdasarkan kebutuhan fungsional dan pembagian role.
Admin dapat melakukan seluruh tindakan staf yang diizinkan serta mengelola
pengguna, ekspor, penghapusan, dan audit. Operator dapat mengelola data,
impor, event, audiens, template, dan kampanye. Viewer hanya dapat membaca
data yang diizinkan.

## Gambar 3.3 Use Case Diagram

```mermaid
flowchart LR
    V[Viewer] --> LC[Login]
    V --> VL[Lihat Dashboard Audiens dan Event]
    O[Operator] --> LC
    O --> IL[Impor dan Pratinjau Data]
    O --> ME[Kelola Event dan Tier]
    O --> CA[Bentuk Audiens dan Kampanye]
    O --> DR[Dry Run dan Test Send]
    A[Admin] --> LC
    A --> RU[Kelola Role dan Pengguna]
    A --> AO[Kelola Operasi Administratif]
    A --> AU[Lihat Audit]
    A --> EX[Ekspor Data]
```

#### 3.2.2.2 *Activity Diagram*

Activity diagram digunakan untuk menggambarkan alur proses yang kritikal,
khususnya login, impor, dan kampanye.

**Alur login dan otorisasi:**

1. Pengguna memasukkan kredensial atau meminta tautan email.
2. Supabase Auth memvalidasi identitas.
3. Sistem mengambil role pada profil pengguna.
4. Bila status `pending`, akses ditolak.
5. Bila role disetujui, sistem membuka halaman sesuai hak akses.

**Alur impor transaksi:**

1. Operator memilih file dan event tujuan.
2. Sistem memvalidasi ukuran, format, dan jumlah baris.
3. Sistem mem-parsing file dan menyiapkan pratinjau.
4. Sistem menolak commit apabila konfigurasi hash NIK tidak tersedia untuk
   proses yang membutuhkan NIK.
5. Operator meninjau ringkasan dan kesalahan.
6. Sistem menerapkan perubahan dalam transaksi pada saat commit.
7. Sistem menyimpan ringkasan batch tanpa menyimpan NIK mentah.

**Alur kampanye:**

1. Staf memilih filter audiens, kanal, dan template.
2. Sistem menghitung penerima yang dapat dijangkau dan mengecualikan opt-out.
3. Sistem menampilkan perkiraan biaya.
4. Staf menjalankan dry run atau test send.
5. Sistem meminta konfirmasi `SEND` untuk pengiriman yang melewati ambang.
6. Sistem mengantrekan penerima dan worker memproses antrean.
7. Sistem menyimpan status setiap penerima dan ringkasan kampanye.

#### 3.2.2.3 *Class Diagram*

Struktur kode dipetakan ke dalam modul domain dan komponen Next.js. Modul utama
mencakup autentikasi dan staff access, parsing Artatix dan Yesplis, perencanaan
import, audiens, analisis event, kampanye, pengiriman, filter khusus, dan
integrasi Supabase.

| Kelompok Kelas/Modul | Tanggung Jawab |
|---|---|
| `Import` | Membaca file, memvalidasi baris, menyusun plan, dan membuat ringkasan |
| `Audience` | Mencari orang, menyusun filter, dan menghitung segmentasi |
| `EventAnalysis` | Menghitung penjualan, revenue, tier, retensi, dan kehadiran |
| `Campaign` | Menyusun filter, template, dry run, estimasi, dan antrean |
| `CampaignWorker` | Mengklaim penerima, mengirimkan, dan menyimpan hasil |
| `StaffAccess` | Memeriksa role dan membatasi pengiriman nyata |
| `SupabaseClient` | Membuat koneksi browser atau server yang sesuai |

#### 3.2.2.4 *Sequence Diagram*

Sequence diagram berikut menggambarkan urutan interaksi untuk impor dan kampanye.

## Gambar 3.4 Sequence Diagram Import

```mermaid
sequenceDiagram
    participant O as Operator
    participant U as Next.js
    participant P as Parser
    participant S as Supabase
    O->>U: Pilih file dan event
    U->>P: Validasi dan parsing
    P-->>U: Hasil pratinjau
    U-->>O: Tampilkan ringkasan dan error
    O->>U: Konfirmasi commit
    U->>S: Simpan dalam transaksi
    S-->>U: Hasil batch atau kegagalan
    U-->>O: Tampilkan hasil impor
```

## Gambar 3.5 Sequence Diagram Kampanye

```mermaid
sequenceDiagram
    participant O as Operator
    participant U as Next.js
    participant S as Supabase
    participant W as Worker
    participant P as Provider
    O->>U: Pilih filter template dan kanal
    U->>S: Hitung penerima dan opt-out
    S-->>U: Penerima estimasi dan biaya
    U-->>O: Tampilkan dry run
    O->>U: Konfirmasi pengiriman
    U->>S: Buat kampanye dan antrean
    W->>S: Klaim penerima
    W->>P: Kirim pesan
    P-->>W: Status provider
    W->>S: Simpan status penerima
```

### 3.2.3 Entity Relationship Diagram

Basis data dirancang menggunakan PostgreSQL melalui Supabase. Entitas utama
meliputi profil pengguna, wilayah, event, sesi event, tier tiket, orang,
consent, batch impor, pesanan, tiket, template kampanye, kampanye, penerima
kampanye, tampilan tersimpan, dan audit log.

## Gambar 3.6 Hubungan Entitas Utama

```mermaid
erDiagram
    PROFILES ||--o{ IMPORT_BATCHES : "mengimpor"
    PROFILES ||--o{ CAMPAIGNS : "membuat"
    PROFILES ||--o{ SAVED_VIEWS : "memiliki"
    EVENTS ||--o{ EVENT_SESSIONS : "memiliki"
    EVENTS ||--o{ TICKET_TIERS : "memiliki"
    EVENTS ||--o{ ORDERS : "terkait"
    PEOPLE ||--o{ ORDERS : "memesan"
    ORDERS ||--o{ TICKETS : "memuat"
    PEOPLE ||--o{ CONSENT_EVENTS : "memiliki"
    PEOPLE ||--o{ CAMPAIGN_RECIPIENTS : "menerima"
    IMPORT_BATCHES ||--o{ ORDERS : "mencatat"
    CAMPAIGN_TEMPLATES ||--o{ CAMPAIGNS : "dipakai"
    CAMPAIGNS ||--o{ CAMPAIGN_RECIPIENTS : "memiliki"
```

Attribut penting antarentitas dirangkum sebagai berikut:

| Tabel | Atribut Utama | Relasi |
|---|---|---|
| `profiles` | id, email, role | Terhubung ke pengguna Supabase Auth |
| `people` | id, nama, telepon, email, tanggal lahir, wilayah, nik_hash | Memiliki pesanan dan riwayat consent |
| `events` | id, brand, nama, edition, tanggal, kota | Memiliki sesi dan tier |
| `event_sessions` | id, event_id, nama, tanggal sesi | Bagian dari event |
| `ticket_tiers` | id, event_id, label, harga, rank | Digunakan oleh tiket |
| `orders` | id, order eksternal, person_id, event_id, channel, status | Induk dari tiket |
| `tickets` | ticket_code, order_id, tier_id, session_id | Disimpan sebagai satuan tiket |
| `import_batches` | id, nama file, event, hasil baris, pembuat batch | Menyimpan ringkasan proses import |
| `campaign_templates` | id, kanal, nama, isi, subject, status template | Digunakan kampanye |
| `campaigns` | id, nama, kanal, filter, status, recipient, estimated cost | Memiliki penerima kampanye |
| `campaign_recipients` | id, campaign_id, person_id, channel, status, provider_id | Hasil pengiriman per orang |
| `consent_events` | id, person_id, channel, granted, source | Catatan consent yang tidak diubah |
| `audit_log` | id, actor, action, detail, row_count | Catatan operasi administratif |

Supabase menerapkan RLS pada tabel operasional. *Viewer* dapat membaca data,
*operator* dapat melakukan operasi staf yang diizinkan, dan *admin* dapat
melakukan operasi administrasi tertentu. Kebijakan data sensitif tidak hanya
bergantung pada pemeriksaan antarmuka.

### 3.2.4 Desain Antarmuka

Antarmuka dirancang responsif dan memuat navigasi utama Dashboard, People,
Events, Import, Campaigns, dan Settings. Desain mendahulukan keterbacaan status,
peringatan, dan hasil operasi.

1. Halaman dashboard menampilkan ringkasan dan tautan menuju data terperinci.
2. Halaman people menampilkan pencarian, filter, dan detail orang.
3. Halaman events menampilkan daftar event, tier, harga, dan analitik.
4. Halaman import menempatkan pilihan event, unggah file, ringkasan pratinjau,
   daftar error, dan tombol commit.
5. Halaman campaigns menampilkan pilihan filter, template, dry run, test send,
   konfirmasi, dan status penerima.
6. Halaman settings menampilkan status koneksi, template, opt-out, user,
   import terbaru, ekspor, dan audit sesuai role.
7. Aplikasi menampilkan banner demo apabila Supabase tidak dikonfigurasi.

---

## 3.3 *Implementation and Unit Testing*

Tahap *Implementation and Unit Testing* bertujuan menerjemahkan rancangan
menjadi aplikasi yang dapat dijalankan dan memverifikasi logika kritikal secara
terpisah sebelum integrasi.

### 3.3.1 Lingkungan Pengembangan

| Komponen | Teknologi |
|---|---|
| Sistem operasi | Windows 11 |
| Bahasa pemrograman | TypeScript dan JavaScript |
| Framework aplikasi | Next.js 16 |
| Library antarmuka | React 19 dan Tailwind CSS 4 |
| Basis data dan autentikasi | Supabase PostgreSQL dan Supabase Auth |
| Penyimpanan migrasi | SQL Supabase Migration |
| Pembacaan file | SheetJS/XLSX |
| Penyedia email | Resend |
| Penyedia WhatsApp | WhatsApp Business Cloud API |
| Scheduler | Vercel Cron atau scheduler lain |
| Pengelolaan paket | npm |
| Pengujian | Node.js Test Runner |
| Pengujian lint dan build | ESLint dan Next.js build |
| Editor kode | Visual Studio Code |
| Peramban pengujian | Google Chrome atau peramban modern |
| Pengelolaan versi | Git dan GitHub |

### 3.3.2 Implementasi Rancangan ke Kode Program

Migrasi SQL membentuk tabel inti, relasi, RLS, fungsi role, dan indeks pencarian.
Sumber aplikasi dipisahkan menjadi route Next.js, komponen antarmuka, modul
domain, dan modul integrasi Supabase.

Implementasi utama meliputi:

1. Autentikasi melalui Supabase dan pemeriksaan role pada profil.
2. Pembatasan halaman serta operasi tulis pada sisi aplikasi dan RLS basis data.
3. Parsing Artatix dan Yesplis melalui modul parser dan file `.xlsx`.
4. Pratinjau import sebelum commit, pencegahan duplikasi, dan ringkasan batch.
5. Pemrosesan NIK menjadi atribut demografi dan hash bersalt tanpa penyimpanan
   NIK mentah.
6. Pencarian dan filter audiens, riwayat orang, serta analitik event.
7. Penyusunan filter kampanye, estimasi penerima dan biaya, template, dry run,
   dan test send.
8. Pembentukan antrean kampanye dan pemrosesan worker.
9. Audit operasi administratif dan ekspor berbasis role.

Worker dan endpoint terkait kampanye tidak boleh bergantung pada sesi browser.
Autentikasi worker menggunakan secret server. Status yang belum dapat dipastikan
dicatat sebagai `unknown` dan tidak dikirim ulang secara otomatis.

### 3.3.3 Pengujian Unit

Pengujian unit dilakukan menggunakan Node.js Test Runner melalui perintah
`npm test`. Pengujian berfokus pada logika yang perlu dipastikan sebelum
diintegrasikan ke antarmuka.

| Kelompok Pengujian | Contoh Cakupan |
|---|---|
| Parser Artatix | Validasi format, tanggal, telepon, tier, sesi, dan NIK |
| Parser Yesplis | Pemetaan peserta, pembeli, pesanan, tiket, kota, dan status check-in |
| Import | Idempotensi, pemisahan pesanan dan tiket, pencatatan baris gagal, dan NIK tidak bocor |
| Filter audiens | Kombinasi filter, pencarian, keterjangkauan kanal, overlap event, dan opt-out |
| Analitik event | Revenue, tier, periode penjualan, demografi, retensi, dan gate scan |
| Kampanye | Fingerprint request, dry run, template, opt-out, dan estimasi biaya |
| Worker | Klaim penerima, kegagalan jaringan, penolakan provider, unknown, dan pembatasan pass |
| Hak akses | Viewer dan pending ditolak untuk pengiriman nyata; role lookup gagal aman |
| Cron | Worker dinonaktifkan atau kredensial tidak sah tidak memproses kampanye |
| Privasi NIK | Tidak ada nilai 16 digit atau kolom NIK mentah pada source dan hasil API |

Pengujian unit telah dirancang sebagai pengujian otomatis pada repository.
Unit testing dianggap berhasil apabila pengujian yang dijalankan tidak
menemukan kegagalan yang relevan. Hasil aktual perlu dicatat pada laporan
pengujian bersama tanggal pelaksanaan dan output runner.

---

## 3.4 *Integration and System Testing*

Tahap *Integration and System Testing* merupakan pengujian seluruh komponen
yang telah diintegrasikan sebagai satu sistem. Pengujian ini memeriksa
kesesuaian fungsi terhadap kebutuhan fungsional, hak akses, pratinjau impor,
operasi kampanye, dan perlindungan data.

### 3.4.1 *Black Box Testing*

*Black Box Testing* menilai sistem berdasarkan masukan dan keluaran tanpa
memeriksa struktur kode internal. Pengujian disusun dari kebutuhan fungsional
dan mencakup kondisi normal, masukan tidak valid, kegagalan konfigurasi,
keterbatasan role, dan hasil yang tidak pasti.

Setiap kasus dinyatakan berhasil apabila output aktual sesuai dengan hasil
diharapkan, dan dinyatakan gagal apabila ada perbedaan. Status pengujian
dicatat sebagai *pass* atau *fail* serta dilengkapi keterangan dan bukti
tangkapan layar.

| ID | Fitur | Kondisi Uji | Hasil yang Diharapkan |
|---|---|---|---|
| TC-01 | Login | Kredensial valid | Pengguna disetujui dapat membuka halaman sesuai role |
| TC-02 | Login | Kredensial salah atau akun belum terdaftar | Sistem menolak login dengan pesan aman |
| TC-03 | Role pending | Akun pending membuka CRM | Akses ditolak |
| TC-04 | Viewer | Viewer membuka halaman dan mencoba operasi tulis | Membaca diizinkan; operasi tulis ditolak |
| TC-05 | Operator | Operator melakukan impor valid | Pratinjau muncul; data commit setelah konfirmasi |
| TC-06 | Import | Ukuran melebihi 10 MB atau baris melebihi 20.000 | Sistem menolak upload dan menjelaskan batas |
| TC-07 | Import | File rusak atau format tidak didukung | Sistem menolak dan tidak mengubah basis data |
| TC-08 | Import | Commit mengalami kegagalan | Tidak ada perubahan sebagian |
| TC-09 | Impor ulang | File yang sama dikirim kembali | Data duplikat tidak dibuat |
| TC-10 | Privasi NIK | Hasil impor dan UI ditinjau | NIK dan hash NIK tidak ditampilkan |
| TC-11 | Pencarian | Nama, email, atau telepon dicari | Hasil sesuai kriteria pencarian |
| TC-12 | Filter audiens | Kombinasi filter event, demografi, pembelian, dan kanal | Hasil memenuhi seluruh filter yang dipilih |
| TC-13 | Detail orang | Membuka profil orang | Nama, demografi, riwayat pesanan/tiket, dan status relevan ditampilkan |
| TC-14 | Analitik event | Event tanpa data penjualan | Sistem menampilkan hasil nol tanpa error |
| TC-15 | Admin | Admin mengubah role dan membaca audit | Perubahan disimpan dan tercatat |
| TC-16 | Viewer/Operator | Viewer atau operator mencoba ekspor CSV | Ekspor ditolak sesuai role |
| TC-17 | Campaign | Filter dan template dipilih | Penerima dan estimasi biaya ditampilkan |
| TC-18 | Opt-out | Penerima yang telah opt-out dipilih | Penerima dikeluarkan dari target |
| TC-19 | Dry run | Menjalankan dry run | Tidak ada pengiriman eksternal |
| TC-20 | Test send | Mengirim pesan uji | Pesan hanya mencapai tujuan yang dikendalikan operator |
| TC-21 | Pengiriman besar | Biaya atau jumlah melewati ambang | Sistem meminta konfirmasi tambahan `SEND` |
| TC-22 | Worker | Secret atau kredensial tidak benar | Worker tidak memproses antrean |
| TC-23 | Worker | Provider menolak pengiriman | Status penerima menjadi `failed` |
| TC-24 | Worker | Terjadi gangguan jaringan atau status tidak pasti | Status menjadi `unknown` dan tidak dikirim ulang otomatis |
| TC-25 | Provider | Permintaan pengiriman diulang dengan kunci yang sama | Tidak dibuat kampanye duplikat |
| TC-26 | Penghapusan | Admin mencoba menghapus batch atau orang | Operasi hanya berhasil dengan role admin dan dicatat |
| TC-27 | Konfigurasi Supabase | Supabase tidak dikonfigurasi | Sistem menampilkan mode demo, bukan data produksi |
| TC-28 | Ekspor data | Admin mengekspor CSV | Ekspor berhasil dan operasi tercatat |

### 3.4.2 Pengujian Integrasi Basis Data

Pengujian integrasi basis data dapat dijalankan melalui `npm run test:db`
dan migrasi Supabase yang telah diterapkan. Pengujian menilai pemeriksaan
role, RLS, transaksi import, perubahan bersamaan, dan konsistensi hubungan
antarentitas.

Pengujian dilakukan pada data sintetis atau data produksi yang disamarkan.
NIK, password, service role, dan rahasia provider tidak boleh ditulis pada
laporan atau ditempelkan sebagai bukti.

### 3.4.3 Penguji

Pengujian perlu dilakukan oleh pihak yang terlibat dalam penggunaan sistem,
bukan semata-mata oleh pengembang.

| Komponen | Admin | Operator | Viewer |
|---|---|---|---|
| Populasi | Staf yang mengelola akun dan sistem | Staf yang mengelola data dan kampanye | Staf yang membutuhkan akses baca |
| Teknik sampling | Purposive/sampling jenuh apabila jumlah populasi terbatas | Purposive sampling | Purposive sampling |
| Jumlah sampel | Ditentukan dari jumlah staf aktif pada pelaksanaan | Minimal satu operator jika hanya satu operator tersedia | Minimal satu pengguna viewer |
| Kriteria penguji | Memiliki kewenangan admin dan memahami proses operasional | Terlibat dalam impor, analisis audiens, atau kampanye | Terlibat dalam pembacaan dashboard dan laporan |

Sebelum hasil pengujian dicantumkan sebagai hasil final, jumlah dan identitas
penguji harus dicatat pada lampiran. Penguji sebaiknya mengisi hasil setiap
kasus, kemudian peneliti memeriksa bukti tangkapan layar dan hasil perintah
pengujian.

---

## 3.5 Teknik Analisis Data

Data wawancara dan observasi dianalisis secara deskriptif kualitatif untuk
menentukan kebutuhan sistem, kendala operasional, aktor, dan aturan bisnis.
Data hasil pengujian dianalisis secara kuantitatif sederhana berdasarkan jumlah
kasus berhasil dan gagal:

\[
Persentase\ Keberhasilan =
\frac{Jumlah\ Kasus\ Berhasil}{Jumlah\ Seluruh\ Kasus} \times 100\%
\]

Suatu fitur dinyatakan sesuai apabila hasil pengujian pada kasus normal dan
kasus batas memenuhi hasil yang diharapkan. Temuan kegagalan digunakan untuk
memperbaiki implementasi, kemudian pengujian diulang sampai kasus kritikal
berstatus berhasil atau kegagalan dicatat sebagai batasan yang belum dapat
diselesaikan.

Hasil pengujian tidak digunakan untuk menyimpulkan peningkatan efisiensi
operasional secara statistik apabila belum tersedia pengukuran proses sebelum
dan sesudah implementasi. Klaim manfaat harus didukung oleh data waktu proses,
jumlah kesalahan, atau wawancara yang terdokumentasi.

---

## 3.6 Jadwal Pelaksanaan

Jadwal pelaksanaan disesuaikan dengan periode kerja praktik atau penulisan
skripsi pada institusi pengguna.

| Tahap | Kegiatan | Bukti Pelaksanaan |
|---|---|---|
| Minggu 1 | Pengumpulan wawancara, observasi, dan dokumen | Catatan lapangan dan lampiran wawancara |
| Minggu 2 | Analisis kebutuhan, PIECES, aktor, dan SKPL | Matriks kebutuhan |
| Minggu 3 | Perancangan arsitektur, UML, ERD, dan antarmuka | Rancangan dan wireframe |
| Minggu 4 | Implementasi modul autentikasi, role, dan impor | Commit kode dan migrasi basis data |
| Minggu 5 | Implementasi audiens, event, analitik, dan kampanye | Commit kode dan konfigurasi |
| Minggu 6 | Pengujian unit, integrasi, dan basis data | Laporan pengujian |
| Minggu 7 | Pengujian Black Box oleh pengguna | Skenario, hasil, dan tangkapan layar |
| Minggu 8 | Penyempurnaan dan penyusunan laporan | Versi final sistem dan laporan |

Rentang tanggal perlu disesuaikan dengan jadwal nyata, sehingga tabel ini
tidak boleh diperlakukan sebagai bukti pelaksanaan yang telah terjadi tanpa
catatan progres.
