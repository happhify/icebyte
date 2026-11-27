import { site } from '../config/site.js'
import type {
  Bundle,
  FulfillmentMethod,
  LineErrors,
  OptionGroup,
  OrderErrors,
  OrderForm,
  OrderLine,
  OrderInput,
  OrderStatus,
  ProductionUnit,
  PoBatch,
  Product,
} from '../types/index.js'

type ItemRef = Pick<OrderLine, 'kind' | 'itemId'>

/* ------------------------------------------------------------------ */
/* Format                                                              */
/* ------------------------------------------------------------------ */

const rupiahFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
})

/** 12000 -> "Rp12.000" (Intl menyisipkan spasi, jadi dibuang). */
export function formatRupiah(amount: number): string {
  return rupiahFormatter.format(amount).replace(/\s/g, '')
}

const longDateFormatter = new Intl.DateTimeFormat('id-ID', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

/** "2026-09-29" -> "Selasa, 29 September 2026". */
export function formatDateLong(value: string): string {
  const date = parseISODate(value)
  return date ? longDateFormatter.format(date) : value
}

export const METHOD_LABELS: Record<FulfillmentMethod, string> = {
  pickup: 'Ambil di booth',
  delivery: 'Antar',
}

/* ------------------------------------------------------------------ */
/* Katalog                                                             */
/* ------------------------------------------------------------------ */

export function getProduct(id: string): Product | undefined {
  return site.products.find((p) => p.id === id)
}

export function getBundle(id: string): Bundle | undefined {
  return site.bundles.find((b) => b.id === id)
}

export interface LineContent {
  product: Product
  qty: number
  /** Varian tetap dari isi bundle. */
  options?: Record<string, string>
  /** Awalan key pilihan varian di `line.options`, mis. "sandwich" atau "sandwich-2". */
  slot: string
  /** Nama produk di form, mis. "Es Krim Gabin 2" kalau produk yang sama muncul lebih dari sekali di bundle. */
  label: string
}

/** Isi 1 unit baris pesanan. Bundle dipecah menjadi produk-produknya. */
export function getLineContents(ref: ItemRef): LineContent[] {
  if (!ref.itemId) return []
  if (ref.kind === 'product') {
    const product = getProduct(ref.itemId)
    return product ? [{ product, qty: 1, slot: product.id, label: product.name }] : []
  }
  const bundle = getBundle(ref.itemId)
  if (!bundle) return []
  // Produk yang muncul lebih dari sekali di bundle diberi nomor, supaya tiap isinya punya pilihan varian sendiri.
  const total = new Map<string, number>()
  for (const item of bundle.items) total.set(item.productId, (total.get(item.productId) ?? 0) + 1)
  const seen = new Map<string, number>()
  return bundle.items.flatMap((item) => {
    const product = getProduct(item.productId)
    if (!product) return []
    const n = (seen.get(product.id) ?? 0) + 1
    seen.set(product.id, n)
    const numbered = (total.get(product.id) ?? 0) > 1
    return [
      {
        product,
        qty: item.qty,
        options: item.options,
        slot: numbered ? `${product.id}-${n}` : product.id,
        label: numbered ? `${product.name} ${n}` : product.name,
      },
    ]
  })
}

export function getItemName(ref: ItemRef): string {
  if (ref.kind === 'bundle') return getBundle(ref.itemId)?.name ?? ''
  return getProduct(ref.itemId)?.name ?? ''
}

export function optionKey(productId: string, groupId: string): string {
  return `${productId}.${groupId}`
}

export interface OptionField {
  key: string
  product: Product
  /** Nama isi bundle, mis. "Es Krim Gabin 2". */
  label: string
  group: OptionGroup
}

/** Semua pilihan varian yang wajib diisi untuk sebuah baris (varian tetap di bundle tidak termasuk). */
export function getOptionFields(ref: ItemRef): OptionField[] {
  const seen = new Set<string>()
  return getLineContents(ref).flatMap(({ product, options, slot, label }) =>
    product.optionGroups.flatMap((group) => {
      const key = optionKey(slot, group.id)
      if (options?.[group.id] || seen.has(key)) return []
      seen.add(key)
      return [{ key, product, label, group }]
    }),
  )
}

/* ------------------------------------------------------------------ */
/* Harga                                                               */
/* ------------------------------------------------------------------ */

/** Selisih harga sebuah pilihan dibanding `product.price` (0 kalau tidak ada harga khusus). */
export function getChoiceSurcharge(product: Product, group: OptionGroup, choice: string | undefined): number {
  const special = choice === undefined ? undefined : group.prices?.[choice]
  return special === undefined ? 0 : special - product.price
}

/** Harga satu produk untuk varian terpilih (key = id grup, mis. { rasa: 'Matcha' }). */
export function getProductPrice(product: Product, choices: Record<string, string | undefined> = {}): number {
  return product.optionGroups.reduce(
    (price, group) => price + getChoiceSurcharge(product, group, choices[group.id]),
    product.price,
  )
}

/** Harga termurah & termahal sebuah produk dari semua kombinasi varian. */
export function getProductPriceRange(product: Product): { min: number; max: number } {
  let min = product.price
  let max = product.price
  for (const group of product.optionGroups) {
    const surcharges = group.choices.map((choice) => getChoiceSurcharge(product, group, choice))
    min += Math.min(0, ...surcharges)
    max += Math.max(0, ...surcharges)
  }
  return { min, max }
}

/** Varian satu isi baris: varian tetap bundle, atau pilihan pembeli di `lineOptions`. */
function getContentChoices(content: LineContent, lineOptions: Record<string, string> = {}): Record<string, string | undefined> {
  return Object.fromEntries(
    content.product.optionGroups.map((group) => [
      group.id,
      content.options?.[group.id] ?? lineOptions[optionKey(content.slot, group.id)],
    ]),
  )
}

/**
 * Harga 1 unit baris. Produk: harga varian terpilih. Bundle: harga bundle + selisih varian
 * berharga khusus di dalamnya (mis. Matcha +Rp2.000). Varian yang belum dipilih dihitung harga dasar.
 */
export function getUnitPrice(ref: ItemRef & { options?: Record<string, string> }): number {
  const base = ref.kind === 'bundle' ? (getBundle(ref.itemId)?.price ?? 0) : 0
  return getLineContents(ref).reduce((sum, content) => {
    const price = getProductPrice(content.product, getContentChoices(content, ref.options))
    const extra = ref.kind === 'bundle' ? price - content.product.price : price
    return sum + extra * content.qty
  }, base)
}

/** Harga bundle sebelum pembeli memilih varian (sudah termasuk varian tetap yang berharga khusus). */
export function getBundlePrice(bundle: Bundle): number {
  return getUnitPrice({ kind: 'bundle', itemId: bundle.id })
}

/** True kalau harga bundle bisa naik tergantung varian yang dipilih pembeli. */
export function bundleHasChoiceSurcharge(bundle: Bundle): boolean {
  return getLineContents({ kind: 'bundle', itemId: bundle.id }).some(({ product, options }) =>
    product.optionGroups.some(
      (group) => !options?.[group.id] && group.choices.some((c) => getChoiceSurcharge(product, group, c) > 0),
    ),
  )
}

/** "Matcha/Mangga +Rp2.000" — keterangan pilihan berharga khusus di sebuah grup, atau "" kalau tidak ada. */
export function describeChoiceSurcharges(product: Product, group: OptionGroup): string {
  const byAmount = new Map<number, string[]>()
  for (const choice of group.choices) {
    const extra = getChoiceSurcharge(product, group, choice)
    if (extra !== 0) byAmount.set(extra, [...(byAmount.get(extra) ?? []), choice])
  }
  return [...byAmount]
    .map(([extra, choices]) => `${choices.join('/')} ${extra > 0 ? '+' : '−'}${formatRupiah(Math.abs(extra))}`)
    .join(', ')
}

/** Batas isian pesanan — dipakai form (browser) dan server, supaya pesanan yang lolos di form pasti tersimpan. */
export const ORDER_LIMITS = { name: 80, phone: 30, address: 200, notes: 300, lines: 20, qty: 99 } as const

function isValidQty(qty: number): boolean {
  return Number.isInteger(qty) && qty >= 1
}

export function getLineTotal(line: OrderLine): number {
  return isValidQty(line.qty) ? getUnitPrice(line) * line.qty : 0
}

export function calculateOrderTotal(lines: OrderLine[]): number {
  return lines.reduce((sum, line) => sum + getLineTotal(line), 0)
}

/** Harga kalau isi bundle dibeli satuan (varian bebas pilih dihitung harga dasar). */
export function getBundleNormalPrice(bundle: Bundle): number {
  return bundle.items.reduce((sum, item) => {
    const product = getProduct(item.productId)
    return sum + (product ? getProductPrice(product, item.options) : 0) * item.qty
  }, 0)
}

export function getBundleSavings(bundle: Bundle): number {
  return Math.max(0, getBundleNormalPrice(bundle) - getBundlePrice(bundle))
}

/* ------------------------------------------------------------------ */
/* Aturan pengantaran & kemasan                                        */
/* ------------------------------------------------------------------ */

export function isItemDeliverable(ref: ItemRef): boolean {
  return getLineContents(ref).every(({ product }) => product.deliverable)
}

/** Produk non-deliverable (unik) yang ada di pesanan, termasuk yang ada di dalam bundle. */
export function getNonDeliverableProducts(lines: ItemRef[]): Product[] {
  const found = new Map<string, Product>()
  for (const line of lines) {
    for (const { product } of getLineContents(line)) {
      if (!product.deliverable) found.set(product.id, product)
    }
  }
  return [...found.values()]
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} dan ${names[names.length - 1]}`
}

/** Pesan error kalau ada item yang tidak bisa diantar, atau undefined kalau aman. */
export function getDeliveryConflict(
  lines: ItemRef[],
  methods: FulfillmentMethod[] = site.fulfillmentMethods,
): string | undefined {
  const blockedLines = lines.filter((line) => line.itemId && !isItemDeliverable(line))
  if (blockedLines.length === 0) return undefined

  const labels = blockedLines.map((line) => {
    if (line.kind === 'product') return getItemName(line)
    const inside = getLineContents(line)
      .filter(({ product }) => !product.deliverable)
      .map(({ product }) => product.name)
    return `${getItemName(line)} (berisi ${joinNames(inside)})`
  })
  const uniqueLabels = [...new Set(labels)]
  const availability = getNonDeliverableProducts(lines)
    .map((p) => p.availability)
    .filter(Boolean)
    .join(', ')
    .toLowerCase()

  return `${joinNames(uniqueLabels)} tidak bisa diantar${
    availability ? ` — hanya tersedia di ${availability}` : ''
  }. ${methods.includes('pickup') ? `Pilih "${METHOD_LABELS.pickup}" atau hapus` : 'Hapus'} item tersebut.`
}

/** Catatan kemasan (mis. topping dikemas terpisah) untuk produk yang dipesan. */
export function getPackagingNotes(lines: ItemRef[]): string[] {
  const notes = new Set<string>()
  for (const line of lines) {
    for (const { product } of getLineContents(line)) {
      if (product.packagingNote) notes.add(product.packagingNote)
    }
  }
  return [...notes]
}

/* ------------------------------------------------------------------ */
/* Tanggal                                                             */
/* ------------------------------------------------------------------ */

/** Date -> "YYYY-MM-DD" berdasarkan zona waktu lokal perangkat. */
export function toISODate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** "YYYY-MM-DD" -> Date lokal jam 00:00, atau null kalau tidak valid. */
export function parseISODate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(y, m - 1, d)
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null
  return date
}

const dayMonthYearFormatter = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })

/** "2026-10-11", "2026-10-14" -> "11–14 Oktober 2026". */
export function formatDateRange(start: string, end: string): string {
  const a = parseISODate(start)
  const b = parseISODate(end)
  if (!a || !b) return `${start} – ${end}`
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()) {
    return `${a.getDate()}–${dayMonthYearFormatter.format(b)}`
  }
  return `${dayMonthYearFormatter.format(a)} – ${dayMonthYearFormatter.format(b)}`
}

/* ------------------------------------------------------------------ */
/* Batch PO                                                            */
/* ------------------------------------------------------------------ */

// Format YYYY-MM-DD aman dibandingkan sebagai string.

/** Batch yang form PO-nya sedang dibuka pada `now`, atau undefined. */
export function getOpenBatch(now: Date = new Date()): PoBatch | undefined {
  const today = toISODate(now)
  return site.batches.find((b) => b.orderStart <= today && today <= b.orderEnd)
}

/** Batch terdekat yang belum dibuka. */
export function getNextBatch(now: Date = new Date()): PoBatch | undefined {
  const today = toISODate(now)
  return site.batches
    .filter((b) => b.orderStart > today)
    .sort((a, b) => a.orderStart.localeCompare(b.orderStart))[0]
}

export function getBatchByName(name: string): PoBatch | undefined {
  return site.batches.find((b) => b.name === name)
}

/** Metode yang dibuka untuk sebuah batch (bawaan config kalau batch tidak mengaturnya). */
export function getBatchMethods(batch?: PoBatch): FulfillmentMethod[] {
  return batch?.methods ?? site.fulfillmentMethods
}

/** Tempat ambil pesanan, mis. "Market Day" atau "Booth Telkom University". */
export function getPickupLocation(batch?: PoBatch): string {
  return batch?.pickupLocation ?? `Booth ${site.campus.name}`
}

/** "Ambil di Market Day" / "Ambil di booth" / "Antar". */
export function getMethodLabel(method: FulfillmentMethod, batch?: PoBatch): string {
  return method === 'pickup' && batch?.pickupLocation ? `Ambil di ${batch.pickupLocation}` : METHOD_LABELS[method]
}

/** Pesan saat tidak ada batch yang buka. */
export function getBatchClosedMessage(now: Date = new Date()): string {
  const next = getNextBatch(now)
  if (next) return `PO ${next.name} baru dibuka ${formatDateLong(next.orderStart)}.`
  return `PO sedang tutup. Info batch berikutnya di Instagram @${site.contact.instagram}.`
}

/* ------------------------------------------------------------------ */
/* Nomor WhatsApp                                                      */
/* ------------------------------------------------------------------ */

/** "0812-3456-7890" / "+62 812..." -> "6281234567890". Placeholder -> "". */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (digits.startsWith('0')) return `62${digits.slice(1)}`
  return digits
}

export function validatePhone(raw: string): string | undefined {
  if (!raw.trim()) return 'Nomor WhatsApp wajib diisi.'
  if (raw.trim().length > ORDER_LIMITS.phone) return 'Nomor WhatsApp terlalu panjang.'
  if (/[^\d\s+().-]/.test(raw) || !/^628\d{7,12}$/.test(normalizePhone(raw))) {
    return 'Nomor WhatsApp tidak valid. Contoh: 081234567890.'
  }
  return undefined
}

/* ------------------------------------------------------------------ */
/* Validasi form                                                       */
/* ------------------------------------------------------------------ */

export function validateLine(line: OrderLine): LineErrors {
  const errors: LineErrors = {}
  if (!line.itemId || getLineContents(line).length === 0) {
    errors.item = site.bundles.length > 0 ? 'Pilih menu atau bundle.' : 'Pilih menu.'
    return errors
  }
  if (!isValidQty(line.qty)) errors.qty = 'Jumlah minimal 1.'
  else if (line.qty > ORDER_LIMITS.qty) errors.qty = `Jumlah maksimal ${ORDER_LIMITS.qty}.`

  const optionErrors: Record<string, string> = {}
  for (const { key, group } of getOptionFields(line)) {
    if (!group.choices.includes(line.options[key] ?? '')) {
      optionErrors[key] = `Pilih ${group.label.toLowerCase()}.`
    }
  }
  if (Object.keys(optionErrors).length > 0) errors.options = optionErrors
  return errors
}

/** `batch` = batch tujuan pesanan (bawaan: yang sedang buka); menentukan metode yang boleh dipilih. */
export function validateOrder(form: OrderForm, now: Date = new Date(), batch = getOpenBatch(now)): OrderErrors {
  const errors: OrderErrors = {}

  if (!form.name.trim()) errors.name = 'Nama wajib diisi.'
  else if (form.name.trim().length > ORDER_LIMITS.name) errors.name = `Nama maksimal ${ORDER_LIMITS.name} karakter.`

  const phoneError = validatePhone(form.phone)
  if (phoneError) errors.phone = phoneError

  if (form.lines.length === 0) {
    errors.items = 'Tambahkan minimal 1 item.'
  } else if (form.lines.length > ORDER_LIMITS.lines) {
    errors.items = `Maksimal ${ORDER_LIMITS.lines} item per pesanan.`
  } else {
    const lineErrors: Record<string, LineErrors> = {}
    for (const line of form.lines) {
      const result = validateLine(line)
      if (Object.keys(result).length > 0) lineErrors[line.key] = result
    }
    if (Object.keys(lineErrors).length > 0) errors.lines = lineErrors
  }

  if (!getOpenBatch(now)) errors.batch = getBatchClosedMessage(now)

  const methods = getBatchMethods(batch)
  if (!form.method) {
    errors.method = `Pilih metode: ${methods.map((m) => getMethodLabel(m, batch).toLowerCase()).join(' atau ')}.`
  } else if (!methods.includes(form.method)) {
    errors.method = `${getMethodLabel(form.method, batch)} tidak tersedia${batch ? ` untuk ${batch.name}` : ''}.`
  } else if (form.method === 'delivery') {
    const conflict = getDeliveryConflict(form.lines, methods)
    if (conflict) errors.method = conflict
    if (!form.address.trim()) errors.address = 'Lokasi antar wajib diisi.'
    else if (form.address.trim().length > ORDER_LIMITS.address) {
      errors.address = `Lokasi antar maksimal ${ORDER_LIMITS.address} karakter.`
    }
  }

  return errors
}

export function hasErrors(errors: OrderErrors): boolean {
  return Object.keys(errors).length > 0
}

/* ------------------------------------------------------------------ */
/* Pesan WhatsApp                                                      */
/* ------------------------------------------------------------------ */

function describeOptions(line: OrderLine, productId: string): string {
  return getOptionFields(line)
    .filter((field) => field.product.id === productId)
    .map((field) => `${field.group.label}: ${line.options[field.key] ?? '-'}`)
    .join(', ')
}

function describeLine(line: OrderLine): string[] {
  if (line.kind === 'product') {
    const options = describeOptions(line, line.itemId)
    return options ? [options] : []
  }
  return getLineContents(line).map(({ product, qty, options, slot }) => {
    const details = product.optionGroups
      .map((group) => `${group.label}: ${options?.[group.id] ?? line.options[optionKey(slot, group.id)] ?? '-'}`)
      .join(', ')
    return `- ${qty}x ${product.name}${details ? ` (${details})` : ''}`
  })
}

export interface WhatsAppMessageOptions {
  /** Bukti bayar sudah diupload di website (bukan dilampirkan di chat). */
  proofUploaded?: boolean
}

export function buildWhatsAppMessage(
  form: OrderForm,
  now: Date = new Date(),
  orderId?: string,
  { proofUploaded = false }: WhatsAppMessageOptions = {},
): string {
  const batch = getOpenBatch(now)
  const out: string[] = [`Halo ${site.brand.name}! Saya mau pre-order ya.`, '']

  if (orderId) out.push(`*ID Order:* ${orderId}`)
  out.push(`*Nama:* ${form.name.trim()}`)
  out.push(`*No. WA:* ${form.phone.trim()}`)
  out.push('', '*Pesanan:*')

  form.lines.forEach((line, index) => {
    const suffix = line.kind === 'bundle' ? ' (bundle)' : ''
    out.push(`${index + 1}. ${getItemName(line)}${suffix}`)
    out.push(`   ${line.qty} x ${formatRupiah(getUnitPrice(line))} = ${formatRupiah(getLineTotal(line))}`)
    for (const detail of describeLine(line)) out.push(`   ${detail}`)
  })

  out.push('', `*Total:* ${formatRupiah(calculateOrderTotal(form.lines))}`)
  out.push(`*Batch PO:* ${batch?.name ?? '-'}`)
  out.push(`*Tanggal ${form.method === 'delivery' ? 'pengantaran' : 'pengambilan'}:* ${batch ? formatDateLong(batch.fulfillmentDate) : '-'}`)
  out.push(`*Metode:* ${form.method ? getMethodLabel(form.method, batch) : '-'}`)
  const payment = site.payment.methods.join('/')
  out.push(
    proofUploaded
      ? `*Pembayaran:* ${payment} — bukti bayar sudah diupload di website`
      : `*Pembayaran:* ${payment} (sudah dibayar)`,
  )
  if (form.method === 'delivery') {
    out.push(`*Lokasi antar:* ${form.address.trim()}`)
  }
  out.push(`*Catatan:* ${form.notes.trim() || '-'}`)

  const infos = [...getPackagingNotes(form.lines)]
  if (form.method === 'delivery') infos.push('Ongkos antar (jika ada) dikonfirmasi admin.')
  if (infos.length > 0) {
    out.push('')
    for (const info of infos) out.push(`_Info: ${info}_`)
  }

  out.push(
    '',
    proofUploaded
      ? `Bukti bayar untuk ID Order ${orderId ?? '-'} sudah saya upload di website. Mohon dicek ya. Terima kasih!`
      : `Bukti pembayaran ${payment} saya lampirkan di chat ini. Mohon dicek & dikonfirmasi ya. Terima kasih!`,
  )
  return out.join('\n')
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  return `https://wa.me/${normalizePhone(phone)}?text=${encodeURIComponent(message)}`
}

/* ------------------------------------------------------------------ */
/* Helper form                                                         */
/* ------------------------------------------------------------------ */

let lineCounter = 0

export function createLine(kind: OrderLine['kind'] = 'product', itemId = ''): OrderLine {
  lineCounter += 1
  return { key: `line-${lineCounter}`, kind, itemId, qty: 1, options: {} }
}

/* ------------------------------------------------------------------ */
/* Rekap order (Google Sheets)                                         */
/* ------------------------------------------------------------------ */

const ORDER_ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** "IB-1011-K3F9": tanggal + 4 karakter acak, untuk mencocokkan rekap dengan chat WA. */
export function createOrderId(now: Date = new Date(), random: () => number = Math.random): string {
  const mmdd = toISODate(now).slice(5).replace('-', '')
  const code = Array.from({ length: 4 }, () => ORDER_ID_CHARS[Math.floor(random() * ORDER_ID_CHARS.length)]).join('')
  return `IB-${mmdd}-${code}`
}

/** Ringkasan pesanan satu sel: satu baris per item. */
export function summarizeOrder(lines: OrderLine[]): string {
  return lines
    .filter((line) => line.itemId)
    .map((line) => {
      const details = describeLine(line).map((d) => d.replace(/^- /, ''))
      const suffix = line.kind === 'bundle' ? ' (bundle)' : ''
      return `${line.qty}x ${getItemName(line)}${suffix}${details.length > 0 ? ` — ${details.join('; ')}` : ''}`
    })
    .join('\n')
}

/** Isi kiriman ke POST /api/orders. Baris kosong dibuang; `key` hanya dipakai di UI. `proofBase64` = foto bukti bayar. */
export function buildOrderPayload(
  form: OrderForm,
  id: string,
  admin: string,
  honeypot: string,
  proofBase64?: string,
): OrderInput & { id: string; website: string; proof?: { data: string } } {
  return {
    id,
    name: form.name,
    phone: form.phone,
    method: form.method as FulfillmentMethod,
    address: form.address,
    notes: form.notes,
    admin,
    website: honeypot,
    lines: form.lines
      .filter((line) => line.itemId)
      .map(({ kind, itemId, qty, options }) => ({ kind, itemId, qty, options })),
    ...(proofBase64 === undefined ? {} : { proof: { data: proofBase64 } }),
  }
}

/* ------------------------------------------------------------------ */
/* Rekap pesanan (server & halaman admin)                              */
/* ------------------------------------------------------------------ */

export const ORDER_STATUSES: OrderStatus[] = ['Baru', 'Lunas', 'Diantar', 'Batal']

/** Pecah pesanan ke satuan produksi: bundle jadi produk-produknya, varian ditulis sebagai label pilihan. */
export function getProductionUnits(lines: OrderLine[]): ProductionUnit[] {
  return lines.flatMap((line) =>
    getLineContents(line).map(({ product, qty, options, slot }) => ({
      product: product.name,
      variant: product.optionGroups
        .map((group) => options?.[group.id] ?? line.options[optionKey(slot, group.id)] ?? '')
        .join(' / '),
      qty: qty * line.qty,
    })),
  )
}
