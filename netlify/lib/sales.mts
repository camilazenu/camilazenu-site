// Creator Consciousness and other site sales, read live from Stripe for Camila's tools.
// Read-only: nothing here charges, refunds or changes anything.
import type Stripe from "stripe"

export interface Sale {
  id: string
  at: number // unix seconds
  name: string
  email: string
  amount: number // cents
  refunded: number // cents
  currency: string
  what: string
  offer: string // "creator-consciousness", "creator-academy" or "" when Stripe doesn't say
  status: "paid" | "refunded" | "part-refunded" | "failed"
  why?: string // why a payment failed, in Stripe's words
}

const id = (v: unknown) => (typeof v === "string" ? v : ((v as { id?: string } | null)?.id ?? ""))

/** Up to `max` items, newest first, and whether more were left behind. */
async function take<T>(list: AsyncIterable<T>, max: number) {
  const out: T[] = []
  for await (const x of list) {
    if (out.length === max) return { items: out, more: true }
    out.push(x)
  }
  return { items: out, more: false }
}

const invoiceMeta = (inv?: Stripe.Invoice) =>
  ({ ...(inv?.parent?.subscription_details?.metadata ?? {}), ...(inv?.metadata ?? {}) }) as Record<string, string>

function describe(meta: Record<string, string>, inv: Stripe.Invoice | undefined, charge: Stripe.Charge) {
  if (meta.offer === "creator-consciousness") {
    if (meta.plan !== "installment") return "Creator Consciousness, paid in full"
    const first = !inv || inv.billing_reason === "subscription_create"
    return `Creator Consciousness, payment ${first ? 1 : 2} of 2`
  }
  if (meta.offer === "creator-academy") return `Creator Academy, ${meta.plan === "yearly" ? "yearly" : "monthly"}`
  return inv?.lines?.data?.[0]?.description || charge.description || "Other payment"
}

export async function getSales(s: Stripe, max = 200) {
  const [charges, invoices] = await Promise.all([
    take(s.charges.list({ limit: 100 }), max),
    // Card renewals carry their plan on the invoice, not on the charge.
    take(s.invoices.list({ limit: 100, expand: ["data.payments"] }), max * 2),
  ])
  const byIntent = new Map<string, Stripe.Invoice>()
  for (const inv of invoices.items)
    for (const p of inv.payments?.data ?? []) {
      const pi = id(p.payment?.payment_intent)
      if (pi) byIntent.set(pi, inv)
    }

  const sales = charges.items
    .filter((c) => c.status !== "pending")
    .map((c): Sale => {
      const inv = byIntent.get(id(c.payment_intent))
      const meta = { ...invoiceMeta(inv), ...(c.metadata ?? {}) }
      const failed = c.status === "failed"
      return {
        id: c.id,
        at: c.created,
        name: c.billing_details?.name || inv?.customer_name || "",
        email: (c.billing_details?.email || inv?.customer_email || c.receipt_email || "").toLowerCase(),
        amount: c.amount,
        refunded: c.amount_refunded ?? 0,
        currency: c.currency,
        what: describe(meta, inv, c),
        offer: meta.offer ?? "",
        status: failed ? "failed" : c.refunded ? "refunded" : c.amount_refunded ? "part-refunded" : "paid",
        ...(failed && c.failure_message ? { why: c.failure_message } : {}),
      }
    })
  return { sales, more: charges.more }
}
