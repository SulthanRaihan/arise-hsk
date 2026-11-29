# Deploy Arise ke laptop Arch (Tailscale Funnel)

Hasil akhir: Arise jalan 24 jam di laptop Arch (Ryzen 5 4500H, GTX 1650, 16 GB), dan teman membukanya
di `https://arise.<nama-tailnet>.ts.net` tanpa memasang apa pun. Tidak ada port router yang dibuka.

```
HP teman ──HTTPS──▶ Tailscale Funnel ──▶ laptop Arch: caddy :8080 ──▶ web (Next.js) / api (Hono)
                                                                   └▶ postgres · worker · ollama (GPU) · backup
```

Tandanya: **[kamu]** = diketik di laptop Arch atau dikerjakan di browser; **[Mac]** = di Mac ini.

---

## 1. Siapkan laptop Arch [kamu]

```bash
sudo pacman -Syu
sudo pacman -S --needed docker docker-compose docker-buildx git openssh ufw tailscale \
  nvidia-open nvidia-utils nvidia-container-toolkit
sudo systemctl enable --now docker sshd tailscaled
sudo usermod -aG docker $USER        # lalu logout & login lagi
```

- GTX 1650 memakai driver `nvidia-open`. Kalau memakai kernel `linux-lts`, ganti dengan `nvidia-open-lts`. Restart
  laptop setelah driver terpasang, lalu cek dengan `nvidia-smi`.
- Kalau `nvidia-container-toolkit` tidak ada di pacman, pasang dari AUR (`yay -S nvidia-container-toolkit`).

GPU untuk Docker:

```bash
sudo nvidia-ctk runtime configure --runtime=docker
sudo systemctl restart docker
docker run --rm --gpus all ubuntu nvidia-smi     # harus menampilkan GTX 1650
```

Laptop tetap menyala saat layar ditutup: di `/etc/systemd/logind.conf` set
`HandleLidSwitch=ignore` dan `HandleLidSwitchExternalPower=ignore`, lalu `sudo systemctl restart systemd-logind`.

Firewall (SSH tetap bisa dari jaringan rumah & Tailscale):

```bash
sudo ufw default deny incoming
sudo ufw allow ssh
sudo ufw enable
```

## 2. Tailscale [kamu]

1. Buat akun gratis: https://login.tailscale.com/start
2. Di laptop Arch: `sudo tailscale up` → buka link yang muncul → login.
3. Beri nama mesin: `sudo tailscale set --hostname=arise`
4. Di https://login.tailscale.com/admin/dns aktifkan **MagicDNS** dan **HTTPS Certificates**.
5. Catat nama tailnet (di halaman DNS, mis. `tail1234.ts.net`). Alamat Arise nanti:
   `https://arise.tail1234.ts.net`

Opsional tapi disarankan: pasang Tailscale juga di Mac (`brew install --cask tailscale`) supaya Mac bisa SSH ke
laptop dari mana saja: `ssh namamu@arise`. Dengan itu aku bisa membantu menjalankan langkah berikutnya dari Mac.

## 3. Ambil kode & isi `.env` [kamu]

```bash
git clone https://github.com/SulthanRaihan/arise-hsk.git ~/arise
cd ~/arise
cp .env.example .env
nano .env
```

Isi minimal:

| Kunci | Isi |
|---|---|
| `POSTGRES_PASSWORD` | acak: `openssl rand -hex 16` |
| `BETTER_AUTH_SECRET` | acak: `openssl rand -base64 32` |
| `PUBLIC_URL` | `https://arise.tail1234.ts.net` (alamat dari langkah 2) |
| `OWNER_EMAIL` | email akunmu di Arise (tulisanmu dinilai Claude) |
| `UNSPLASH_ACCESS_KEY` | key Unsplash-mu |
| `DEFAULT_TIMEZONE` | `Asia/Shanghai` |
| `COMPOSE_PROFILES` | `app,ai` (supaya `docker compose …` selalu mencakup semua layanan) |
| `COMPOSE_FILE` | `docker-compose.yml:docker-compose.gpu.yml` (Ollama memakai GPU) |

`DATABASE_URL` di `.env` hanya untuk mode dev; di server alamat database diisi otomatis oleh Docker.
Lalu: `chmod 600 .env`.

## 4. Pindahkan data dari Mac (akun, kartu, soal, XP)

**[Mac]** buat dump:

```bash
cd "/Users/sulthannn/Reverse Engineering/arise"
docker compose exec -T postgres pg_dump -U arise -d arise --clean --if-exists --no-owner | gzip > arise-move.sql.gz
scp arise-move.sql.gz namamu@arise:~/arise/
```

**[kamu]** di laptop Arch, nyalakan database lalu pulihkan:

```bash
cd ~/arise
docker compose up -d postgres
gunzip -c arise-move.sql.gz | docker compose exec -T postgres psql -U arise -d arise -q
rm arise-move.sql.gz
```

(Kalau mau mulai dari kosong, lewati langkah ini; langkah 5 menjalankan migrasi sendiri, lalu isi kosakata dengan
`docker compose run --rm api pnpm --filter @arise/db seed` dan `... lessons`.)

## 5. Nyalakan semuanya [kamu]

```bash
chmod +x scripts/server.sh
./scripts/server.sh up                                   # build pertama ±5–10 menit
docker compose exec ollama ollama pull qwen2.5:7b        # model penilai tulisan teman (4,7 GB)
docker compose exec -it worker claude auth login         # login Claude Pro milikmu (sekali saja)
./scripts/server.sh status                               # semua "running", caddy → 200
```

## 6. Buka untuk teman: Tailscale Funnel [kamu]

```bash
sudo tailscale funnel --bg 8080
tailscale funnel status
```

Pertama kali, Tailscale akan memberi link untuk mengizinkan Funnel di tailnet-mu; buka dan setujui.
Setelah itu `https://arise.tail1234.ts.net` bisa dibuka siapa pun — **tes dari HP teman di Tiongkok
(pakai data seluler, tanpa VPN)** sebelum dibagikan ke semua.

## Sehari-hari

| Mau apa | Perintah (di `~/arise`) |
|---|---|
| Update ke versi terbaru dari GitHub | `./scripts/server.sh update` |
| Lihat log | `./scripts/server.sh logs` atau `... logs worker` |
| Backup sekarang | `./scripts/server.sh backup` (otomatis tiap 04:00, disimpan 14 hari di `backups/`) |
| Isi soal gambar | `docker compose exec worker pnpm bank:pictures --count 10` |
| Tambah soal reading | `docker compose exec worker pnpm --filter @arise/worker generate -- --category all --count 6` |
| Status | `./scripts/server.sh status` |

Salin isi `backups/` ke tempat lain sesekali (flashdisk, Google Drive). Baca berita Arch
(https://archlinux.org/news/) sebelum `pacman -Syu`, dan backup dulu sebelum update besar.

## Kalau ada masalah

| Gejala | Cek |
|---|---|
| Link tidak terbuka | `tailscale funnel status`, `./scripts/server.sh status` |
| Halaman terbuka tapi login gagal | `PUBLIC_URL` di `.env` harus persis sama dengan alamat yang dibuka (https, tanpa `/` di akhir), lalu `./scripts/server.sh up` |
| Tulisan teman "belum dinilai" | `docker compose exec ollama ollama list` (model ada?), `./scripts/server.sh logs worker` |
| Tulisanmu "belum dinilai" | login Claude di worker kedaluwarsa: `docker compose exec -it worker claude auth login` |
| GPU tidak dipakai Ollama | `docker compose exec ollama nvidia-smi`; ulangi langkah GPU di bagian 1 |
