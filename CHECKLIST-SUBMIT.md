# CHECKLIST SUBMIT — AutoGuard → Reactive Omni Buildathon (DoraHacks)

Deadline: **6 Des 2026, 03:00 WIB** (5 Des 20:00 UTC)
Halaman: https://dorahacks.io/hackathon/reactive-omni-buildathon/detail
Track: **Set It and Forget It**
Status build: SELESAI — loop reactive terbukti on-chain (lihat `deployments-omni-v3.json`, `loop3.log`).

## 1. Repo GitHub publik — ⏳ SATU LANGKAH BROWSER TERSISA

- [ ] **Buat repo kosong** `autoguard-reactive` di akun `nothingwin` via https://github.com/new
      (Public; JANGAN centang README/.gitignore/license — repo harus benar-benar kosong).
      ⚠️ Wajib via browser yang sudah login GitHub: GitHub tidak membuat repo saat push,
      konektor GitHub Muse belum terhubung, dan tidak ada PAT di VM.
- [ ] Push (remote + SSH SUDAH dikonfigurasi & terverifikasi 3 Des 2026 — auth "Hi nothingwin!"
      dan `git ls-remote` repo sentinel-hsk-agent berhasil lewat jalur yang sama):
      ```
      cd ~/workspace/garapan/reactive-omni
      git push -u origin main
      ```
      Remote: `ssh://git@ssh.github.com:443/nothingwin/autoguard-reactive.git`
      SSH: key `~/.ssh/id_ed25519_nothingwin` + ProxyCommand `~/workspace/tools/proxy-connect.py`
      (tersimpan di `core.sshCommand` repo → wrapper `~/workspace/tools/git-ssh-gh.sh`).
- [ ] Verifikasi publik: `curl https://api.github.com/repos/nothingwin/autoguard-reactive`
      → `private: false`, commit terbaru = head lokal (`git rev-parse HEAD`).
- Target URL final: https://github.com/nothingwin/autoguard-reactive (sudah tertulis di SUBMISSION.md).

## 2. Demo video — ❌ BELUM DIBUAT

- [ ] Rekam demo < 3 menit: buka posisi (entry 2000, stop 1700) → harga turun ke 1900 (tidak
      trigger) → crash ke 1600 → callback menutup posisi + refund 0.005 ETH.
      Bahan: `scripts/loop3.mjs` menjalankan loop-nya live; tx bukti sudah ada di README.
- [ ] Upload (YouTube unlisted seperti demo HSK) → tempel URL ke SUBMISSION.md bagian Links
      dan ke form BUIDL.

## 3. Submit BUIDL di DoraHacks — ⬜ BELUM (tahap berikutnya, jangan submit dari checklist ini)

Isi form dari `SUBMISSION.md` (semua teks sudah siap copy-paste):
- [ ] Project name: `AutoGuard — Reactive Stop-Loss You Set and Forget`
- [ ] One-liner/tagline: dari SUBMISSION.md
- [ ] Description (long form): dari SUBMISSION.md
- [ ] Track: Set It and Forget It
- [ ] Tags: Reactive Smart Contracts, Automation, DeFi, Stop-Loss, Base Sepolia, Solidity
- [ ] GitHub link: https://github.com/nothingwin/autoguard-reactive
- [ ] Demo video link: (dari langkah 2)
- [ ] Contract addresses + tx hashes: dari SUBMISSION.md (sudah lengkap)
- [ ] Team: Solo — nothingwin (DoraHacks: hacker3df4e1e)
- [ ] Cek ulang semua field terisi → Submit sebelum 6 Des 2026 03:00 WIB.

## Yang SUDAH beres (terverifikasi 3 Des 2026)

- [x] Kontrak final: MockPriceFeed + GuardedVaultV3 (Base Sepolia), AutoGuardReactiveV2 (Reactive Lasna)
- [x] Full loop terbukti: open → tracked → 1900 no-trigger → 1600 crash → reactive tx → callback → refund
- [x] README.md lengkap: deskripsi, arsitektur 2-chain, alamat kontrak + tx bukti, cara reproduksi
- [x] SUBMISSION.md lengkap + URL repo final `autoguard-reactive`
- [x] Git lokal: branch `main`, working tree ter-commit, remote origin terpasang
- [x] Jalur push SSH terverifikasi (auth + ls-remote repo lain akun yang sama)
