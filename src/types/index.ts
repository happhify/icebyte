export type Texture = 'sandwich' | 'drink'

export interface TextureInfo {
  id: Texture
  label: string
}

/** Grup pilihan varian, mis. "Saus" dengan pilihan Karamel / Cokelat. */
export interface OptionGroup {
  /** Unik di dalam satu produk, mis. "saus". */
  id: string
  label: string
  choices: string[]
  /**
   * Harga produk kalau pilihan ini dipilih, menggantikan `price` (key = nama pilihan).
   * Di bundle, selisihnya dengan `price` ditambahkan ke harga bundle.
   */
  prices?: Record<string, number>
}

export interface Product {
  id: string
  name: string
  /** Nama menu versi "Byte", mis. CrunchByte. */
  codename: string
  description: string
  texture: Texture
  price: number
  /** false = tidak bisa dipesan dengan metode antar. */
  deliverable: boolean
  /** Info ketersediaan khusus, tampil sebagai badge. */
  availability?: string
  optionGroups: OptionGroup[]
  /** Otomatis ditambahkan ke form & pesan WA kalau produk ini dipesan. */
  packagingNote?: string
  /** Path foto asli (mis. "images/gabin.jpg", tanpa "/" di depan). Kosong = tampil placeholder. */
  image?: string
  /** Label placeholder foto sekaligus alt text. */
  imageLabel: string
  /** Foto tambahan (mis. per rasa), tampil sebagai tombol di bawah foto utama. */
  gallery?: GalleryImage[]
  /**
   * Id grup opsi (mis. "rasa"): di section Menu, produk ini tampil sebagai satu kartu per pilihan.
   * Foto tiap kartu diambil dari `gallery` yang label-nya sama dengan pilihan itu.
   */
  cardPerChoice?: string
  /** Deskripsi khusus tiap kartu pilihan (key = nama pilihan). Kosong = pakai `description`. */
  choiceDescriptions?: Record<string, string>
}

export interface GalleryImage {
  label: string
  /** Path foto, sama seperti `image`. Kosong = placeholder "foto menyusul". */
  image?: string
}

export interface BundleItem {
  productId: string
  qty: number
  /** Varian tetap, key = id grup opsi (mis. { rasa: 'Strawberry' }). Grup yang diisi di sini tidak ditanyakan di form. */
  options?: Record<string, string>
}

export interface Bundle {
  id: string
  name: string
  description: string
  price: number
  items: BundleItem[]
}

export interface Testimonial {
  name: string
  quote: string
  /** Mis. "Mahasiswa Teknik Sipil" atau "via Instagram". */
  source?: string
}

/** Foto asli pelanggan untuk section testimoni. */
export interface TestimonialPhoto {
  /** Thumbnail untuk grid (path seperti `image`). */
  image: string
  /** Versi besar saat foto dibuka. Kosong = pakai `image`. */
  full?: string
}

export interface PoBatch {
  name: string
  /** YYYY-MM-DD, hari pertama form PO dibuka. */
  orderStart: string
  /** YYYY-MM-DD, hari terakhir form PO dibuka (ikut dihitung). */
  orderEnd: string
  /** YYYY-MM-DD, tanggal ambil/antar semua pesanan batch ini. */
  fulfillmentDate: string
  /** Metode khusus batch ini. Kosong = pakai `fulfillmentMethods` di config. */
  methods?: FulfillmentMethod[]
  /** Tempat ambil pesanan batch ini, mis. "Market Day". Kosong = booth kampus. */
  pickupLocation?: string
}

export interface WhatsAppAdmin {
  label: string
  /** Ditampilkan apa adanya. Format 08xx, +62, atau 62xx diterima. */
  phone: string
}

export interface FaqItem {
  question: string
  answer: string
  /** Poin tambahan, tampil sebagai daftar di bawah jawaban. */
  points?: string[]
}

export interface SiteConfig {
  brand: {
    name: string
    version: string
    slogan: string
    tagline: string
    valueProp: string
    heroDescription: string
  }
  campus: {
    name: string
  }
  contact: {
    /** Admin penerima PO. Pembeli memilih salah satu di form; semuanya tampil di footer. */
    whatsappAdmins: WhatsAppAdmin[]
    instagram: string
  }
  about: {
    intro: string
    nameStory: string
    /** Cerita di balik IceByte, satu string = satu paragraf. */
    inspiration: string[]
  }
  textures: TextureInfo[]
  /** PO dibuka per batch. Di luar masa batch, form PO ditutup. */
  batches: PoBatch[]
  products: Product[]
  bundles: Bundle[]
  /** Metode yang bisa dipilih di form. Kalau cuma satu, pilihan metode tidak ditampilkan. */
  fulfillmentMethods: FulfillmentMethod[]
  delivery: {
    /** Area jangkauan antar, mis. "sekitar Telkom University". */
    area: string
    /** Kosong = tidak ditampilkan. */
    fee: string
  }
  payment: {
    methods: string[]
    /** Foto QRIS yang ditampilkan di langkah pembayaran form PO (path seperti `image`). */
    qrisImage?: string
  }
  byteSquad: {
    stampsNeeded: number
    stampRewardProductId: string
    terms: string[]
  }
  patchUpdate: {
    version: string
    title: string
    description: string
  }
  testimonials: Testimonial[]
  testimonialPhotos: TestimonialPhoto[]
  faq: FaqItem[]
}

export type ItemKind = 'product' | 'bundle'

export interface OrderLine {
  /** Key lokal untuk React & pemetaan error. */
  key: string
  kind: ItemKind
  /** '' = belum dipilih. */
  itemId: string
  qty: number
  /** Key: `${productId}.${optionGroupId}`, value: pilihan. */
  options: Record<string, string>
}

export type FulfillmentMethod = 'pickup' | 'delivery'

export interface OrderForm {
  name: string
  phone: string
  lines: OrderLine[]
  method: FulfillmentMethod | ''
  address: string
  notes: string
}

export interface LineErrors {
  item?: string
  qty?: string
  options?: Record<string, string>
}

export interface OrderErrors {
  name?: string
  phone?: string
  items?: string
  lines?: Record<string, LineErrors>
  batch?: string
  method?: string
  address?: string
}

/** Asal pesanan: form website, atau chat WA yang diinput admin di halaman admin. */
export type OrderSource = 'Website' | 'Chat WA'

/** Status pesanan di halaman admin. Pesanan Batal tidak dihitung di ringkasan produksi. */
export type OrderStatus = 'Baru' | 'Lunas' | 'Diantar' | 'Batal'

/** Satu satuan produksi, mis. 2x Es Krim Gabin varian "Oreo Mint". Varian kosong = produk tanpa varian. */
export interface ProductionUnit {
  product: string
  variant: string
  qty: number
}

/** Data pesanan yang dikirim ke server (tanpa `key` baris). */
export interface OrderInput {
  name: string
  phone: string
  method: FulfillmentMethod
  address: string
  notes: string
  /** Label admin WA tujuan, mis. "Admin 1". */
  admin: string
  lines: { kind: ItemKind; itemId: string; qty: number; options: Record<string, string> }[]
}

/** Pesanan tersimpan, seperti dikirim API admin. Nama produk, varian, dan total adalah snapshot saat disimpan. */
export interface StoredOrder {
  id: string
  /** ISO 8601. */
  createdAt: string
  updatedAt: string
  source: OrderSource
  batch: string
  /** YYYY-MM-DD. */
  deliveryDate: string
  name: string
  phone: string
  method: FulfillmentMethod
  address: string
  notes: string
  admin: string
  lines: OrderInput['lines']
  units: ProductionUnit[]
  itemsSummary: string
  total: number
  status: OrderStatus
  /** Ada foto bukti bayar (isi fotonya diambil terpisah lewat /api/admin/proof). */
  hasProof: boolean
}
