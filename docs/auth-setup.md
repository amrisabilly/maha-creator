# Panduan setup login dan akses

Panduan ini untuk admin yang menghubungkan Supabase Auth dengan Maha Creators
CRM. Aplikasi ini memakai sistem **undangan saja**: signup publik tidak
dibutuhkan, dan login tidak membuat akun baru.

## 1. Siapkan koneksi Supabase

1. Pastikan migrasi di `supabase/migrations/` sudah diterapkan sesuai urutan.
   Migrasi `20261006055810_invitation_only_access.sql` mengatur profil baru
   berstatus `pending`.
2. Di Supabase, buka **Project Settings → API Keys** dan salin Project URL
   serta publishable key. Jangan gunakan `service_role` key di browser.
3. Masukkan nilai berikut ke `.env.local` untuk development lokal:

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<publishable-key>
   ```

   Atur variabel yang sama pada environment deployment, lalu restart server
   lokal atau redeploy aplikasi.
4. Di **Authentication → URL Configuration**, atur **Site URL** dan tambahkan
   **Redirect URLs** untuk semua origin yang dipakai, setidaknya
   `http://localhost:3000` serta URL production. Login email kembali ke
   `/auth/callback`.

## 2. Matikan signup publik

Di **Authentication → Settings** (nama menu dapat berbeda antarversi
dashboard), nonaktifkan **Allow new users to sign up / Enable sign-ups**.
Simpan perubahan.

Ini memang konfigurasi yang diharapkan. Tombol **Email me a sign-in link**
mengirim OTP untuk email pengguna yang sudah ada saja; aplikasi meminta
Supabase untuk tidak membuat akun baru. Karena itu pesan **“Signups not
allowed for otp”** biasanya berarti email tersebut belum diundang/didaftarkan.
Jangan mengaktifkan signup publik hanya untuk mengatasi pesan tersebut.

## 3. Bootstrap admin pertama

Belum ada admin di aplikasi untuk menyetujui pengguna pertama. Buat identitas
admin pertama melalui Supabase, lalu berikan role `admin` satu kali dari akses
database tepercaya:

1. Buka **Authentication → Users → Add user / Invite user** dan masukkan email
   admin pertama. Ikuti proses konfirmasi atau undangan melalui email.
2. Buka **SQL Editor** Supabase dan periksa profil yang dibuat otomatis oleh
   trigger migrasi:

   ```sql
   select id, email, role
   from public.profiles
   where lower(email) = lower('admin@example.com');
   ```

3. Pastikan hasilnya tepat satu baris dan emailnya benar. Kemudian jalankan
   perintah ini dengan email admin yang sama:

   ```sql
   update public.profiles
   set role = 'admin'
   where lower(email) = lower('admin@example.com');
   ```

4. Periksa ulang bahwa satu profil tersebut memiliki role `admin`. Jika tidak
   ada baris atau hasilnya lebih dari satu, berhenti dan periksa user serta
   migrasi; jangan memasukkan baris langsung ke `auth.users`.
5. Admin sekarang dapat login. Login dengan password menggunakan password yang
   disetel untuk akun tersebut, atau pilih link masuk dan cek email.

Jalankan SQL bootstrap hanya untuk admin pertama melalui SQL Editor yang
tepercaya. Jangan pernah menaruh `service_role` key di kode browser atau
meminta pengguna mengirim password/OTP kepada admin.

## 4. Undang pengguna berikutnya dan setujui role

1. Admin membuat pengguna melalui **Authentication → Users → Invite user**
   (atau **Add user**) di Supabase. Jangan gunakan signup dari halaman aplikasi.
2. Setelah undangan diterima dan profil terbentuk, pengguna bisa masuk dengan
   password atau link email. Profil baru otomatis memiliki role `pending`.
3. Admin menyetujui akses dengan mengubah `public.profiles.role` menjadi salah
   satu dari `viewer`, `operator`, atau `admin`. Lakukan melalui mekanisme admin
   yang tepercaya, misalnya **Table Editor → public.profiles** atau SQL Editor.
   Pastikan mengubah profil berdasarkan `id`/email yang sudah diverifikasi.
4. Minta pengguna login ulang atau muat ulang aplikasi. Akun `pending` tidak
   dapat membuka CRM sampai role-nya disetujui.

Panduan pemilihan hak akses:

- `viewer`: akses baca.
- `operator`: akses operasional staf, termasuk membuat dan mengubah data.
- `admin`: akses operator serta administrasi profil/role dan penghapusan yang
  dibatasi untuk admin.

## Troubleshooting

- **“Signups not allowed for otp”**: email belum ada di **Authentication →
  Users**. Undang pengguna terlebih dahulu; jangan nyalakan signup publik.
- **Link login tidak kembali ke aplikasi**: periksa Redirect URLs dan pastikan
  origin yang dibuka cocok persis dengan URL yang dikonfigurasi.
- **“Your account is awaiting approval…”**: login berhasil, tetapi profil belum
  ada atau role masih `pending`. Periksa trigger/profil dan setujui role.
- **Tidak menerima undangan atau link masuk**: periksa alamat email, spam, dan
  konfigurasi SMTP/email provider Supabase.
- **Halaman menyebut demo data atau login tidak tersedia**: cek bahwa URL dan
  publishable key Supabase tersedia di environment aplikasi, lalu restart atau
  redeploy.
