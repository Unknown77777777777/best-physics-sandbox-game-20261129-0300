# Bridge Breaker

[![best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/competitions/best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Unknown77777777777/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/competitions/best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Unknown77777777777/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/competitions/best-physics-sandbox-game-20261129-0300)

Game physics sandbox 2D: bangun jembatan dari balok kayu, baja, beton, kabel,
dan karet di atas jurang, lalu lepas truk yang harus menyeberang ke bendera
finish. Jembatan runtuh atau truk jatuh ke jurang = gagal. Dibangun untuk
kompetisi make.fun **best-physics-sandbox-game-20261129-0300** oleh
**Unknown77777777777** (repo `best-physics-sandbox-game-20261129-0300`).

Fisika verlet murni (fixed timestep 1/120 detik, solver 10 iterasi), material
dengan titik patah berbeda, kabel yang hanya menahan tarik, karet elastis,
gravitasi & angin yang bisa diatur, gempa, ledakan klik-kanan, slow-mo otomatis
saat jembatan runtuh, dan spawn truk/bola/kotak/bom. Semua aset inline, tanpa
network request, tanpa audio.

## Cara main

- **Klik-drag** di canvas: gambar balok (snap ke grid 24px / joint / anchor).
- **Klik kanan**: ledakan di titik itu.
- **Scroll**: zoom; **tombol tengah / Spasi+tahan + drag**: geser kamera.
- **Spasi**: Play/Pause • **R**: Reset • **E**: ledakan di tengah layar.
- **1–5**: material (1 Kayu, 2 Baja, 3 Beton, 4 Kabel, 5 Karet).
- **S**: slow-mo • **T**: spawn truk • **B**: bola • **X**: kotak • **G**: gempa.
- Toolbar kiri: Beam, Rope/Cable, Joint, Erase, Drag, Play/Pause, Reset,
  Spawn, plus Simpan/Muat konstruksi (localStorage).
- Panel kanan: slider Gravitasi & Angin, tombol Gempa & Slow-Mo, Follow truk.

Menang kalau truk sampai di bendera finish di tebing kanan; kalah kalau
jembatan runtuh atau truk jatuh ke jurang.

## Menjalankan

```sh
node serve.ts
# buka http://localhost:8080
```

## Screenshot

Adegan deterministik lewat `?shot=cover|collapse|toolbar|result`
(lihat `game/src/shots.js`).
