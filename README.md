# AR-Monitor

Aplikasi monitoring piutang salesman berdasarkan kode cabang dan kode SLS/SR.

## Cara pakai

1. Unduh [AR-Monitor.html](AR-Monitor.html) dari GitHub menggunakan **Download raw file**, lalu buka file di browser.
2. Untuk percobaan, gunakan data simulasi yang langsung tampil saat aplikasi dibuka.
3. Untuk data sendiri, isi [template Excel](Template-AR-Salesman.xlsx), klik **Unggah Excel**, lalu pilih kode cabang dan kode SLS/SR.

Daftar menampilkan SLS, SLSNAME, CUSTNAME, No. Faktur, AGE, AMOUNT, dan BALANCE, dengan AGE terbesar di atas. Highlight menampilkan hingga tiga baris dengan BALANCE positif terbesar. Pada saldo yang sama, AGE yang lebih tinggi didahulukan.

Klik **Tandai lunas** untuk membuat saldo akhir baris menjadi nol dan memperbarui prioritas. **Bayar sebagian** menerima nominal hingga sisa saldo. Jika saldo masih tersisa, statusnya **Dibayar sebagian**. **Batalkan pembayaran terakhir** mengembalikan saldo sebelum pembayaran terakhir. **Amount akhir** menjumlahkan saldo positif pada filter aktif. Nominal AMOUNT awal tetap terlihat.

Gunakan tombol berikon **PDF** atau **Excel** untuk mengunduh seluruh baris pada filter aktif, termasuk status pembayaran, saldo akhir, dan total AR. Pencatatan pembayaran berlaku pada laporan aktif selama halaman terbuka.

Pemrosesan berjalan di browser. Data unggahan tersedia selama halaman terbuka.

## Dokumen proyek

- [PRD](PRD-AR-Monitor.docx)
- [Prototipe interaktif](Prototipe-AR-Monitor.html)
- [Template Excel](Template-AR-Salesman.xlsx)

Aplikasi membundel SheetJS Community Edition 0.20.3. Lihat [lisensi SheetJS](LICENSE-SheetJS.txt).

Ekspor PDF membundel [jsPDF](LICENSE-jsPDF.txt) dan [jsPDF-AutoTable](LICENSE-jsPDF-AutoTable.txt).

## Login di aplikasi web

Jalankan `npm ci` lalu `npm run dev` dan buka `http://127.0.0.1:3017`.
Untuk uji coba lokal, gunakan `user123` atau `admin123` dengan kata sandi yang sama dengan nama pengguna. Akun tambahan di mode lokal disimpan sementara sampai server dihentikan.

Produksi membutuhkan `AR_DATABASE_URL` dengan akses ke skema PostgreSQL `ar_monitor`. Terapkan migrasi di `supabase/migrations` sebelum deploy. Admin dapat membuka **Kelola pengguna** untuk melihat daftar akun, menambah pengguna, atau mereset kata sandi akun pengguna. Reset mengakhiri sesi lama dan mewajibkan pengguna mengganti kata sandi sementara saat masuk kembali.

## Akses per sales

Di **Kelola pengguna → Atur akses**, admin memilih **Area** dan kode cabang untuk akun area, atau **Sales** dengan kode cabang dan SR untuk akun sales. Akun lama tanpa penetapan akses menunggu pengaturan admin. Akun area dapat mengunggah Excel dan menerbitkan laporan hanya untuk cabangnya. Setelah unggah Excel, admin atau akun area memilih SR, lalu menekan **Terbitkan laporan SR ini** untuk mengganti snapshot pasangan tersebut. Sales melihat dan mengekspor snapshot miliknya. Laporan cabang atau SR lain tidak dikirim oleh endpoint pengguna. Batas snapshot per pasangan adalah 3 MB. Pencatatan pembayaran interaktif tetap berlaku di halaman yang sedang dibuka.

Kolom `invoice` pada workbook disalin sebagai nomor faktur. Jika nama sales kosong, aplikasi memakai nama yang konsisten dari kode cabang dan SR yang sama dalam file, atau menampilkan kode SR. Workbook lama tanpa nomor faktur tetap bisa dibuka.
