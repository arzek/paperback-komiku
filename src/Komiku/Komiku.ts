import {
    Chapter,
    ChapterDetails,
    ChapterProviding,
    ContentRating,
    HomePageSectionsProviding,
    HomeSection,
    HomeSectionType,
    MangaProviding,
    PagedResults,
    Request,
    Response,
    SearchRequest,
    SearchResultsProviding,
    SourceInfo,
    SourceIntents,
    SourceManga,
    TagSection,
} from '@paperback/types'

import {
    parseChapterDetails,
    parseChapterList,
    parseHomePage,
    parseMangaDetails,
    parseSearchResults,
    isLastPage,
} from './KomikuParser'

const BASE_URL = 'https://komiku.org'
const API_URL = 'https://api.komiku.org'

export const KomikuInfo: SourceInfo = {
    version: '1.0.1',
    name: 'Komiku',
    icon: 'icon.png',
    author: 'artembondarchuk',
    description: 'Extension for komiku.org — Indonesian manga reader',
    contentRating: ContentRating.EVERYONE,
    websiteBaseURL: BASE_URL,
    intents: SourceIntents.MANGA_CHAPTERS | SourceIntents.HOMEPAGE_SECTIONS,
    sourceTags: [
        {
            text: 'Indonesian',
            type: 'info',
        },
    ],
}

export class Komiku implements SearchResultsProviding, MangaProviding, ChapterProviding, HomePageSectionsProviding {
    constructor(private cheerio: CheerioAPI) {}

    requestManager = App.createRequestManager({
        requestsPerSecond: 4,
        requestTimeout: 15000,
        interceptor: {
            interceptRequest: async (request: Request): Promise<Request> => {
                request.headers = {
                    ...(request.headers ?? {}),
                    'referer': `${BASE_URL}/`,
                    'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
                }
                return request
            },
            interceptResponse: async (response: Response): Promise<Response> => response,
        },
    })

    getMangaShareUrl(mangaId: string): string {
        return `${BASE_URL}/manga/${mangaId}/`
    }

    async getMangaDetails(mangaId: string): Promise<SourceManga> {
        const request = App.createRequest({
            url: `${BASE_URL}/manga/${mangaId}/`,
            method: 'GET',
        })
        const response = await this.requestManager.schedule(request, 2)
        return parseMangaDetails(response.data ?? '', mangaId, this.cheerio.load)
    }

    async getChapters(mangaId: string): Promise<Chapter[]> {
        const request = App.createRequest({
            url: `${BASE_URL}/manga/${mangaId}/`,
            method: 'GET',
        })
        const response = await this.requestManager.schedule(request, 2)
        return parseChapterList(response.data ?? '', mangaId, this.cheerio.load)
    }

    async getChapterDetails(mangaId: string, chapterId: string): Promise<ChapterDetails> {
        const request = App.createRequest({
            url: `${BASE_URL}/${chapterId}/`,
            method: 'GET',
        })
        const response = await this.requestManager.schedule(request, 2)
        return parseChapterDetails(response.data ?? '', mangaId, chapterId, this.cheerio.load)
    }

    async getSearchResults(query: SearchRequest, metadata: any): Promise<PagedResults> {
        const page: number = metadata?.page ?? 1

        let url: string
        if (query.title) {
            url = `${API_URL}/?post_type=manga&s=${encodeURIComponent(query.title)}`
            if (page > 1) url += `&paged=${page}`
        } else if (query.includedTags?.length > 0) {
            const tag = query.includedTags[0]!
            url = `${BASE_URL}/genre/${tag.id}/`
            if (page > 1) url += `?halaman=${page}`
        } else {
            url = `${BASE_URL}/daftar-komik/`
            if (page > 1) url += `?halaman=${page}`
        }

        const request = App.createRequest({ url, method: 'GET' })
        const response = await this.requestManager.schedule(request, 2)
        const data = response.data ?? ''
        const results = parseSearchResults(data, this.cheerio.load)

        return App.createPagedResults({
            results,
            metadata: isLastPage(data, this.cheerio.load) ? undefined : { page: page + 1 },
        })
    }

    async getSearchTags(): Promise<TagSection[]> {
        const genres = [
            'action', 'adventure', 'comedy', 'demons', 'drama', 'ecchi',
            'fantasy', 'harem', 'historical', 'horror', 'josei', 'magic',
            'martial-arts', 'mature', 'mecha', 'military', 'mystery',
            'one-shot', 'psychological', 'romance', 'school', 'sci-fi',
            'seinen', 'shoujo', 'shounen', 'slice-of-life', 'sports',
            'super-power', 'supernatural', 'thriller', 'tragedy',
        ]

        return [App.createTagSection({
            id: 'genres',
            label: 'Genres',
            tags: genres.map(g => App.createTag({
                id: g,
                label: g.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' '),
            })),
        })]
    }

    async getHomePageSections(sectionCallback: (section: HomeSection) => void): Promise<void> {
        const sections = [
            App.createHomeSection({ id: 'popular', title: 'Popular', type: HomeSectionType.singleRowNormal, containsMoreItems: true }),
            App.createHomeSection({ id: 'latest', title: 'Latest Updates', type: HomeSectionType.singleRowNormal, containsMoreItems: true }),
        ]

        const promises = [
            this.getPopularManga(sections[0]!, sectionCallback),
            this.getLatestManga(sections[1]!, sectionCallback),
        ]

        await Promise.all(promises)
    }

    private async getPopularManga(section: HomeSection, sectionCallback: (section: HomeSection) => void): Promise<void> {
        const request = App.createRequest({
            url: `${BASE_URL}/daftar-komik/?urut=populer`,
            method: 'GET',
        })
        const response = await this.requestManager.schedule(request, 2)
        section.items = parseHomePage(response.data ?? '', this.cheerio.load)
        sectionCallback(section)
    }

    private async getLatestManga(section: HomeSection, sectionCallback: (section: HomeSection) => void): Promise<void> {
        const request = App.createRequest({
            url: `${BASE_URL}/daftar-komik/?urut=update`,
            method: 'GET',
        })
        const response = await this.requestManager.schedule(request, 2)
        section.items = parseHomePage(response.data ?? '', this.cheerio.load)
        sectionCallback(section)
    }

    async getViewMoreItems(homepageSectionId: string, metadata: any): Promise<PagedResults> {
        const page: number = metadata?.page ?? 1

        let url: string
        switch (homepageSectionId) {
            case 'popular':
                url = `${BASE_URL}/daftar-komik/?urut=populer&halaman=${page}`
                break
            case 'latest':
                url = `${BASE_URL}/daftar-komik/?urut=update&halaman=${page}`
                break
            default:
                url = `${BASE_URL}/daftar-komik/?halaman=${page}`
        }

        const request = App.createRequest({ url, method: 'GET' })
        const response = await this.requestManager.schedule(request, 2)
        const data = response.data ?? ''
        const results = parseHomePage(data, this.cheerio.load)

        return App.createPagedResults({
            results,
            metadata: isLastPage(data, this.cheerio.load) ? undefined : { page: page + 1 },
        })
    }
}
