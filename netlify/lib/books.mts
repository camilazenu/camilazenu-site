// Camila's income as her bookkeeping has it, for the Income section of her tools page.
//
// Most of her income (coaching, content, modeling, invoices) never goes through this site's Stripe, so Stripe
// alone can't show it. Woody's office sends a short summary instead: each kind of income by month, and each
// invoice's date, number, name, amount and unpaid part. This site holds no key to the bookkeeping.
//
// A summary is trusted by its signature. BOOKS_FEED_KEY in Netlify is the PUBLIC half of the signing key: it can
// check a signature but not make one, so it is not a secret. Until it is set, nothing is accepted.
import { createPublicKey, verify } from "node:crypto"
import type { Context } from "@netlify/functions"
import { fail, json, store } from "./academy.mts"

export interface Books {
  asOf: string
  since: string
  accounts: { name: string; months: Record<string, number> }[] // cents by "YYYY-MM"; corrections can be below zero
  invoices: { day: string; no: string; who: string; billed: number; open: number }[]
  sentAt?: number
}

const KEY = "content/books"
const TEN_MINUTES = 600_000, MAX_BODY = 400_000, TOP = 1e9
const MONTH = /^20\d\d-(0[1-9]|1[0-2])$/

const text = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n)
const realDay = (v: unknown) => {
  const s = String(v ?? ""), d = new Date(`${s}T00:00:00Z`)
  return /^20\d\d-\d\d-\d\d$/.test(s) && !isNaN(+d) && d.toISOString().startsWith(s)
}
const cents = (v: unknown) => Number.isInteger(v) && Math.abs(v as number) <= TOP

/** Checks a summary. Anything wrong refuses the whole thing: null, never a part of it. */
export function cleanBooks(x: any): Books | null {
  if (!x || isNaN(Date.parse(x.asOf)) || !realDay(x.since)) return null
  if (!Array.isArray(x.accounts) || !x.accounts.length || x.accounts.length > 60) return null
  if (!Array.isArray(x.invoices) || x.invoices.length > 2000) return null
  const accounts: Books["accounts"] = []
  for (const a of x.accounts) {
    const name = text(a?.name, 80), months = Object.entries(a?.months ?? {})
    if (!name || !months.every(([m, c]) => MONTH.test(m) && cents(c))) return null
    accounts.push({ name, months: Object.fromEntries(months) as Record<string, number> })
  }
  const invoices: Books["invoices"] = []
  for (const i of x.invoices) {
    if (!realDay(i?.day) || !cents(i.billed) || !cents(i.open) || i.open < 0 || i.open > i.billed) return null
    invoices.push({ day: i.day, no: text(i.no, 20), who: text(i.who, 80), billed: i.billed, open: i.open })
  }
  return { asOf: new Date(x.asOf).toISOString(), since: x.since, accounts, invoices }
}

export const getBooks = async (context: Context) =>
  (await store(context).get(KEY, { type: "json" })) as Books | null

/** The sender's door. No login: the signature is the proof. */
export async function acceptBooks(req: Request, context: Context) {
  const key = Netlify.env.get("BOOKS_FEED_KEY")?.trim()
  if (!key) return fail("The books summary is not switched on.", 404)
  const time = req.headers.get("x-feed-time") ?? "", signature = req.headers.get("x-feed-signature") ?? ""
  const body = await req.text()
  if (body.length > MAX_BODY) return fail("The summary is too long.", 413)
  if (!/^\d{13}$/.test(time) || Math.abs(Date.now() - Number(time)) > TEN_MINUTES) return fail("The summary's time is not close to now.", 401)
  let good = false
  try {
    good = verify(null, Buffer.from(`${time}.${body}`), createPublicKey({ key: Buffer.from(key, "base64"), format: "der", type: "spki" }), Buffer.from(signature, "base64"))
  } catch {
    return fail("The site's copy of the signing key can't be read.", 503)
  }
  if (!good) return fail("The signature did not check out.", 401)
  let books: Books | null = null
  try { books = cleanBooks(JSON.parse(body)) } catch { /* refused below */ }
  if (!books) return fail("The summary could not be read.", 400)
  if (((await getBooks(context))?.sentAt ?? 0) >= Number(time)) return fail("A newer summary is already here.", 409)
  await store(context).setJSON(KEY, { ...books, sentAt: Number(time) })
  return json({ ok: true, accounts: books.accounts.length, invoices: books.invoices.length })
}
