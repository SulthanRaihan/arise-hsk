# Deploy Arise ke laptop Linux (Tailscale Funnel)

Hasil akhir: Arise jalan 24 jam di satu laptop Linux, dan teman membukanya di
`https://arise.<nama-tailnet>.ts.net` tanpa memasang apa pun dan tanpa VPN. Tidak ada port router yang dibuka.

```
HP teman ──HTTPS──▶ Tailscale Funnel ──▶ laptop: caddy 127.0.0.1:8080 ──▶ web (Next.js) / api (Hono)
                                                                       └▶ postgres · worker · ollama (GPU) · backup
```

Panduan ini sudah dipakai untuk server yang sekarang jalan: **CachyOS** (berbasis Arch), Ryzen 5 4500H,
GTX 1650 4 GB, 16 GB RAM, di jaringan Tiongkok. Langkah untuk Arch biasa sama; bedanya ditandai.

Tanda: **[server]** = diketik di laptop server · **[Mac]** = di komputer lama tempat data Arise sekarang ·
**[browser]** = di browser mana saja.

> **Shell fish** (bawaan CachyOS): perintah satu baris di panduan ini jalan di fish. Untuk potongan bash
> yang memakai `for … do … done` atau `$(…)` di dalam kutip, bungkus dengan `bash -c '…'`.

---

## 0. Sebelum mulai: aturan VPN (penting di Tiongkok)

GitHub, npm, dan Claude diblokir tanpa VPN; Docker Hub kadang lambat. Tapi **Mullvad/VPN yang menyala di
laptop server merusak jaringan Docker**: port `127.0.0.1:8080` memutus koneksi dan container tidak bisa
internetan. Jadi:

| Kegiatan | VPN di server |
|---|---|
| `git clone`, `./scripts/server.sh up` / `update` (GitHub, npm, Docker Hub) | **nyala** |
| `ollama pull` (unduh model AI) | **mati** (Ollama bisa diakses langsung) |
| Arise berjalan sehari-hari | **mati** |

Build image memakai jaringan laptop langsung (`network: host` di `docker-compose.yml`), jadi build ikut
lewat VPN host. Container yang sedang jalan tidak.

Untuk Mullvad: matikan sambung otomatis supaya tidak menyala sendiri setelah restart.

```bash
mullvad auto-connect set off; mullvad lockdown-mode set off; mullvad disconnect
```

## 1. Siapkan laptop [server]

```bash
sudo pacman -Syu
sudo pacman -S --needed docker git openssh ufw tailscale nvidia-container-toolkit
sudo systemctl enable --now docker sshd tailscaled
sudo usermod -aG docker $USER        # lalu logout & login lagi
```

- **Driver NVIDIA.** CachyOS sudah memasangnya (`linux-cachyos-nvidia-open`), jangan pasang ulang. Arch biasa:
  `sudo pacman -S nvidia-open nvidia-utils` (kernel `linux-lts` → `nvidia-open-lts`), lalu restart. Cek: `nvidia-smi`.
- **Docker Compose & Buildx.** Arch biasa: `sudo pacman -S docker-compose docker-buildx`. Kalau Docker Desktop
  terpasang, keduanya sudah ikut dari paket `docker-desktop` (memasangnya lagi bikin konflik pacman). Arise
  memakai **engine Docker bawaan**, bukan Docker Desktop: `docker context use default`. Isi Docker Desktop
  tidak terganggu.

GPU untuk Docker:

```bash
sudo nvidia-ctk runtime configure --runtime=docker
sudo systemctl restart docker
docker run --rm --gpus all ubuntu nvidia-smi     # harus menampilkan GPU-mu
```

Laptop tetap menyala saat layar ditutup:

```bash
sudo mkdir -p /etc/systemd/logind.conf.d
printf '[Login]\nHandleLidSwitch=ignore\nHandleLidSwitchExternalPower=ignore\n' | sudo tee /etc/systemd/logind.conf.d/arise.conf
```

Berlaku setelah restart. Di pengaturan daya desktop, set juga **jangan pernah tidur (suspend)**.

Firewall: SSH boleh, semua lalu lintas Tailscale boleh, dan port UDP Tailscale dibuka supaya koneksi
langsung (lebih cepat daripada lewat relay):

```bash
sudo ufw default deny incoming
sudo ufw allow ssh
sudo ufw allow in on tailscale0
sudo ufw allow 41641/udp
sudo ufw enable
```

## 2. Tailscale [server] [browser]

1. Buat akun gratis: https://login.tailscale.com/start
2. **[server]** `sudo tailscale up --hostname=arise` → buka link yang muncul → login dengan akunmu sendiri.
   Kalau laptop dulu terdaftar di tailnet orang lain: `sudo tailscale logout` dulu.
3. **[browser]** https://login.tailscale.com/admin/dns:
   - nyalakan **MagicDNS**;
   - di bawah, **HTTPS Certificates → Enable HTTPS**;
   - nama tailnet bisa diganti di sini (**Rename tailnet**), mis. `pleco-tiyanki.ts.net`.
4. **[browser]** https://login.tailscale.com/admin/acls/file: pastikan ada izin Funnel (akun baru biasanya
   sudah punya):
   ```json
   "nodeAttrs": [
     { "target": ["autogroup:member"], "attr": ["funnel"] }
   ],
   ```
5. **[server]** segarkan, lalu catat alamatnya:
   ```bash
   sudo systemctl restart tailscaled; sleep 5; tailscale status --json | grep -m1 MagicDNSSuffix
   ```
   Alamat Arise nanti: `https://arise.<MagicDNSSuffix>`, mis. `https://arise.pleco-tiyanki.ts.net`.

## 3. Ambil kode & isi `.env` [server]

VPN **nyala** untuk clone.

```bash
git clone https://github.com/SulthanRaihan/arise-hsk.git ~/arise
cd ~/arise
cp .env.example .env
```

Isi semua pengaturan dengan satu baris per perintah. Password dan secret dibuat acak dan langsung masuk ke
file tanpa tampil di layar (jangan pernah menempelkannya ke chat atau tempat lain):

```bash
sed -i -E '/^#? ?(POSTGRES_PASSWORD|BETTER_AUTH_SECRET|PUBLIC_URL|OWNER_EMAIL|OLLAMA_MODEL|COMPOSE_PROFILES|COMPOSE_FILE)=/d' .env
```
```bash
echo "POSTGRES_PASSWORD=$(openssl rand -hex 16)" >> .env
```
```bash
echo "BETTER_AUTH_SECRET=$(openssl rand -hex 32)" >> .env
```
```bash
echo "PUBLIC_URL=https://arise.pleco-tiyanki.ts.net" >> .env
```
```bash
echo "OWNER_EMAIL=" >> .env
```
```bash
echo "OLLAMA_MODEL=qwen2.5:7b" >> .env
```
```bash
echo "COMPOSE_PROFILES=app,ai" >> .env
```
```bash
echo "COMPOSE_FILE=docker-compose.yml:docker-compose.gpu.yml" >> .env
```
```bash
chmod 600 .env
```

Lalu `nano .env` dan tempel key Unsplash setelah `UNSPLASH_ACCESS_KEY=` (simpan: Ctrl+O, Enter, Ctrl+X).

| Kunci | Arti |
|---|---|
| `PUBLIC_URL` | alamat dari langkah 2, persis (https, tanpa `/` di akhir); kalau beda, login gagal |
| `OWNER_EMAIL` | akun yang tulisannya dinilai Claude. **Biarkan kosong kalau server tidak bisa menjangkau Claude** (di Tiongkok tanpa VPN): semua dinilai Ollama |
| `OLLAMA_MODEL` | `qwen2.5:7b` (4,7 GB). `qwen2.5:3b` lebih cepat tapi koreksinya sering merusak kalimat yang sudah benar |
| `COMPOSE_PROFILES`, `COMPOSE_FILE` | supaya `docker compose …` selalu mencakup semua layanan dan Ollama memakai GPU |

Cek (secret tersamar):

```bash
grep -E "^(POSTGRES_PASSWORD|BETTER_AUTH_SECRET|PUBLIC_URL|OWNER_EMAIL|OLLAMA_MODEL|COMPOSE_)" .env | sed -E 's/((PASSWORD|SECRET)=).+/\1***/'
```

## 4. Pindahkan data lama (akun, kartu, soal, XP) [Mac] [server]

Lewati kalau mulai dari kosong (lihat catatan di akhir langkah ini).

**[Mac]** buat cadangan database:

```bash
cd ~/path/ke/arise
docker compose exec -T postgres pg_dump -U arise -d arise --clean --if-exists --no-owner | gzip > ~/arise-move.sql.gz
```

Pindahkan file itu ke `~/arise/` di server, dengan cara apa saja yang jalan:

- **scp lewat Tailscale** (Mac juga login Tailscale): `scp ~/arise-move.sql.gz namamu@arise:~/arise/`
- **Google Drive / flashdisk**: unggah dari Mac, unduh di server (Drive perlu VPN di Tiongkok).

File ini berisi akun dan hash password: jangan dibagikan, hapus dari Drive setelah dipakai.

**[server]** pulihkan (VPN **nyala** kalau image Postgres belum pernah diunduh):

```bash
cd ~/arise
docker compose up -d postgres && sleep 10
gunzip -c arise-move.sql.gz | docker compose exec -T postgres psql -U arise -d arise -q && echo SELESAI
rm arise-move.sql.gz
```

Mulai dari kosong: lewati langkah ini; setelah langkah 5, isi kosakata dengan
`docker compose run --rm api pnpm --filter @arise/db seed` dan `... lessons`.

## 5. Build & nyalakan [server]

```bash
mullvad connect                      # VPN nyala untuk build
chmod +x scripts/server.sh
./scripts/server.sh up               # build pertama ±5–30 menit tergantung internet
mullvad disconnect                   # VPN mati lagi
docker compose exec ollama ollama pull qwen2.5:7b     # model penilai tulisan (4,7 GB), VPN mati
docker compose up -d worker
./scripts/server.sh status           # semua "Up", caddy → 200
```

Baris `arise-app … pull access denied` saat build boleh diabaikan: image itu dibuat sendiri, bukan diunduh.

Cek GPU dipakai: kirim satu tulisan, lalu `docker compose exec ollama ollama ps` → kolom PROCESSOR.
Model 7B di GPU 4 GB sebagian jalan di CPU; satu penilaian ±30–60 detik.

Kalau server **bisa** menjangkau Claude dan kamu mengisi `OWNER_EMAIL`, login sekali:
`docker compose exec -it worker claude auth login`.

## 6. Buka untuk teman: Tailscale Funnel [server]

```bash
sudo tailscale funnel --bg 8080
tailscale funnel status
```

Harus muncul `https://arise.<tailnet>.ts.net (Funnel on)` → `proxy http://127.0.0.1:8080`. Kalau muncul
`port 443 is not allowed for funnel`: cek HTTPS dan izin Funnel di langkah 2, lalu
`sudo systemctl restart tailscaled` dan ulangi.

Funnel ini permanen: tetap menyala setelah restart.

**Tes dari HP pakai data seluler, Wi-Fi dan VPN mati.** Pembukaan pertama bisa 10–20 detik (sertifikat
HTTPS dibuat). Alamat baru kadang butuh beberapa menit sampai DNS-nya menyebar.

Lalu restart laptop sekali (`sudo reboot`), tunggu ±1 menit, dan cek lagi dari HP: semuanya harus menyala
sendiri.

---

## Sehari-hari

Semua perintah di folder `~/arise`.

| Mau apa | Perintah | VPN |
|---|---|---|
| Lihat apa yang jalan | `./scripts/server.sh status` (container, `caddy → 200`, alamat Funnel) | – |
| Matikan Arise (data tetap) | `./scripts/server.sh stop` | – |
| Nyalakan lagi | `./scripts/server.sh start` | mati |
| Update ke versi terbaru GitHub | `./scripts/server.sh update` | **nyala**, lalu matikan |
| Ganti model AI | `docker compose exec ollama ollama pull <model>`, ubah `OLLAMA_MODEL` di `.env`, `docker compose up -d worker` | mati |
| Lihat log | `./scripts/server.sh logs` atau `… logs worker` (keluar: Ctrl+C) | – |
| Backup sekarang | `./scripts/server.sh backup` (otomatis tiap 04:00, disimpan 14 hari di `backups/`) | – |
| Tutup akses dari internet | `sudo tailscale funnel --https=443 off` (buka lagi: langkah 6) | – |
| Model yang terpasang / sedang dimuat | `docker compose exec ollama ollama list` / `… ollama ps` | – |

**Setelah restart / mati listrik**: tidak perlu apa-apa. Docker menyala otomatis dan menyalakan semua
container (`restart: unless-stopped`), Funnel juga. Cek dengan `./scripts/server.sh status`.
Pengecualian: kalau sebelumnya kamu menjalankan `stop`, container tetap mati sampai `start`.

Salin isi `backups/` ke tempat lain sesekali (flashdisk, Google Drive). Sebelum `pacman -Syu`, baca berita
Arch (https://archlinux.org/news/) dan backup dulu.

### Isi bank soal

Soal reading, listening, dan kartu bergambar dibuat oleh **Claude**, jadi hanya bisa dijalankan di mesin yang
bisa menjangkau Claude (dengan VPN, atau di Mac). Soal paragraf tidak perlu dibuat: dibentuk otomatis dari
±100 topik di kode.

```bash
docker compose exec worker pnpm --filter @arise/worker generate -- --category all --count 6   # reading
docker compose exec worker pnpm bank:pictures --count 10                                       # kalimat dari foto
```

## Kalau ada masalah

| Gejala | Penyebab & cek |
|---|---|
| Link tidak terbuka sama sekali | Mullvad menyala di server? `mullvad status` → `mullvad disconnect`. Lalu `tailscale funnel status`, `./scripts/server.sh status` |
| `caddy → 000` / `Connection reset` | VPN di server menyala (lihat langkah 0), atau container belum jalan |
| Halaman terbuka tapi login gagal | `PUBLIC_URL` di `.env` harus persis alamat yang dibuka, lalu `./scripts/server.sh start` |
| Terasa lambat | Lewat relay Tailscale. Pastikan `sudo ufw allow 41641/udp`; cek `tailscale netcheck` |
| "Penilai AI sedang bermasalah" | `./scripts/server.sh logs worker`. `Not logged in · Please run /login` = tulisan itu dikirim ke Claude: kosongkan `OWNER_EMAIL`, lalu `docker compose up -d --force-recreate api` |
| Tulisan "belum dinilai" lama sekali | `docker compose exec ollama ollama list` (model ada?), `… ollama ps` (GPU dipakai?) |
| `TLS handshake timeout` saat `update` | VPN mati atau lambat: `mullvad connect`, atau pindah server `mullvad relay set location jp && mullvad reconnect` |
| `TLS handshake timeout` saat `ollama pull` | Kebalikannya: VPN harus **mati** |
| GPU tidak dipakai Ollama | `docker compose exec ollama nvidia-smi`; ulangi bagian GPU di langkah 1 |
| Mac tidak bisa SSH ke server lewat Tailscale | Tidak wajib untuk Arise (teman masuk lewat Funnel). Cek `sudo ufw allow in on tailscale0` dan VPN di server mati |
