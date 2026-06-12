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

  // Helper ambil 300 char sekitar keyword
  const snip = (keyword: string, before = 30, after = 300) => {
    const i = html.search(new RegExp(keyword, "i"))
    return i >= 0 ? html.slice(Math.max(0, i - before), i + after) : "NOT FOUND"
  }

  // Test semua regex
  return NextResponse.json({
    htmlLength: html.length,

    // Thumbnail
    ogImage: html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/)?.[1],
    ogImageAlt: html.match(/<meta[^>]+content="([^"]+)"[^>]+property="og:image"/)?.[1],

    // Type
    typeMatch: html.match(/\?order=title&(?:amp;)?type=(Manga|Manhwa|Manhua)/i)?.[1],
    tipeLink: html.match(/Tipe\s*<[^>]+>(Manga|Manhwa|Manhua)<\/a>/i)?.[1],

    // Sinopsis
    ogDescription: html.match(/<meta[^>]+property="og:description"[^>]+content="([^"]+)"/)?.[1]?.slice(0, 200),
    metaDescription: html.match(/<meta[^>]+name="description"[^>]+content="([^"]+)"/)?.[1]?.slice(0, 200),
    sinopsisH2: !!html.match(/Sinopsis[^<]*<\/h[23]/i),

    // Score - semua pola
    scoreP1: html.match(/(?:rating|nilai)[^<]*<\/[^>]+>\s*<[^>]+>\s*(\d+(?:[.,]\d+)?)/i)?.[1],
    scoreP2: html.match(/(\d+(?:[.,]\d+)?)\s*<\/[^>]+>\s*[^<]*(?:rating|score)/i)?.[1],
    scoreP3: html.match(/class="[^"]*(?:rating|score)[^"]*"[^>]*>\s*(\d+(?:[.,]\d+)?)/i)?.[1],
    scoreP4: html.match(/itemprop="ratingValue"[^>]*>\s*(\d+(?:[.,]\d+)?)/i)?.[1],
    scoreP5: html.match(/ratingValue[^>]*content="(\d+(?:[.,]\d+)?)"/i)?.[1],

    // Status - semua pola
    statusP1: html.match(/Status\s*<\/(?:b|strong|span|td|th|dt)[^>]*>\s*(?:<[^>]+>)*\s*(Ongoing|Completed|Hiatus|Tamat|Berlangsung)/i)?.[1],
    statusP2: html.match(/Status[^<]*<\/[^>]+>\s*<[^>]+>\s*(Ongoing|Completed|Hiatus|Tamat|Berlangsung)/i)?.[1],
    statusP3: html.match(/"status"[^>]*>\s*<[^>]+>\s*(Ongoing|Completed|Hiatus)/i)?.[1],
    statusRaw: html.match(/(Ongoing|Completed|Hiatus|Tamat|Berlangsung)/i)?.[1],

    // Raw snippets untuk debug
    ogSnippet: snip("og:image", 20, 150),
    statusSnippet: snip("Status", 10, 250),
    ratingSnippet: snip("Rating|rating|score", 10, 250),
    sinopsisSnippet: snip("Sinopsis", 10, 500),
  })
}
