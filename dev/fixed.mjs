import { randomUUID } from 'node:crypto'
import { page } from './shapes.mjs'

// Answers that are the same for everyone. On Cloudflare they're sent without waking the database, whose free plan has a daily limit.
const english = { id: 1, locale: 'en_us', name: 'English(US)', nativeName: 'English', language: { id: 41, name: 'English', nativeName: 'English', languageCode: 'en' } }
export const fixedRoutes = [
  ['GET', /^\/_h\/metrics\/v1\/thumbnails\/metadata$/, () => ({})],
  // Stubs: empty results in the shape the page scripts expect.
  ['POST', /^\/_h\/apis\/discovery-api\/omni-recommendation$/, () => ({
    pageType: 'Home', requestId: randomUUID(), sortsRefreshInterval: 300, isSessionExpired: false, isPartialFeed: false, globalLayoutData: {}, sorts: [],
    contentMetadata: { Game: {}, CatalogAsset: {}, CatalogBundle: {}, RecommendedFriend: {}, GameCoPlay: {} }, nextPageToken: '',
  })],
  ['GET', /^\/_h\/apis\/explore-api\/v1\/get-sorts$/, () => ({ sorts: [], nextSortsPageToken: '' })],
  ['GET', /^\/_h\/catalog\/v1\/catalog\/metadata$/, () => ({ numberOfCatalogItemsToDisplayOnSplash: 0, isCatalogSortsFromApiEnabled: true, is3dInEachItemCardEnabled: false, timeoutOn3dThumbnailRequestInMs: 0, isPremiumPriceOnItemTilesEnabled: false, isPremiumIconOnItemTilesEnabled: false, isPremiumSortEnabled: false })],
  ['GET', /^\/_h\/privatemessages\/v1\/announcements(?:\/metadata)?$/, () => ({ collection: [], totalCollectionSize: 0, numOfAnnouncements: 0 })],
  ['GET', /^\/_h\/groups\/v1\/users\/\d+\/groups\/roles$/, () => ({ data: [] })],
  ['GET', /^\/_h\/trades\/v1\/trades\/inbound\/count$/, () => ({ count: 0 })],
  ['GET', /^\/_h\/notifications\/v2\/stream-notifications\/unread-count$/, () => ({ unreadNotifications: 0, statusMessage: null })],
  ['GET', /^\/_h\/apis\/platform-chat-api\/v1\/get-user-conversations$/, () => ({ conversations: [], next_cursor: null })],
  ['GET', /^\/_h\/locale\/v1\/locales$/, () => ({ data: [{ locale: english, isEnabledForFullExperience: true, isEnabledForSignupAndLogin: true, isEnabledForInGameUgc: true }] })],
  ['GET', /^\/_h\/locale\/v1\/locales\/user-localization-locus-supported-locales$/, () => ({ signupAndLogin: english, generalExperience: english, ugc: english })],
  ['GET', /^\/_h\/apis\/(?:user-agreements\/v1\/agreements-resolution\/\w+|account-security-service\/v1\/prompt-assignments)$/, () => []],
  ['GET', /^\/_h\/apis\/(?:guac-v2\/v1\/bundles\/[\w-]+|rotating-client-service\/v1\/prelude\/latest)$/, () => ({})],
  ['POST', /^\/_h\/apis\/product-experimentation-platform\/v1\/projects\/\d+\/values$/, ({ body }) => ({
    layers: Object.fromEntries(Object.keys(body.layers ?? {}).slice(0, 200).map(name => [name, { parameters: {} }])),
  })],
  ['GET', /^\/_h\/apis\/product-experimentation-platform\/v1\/projects\/\d+\/layers\/[^/]+\/values$/, () => ({})],
  // The transactions page waits for this before it asks for its totals.
  ['GET', /^\/_h\/apis\/fiat-paid-access-service\/v1\/purchase\/check-by-user$/, () => ({ hasPurchases: false })],
  ['GET', /^\/_h\/apis\/subscriptions\/v2\/products$/, () => ({ productKeys: [], products: [] })],
  ['GET', /^\/_h\/apis\/subscriptions\/v2\/user\/subscriptions$/, () => ({ subscriptions: [], hasMore: false, cursor: null })],
  ['GET', /^\/_h\/users\/v1\/promotion-channels$/, () => ({ promotionChannelsVisibilityPrivacy: 'NoOne', facebook: null, twitter: null, youtube: null, twitch: null, guilded: null })],
  ['GET', /^\/_h\/auth\/v[12]\/metadata$/, () => ({ isUpdateUsernameEnabled: false, ftuxAvatarAssetMap: '', IsEmailUpsellAtLogoutEnabled: false })],
  ['GET', /^\/_h\/auth\/v1\/username\/change\/price$/, () => ({ priceInRobux: 0 })],
  ['GET', /^\/_h\/apis\/user-settings-api\/v[12]\/user-settings/, () => ({})],
  ['GET', /^\/_h\/apis\/test-pilot-api\/v1\/beta-programs$/, () => ({ betaPrograms: [] })],
  ['GET', /^\/_h\/apis\/parental-controls-api\/v1\/parental-controls\/get-linked-parents$/, () => ({ linkedParents: [] })],
  ['GET', /^\/v1\/users\/\d+\/boost-plus$/, () => ({ isBoostPlus: false })],
  ['GET', /^\/_h\/apis\/autocomplete-avatar\/v2\/suggest$/, () => ({ data: [] })],
  ['GET', /^\/_h\/apis\/captcha\/v1\/metadata$/, () => ({ funCaptchaPublicKeys: {} })],
  ['GET', /^\/_h\/friends\/v1\/my\/trusted-friends\/\d+\/status$/, () => ({ status: 'NotTrustedFriends' })],
  ['GET', /^\/_h\/groups\/v1\/groups\/search\/metadata$/, () => ({ SuggestedGroupKeywords: [], ShowFriendsGroupsSort: false })],
  ['GET', /^\/_h\/groups\/v1\/groups\/search(?:\/lookup)?$/, () => page()],
  ['GET', /^\/_h\/trades\/v[12]\/trades\/\w+$/, () => page()],
  ['GET', /^\/_h\/games\/v2\/users\/\d+\/(?:games|favorite\/games)$/, () => page()],
  ['POST', /^\/_h\/apis\/account-switcher\/v1\/getLoggedInUsersMetadata$/, () => ({ users: [] })],
]

// Roblox scripts that report usage, or ask for things this site doesn't have.
const REPORTS = /^\/_h\/(?:ecsv2\/|apis\/(?:experience-signals-ingest|beacon-api)\/|metrics\/v1\/(?:performance|games\/report-event))/
const MISSING = /^\/(?:_h\/lms\/recipe|v1\/economy\/boost-welcome|_h\/apis\/(?:subscriptions\/v2\/referrals|realtime-replay-api\/v1\/config|robuxbadge\/v1\/robuxbadge|credit-balance\/v1\/get-credit-balance-for-navigation|access-management\/v1\/upsell-feature-access|platform-chat-api\/v1\/(?:metadata|get-conversation-metadata)|marketplace-sales\/v1\/offers|marketplace-widgets\/v1\/widgets\/web))$/

// Returns { status, type, body } or nothing. `read` gives the request's JSON.
export async function fixedAnswer(method, pathname, read) {
  const json = (body, status = 200) => ({ status, type: 'application/json', body: JSON.stringify(body) })
  if (REPORTS.test(pathname)) return json({})
  if (method === 'GET' && MISSING.test(pathname)) return json({ errors: [{ code: 0, message: 'Not available on this server.' }] }, 404)
  if (method === 'GET' && /^\/js\/(?:utilities\/bundleVerifier|hsts)\.js$/.test(pathname)) return { status: 200, type: 'text/javascript', body: '' }
  for (const [verb, pattern, handler] of fixedRoutes) {
    const match = verb === method && pathname.match(pattern)
    if (match) return json(handler({ match, body: method === 'POST' ? await read() : {} }))
  }
}
