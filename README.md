# AR-Monitor

Aplikasi monitoring piutang salesman berdasarkan kode cabang dan kode SLS/SR.

## Cara pakai

1. Unduh [AR-Monitor.html](AR-Monitor.html) dari GitHub menggunakan **Download raw file**, lalu buka file di browser.
2. Untuk percobaan, gunakan data simulasi yang langsung tampil saat aplikasi dibuka.
3. Untuk data sendiri, isi [template Excel](Template-AR-Salesman.xlsx), klik **Unggah Excel**, lalu pilih kode cabang dan kode SLS/SR.

Daftar menampilkan SLS, SLSNAME, CUSTNAME, AGE, AMOUNT, dan BALANCE, dengan AGE terbesar di atas. Highlight menampilkan hingga tiga baris dengan BALANCE positif terbesar. Pada saldo yang sama, AGE yang lebih tinggi didahulukan.

Pemrosesan berjalan di browser. Data unggahan tersedia selama halaman terbuka.

## Dokumen proyek

- [PRD](PRD-AR-Monitor.docx)
- [Prototipe interaktif](Prototipe-AR-Monitor.html)
- [Template Excel](Template-AR-Salesman.xlsx)

Aplikasi membundel SheetJS Community Edition 0.20.3. Lihat [lisensi SheetJS](LICENSE-SheetJS.txt).
