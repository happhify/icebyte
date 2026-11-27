import { useRef, useState, type FormEvent } from 'react'
import { site } from '../config/site'
import { isPlaceholder } from '../lib/links'
import { fileToBase64 } from '../lib/proofFile'
import {
  ORDER_LIMITS,
  buildOrderPayload,
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  calculateOrderTotal,
  createLine,
  createOrderId,
  formatDateLong,
  formatDateRange,
  formatRupiah,
  getBatchClosedMessage,
  getBatchMethods,
  getDeliveryConflict,
  getItemName,
  getLineTotal,
  getMethodLabel,
  getOpenBatch,
  getPackagingNotes,
  getPickupLocation,
  getUnitPrice,
  hasErrors,
  validateOrder,
} from '../lib/order'
import type { FulfillmentMethod, OrderForm, OrderLine } from '../types'
import { IconAlert, IconPlus, IconQris } from './Icons'
import { FieldError } from './formParts'
import { describedBy, labelClass } from './formUtils'
import { LineEditor } from './LineEditor'
import { PaymentPanel } from './PaymentPanel'
import { SectionHeading } from './SectionHeading'

/* ------------------------------------------------------------------ */

/** Waktu saat ini — dipanggil dari event handler, bukan saat render. */
const currentDate = () => new Date()

/** Buka WhatsApp di tab baru; kalau diblokir popup blocker, pindah di tab yang sama. */
function openWhatsApp(url: string) {
  const win = window.open(url, '_blank')
  if (win) win.opener = null
  else window.location.href = url
}

/** Simpan pesanan + bukti bayar ke rekap (halaman admin). Ditunggu: WA baru dibuka setelah tersimpan. */
async function postOrder(payload: ReturnType<typeof buildOrderPayload>): Promise<string | null> {
  try {
    const response = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (response.ok) return null
    const isJson = (response.headers.get('content-type') ?? '').includes('application/json')
    const body = isJson ? ((await response.json().catch(() => null)) as { error?: string } | null) : null
    return body?.error ?? `Gagal menyimpan pesanan (${response.status}). Coba lagi.`
  } catch {
    return 'Koneksi bermasalah, pesanan belum terkirim. Coba lagi.'
  }
}

export type UploadState =
  | { status: 'idle' }
  | { status: 'sending' }
  | { status: 'saved' }
  | { status: 'error'; error: string }

/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */

interface PreorderFormProps {
  lines: OrderLine[]
  onLinesChange: (lines: OrderLine[]) => void
  notice?: string
}

export function PreorderForm({ lines, onLinesChange, notice }: PreorderFormProps) {
  const formRef = useRef<HTMLFormElement>(null)
  const [now, setNow] = useState(() => new Date())
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const batch = getOpenBatch(now)
  // Metode bisa beda per batch (mis. Batch 3 hanya ambil di Market Day).
  const methods = getBatchMethods(batch)
  const [chosenMethod, setMethod] = useState<FulfillmentMethod | ''>('')
  // Kalau cuma ada satu metode, langsung terpilih dan pilihannya tidak ditampilkan.
  const method: FulfillmentMethod | '' =
    methods.length === 1 ? methods[0] : chosenMethod && methods.includes(chosenMethod) ? chosenMethod : ''
  const [address, setAddress] = useState('')
  const [notes, setNotes] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [sentUrl, setSentUrl] = useState<string | null>(null)
  // Langkah 1 = isi form, langkah 2 = bayar QRIS lalu kirim bukti ke WA.
  const [step, setStep] = useState<'form' | 'pay'>('form')
  const [pendingId, setPendingId] = useState('')
  const [upload, setUpload] = useState<UploadState>({ status: 'idle' })
  // WA terakhir dibuka setelah upload (true) atau lewat jalur cadangan tanpa upload (false).
  const [sentWithProof, setSentWithProof] = useState(false)
  // Pesanan terakhir yang sudah direkap, supaya klik kirim berulang tanpa perubahan tidak tercatat dobel.
  const [lastLogged, setLastLogged] = useState<{ key: string; id: string } | null>(null)
  // Honeypot anti-bot: input tersembunyi yang hanya diisi bot.
  const [honeypot, setHoneypot] = useState('')
  const [adminIndex, setAdminIndex] = useState(0)
  const admins = site.contact.whatsappAdmins
  const admin = admins[adminIndex] ?? admins[0]

  const form: OrderForm = { name, phone, lines, method, address, notes }
  const errors = submitted ? validateOrder(form, now) : {}
  const errorCount = countErrors(errors)
  // Konflik antar vs produk non-deliverable ditampilkan langsung, tanpa menunggu submit.
  const deliveryConflict = method === 'delivery' ? getDeliveryConflict(lines, methods) : undefined
  const methodError = errors.method ?? deliveryConflict

  const total = calculateOrderTotal(lines)
  const packagingNotes = getPackagingNotes(lines)
  const waMissing = admins.length === 0 || admins.some((a) => isPlaceholder(a.phone))

  // Setiap perubahan isi pesanan membatalkan link WA lama dan kembali ke langkah 1 (total di QRIS bisa berubah).
  const resetSent = () => {
    setSentUrl(null)
    setStep('form')
    setUpload({ status: 'idle' })
  }

  const edit =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value)
      resetSent()
    }

  const updateLine = (updated: OrderLine) => {
    onLinesChange(lines.map((l) => (l.key === updated.key ? updated : l)))
    resetSent()
  }

  const removeLine = (key: string) => {
    onLinesChange(lines.filter((l) => l.key !== key))
    resetSent()
  }

  const addLine = () => {
    const line = createLine()
    onLinesChange([...lines, line])
    resetSent()
    requestAnimationFrame(() => document.getElementById(`${line.key}-item`)?.focus())
  }

  // Ganti admin tidak mengubah isi pesanan, jadi tetap di langkah pembayaran.
  const selectAdmin = (index: number) => {
    setAdminIndex(index)
    setSentUrl(null)
  }

  /** Validasi ulang; kalau ada error, kembali ke langkah 1 dan fokus ke isian pertama yang salah. */
  const checkForm = (current: Date): boolean => {
    setNow(current)
    setSubmitted(true)
    if (!hasErrors(validateOrder(form, current))) return true
    resetSent()
    requestAnimationFrame(() => {
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    })
    return false
  }

  // Identitas isi pesanan (tanpa admin: ganti admin setelah upload tidak membuat pesanan baru).
  const orderKey = (current: Date) => JSON.stringify({ form, batch: getOpenBatch(current)?.name })

  // Langkah 1 → 2: tampilkan QRIS. Belum ada yang disimpan dan WA belum dibuka.
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const current = currentDate()
    if (!checkForm(current)) return
    setPendingId(lastLogged?.key === orderKey(current) ? lastLogged.id : createOrderId(current))
    setStep('pay')
    requestAnimationFrame(() => document.getElementById('po-pay-title')?.scrollIntoView({ block: 'start' }))
  }

  // Langkah 2a: upload bukti bayar → pesanan + foto tersimpan ke rekap.
  const submitProof = async (file: File) => {
    const current = currentDate()
    if (!checkForm(current)) return
    const key = orderKey(current)
    // Isi sama dengan yang sudah tersimpan: tidak perlu upload ulang.
    if (lastLogged?.key === key) {
      setPendingId(lastLogged.id)
      setUpload({ status: 'saved' })
      return
    }
    const id = pendingId || createOrderId(current)
    setUpload({ status: 'sending' })
    let data: string
    try {
      data = await fileToBase64(file)
    } catch {
      setUpload({ status: 'error', error: 'Foto tidak bisa dibaca. Pilih ulang fotonya.' })
      return
    }
    const error = await postOrder(buildOrderPayload(form, id, admin.label, honeypot, data))
    if (error) {
      setUpload({ status: 'error', error })
      return
    }
    setLastLogged({ key, id })
    setPendingId(id)
    setUpload({ status: 'saved' })
  }

  // Langkah 2b: konfirmasi ke WA admin (klik langsung, jadi tidak diblokir popup blocker).
  const openChat = (proofUploaded: boolean) => {
    const current = currentDate()
    const url = buildWhatsAppUrl(admin.phone, buildWhatsAppMessage(form, current, pendingId, { proofUploaded }))
    setSentUrl(url)
    setSentWithProof(proofUploaded)
    openWhatsApp(url)
  }

  return (
    <section id="pesan" aria-labelledby="pesan-title" className="border-y-2 border-chocolate bg-sky-soft px-4 py-20">
      <div className="mx-auto max-w-6xl">
        <SectionHeading
          id="pesan-title"
          eyebrow="05 · pre-order"
          title="Pre-order sekarang"
          description={
            batch
              ? `PO ${batch.name} dibuka ${formatDateRange(batch.orderStart, batch.orderEnd)}. Semua pesanan ${
                  methods.length === 1 && methods[0] === 'pickup'
                    ? `diambil di ${getPickupLocation(batch)}`
                    : methods.includes('pickup')
                      ? 'diambil/diantar'
                      : 'diantar'
                } ${formatDateLong(batch.fulfillmentDate)}.`
              : getBatchClosedMessage(now)
          }
        />

        <form
          ref={formRef}
          noValidate
          onSubmit={handleSubmit}
          aria-describedby="form-hint"
          className="grid items-start gap-6 lg:grid-cols-[1fr_26rem]"
        >
          <p id="form-hint" className="sr-only">
            Semua isian wajib diisi kecuali catatan.
          </p>

          {/* Honeypot anti-bot: tidak terlihat dan tidak bisa difokus; manusia membiarkannya kosong. */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label htmlFor="po-website">Website</label>
            <input
              id="po-website"
              name="website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </div>

          <div className="space-y-6">
            {/* Data pemesan */}
            <div className="card grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
              <div>
                <label htmlFor="po-name" className={labelClass}>
                  Nama
                </label>
                <input
                  id="po-name"
                  maxLength={ORDER_LIMITS.name}
                  name="name"
                  autoComplete="name"
                  className="field"
                  value={name}
                  onChange={(e) => edit(setName)(e.target.value)}
                  placeholder="Nama kamu"
                  aria-invalid={errors.name ? true : undefined}
                  aria-describedby={describedBy(errors.name && 'po-name-error')}
                />
                <FieldError id="po-name-error">{errors.name}</FieldError>
              </div>
              <div>
                <label htmlFor="po-phone" className={labelClass}>
                  No. WhatsApp
                </label>
                <input
                  id="po-phone"
                  maxLength={ORDER_LIMITS.phone}
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  className="field"
                  value={phone}
                  onChange={(e) => edit(setPhone)(e.target.value)}
                  placeholder="0812xxxxxxxx"
                  aria-invalid={errors.phone ? true : undefined}
                  aria-describedby={describedBy(errors.phone && 'po-phone-error')}
                />
                <FieldError id="po-phone-error">{errors.phone}</FieldError>
              </div>
            </div>

            {/* Item */}
            <div className="space-y-4">
              <h3 className="text-xl font-semibold">Pesanan</h3>
              <p className="sr-only" aria-live="polite">
                {notice}
              </p>
              {lines.map((line, index) => (
                <LineEditor
                  key={line.key}
                  line={line}
                  index={index}
                  errors={errors.lines?.[line.key]}
                  canRemove={lines.length > 1}
                  onChange={updateLine}
                  onRemove={() => removeLine(line.key)}
                />
              ))}
              <FieldError id="po-items-error">{errors.items}</FieldError>
              <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={addLine}>
                <IconPlus className="size-5" />
                Tambah item
              </button>
            </div>

            {/* Pengambilan */}
            <div className="card space-y-5 p-5 sm:p-6">
              {batch ? (
                <div className="rounded-field border-2 border-chocolate bg-caramel-soft px-4 py-3">
                  <p className="font-mono text-sm font-bold uppercase tracking-wider text-ice-deep">
                    PO {batch.name} · {formatDateRange(batch.orderStart, batch.orderEnd)}
                  </p>
                  <p className="mt-1">
                    Tanggal {method === 'delivery' ? 'pengantaran' : 'pengambilan'}:{' '}
                    <strong>{formatDateLong(batch.fulfillmentDate)}</strong>
                  </p>
                  {method === 'pickup' ? (
                    <p>
                      Tempat pengambilan: <strong>{getPickupLocation(batch)}</strong>
                    </p>
                  ) : null}
                </div>
              ) : (
                <p
                  role="alert"
                  className="flex items-start gap-2 rounded-field border-2 border-coral-deep bg-coral-soft px-4 py-3 font-semibold text-coral-deep"
                >
                  <IconAlert className="mt-1 size-4 shrink-0" />
                  {errors.batch ?? getBatchClosedMessage(now)}
                </p>
              )}

              {methods.length > 1 ? (
                <fieldset aria-describedby={describedBy(methodError && 'po-method-error')}>
                  <legend className={labelClass}>Metode</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {methods.map((value) => (
                      <label
                        key={value}
                        className={`flex min-h-14 cursor-pointer items-start gap-3 rounded-field border-2 p-3 transition-colors ${
                          method === value ? 'border-chocolate bg-caramel-soft' : 'border-chocolate/40 bg-white hover:border-chocolate'
                        }`}
                      >
                        <input
                          type="radio"
                          name="method"
                          value={value}
                          checked={method === value}
                          onChange={() => edit(setMethod)(value)}
                          className="mt-1 size-5 accent-ice-deep"
                          aria-invalid={methodError ? true : undefined}
                        />
                        <span>
                          <span className="block font-semibold">{getMethodLabel(value, batch)}</span>
                          <span className="block text-sm text-cocoa">
                            {value === 'pickup' ? getPickupLocation(batch) : `Area ${site.delivery.area}`}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                  <div role="alert">
                    <FieldError id="po-method-error">{methodError}</FieldError>
                  </div>
                </fieldset>
              ) : (
                <div role="alert">
                  <FieldError id="po-method-error">{methodError}</FieldError>
                </div>
              )}

              {method === 'delivery' ? (
                <div>
                  <label htmlFor="po-address" className={labelClass}>
                    Lokasi antar
                  </label>
                  <input
                    id="po-address"
                    maxLength={ORDER_LIMITS.address}
                    className="field"
                    value={address}
                    onChange={(e) => edit(setAddress)(e.target.value)}
                    placeholder="Mis. Gedung B lt. 2, atau Kos Melati No. 3"
                    aria-invalid={errors.address ? true : undefined}
                    aria-describedby={describedBy('po-address-hint', errors.address && 'po-address-error')}
                  />
                  <p id="po-address-hint" className="mt-1.5 text-sm text-cocoa">
                    Area antar: {site.delivery.area}.
                    {site.delivery.fee ? ` Ongkos antar: ${site.delivery.fee}.` : ''}
                  </p>
                  <FieldError id="po-address-error">{errors.address}</FieldError>
                </div>
              ) : null}

              <div>
                <label htmlFor="po-notes" className={labelClass}>
                  Catatan <span className="font-normal text-cocoa">(opsional)</span>
                </label>
                <textarea
                  id="po-notes"
                  rows={3}
                  maxLength={ORDER_LIMITS.notes}
                  className="field"
                  value={notes}
                  onChange={(e) => edit(setNotes)(e.target.value)}
                  placeholder="Mis. jam ambil, request khusus"
                />
              </div>
            </div>
          </div>

          {/* Ringkasan */}
          <aside aria-labelledby="po-summary-title" className="card p-5 sm:p-6 lg:sticky lg:top-24">
            <h3 id="po-summary-title" className="font-mono text-sm font-bold uppercase tracking-wider text-ice-deep">
              Ringkasan pesanan
            </h3>

            <ul className="mt-4 space-y-2 text-sm">
              {lines.filter((l) => l.itemId).length === 0 ? (
                <li className="text-cocoa">Belum ada item dipilih.</li>
              ) : (
                lines
                  .filter((l) => l.itemId)
                  .map((line) => (
                    <li key={line.key} className="flex justify-between gap-3">
                      <span>
                        {getItemName(line)}{' '}
                        <span className="font-mono text-cocoa">
                          {Number.isFinite(line.qty) ? line.qty : 0}×{formatRupiah(getUnitPrice(line))}
                        </span>
                      </span>
                      <span className="shrink-0 font-semibold">{formatRupiah(getLineTotal(line))}</span>
                    </li>
                  ))
              )}
            </ul>

            <div className="mt-4 flex items-baseline justify-between border-t-2 border-chocolate pt-4">
              <span className="font-semibold">Total</span>
              <output aria-live="polite" className="font-display text-3xl font-bold">
                {formatRupiah(total)}
              </output>
            </div>
            {method === 'delivery' ? (
              <p className="mt-1 text-right text-xs text-cocoa">belum termasuk ongkos antar (jika ada)</p>
            ) : null}

            {packagingNotes.length > 0 ? (
              <ul className="mt-4 space-y-1">
                {packagingNotes.map((note) => (
                  <li key={note} className="rounded-field bg-sky-soft px-3 py-2 text-sm text-ice-deep">
                    <strong>Info:</strong> {note}
                  </li>
                ))}
              </ul>
            ) : null}

            {submitted && errorCount > 0 ? (
              <p role="alert" className="mt-4 flex items-start gap-2 rounded-field bg-white text-sm font-semibold text-danger">
                <IconAlert className="mt-0.5 size-4 shrink-0" />
                Ada {errorCount} isian yang perlu dicek.
              </p>
            ) : null}

            {admins.length > 1 ? (
              <fieldset className="mt-5">
                <legend className="font-mono text-sm font-bold uppercase tracking-wider text-ice-deep">Kirim ke</legend>
                <div className="mt-2 grid gap-2">
                  {admins.map((a, index) => (
                    <label
                      key={a.phone}
                      className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-field border-2 px-3 py-2 transition-colors ${
                        adminIndex === index
                          ? 'border-chocolate bg-caramel-soft'
                          : 'border-chocolate/40 bg-white hover:border-chocolate'
                      }`}
                    >
                      <input
                        type="radio"
                        name="admin"
                        value={index}
                        checked={adminIndex === index}
                        onChange={() => selectAdmin(index)}
                        className="size-5 accent-ice-deep"
                      />
                      <span className="flex flex-1 flex-wrap items-baseline justify-between gap-x-3">
                        <span className="whitespace-nowrap font-semibold">{a.label}</span>
                        <span className="whitespace-nowrap font-mono text-sm text-cocoa">{a.phone}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}

            {step === 'pay' && batch ? (
              <PaymentPanel
                total={total}
                orderId={pendingId}
                adminLabel={admin.label}
                upload={upload}
                onSubmit={submitProof}
                onConfirm={() => openChat(true)}
                onFallback={() => openChat(false)}
                onBack={resetSent}
              />
            ) : (
              <>
                <button
                  type="submit"
                  disabled={!batch}
                  className="btn btn-primary mt-5 w-full text-base disabled:cursor-not-allowed disabled:opacity-50 sm:text-lg lg:text-base"
                >
                  <IconQris className="size-5" />
                  {!batch ? 'PO sedang tutup' : 'Lanjut ke Pembayaran'}
                </button>
                <p className="mt-3 text-xs text-cocoa">
                  Bayar dulu lewat {site.payment.methods.join(' / ')} di langkah berikutnya, lalu kirim bukti bayar ke
                  WhatsApp admin. Pesanan diproses setelah bukti bayar dicek.
                </p>
              </>
            )}

            {waMissing ? (
              <p className="mt-3 rounded-field border-2 border-dashed border-coral-deep px-3 py-2 text-xs text-coral-deep">
                Nomor WhatsApp admin belum diisi di <code>src/config/site.ts</code> (<code>contact.whatsappAdmins</code>).
              </p>
            ) : null}

            {sentUrl ? (
              <p role="status" className="mt-4 rounded-field bg-sky-soft px-3 py-2 text-sm text-ice-deep">
                WhatsApp dibuka di tab baru.{' '}
                {sentWithProof ? (
                  <>
                    <strong>Tekan kirim</strong> di WhatsApp supaya admin tahu pesananmu.
                  </>
                ) : (
                  <>
                    <strong>Jangan lupa lampirkan screenshot bukti bayar</strong> di chat.
                  </>
                )}{' '}
                Belum terbuka?{' '}
                <a href={sentUrl} target="_blank" rel="noopener noreferrer" className="font-bold underline">
                  Buka WhatsApp
                </a>
              </p>
            ) : null}
          </aside>
        </form>
      </div>
    </section>
  )
}

function countErrors(errors: ReturnType<typeof validateOrder>): number {
  const { lines, ...rest } = errors
  let count = Object.keys(rest).length
  for (const line of Object.values(lines ?? {})) {
    count += (line.item ? 1 : 0) + (line.qty ? 1 : 0) + Object.keys(line.options ?? {}).length
  }
  return count
}
