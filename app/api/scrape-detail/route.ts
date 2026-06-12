import { NextRequest, NextResponse } from "next/server"
import { cached, TTL } from "@/lib/redis"

export const runtime = "nodejs"
export const revalidate = 0

const SITE_BASE = "https://komik7.my.id"

function decodeHtml(text: string): string {
  return (text || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#8217;/g, "'")
    .replace(/&#8211;/g, "-")
    .replace(/&nbsp;/g, " ")
}

async function scrapeDetail(slug: string) {
  const url = `${SITE_BASE}/manga/${slug}/`
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
    next: { revalidate: 3600 },
  })
  if (!res.ok) return {}
  const html = await res.text()

  // 1. Thumbnail — dari og:image
  let thumbnail: string | undefined
  const ogImageMatch = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/)
  if (ogImageMatch) thumbnail = ogImageMatch[1]

  // 2. Type — dari link filter ?order=title&type=Manhwa
  let mangaType: string | undefined
  const typeMatch = html.match(/\?order=title&(?:amp;)?type=(Manga|Manhwa|Manhua)/i)
  if (typeMatch) mangaType = typeMatch[1]
  if (!mangaType) {
    const tipeTeksMatch = html.match(/Tipe\s*<[^>]+>(Manga|Manhwa|Manhua)<\/a>/i)
    if (tipeTeksMatch) mangaType = tipeTeksMatch[1]
  }

  // 3. Sinopsis — ambil dari meta description (paling bersih & akurat)
  // og:description / meta description sudah berisi sinopsis murni tanpa metadata
  let sinopsis: string | undefined

  // Prioritas 1: og:description
  const ogDescMatch = html.match(/<meta[^>]+property="og:description"[^>]+content="([^"]+)"/) ||
                      html.match(/<meta[^>]+content="([^"]+)"[^>]+property="og:description"/)
  if (ogDescMatch) sinopsis = decodeHtml(ogDescMatch[1])

  // Prioritas 2: meta name="description"
  if (!sinopsis || sinopsis.length < 10) {
    const metaDescMatch = html.match(/<meta[^>]+name="description"[^>]+content="([^"]+)"/) ||
                          html.match(/<meta[^>]+content="([^"]+)"[^>]+name="description"/)
    if (metaDescMatch) sinopsis = decodeHtml(metaDescMatch[1])
  }

  // Prioritas 3: scrape blok sinopsis dari HTML, tapi stop sebelum tabel info
  // Tabel info biasanya berisi kata: Dirilis, Penulis, Artist, Serialisasi, Status
  if (!sinopsis || sinopsis.length < 10) {
    const sinopsisBlockMatch = html.match(
      /(?:Sinopsis|Synopsis)[^<]*<\/h[23]>\s*([\s\S]*?)(?=<(?:table|div)[^>]*(?:info|detail|meta)|Dirilis|Penulis\s*<|<h[23]|<div class="chapter|<section)/i
    )
    if (sinopsisBlockMatch) {
      let raw = sinopsisBlockMatch[1]
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
      raw = decodeHtml(raw)
      // Potong jika tiba-tiba ada teks metadata
      const metaCutoff = raw.search(/Dirilis\s+\d{4}|Penulis\s+\w|Serialisasi\s+\w/i)
      if (metaCutoff > 10) raw = raw.slice(0, metaCutoff).trim()
      if (raw.length >= 10) sinopsis = raw
    }
  }

  // 4. Score — coba berbagai pola HTML komik7
  let score: string | undefined
  // Pola: nilai rating dalam span/div sebelum atau sesudah label "Rating"
  const scorePatterns = [
    /(?:rating|nilai)[^<]*<\/[^>]+>\s*<[^>]+>\s*(\d+(?:[.,]\d+)?)/i,
    /(\d+(?:[.,]\d+)?)\s*<\/[^>]+>\s*[^<]*(?:rating|score)/i,
    /class="[^"]*(?:rating|score)[^"]*"[^>]*>\s*(\d+(?:[.,]\d+)?)/i,
    /itemprop="ratingValue"[^>]*>\s*(\d+(?:[.,]\d+)?)/i,
    /ratingValue[^>]*content="(\d+(?:[.,]\d+)?)"/i,
  ]
  for (const pat of scorePatterns) {
    const m = html.match(pat)
    if (m) { score = m[1].replace(",", "."); break }
  }

  // 5. Status — coba berbagai pola HTML komik7
  let status: string | undefined
  const statusPatterns = [
    /Status\s*<\/(?:b|strong|span|td|th|dt)[^>]*>\s*(?:<[^>]+>)*\s*(Ongoing|Completed|Hiatus|Tamat|Berlangsung)/i,
    /Status[^<]*<\/[^>]+>\s*<[^>]+>\s*(Ongoing|Completed|Hiatus|Tamat|Berlangsung)/i,
    /"status"[^>]*>\s*<[^>]+>\s*(Ongoing|Completed|Hiatus)/i,
    /(?:Ongoing|Completed|Hiatus|Tamat|Berlangsung)(?=\s*<\/(?:span|a|em|td|li))/i,
  ]
  for (const pat of statusPatterns) {
    const m = html.match(pat)
    if (m) {
      status = m[1] || m[0].match(/(Ongoing|Completed|Hiatus|Tamat|Berlangsung)/i)?.[1]
      // Normalize ke English
      if (status?.toLowerCase() === "tamat") status = "Completed"
      if (status?.toLowerCase() === "berlangsung") status = "Ongoing"
      break
    }
  }

  // 6. Author & Artist
  let author: string | undefined
  let artist: string | undefined
  const authorMatch = html.match(/Penulis\s*<\/[^>]+>\s*<[^>]+>([^<]+)</)
  if (authorMatch) author = decodeHtml(authorMatch[1].trim())
  const artistMatch = html.match(/Artist\s*<\/[^>]+>\s*<[^>]+>([^<]+)</)
  if (artistMatch) artist = decodeHtml(artistMatch[1].trim())

  // 7. Genre — dari link /genres/[slug]/
  const genreMatches = [...html.matchAll(/\/genres\/([^/]+)\/[^>]*>([^<]+)</gi)]
  const genres = genreMatches
    .map(m => decodeHtml(m[2].trim()))
    .filter(g => g.length > 0 && g.length < 30)

  return { mangaType, sinopsis, thumbnail, score, status, author, artist, genres }
}

export async function GET(req: NextRequest) {
  const slug = new URL(req.url).searchParams.get("slug")
  if (!slug) return NextResponse.json({}, { status: 400 })

  try {
    const detail = await cached(
      `komiku:detail:${slug}`,
      TTL.seriesDetail,
      () => scrapeDetail(slug)
    )
    return NextResponse.json(detail)
  } catch {
    return NextResponse.json({})
  }
}
