import { NextRequest, NextResponse } from "next/server"

export const runtime = "nodejs"

const SITE_BASE = "https://komik7.my.id"

export async function GET(req: NextRequest) {
  const slug = new URL(req.url).searchParams.get("slug")
  if (!slug) return NextResponse.json({ error: "slug required" }, { status: 400 })

  const url = `${SITE_BASE}/manga/${slug}/`
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } })
  if (!res.ok) return NextResponse.json({ error: `HTTP ${res.status}` })
  const html = await res.text()

  // Test tiap regex dan return hasilnya
  return NextResponse.json({
    htmlLength: html.length,
    ogImage:       html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/)?.[1],
    ogImageAlt:    html.match(/<meta[^>]+content="([^"]+)"[^>]+property="og:image"/)?.[1],
    typeMatch:     html.match(/\?order=title&(?:amp;)?type=(Manga|Manhwa|Manhua)/i)?.[1],
    tipeLink:      html.match(/Tipe\s*<[^>]+>(Manga|Manhwa|Manhua)<\/a>/i)?.[1],
    sinopsisH2:    !!html.match(/Sinopsis[^<]*<\/h[23]/i),
    statusMatch:   html.match(/Status\s*<\/(?:b|strong|span)[^>]*>\s*<(?:em|span|a)[^>]*>\s*(Ongoing|Completed|Hiatus)/i)?.[1],
    statusMatch2:  html.match(/Status[^<]*<\/[^>]+>\s*<[^>]+>\s*(Ongoing|Completed|Hiatus)/i)?.[1],
    scoreMatch:    html.match(/>\s*(\d+(?:\.\d+)?)\s*<\/(?:span|div|p)[^>]*>\s*(?:Status|Tipe)/i)?.[1],
    // Dump 500 char sekitar "og:image" untuk debug
    ogSnippet:     (() => { const i = html.indexOf("og:image"); return i >= 0 ? html.slice(Math.max(0,i-20), i+150) : "NOT FOUND" })(),
    typeSnippet:   (() => { const i = html.indexOf("order=title"); return i >= 0 ? html.slice(Math.max(0,i-50), i+100) : "NOT FOUND" })(),
    statusSnippet: (() => { const i = html.indexOf("Status"); return i >= 0 ? html.slice(Math.max(0,i-10), i+120) : "NOT FOUND" })(),
    sinopsisSnippet: (() => { const i = html.search(/Sinopsis/i); return i >= 0 ? html.slice(Math.max(0,i-10), i+300) : "NOT FOUND" })(),
  })
}
