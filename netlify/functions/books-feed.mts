// POST /api/books-feed — the bookkeeping's signed income summary arrives here. See ../lib/books.mts.
import { acceptBooks } from "../lib/books.mts"

export default acceptBooks

export const config = { path: "/api/books-feed", method: "POST" }
