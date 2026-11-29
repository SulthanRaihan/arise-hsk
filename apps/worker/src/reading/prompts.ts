/** prompts for generating and blind-solving reading questions (formats copied from the official 样卷) */
import { BLANK, type P1DialogPayload, type P1SentencePayload, type P2Payload, type P3Payload, type ReadingCategory, type ReadingPayload } from "@arise/shared";

export type TargetWord = { hanzi: string; pinyin: string; meaning: string };

const COMMON = `Aturan umum:
- Bahasa Mandarin sederhana (简体字) setingkat HSK 4 (HSK 3.0). Kata di luar daftar HSK 1–4 hanya boleh nama orang/tempat yang umum.
- Topik sehari-hari yang netral dan beragam: sekolah, kerja, keluarga, belanja, kesehatan, perjalanan, budaya Tiongkok, lingkungan, teknologi.
- Tanda baca Mandarin (，。？！：“”). Angka boleh ditulis dengan angka Arab.
- Penjelasan (explanation) WAJIB dalam bahasa Indonesia (kata Mandarin hanya dikutip), 1–2 kalimat: kenapa jawaban itu benar (makna kata, kolokasi, atau bukti di teks).
- Setiap soal hanya punya SATU jawaban yang benar; pilihan lain harus jelas salah bagi pembaca yang paham.
- Tiap soal dalam satu batch memakai topik berbeda.`;

const GUIDE: Record<ReadingCategory, string> = {
  listening_p1: `Tipe: 听力 第一部分 (soal 1–14). Satu soal = dialog pendek 2–3 kalimat antara 男 (pria) dan 女 (wanita), lalu satu pertanyaan yang dibacakan (question, tanpa "问："), dan 4 pilihan singkat (1–8 karakter, tanpa huruf A–D).
- Total teks dialog 20–70 karakter. Bahasa lisan alami.
- Jawaban butuh pemahaman (sering parafrase/kesimpulan), bukan sekadar mengulang kata; pengecoh menyebut hal lain yang ada atau mirip.
Contoh resmi (pilihan): A 推迟了 B 任务复杂 C 没订旅馆 D 由小周负责 · A 厕所对面 B 院子里面 C 大厅旁边 D 餐厅后面`,
  listening_p2: `Tipe: 听力 第二部分 (soal 15–32). Pilih salah satu bentuk:
(a) dialog 4–6 baris 男/女 + 1 pertanyaan, atau
(b) teks monolog (speaker 旁白, 1–3 baris) 90–180 karakter + 2 pertanyaan tentang bagian berbeda.
- Total teks 60–200 karakter. Pilihan 4, singkat (1–10 karakter), tanpa huruf A–D. Pertanyaan tanpa "问：".
Contoh resmi (pilihan): A 洗毛衣 B 点外卖 C 寄快递 D 买酸奶 · A 兴趣相同 B 感情很好 C 每天都散步 D 结婚十年了`,
  reading_p1_sentence: `Tipe: 选词填空 (soal 33–37). Satu soal = 5 kalimat, masing-masing dengan tepat satu tempat kosong ditulis ${BLANK}.
- answer = kata yang tepat mengisi kosong itu; 5 kata jawaban berbeda + 1 distractor (pengecoh) yang tidak cocok di kalimat mana pun.
- Ke-6 kata sebaiknya satu kelas kata campuran (kata kerja, kata sifat, keterangan, kata benda), 1–4 karakter, sebaiknya kosakata HSK 4.
- Kalimat 15–35 karakter (dihitung setelah diisi; targetkan 20–28). Konteks kalimat harus cukup jelas supaya hanya satu kata yang pas.
Contoh resmi (kata: A 之间 B 打扰 C 免费 D 也许 E 实在 F 街道):
${BLANK}一下，同学，请不要在自习室里大声讨论。 → 打扰
从1月1日起，我市60岁以上的老年人可以${BLANK}乘坐公共汽车。 → 免费`,
  reading_p1_dialog: `Tipe: 选词填空 dialog (soal 38–42). Satu soal = 5 dialog pendek; a = ucapan A, b = jawaban B (tanpa awalan "A：" / "B："). Tepat satu ${BLANK} di a ATAU b.
- 5 kata jawaban berbeda + 1 distractor; 1–4 karakter, sebaiknya kosakata HSK 4.
- Tiap baris 8–30 karakter (dihitung setelah diisi), gaya percakapan alami.
Contoh resmi (kata: A 自信 B 心情 C 修理 D 到底 E 可惜 F 倒):
a: 冰箱里还有我上午做的葡萄汁，给你${BLANK}一杯？ b: 不用了，我肚子有点儿难受，喝不了凉的。 → 倒
a: 明天就要面试了，我感觉自己还没准备好。 b: 别担心，表现得${BLANK}点儿，你肯定能行。 → 自信`,
  reading_p2_short: `Tipe: 阅读理解 pendek (soal 43–50). passage 50–90 karakter (targetkan sekitar 70 karakter Han), lalu 1 pertanyaan dengan 4 pilihan singkat (2–8 karakter tiap pilihan, tanpa huruf A–D).
- Pertanyaan bergaya resmi, mis. "最近：", "那种翻译机：", "他认为老张该怎样做？", "根据这段话，什么让人羡慕？" (tanpa ★).
- Jawaban benar disimpulkan dari teks dengan sedikit parafrase, bukan menyalin kalimat utuh; pengecoh masuk akal tapi tidak didukung teks.
Contoh resmi: 最近气温变得太快了！昨天最高温度才10℃，我穿着厚外套都觉得冷，今天最高温竟然达到了25℃，虽然我只穿了一件衬衫，但还是热得直出汗。
★ 最近： A 多云 B 常常下雪 C 气温变化大 D 夜晚降温了 → C`,
  reading_p2_long: `Tipe: 阅读理解 panjang (soal 51–57). passage 100–200 karakter (targetkan sekitar 150 karakter Han; cerita, pengumuman, penjelasan, atau teks informatif), lalu 2–3 pertanyaan, masing-masing 4 pilihan singkat (tanpa huruf A–D).
- Tiap pertanyaan menguji bagian teks yang berbeda; boleh satu pertanyaan tentang ide pokok / judul / "这段话最可能出现在哪本杂志中？".
Contoh resmi: 小谢，我了解了一下你目前的情况。考虑到你刚进我们公司，缺少这方面的经验，所以我打算让你去市场部，从基础学起，慢慢积累经验……
★ 小谢将去： A 市场部 B 管理部 C 信息部 D 广告部 → A
★ 说话人让小谢去那个部门，是为了让他： A 整理文件 B 积累经验 C 招聘新人 D 证明自己 → B`,
  reading_p3: `Tipe: 选句填空 (soal 58–64). Satu cerita/teks 120–220 karakter (dihitung setelah diisi; targetkan sekitar 160 karakter Han supaya aman) dengan 3 atau 4 bagian kosong ditulis [[1]], [[2]], [[3]], [[4]] sesuai urutan.
- sentences[i] = potongan kalimat yang mengisi [[i+1]] (tanpa tanda baca di akhir; tanda baca tetap di passage). Tidak ada pengecoh.
- Tiap potongan hanya cocok di satu tempat: pakai petunjuk tata bahasa dan makna (kata sambung, subjek, urutan waktu).
Contoh resmi: 一位作家花了四个月的时间，[[1]]，去了41个城市的56家动物园……有人问这位作家为什么专门去逛动物园，[[2]]，一直想把全中国的动物园都逛一遍。他认为只有了解动物，[[3]]，才能使我们成为更好的人。
sentences: 走遍了中国几乎所有的省 / 他说自己从小就很喜欢动物园 / 尊重生命`,
};

export function generatePrompt(category: ReadingCategory, n: number, targets: TargetWord[], avoid: string[]) {
  return `Kamu penulis soal ujian HSK 4 (HSK 3.0, format 样卷 2025). Buat ${n} soal ${category.startsWith("listening") ? "Listening (听力)" : "Reading"}.

${GUIDE[category]}

${COMMON}
- Pakai secara alami sebanyak mungkin kata HSK 4 berikut (tidak wajib semuanya):
${targets.map((t) => `  ${t.hanzi} (${t.pinyin}) ${t.meaning}`).join("\n")}
${avoid.length ? `\nSoal sebelumnya ditolak karena masalah berikut. Hindari:\n${avoid.slice(0, 12).map((a) => `- ${a}`).join("\n")}\n` : ""}
Isi "topic" dengan 2–4 kata bahasa Indonesia.`;
}

/** what a student would see — no answers */
export function render(category: ReadingCategory, p: ReadingPayload) {
  const opts = (o: { key: string; text: string }[]) => o.map((x) => `${x.key} ${x.text}`).join("   ");
  if (category === "reading_p1_sentence") {
    const q = p as P1SentencePayload;
    return `Pilih kata untuk tiap kalimat (satu kata pengecoh tidak dipakai).\n${opts(q.options)}\n${q.items.map((it, i) => `${i + 1}. ${it.text}`).join("\n")}`;
  }
  if (category === "reading_p1_dialog") {
    const q = p as P1DialogPayload;
    return `Pilih kata untuk tiap dialog (satu kata pengecoh tidak dipakai).\n${opts(q.options)}\n${q.items.map((it, i) => `${i + 1}. A：${it.a}\n   B：${it.b}`).join("\n")}`;
  }
  if (category === "listening_p1" || category === "listening_p2") {
    const q = p as unknown as { lines: { speaker: string; text: string }[]; questions: P2Payload["questions"] };
    return `(teks yang didengar)\n${q.lines.map((l) => `${l.speaker}：${l.text}`).join("\n")}\n${q.questions.map((x, i) => `${i + 1}. 问：${x.question}\n   ${opts(x.options)}`).join("\n")}`;
  }
  if (category === "reading_p3") {
    const q = p as P3Payload;
    return `Isi tiap bagian kosong dengan satu kalimat (semua kalimat terpakai).\n${q.passage.replace(/\[\[(\d)\]\]/g, "（$1）")}\n${opts(q.options)}`;
  }
  const q = p as P2Payload;
  return `${q.passage}\n${q.questions.map((x, i) => `${i + 1}. ★ ${x.question}\n   ${opts(x.options)}`).join("\n")}`;
}

export const SOLVE_SCHEMA = {
  type: "object", additionalProperties: false, required: ["results"],
  properties: {
    results: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["id", "answers", "ambiguous", "note"],
        properties: {
          id: { type: "integer" },
          answers: { type: "array", items: { type: "string", enum: ["A", "B", "C", "D", "E", "F"] } },
          ambiguous: { type: "boolean" },
          note: { type: "string" },
        },
      },
    },
  },
};

export function solvePrompt(qs: { id: number; text: string }[]) {
  return `Kerjakan soal-soal Reading HSK 4 berikut seperti peserta ujian yang sangat teliti. Untuk tiap soal, isi answers (satu huruf per nomor, urut).
Set ambiguous = true jika ada nomor yang punya lebih dari satu jawaban masuk akal, tidak punya jawaban yang benar, atau bahasanya janggal/salah. note = alasan singkat (bahasa Indonesia), kosongkan jika tidak ambigu.

${qs.map((q) => `=== Soal id ${q.id} ===\n${q.text}`).join("\n\n")}`;
}
