import type { Bundle, FaqItem, FulfillmentMethod, PoBatch, Product, SiteConfig } from '../types/index.js'

/**
 * ============================================================
 *  SATU-SATUNYA SUMBER DATA WEBSITE ICEBYTE
 * ============================================================
 *  - Bagian bertanda DRAFT sudah terisi tapi sebaiknya dicek ulang tim.
 *  - Kalau menambah data yang belum pasti, tulis sebagai placeholder dalam
 *    [KURUNG_SIKU], mis. "[ISI_...]", supaya mudah dicari.
 *  - Harga masih ESTIMASI. Ubah angka di sini -> otomatis berubah di
 *    kartu menu, bundle (termasuk harga coret & hemat), dan total form PO.
 * ============================================================
 */

const contact = {
  // Pembeli memilih admin di form PO. Nomor ditampilkan apa adanya;
  // format "0812...", "+62 812..." atau "62812..." otomatis diubah ke "62812..." untuk link WA.
  whatsappAdmins: [
    { label: 'Admin 1', phone: '0882-7947-0512' },
    { label: 'Admin 2', phone: '0852-4841-2330' },
  ],
  // Username saja, tanpa "@" dan tanpa link.
  instagram: 'byte.ice',
}

const campus = {
  name: 'Telkom University',
}

const delivery = {
  // Ditampilkan sebagai "Area antar: ...".
  area: 'sekitar Telkom University',
  // Kosong = tidak ditampilkan. Isi mis. "Gratis" atau "Rp2.000" kalau sudah pasti
  // (tidak ikut dihitung di total form).
  fee: '',
}

// PO dibuka per batch. Tanggal format YYYY-MM-DD; orderEnd ikut dihitung (hari terakhir masih bisa pesan).
// Di luar semua masa batch, form PO ditutup. Tambah batch baru di bawahnya.
// `methods` & `pickupLocation` opsional: isi kalau batch itu beda dari `fulfillmentMethods` di bawah.
const batches: PoBatch[] = [
  { name: 'Batch 1', orderStart: '2026-10-11', orderEnd: '2026-10-14', fulfillmentDate: '2026-10-18' },
  { name: 'Batch 2', orderStart: '2026-11-20', orderEnd: '2026-11-22', fulfillmentDate: '2026-11-26' },
  {
    name: 'Batch 3',
    orderStart: '2026-11-27',
    orderEnd: '2026-11-29',
    fulfillmentDate: '2026-12-03',
    // Tidak ada pengantaran: semua pesanan diambil di Market Day, Lapangan GSG.
    methods: ['pickup'],
    pickupLocation: 'Market Day (Lapangan GSG)',
  },
]

// Metode bawaan di form PO (batch tanpa `methods`). Booth belum buka, jadi sementara hanya antar.
// Kalau booth sudah buka, ubah jadi ['pickup', 'delivery'].
const fulfillmentMethods: FulfillmentMethod[] = ['delivery']
const hasPickup = fulfillmentMethods.includes('pickup')
const fulfillmentVerb = hasPickup ? 'diambil/diantar' : 'diantar'

// Semua pesanan dibayar di depan lewat QRIS; bukti bayar dikirim pembeli ke WA admin.
const payment = {
  methods: ['QRIS'],
  qrisImage: 'images/qris.jpg',
}

const products: Product[] = [
  {
    id: 'sandwich',
    name: 'Es Krim Gabin',
    codename: 'SandByte',
    description:
      'Es krim dingin dijepit dua keping biskuit crackers yang renyah. Simpel, praktis, dan pas buat jajan di sela kelas.',
    texture: 'sandwich',
    price: 10000,
    deliverable: true,
    optionGroups: [
      {
        id: 'rasa',
        label: 'Rasa',
        choices: ['Oreo Mint', 'Strawberry', 'Cokelat', 'Matcha', 'Mangga'],
        // Rasa yang harganya beda dari `price`. Di bundle, selisihnya (+Rp2.000) ditambahkan per Gabin.
        prices: { Matcha: 12000, Mangga: 12000 },
      },
    ],
    image: 'images/gabin.jpg',
    imageLabel: 'Es Krim Gabin',
    // Menu tampil satu kartu per rasa; foto tiap kartu = gallery dengan label rasa yang sama.
    cardPerChoice: 'rasa',
    // DRAFT — deskripsi per rasa, sesuaikan dengan rasa aslinya.
    choiceDescriptions: {
      'Oreo Mint': 'Es krim mint yang segar dengan remahan Oreo di tiap gigitan, dijepit crackers renyah. Dinginnya dobel!',
      Strawberry: 'Es krim strawberry yang manis dan sedikit asam, dijepit crackers renyah. Rasa klasik yang nggak pernah salah.',
      Cokelat: 'Es krim cokelat yang pekat dan creamy, dijepit crackers renyah. Wajib coba buat kamu pencinta cokelat.',
      Matcha: 'Es krim matcha dengan rasa teh hijau yang lembut dan sedikit pahit, dijepit crackers renyah. Manisnya pas, nggak berlebihan.',
      Mangga: 'Es krim mangga yang manis dan segar khas buah tropis, dijepit crackers renyah. Cocok buat siang yang panas.',
    },
    gallery: [
      { label: 'Oreo Mint', image: 'images/gabin-oreo-mint.jpg' },
      { label: 'Strawberry', image: 'images/gabin-strawberry.jpg' },
      { label: 'Cokelat', image: 'images/gabin-cokelat.jpg' },
      { label: 'Matcha', image: 'images/gabin-matcha.jpg' },
      { label: 'Mangga', image: 'images/gabin-mangga.jpg' },
    ],
  },
]

// Kosong = section Bundle, menu navbar Bundle, dan pilihan bundle di form disembunyikan.
// DRAFT — harga bundle masih usulan (hemat Rp1.000 per Gabin), cek ulang dengan tim.
// Item tanpa `options` = rasanya dipilih pembeli di form.
const bundles: Bundle[] = [
  {
    id: 'byte-pair',
    name: 'Byte Pair',
    description: 'Dua Es Krim Gabin buat kamu dan bestie. Rasanya pilih sendiri-sendiri.',
    price: 19000,
    items: [
      { productId: 'sandwich', qty: 1 },
      { productId: 'sandwich', qty: 1 },
    ],
  },
  {
    id: 'byte-trio',
    name: 'Byte Trio',
    description: 'Tiga Es Krim Gabin, rasanya bebas kamu pilih. Mau campur atau kembar tiga, terserah!',
    price: 27000,
    items: [
      { productId: 'sandwich', qty: 1 },
      { productId: 'sandwich', qty: 1 },
      { productId: 'sandwich', qty: 1 },
    ],
  },
  {
    id: 'full-stack',
    name: 'Full Stack',
    description: 'Lima Es Krim Gabin, satu dari tiap rasa. Cobain semua varian sekaligus!',
    price: 45000,
    items: [
      { productId: 'sandwich', qty: 1, options: { rasa: 'Oreo Mint' } },
      { productId: 'sandwich', qty: 1, options: { rasa: 'Strawberry' } },
      { productId: 'sandwich', qty: 1, options: { rasa: 'Cokelat' } },
      { productId: 'sandwich', qty: 1, options: { rasa: 'Matcha' } },
      { productId: 'sandwich', qty: 1, options: { rasa: 'Mangga' } },
    ],
  },
]

const tanggal = (iso: string) =>
  new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long' }).format(new Date(`${iso}T00:00`))

const deliverableNames = products.filter((p) => p.deliverable).map((p) => p.name)
const pickupOnly = products.filter((p) => !p.deliverable)
const productName = (id: string) => products.find((p) => p.id === id)?.name ?? id

const faq: FaqItem[] = [
  {
    question: 'Es krimnya tahan berapa lama kalau dibawa?',
    answer:
      'Di suhu ruang, es krim mulai meleleh sekitar 10–15 menit setelah diterima, jadi paling enak langsung dinikmati. Beberapa tips supaya tetap enak:',
    points: [
      'Belum mau dimakan? Simpan di freezer dan habiskan di hari yang sama.',
      'Kalau dibawa agak jauh, pakai tas atau cooler bag dan hindari sinar matahari langsung.',
    ],
  },
  {
    question: 'Bisa diantar? Sampai mana?',
    answer: [
      `Bisa untuk ${pickupOnly.length === 0 ? 'semua menu' : deliverableNames.join(', ')}, area ${delivery.area}.`,
      delivery.fee ? `Ongkos antar: ${delivery.fee}.` : '',
      ...pickupOnly.map((p) => `${p.name} tidak untuk pengantaran — hanya di ${(p.availability ?? 'booth').toLowerCase()}.`),
    ]
      .filter(Boolean)
      .join(' '),
  },
  {
    question: 'Kapan PO dibuka dan pesanan diantar?',
    answer: `PO dibuka per batch, dan semua pesanan satu batch diambil/diantar di tanggal yang sama. Di luar masa PO, form ditutup — info batch berikutnya di Instagram @${contact.instagram}. Pesanan baru diproses setelah dikonfirmasi admin lewat WhatsApp.`,
    points: batches.map((b) => {
      const methods = b.methods ?? fulfillmentMethods
      const how = [
        methods.includes('pickup') ? `ambil di ${b.pickupLocation ?? 'booth'}` : '',
        methods.includes('delivery') ? 'diantar' : '',
      ]
        .filter(Boolean)
        .join('/')
      return `${b.name}: pesan ${tanggal(b.orderStart)}–${tanggal(b.orderEnd)}, ${how} ${tanggal(b.fulfillmentDate)}.`
    }),
  },
  {
    question: 'Bayarnya pakai apa?',
    answer: `Semua pesanan dibayar di depan lewat ${payment.methods.join(' atau ')}. Setelah isi form, kode QRIS dan total bayar muncul — bayar, screenshot buktinya, lalu kirim ke WhatsApp admin. Pesanan diproses setelah admin mengecek bukti bayar.`,
  },
  {
    question: 'Bisa PO untuk acara himpunan, UKM, atau kepanitiaan?',
    answer: 'Bisa banget! Chat admin lewat WhatsApp dengan info tanggal, jumlah, dan lokasi acara. Ketentuannya:',
    // DRAFT — sesuaikan angka (minimal order, H-berapa, DP) dengan kesepakatan tim.
    points: [
      'Minimal 20 pcs per pesanan, boleh campur menu dan varian.',
      'Pesan paling lambat H-3 sebelum acara supaya bahan dan produksi siap.',
      `DP 50% saat pesanan dikonfirmasi, pelunasan saat pesanan ${fulfillmentVerb}.`,
      `Pengantaran untuk area ${delivery.area}.`,
      'Perubahan jumlah paling lambat H-2. DP tidak dikembalikan kalau pesanan dibatalkan.',
    ],
  },
]

const stampsNeeded = 8
const stampReward = 'sandwich'
const stampsPerBundle = bundles
  .map((b) => `${b.name} = ${b.items.reduce((n, item) => n + item.qty, 0)} stamp`)
  .join(', ')

export const site: SiteConfig = {
  brand: {
    name: 'IceByte',
    version: 'v1.0',
    slogan: 'Take a Byte!',
    tagline: 'Es Krim Gabin lima rasa — pick your Byte.',
    valueProp: 'Es krim gabin lima rasa dari gerai kampus, dengan harga mahasiswa.',
    heroDescription: `Es krim gabin lima rasa buatan mahasiswa ${campus.name}. Harganya ramah di kantong — pilih favoritmu dan pesan langsung lewat WhatsApp.`,
  },
  campus,
  contact,
  about: {
    intro: `IceByte adalah usaha es krim yang dijalankan sepuluh mahasiswa S1 Teknik Komputer di ${campus.name}.`,
    nameStory:
      'Namanya gabungan dua dunia kami: "Ice" dari es krim, dan "Byte" dari satuan data di komputer — sekaligus plesetan "bite", alias gigitan.',
    // DRAFT — silakan disesuaikan dengan cerita asli tim.
    inspiration: [
      `Kami bersepuluh adalah mahasiswa S1 Teknik Komputer ${campus.name}. Hari-hari kami diisi coding, praktikum, dan debugging sampai larut — dan di sela semua itu, jajanan manis selalu jadi penyelamat.`,
      'Dari obrolan di sela tugas, muncul ide: kenapa nggak bikin jajanan sendiri yang enak, beda, dan tetap ramah di kantong mahasiswa? Kami mulai dari es krim gabin dengan tiga varian rasa — Oreo Mint, Strawberry, dan Cokelat — lalu menambah Matcha dan Mangga.',
      'IceByte kami jalankan seperti satu tim proyek: ada yang pegang produksi, keuangan, promosi, sampai website ini. Cara kerjanya pun ala anak Teknik Komputer — coba, evaluasi, perbaiki, lalu rilis versi yang lebih baik. Ini baru v1.0, dan kami akan terus update.',
    ],
  },
  textures: [
    { id: 'sandwich', label: 'Es Krim' },
  ],
  batches,
  products,
  bundles,
  fulfillmentMethods,
  delivery,
  payment,
  byteSquad: {
    stampsNeeded,
    stampRewardProductId: stampReward,
    // DRAFT — sesuaikan dengan aturan yang disepakati tim.
    terms: [
      `Dapat 1 stamp untuk setiap 1 menu yang dibeli${bundles.length > 0 ? `, termasuk isi bundle (${stampsPerBundle})` : ''}.`,
      hasPickup
        ? 'Kartu stamp gratis, minta di booth. Pesanan PO lewat WhatsApp dapat stamp saat pesanan diambil atau diantar.'
        : 'Kartu stamp gratis, diberikan bersama pesanan pertamamu. Stamp ditambahkan saat pesanan diterima.',
      `Kartu penuh (${stampsNeeded} stamp) bisa ditukar dengan 1 ${productName(stampReward)} gratis. Satu kartu untuk satu hadiah.`,
      'Stamp dan hadiah tidak bisa diuangkan, dan kartu yang hilang tidak bisa diganti.',
      `Ketentuan bisa berubah sewaktu-waktu — info terbaru di Instagram @${contact.instagram}.`,
    ],
  },
  patchUpdate: {
    version: 'v1.1',
    title: 'Rasa musiman sedang di-compile…',
    description:
      'Varian baru lagi disiapkan buat rilis berikutnya. Mau rasa apa yang di-deploy duluan? Ikut voting di Instagram kami!',
  },
  // Isi HANYA dengan testimoni asli (dengan izin pelanggan). Biarkan kosong kalau belum ada.
  testimonials: [],
  // Foto asli pelanggan (dengan izin). File di public/images/testi/: NN.jpg (thumbnail) + NN-full.jpg (besar).
  // Tambah foto baru: siapkan dua file itu, lalu tambah angkanya di sini.
  testimonialPhotos: Array.from({ length: 16 }, (_, i) => {
    const id = String(i + 1).padStart(2, '0')
    return { image: `images/testi/${id}.jpg`, full: `images/testi/${id}-full.jpg` }
  }),
  faq,
}
