# Reactive Omni Buildathon — Execution Plan
Deadline: **5 Des 2026 20:00 UTC (6 Des 03:00 WIB)** — sumber resmi: https://dorahacks.io/hackathon/reactive-omni-buildathon/detail (terverifikasi 2 Des).
Pool: $5,500 dibayar dalam REACT. Semua jaringan testnet = Rp0.

## Track: "Set It and Forget It" (1st $2,000 / runner-up $250)
Brief: personal automations, no contract experience needed — paling realistis selesai dalam ±3 hari di VM ini.
Produk: **AutoGuard** — reactive contract yang memantau posisi/ harga di Base Sepolia dan otomatis mengeksekusi aksi proteksi (callback) saat kondisi terpenuhi, contoh: stop-loss otomatis untuk posisi testnet + auto-claim/compound berkala. Bukti wajib judging: transaksi reactive + callback on-chain (tanpa itu tidak dinilai).

## Langkah
1. [BROWSER — parent] Registrasi DoraHacks (akun hacker3df4e1e) ke Reactive Omni Buildathon.
2. [VM] Setup proyek: reactive-lib (AbstractReactive/IReactive), kontrak klien di Base Sepolia, faucet Base Sepolia + Reactive testnet (klaim dulu — aturan testnet).
3. [VM] Implementasi + deploy testnet, kumpulkan tx hash loop penuh (origin event → callback).
4. [VM] Demo video <3 mnt + README repo publik (push GitHub nothingwin butuh PAT).
5. [BROWSER — parent] Submit sebelum 6 Des 03:00 WIB: repo + alamat kontrak + tx hashes + video.
Status malam ini: plan + folder siap; kode reactive belum ditulis (menunggu registrasi + faucet agar urutan sesuai aturan klaim-dulu).

---

## Validasi resmi (dicek ulang 2 Des 2026 malam, sumber: halaman DoraHacks + docs.reactive.network + docs.base.org)

- **Syarat submission (halaman DoraHacks, verbatim intinya):** link repo publik + alamat kontrak ter-deploy + beberapa tx hash yang menunjukkan loop penuh (origin event → callback) + video demo <3 menit. Repo WAJIB publik & open-source saat submit; semua dibangun selama event.
- **Judging:** 4 kriteria bobot sama (Execution, Integration, Usefulness, Craft). Execution TEGAS: "We want to see the reactive transactions and the callbacks they trigger on-chain. Entries without them aren't scored further." → tx loop penuh = syarat hidup-mati, sesuai rencana.
- **Deadline:** 5 Des 2026 20:00 UTC = **6 Des 03:00 WIB** ✓ sama dengan asumsi awal. Hadiah track Set It and Forget It: 1st $2.000 / runner-up $250, dibayar REACT ✓.
- **Ground rule baru dari halaman:** Base Sepolia kini block 200ms → timer/cooldown/deadline pakai timestamp, BUKAN block count. Desain AutoGuard tidak memakai timer berbasis block — aman.
- **Jaringan final (beda dari asumsi awal "Lasna generik"):**
  - Reactive Lasna: chainId **5318007**, RPC **https://lasna-rpc.rnk.dev/**, explorer lasna.reactscan.net, system contract **0x0000000000000000000000000000000000fffFfF** (SERVICE_ADDR di reactive-lib resmi, ter-clone di `lib/`).
  - CATATAN: endpoint Omni khusus (lasna-omni-rpc.rnk.dev) TIDAK merespons dari VM ini (2x tes, kosong) — dipakai endpoint Lasna kanonis dari docs resmi yang live; chainId sama (5318007).
  - Base Sepolia: chainId **84532**, RPC https://sepolia.base.org, callback proxy **0xa6eA49Ed671B8a4dfCDd34E36b7a75Ac79B8A5a6** (docs resmi Origins & Destinations).
- **Faucet (aturan klaim-dulu — SUDAH DIEKSEKUSI):**
  - lREACT: faucet Reactive di Ethereum Sepolia (0x9b9BB25f1A81078C544C829c5EB7822d747Cf434), `request(address)` + 0,05 ETH → 5 lREACT (rate resmi 1 ETH = 100 lREACT). Tx: 0x92b9d9c51e652975ff4d6402a3e3a1706e891b5206a3680208d752ebc3b158cd. Saldo Lasna burn wallet sesudahnya: 5,25 lREACT.
  - Base Sepolia ETH: bridge resmi L1→L2 (L1StandardBridge Sepolia 0xfd0Bf71F60660E2f608ed56e1659C450eB113120, alamat terverifikasi dari docs.base.org), depositETH 0,06 ETH. Tx L1: 0x09e934db93f25a66461c20f7132ed989cfcb0d0ab45531642fb8390bfdcd5796.
- **Pola kontrak:** reactive-lib resmi (AbstractReactive/AbstractCallback, pola demo resmi basic + uniswap-v2-stop-order). RVM ID = alamat deployer (burn wallet) — client & RSC WAJIB dideploy dari wallet yang sama. Callback contract di Base Sepolia harus di-fund ETH (proxy memotong biaya callback dari saldo kontrak).
- **Arsitektur AutoGuard yang dibangun:** MockPriceFeed (feed harga demo, Base Sepolia) + GuardedVault (posisi + stop price, AbstractCallback, Base Sepolia) + AutoGuardReactive (subscribe PositionOpened + PriceUpdated, callback executeProtection saat harga ≤ stop, Lasna).
- **GitHub:** push TIDAK lagi butuh PAT (jalur SSH key nothingwin + proxy-connect terbukti di proyek HSK) — koreksi dari catatan langkah 4 di atas. Repo lokal ter-commit disiapkan; pembuatan repo publik `nothingwin/autoguard` perlu parent (browser) atau repo yang sudah ada.

## ADDENDUM 3 Des 2026 ~00:30 WIB — DUA STACK DI LASNA; PIVOT KE OMNI

- **Temuan kunci:** docs.reactive.network (legacy) dan dev.reactive.network (current) menggambarkan DUA generasi sistem yang KEDUANYA punya kontrak live di Lasna (chainId sama 5318007, RPC sama lasna-rpc.rnk.dev):
  - **Legacy:** system contract 0x0000…fffFfF, lib `reactive-lib` (abstract-base), callback via event `Callback(...)`, proxy Base Sepolia 0xa6eA49Ed…, RVM ID = deployer.
  - **Omni (current):** system contract **0x8888888888888888888888888888888888888888**, lib **`reactive-lib-omni`** (src/base, ter-clone di `lib-omni/`), callback via `SYSTEM.requestCallbackV_1_0(...)` (event CallbackRequest; pola Callback-event dinyatakan deprecated), proxy Base Sepolia **0x476F44b11F5C942c58f4c8E3d0300E5710743585**, callback dibebankan ke PENERIMA di chain tujuan (reserves via `depositTo()` di proxy; hutang = callback tidak diantar), gasLimit callback <100k diabaikan (pakai 1.000.000), argumen pertama payload WAJIB address(0) (ditimpa alamat RSC pengirim; auth via onlyCallbackSender), react() pakai onlySystem.
- **Hasil uji legacy:** stack v1 ter-deploy lengkap + subscription terkonfirmasi dari receipt, posisi dibuka, harga dijatuhkan ke bawah stop — tapi **nol reaksi on-chain selama ~45 menit** (saldo RSC utuh 2,0 lREACT, debt 0, tidak ada PositionTracked/ProtectionTriggered; watcher timeout 40 poll). Diagnosis: pipeline event legacy tidak mengantar (setidaknya tidak dalam jendela itu) — bukan salah konfigurasi (topik + alamat terverifikasi dari receipt).
- **Keputusan:** bangun stack v2 di Omni (`src2/`, `scripts/compile2.mjs`, `scripts/deploy2.mjs`, `scripts/loop2.mjs`), reuse MockPriceFeed yang sama. Deploy v2 SELESAI: RSC 0x83264080D6B71CbE27D7A775b7704aeB3295eB56 (Lasna, 2 lREACT), Vault 0x42A2cb2b458Cb36b95A87aa681d2B49906f15d74 (Base, proxy baru), depositTo 0,01 ETH → reserves 0,01/debt 0, float 0,005 ETH, setVault terverifikasi on-chain. Bukti loop v2: lihat `deployments-omni.json` + `loop2.log`.
- Stack legacy TIDAK dihapus — file + deployments.json v1 tetap sebagai catatan; submission memakai stack yang loop-nya terbukti.

## HASIL FINAL 3 Des 2026 ~01:05 WIB — LOOP OMNI TERBUKTI PENUH ✅

- **Percobaan Omni pertama GAGAL di callback:** terantar tapi revert — `CallbackFailure` tx Base 0x571bc6e578c23e8946760c4a3c9a9d731f37e62fee53dce43281039dfbce9b75. Akar masalah terdiagnosis dari data on-chain: GuardedVaultV2 memanggil `feed.getPrice()`, padahal MockPriceFeed hanya punya `price()` → revert kosong. (Selector "error" 0x879c0fe9 yang membingungkan ternyata selector fungsi executeProtection itu sendiri — field bytes di CallbackFailure berisi payload, bukan revert data.)
- **Fix:** GuardedVaultV3 (interface `price()`), RSC instance baru (vault lama one-shot di setVault RSC v2), bridge top-up 0,03 ETH (tx L1 0x53f912e219d0a0029e40b14c5a1214235a5f92f73cb650132aac3d2bd7c48d7b). Deploy3: RSC **0x2d11831d83B358142Db4aa9098108BB24454eA41** (0,8 lREACT — funding 0,961 gagal insufficient-funds karena gas deploy Lasna ~0,16), VaultV3 **0x254F0501513aDfB011901253F1e863Df1A9cfB00**, reserves 0,01/debt 0, setVault OK.
- **Pre-flight (baru di loop3):** simulasi calldata callback persis dari alamat proxy — di harga 1900 revert `"price above stop"` (jalur sehat), di 1600 SUCCESS.
- **Loop live:** open 0xb1dc6164… → tracked Lasna 0x202553de… → dip 1900 no-trigger → crash 1600 (0x3d9c2f81…) → reactive tx Lasna 0xe7c7fa1f… → callback Base 0x54ca1814… `ProtectionExecuted` refund 0,005 ETH ke owner di harga 1600. **Poll 0 (~20 detik) langsung lengkap.** RSC ter-charge ~0,0456 lREACT total.
- **Sisa menuju submit:** (1) video demo <3 menit; (2) buat repo publik nothingwin/autoguard + push via SSH (parent/browser); (3) submit BUIDL di DoraHacks pakai SUBMISSION.md (sudah final). Deadline 6 Des 03:00 WIB — longgar.
