import {
    Chapter,
    ChapterDetails,
    SourceManga,
    PartialSourceManga,
    TagSection,
} from '@paperback/types'

type CheerioAPI = ReturnType<typeof import('cheerio').load>

const BASE_URL = 'https://komiku.org'

export const parseMangaDetails = (data: string, mangaId: string, cheerio: CheerioAPI): SourceManga => {
    const $ = cheerio(data)

    const title = $('h1').first().text().trim()
    const image = $('.cv img').attr('data-src') ?? $('.cv img').attr('src') ?? ''
    const desc = $('p.desc').text().trim() || ($('meta[name="description"]').attr('content') ?? '')
    const status = data.toLowerCase().includes('tamat') ? 'Completed' : 'Ongoing'

    let author = ''
    let artist = ''
    $('table.inftable tr').each((_, el) => {
        const label = $(el).find('td').first().text().trim().toLowerCase()
        const value = $(el).find('td').last().text().trim()
        if (label.includes('author') || label.includes('pengarang')) author = value
        if (label.includes('artist') || label.includes('ilustrator')) artist = value
    })

    const tags: TagSection[] = []
    const genreTags: { id: string; label: string }[] = []
    $('ul.genre li a').each((_, el) => {
        const label = $(el).text().trim()
        const id = $(el).attr('href')?.replace(/\//g, '') ?? label.toLowerCase()
        if (label) genreTags.push({ id, label })
    })
    if (genreTags.length > 0) {
        tags.push(App.createTagSection({
            id: 'genres',
            label: 'Genres',
            tags: genreTags.map(t => App.createTag(t)),
        }))
    }

    return App.createSourceManga({
        id: mangaId,
        mangaInfo: App.createMangaInfo({
            titles: [title],
            image,
            author,
            artist: artist || author,
            desc,
            status,
            hentai: false,
            tags,
        }),
    })
}

export const parseChapterList = (data: string, mangaId: string, cheerio: CheerioAPI): Chapter[] => {
    const $ = cheerio(data)
    const chapters: Chapter[] = []
    const seen = new Set<string>()

    $('#Daftar_Chapter a').each((_, el) => {
        const href = $(el).attr('href')
        if (!href || !href.includes('chapter')) return

        const slug = href.replace(/^\//, '').replace(/\/$/, '')
        if (seen.has(slug)) return
        seen.add(slug)

        const chapMatch = slug.match(/chapter-(\d+(?:-\d+)?)/)
        if (!chapMatch) return

        let numStr = chapMatch[1].replace('-', '.')
        const chapNum = parseFloat(numStr)

        // Try to get the date from the row
        const row = $(el).closest('tr')
        const dateText = row.find('td').last().text().trim()
        let time = new Date()
        if (dateText) {
            const parts = dateText.split('/')
            if (parts.length === 3) {
                time = new Date(`${parts[2]}-${parts[1]}-${parts[0]}`)
                if (isNaN(time.getTime())) time = new Date()
            }
        }

        chapters.push(App.createChapter({
            id: slug,
            chapNum,
            langCode: 'id',
            name: `Chapter ${numStr}`,
            time,
            sortingIndex: 0,
        }))
    })

    // Sort and assign sorting index
    chapters.sort((a, b) => b.chapNum - a.chapNum)
    chapters.forEach((ch, i) => { ch.sortingIndex = i })

    return chapters
}

export const parseChapterDetails = (data: string, mangaId: string, chapterId: string, cheerio: CheerioAPI): ChapterDetails => {
    const $ = cheerio(data)
    const pages: string[] = []

    $('img').each((_, el) => {
        let src = $(el).attr('data-src') ?? $(el).attr('src') ?? ''
        src = src.trim()
        if (src && src.includes('img.komiku.org')) {
            pages.push(src)
        }
    })

    return App.createChapterDetails({
        id: chapterId,
        mangaId,
        pages,
    })
}

export const parseSearchResults = (data: string, cheerio: CheerioAPI): PartialSourceManga[] => {
    const $ = cheerio(data)
    const results: PartialSourceManga[] = []

    // Manga listing cards (.manga-card on listing, .bge on search)
    $('.manga-card, .bge').each((_, el) => {
        const linkEl = $(el).find('a').first()
        const href = linkEl.attr('href') ?? ''

        const mangaIdMatch = href.match(/\/manga\/([^/]+)/)
        if (!mangaIdMatch) return

        const mangaId = mangaIdMatch[1]
        const title = $(el).find('h4 a').text().trim()
            || $(el).find('h3').text().trim()
            || $(el).find('a').first().text().trim()
        const image = $(el).find('img').attr('data-src') ?? $(el).find('img').attr('src') ?? ''

        if (title && mangaId) {
            results.push(App.createPartialSourceManga({
                mangaId,
                title,
                image,
            }))
        }
    })

    return results
}

export const parseHomePage = (data: string, cheerio: CheerioAPI): PartialSourceManga[] => {
    return parseSearchResults(data, cheerio)
}

export const isLastPage = (data: string, cheerio: CheerioAPI): boolean => {
    const $ = cheerio(data)
    return $('.next').length === 0
}
