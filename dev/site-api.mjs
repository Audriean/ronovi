import { randomUUID } from 'node:crypto'
import { all, get } from './db.mjs'
import { logout } from './accounts.mjs'
import { socialRoutes } from './social.mjs'
import { page, publicUser } from './shapes.mjs'

const english = { id: 1, locale: 'en_us', name: 'English(US)', nativeName: 'English', language: { id: 41, name: 'English', nativeName: 'English', languageCode: 'en' } }
const settings = user => ({
  ChangeUsernameEnabled: false, IsAdmin: false, UserId: user.id, Name: user.username, DisplayName: user.displayName, IsEmailOnFile: false, IsEmailVerified: false, IsPhoneFeatureEnabled: false,
  RobuxRemainingForUsernameChange: 0, PreviousUserNames: '', UseSuperSafePrivacyMode: false, IsAppChatSettingEnabled: false, IsGameChatSettingEnabled: false, IsParentalSpendControlsEnabled: false,
  IsSetPasswordNotificationEnabled: false, ChangePasswordRequiresTwoStepVerification: false, ChangeEmailRequiresTwoStepVerification: false, UserEmail: null, UserEmailMasked: true, UserEmailVerified: false,
  CanHideInventory: false, CanTrade: false, MissingParentEmail: false, IsUpdateEmailSectionShown: false, IsUnder13UpdateEmailMessageSectionShown: false, IsUserConnectedToFacebook: false, IsTwoStepToggleEnabled: false,
  AgeBracket: 0, UserAbove13: true, ClientIpAddress: '', AccountAgeInDays: Math.floor((Date.now() - user.createdAt) / 86400000), IsPremium: false, IsBcRenewalMembership: false, PremiumFeatureId: null, HasCurrencyOperationError: false,
  CurrencyOperationErrorMessage: null, Tab: null, ChangePassword: false, IsAccountPinEnabled: false, IsAccountRestrictionsFeatureEnabled: false, IsAccountRestrictionsSettingEnabled: false, IsAccountSettingsSocialNetworksV2Enabled: false,
  IsUiBootstrapModalV2Enabled: true, IsDateTimeI18nPickerEnabled: true, InApp: false, HasFreeNameChange: false, IsAgeDownEnabled: false, IsDisplayNamesEnabled: true, IsBirthdateLocked: true, IsDiscordLinked: !!user.discordId,
  MyAccountSecurityModel: { IsEmailSet: false, IsEmailVerified: false, IsTwoStepEnabled: false, ShowSignOutFromAllSessions: false, TwoStepVerificationViewModel: { UserId: user.id, IsEnabled: false, CodeLength: 6, ValidCodeCharacters: null } },
  ApiProxyDomain: null, AccountSettingsApiDomain: null, AuthDomain: null,
})
const placeholder = type => `/brand/placeholder-${{ GameThumbnail: 'wide', Avatar: 'avatar' }[type] ?? 'square'}.png`
const reported = new Set()

const routes = [
  ...socialRoutes,
  ['POST', /^\/_h\/auth\/v2\/logout$/, ({ req, res }) => logout(req, res)],
  ['GET', /^\/_h\/users\/v1\/users\/authenticated$/, ({ user }) => user ? publicUser(user) : undefined],
  ['GET', /^\/_h\/users\/v1\/users\/(\d+)$/, ({ match }) => {
    const found = get('SELECT * FROM users WHERE id = ?', Number(match[1]))
    return found && { ...publicUser(found), description: found.about, created: new Date(found.createdAt).toISOString(), isBanned: false, externalAppDisplayName: null }
  }],
  ['POST', /^\/_h\/users\/v1\/users$/, ({ body }) => ({
    data: (Array.isArray(body.userIds) ? body.userIds : []).slice(0, 100).filter(Number.isSafeInteger)
      .map(id => get('SELECT * FROM users WHERE id = ?', id)).filter(Boolean).map(publicUser),
  })],
  ['GET', /^\/my\/settings\/json$/, ({ user }) => user && settings(user)],
  ['GET', /^\/_h\/economy\/v1\/users\/\d+\/currency$/, ({ user }) => user && { robux: user.credits }],
  // Every balance change on this server comes from staff, which the page files under adjustments.
  ['GET', /^\/_h\/apis\/transaction-records\/v1\/users\/\d+\/transactions$/, ({ user, query }) => user && page(query.get('transactionType')?.toLowerCase() !== 'csadjustment' ? []
    : all('SELECT * FROM transactions WHERE userId = ? ORDER BY id DESC LIMIT 100', user.id).map(t => ({
      id: t.id, idHash: t.id.toString(16).padStart(8, '0'), transactionType: 'CS Adjustment', created: new Date(t.createdAt).toISOString(), isPending: false,
      agent: { id: 0, type: 'User', name: 'Rovix' }, details: { name: t.description }, currency: { amount: t.amount, type: 'Robux' }, purchaseToken: null,
    })))],
  ['GET', /^\/_h\/apis\/transaction-records\/v1\/users\/\d+\/transaction-types$/, ({ user }) => user && {
    HasPurchase: false, HasSale: false, HasCurrencyPurchase: false, HasPremiumStipend: false, HasPendingRobux: false,
    HasCSAdjustment: !!get('SELECT id FROM transactions WHERE userId = ? LIMIT 1', user.id),
  }],
  ['GET', /^\/_h\/apis\/transaction-records\/v1\/users\/\d+\/transaction-totals$/, ({ user, query }) => {
    if (!user) return
    const days = { Day: 1, Week: 7, Month: 30, Year: 365 }[query.get('timeFrame')]
    const sums = get('SELECT COALESCE(SUM(MAX(amount, 0)), 0) AS incoming, COALESCE(SUM(MIN(amount, 0)), 0) AS outgoing FROM transactions WHERE userId = ? AND createdAt >= ?', user.id, days ? Date.now() - days * 86400000 : 0)
    return { salesTotal: 0, purchasesTotal: 0, currencyPurchasesTotal: 0, premiumStipendsTotal: 0, groupPayoutsTotal: 0, pendingRobuxTotal: 0, csAdjustmentTotal: sums.incoming + sums.outgoing, incomingRobuxTotal: sums.incoming, outgoingRobuxTotal: sums.outgoing }
  }],

  ['POST', /^\/_h\/apis\/user-profile-api\/v1\/user\/profiles\/get-profiles$/, ({ body }) => ({
    profileDetails: (Array.isArray(body.userIds) ? body.userIds : []).slice(0, 100).map(Number).filter(Number.isSafeInteger)
      .map(id => get('SELECT * FROM users WHERE id = ?', id)).filter(Boolean)
      .map(u => ({ userId: u.id, names: { combinedName: u.displayName, username: u.username, displayName: u.displayName, alias: '', contactName: '', platformName: '' }, isVerified: !!u.verified, isDeleted: false, platformProfileId: '' })),
  })],

  ['POST', /^\/_h\/thumbnails\/v1\/batch$/, ({ body }) => ({
    data: (Array.isArray(body) ? body : []).slice(0, 100).map(item => ({
      requestId: item?.requestId ?? null, errorCode: 0, errorMessage: '', targetId: Number(item?.targetId) || 0, state: 'Completed', imageUrl: placeholder(item?.type), version: 'TN3',
    })),
  })],
  ['GET', /^\/_h\/thumbnails\/v1\/(?:users\/[\w-]+|assets|games\/icons|places\/gameicons|groups\/icons|bundles\/thumbnails|badges\/icons)$/, ({ query }) => ({
    data: [...query.entries()].filter(([key]) => /ids$/i.test(key)).flatMap(([, ids]) => ids.split(',')).slice(0, 100).map(id => ({ targetId: Number(id) || 0, state: 'Completed', imageUrl: placeholder(), version: 'TN3' })),
  })],
  ['GET', /^\/_h\/metrics\/v1\/thumbnails\/metadata$/, () => ({})],

  ['GET', /^\/_h\/apis\/games-autocomplete\/v1\/get-suggestion\/(.+)$/, ({ match }) => ({ prefix: match[1], algorithmName: 'site', entries: [] })],

  // Stubs: empty results in the shape the page scripts expect.
  ['POST', /^\/_h\/apis\/discovery-api\/omni-recommendation$/, () => ({
    pageType: 'Home', requestId: randomUUID(), sortsRefreshInterval: 300, isSessionExpired: false, isPartialFeed: false, globalLayoutData: {}, sorts: [],
    contentMetadata: { Game: {}, CatalogAsset: {}, CatalogBundle: {}, RecommendedFriend: {}, GameCoPlay: {} }, nextPageToken: '',
  })],
  ['GET', /^\/_h\/apis\/explore-api\/v1\/get-sorts$/, () => ({ sorts: [], nextSortsPageToken: '' })],
  ['GET', /^\/_h\/catalog\/v2\/search\/items\/details$/, () => page()],
  ['GET', /^\/_h\/catalog\/v1\/catalog\/metadata$/, () => ({ numberOfCatalogItemsToDisplayOnSplash: 0, isCatalogSortsFromApiEnabled: false, is3dInEachItemCardEnabled: false, timeoutOn3dThumbnailRequestInMs: 0, isPremiumPriceOnItemTilesEnabled: false, isPremiumIconOnItemTilesEnabled: false, isPremiumSortEnabled: false })],
  ['GET', /^\/_h\/catalog\/v1\/search\/navigation-menu-items$/, () => ({
    defaultGearSubcategory: null, defaultCategory: 1, defaultCategoryIdForRecommendedSearch: 1, defaultCreator: 0, defaultCurrency: 0, defaultSortType: 0, defaultSortAggregation: 5,
    categoriesWithCreator: [], robloxUserId: 1, robloxUserName: 'Rovix', gearSubcategory: null, allCategories: null, freeFilter: null, customRobuxFilter: null, robuxFilter: null,
    categories: [{ category: 'All', assetTypeIds: [], bundleTypeIds: [], categoryId: 1, name: 'All', orderIndex: 1, subcategories: [], isSearchable: true }],
    sortMenu: { sortOptions: [{ sortType: 0, sortOrder: 2, name: 'Relevance', isSelected: false, hasSubMenu: false, isPriceRelated: false }], sortAggregations: [] },
    creatorFilters: [], priceFilters: [], salesTypeFilters: [], unavailableFilters: [],
  })],
  ['GET', /^\/_h\/privatemessages\/v1\/messages$/, () => ({ collection: [], totalCollectionSize: 0, totalPages: 0, pageNumber: 0 })],
  ['GET', /^\/_h\/privatemessages\/v1\/announcements(?:\/metadata)?$/, () => ({ collection: [], totalCollectionSize: 0, numOfAnnouncements: 0 })],
  ['GET', /^\/_h\/inventory\/v2\/users\/\d+\/inventory/, () => page()],
  ['GET', /^\/_h\/groups\/v1\/users\/\d+\/groups\/roles$/, () => ({ data: [] })],
  ['GET', /^\/_h\/trades\/v1\/trades\/inbound\/count$/, () => ({ count: 0 })],
  ['GET', /^\/_h\/privatemessages\/v1\/messages\/unread\/count$/, () => ({ count: 0 })],
  ['GET', /^\/_h\/notifications\/v2\/stream-notifications\/unread-count$/, () => ({ unreadNotifications: 0, statusMessage: null })],
  ['GET', /^\/_h\/apis\/platform-chat-api\/v1\/get-user-conversations$/, () => ({ conversations: [], next_cursor: null })],
  ['POST', /^\/_h\/presence\/v1\/presence\/users$/, ({ body }) => ({
    userPresences: (Array.isArray(body.userIds) ? body.userIds : []).slice(0, 100).map(userId => ({ userPresenceType: 0, lastLocation: 'Website', placeId: null, rootPlaceId: null, gameId: null, universeId: null, userId })),
  })],
  ['GET', /^\/_h\/locale\/v1\/locales$/, () => ({ data: [{ locale: english, isEnabledForFullExperience: true, isEnabledForSignupAndLogin: true, isEnabledForInGameUgc: true }] })],
  ['GET', /^\/_h\/locale\/v1\/locales\/user-localization-locus-supported-locales$/, () => ({ signupAndLogin: english, generalExperience: english, ugc: english })],
  ['GET', /^\/_h\/apis\/(?:user-agreements\/v1\/agreements-resolution\/\w+|account-security-service\/v1\/prompt-assignments)$/, () => []],
  ['GET', /^\/_h\/apis\/(?:guac-v2\/v1\/bundles\/[\w-]+|rotating-client-service\/v1\/prelude\/latest)$/, () => ({})],
  ['POST', /^\/_h\/apis\/product-experimentation-platform\/v1\/projects\/\d+\/values$/, ({ body }) => ({
    layers: Object.fromEntries(Object.keys(body.layers ?? {}).slice(0, 200).map(name => [name, { parameters: {} }])),
  })],
  ['GET', /^\/_h\/apis\/product-experimentation-platform\/v1\/projects\/\d+\/layers\/[^/]+\/values$/, () => ({})],
  ['GET', /^\/_h\/apis\/subscriptions\/v2\/products$/, () => ({ productKeys: [], products: [] })],
  ['GET', /^\/_h\/apis\/subscriptions\/v2\/user\/subscriptions$/, () => ({ subscriptions: [], hasMore: false, cursor: null })],
  ['GET', /^\/_h\/users\/v1\/gender$/, ({ user }) => user && { gender: user.gender }],
  ['GET', /^\/_h\/users\/v1\/birthdate$/, ({ user }) => {
    if (!user) return
    const [birthYear, birthMonth, birthDay] = user.birthday.split('-').map(Number)
    return { birthMonth, birthDay, birthYear }
  }],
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
  ['GET', /^\/_h\/(?:catalog|inventory)\/v1\/(?:favorites\/)?users\/\d+\/favorites\/\d+\/assets$/, () => page()],
  ['POST', /^\/_h\/apis\/account-switcher\/v1\/getLoggedInUsersMetadata$/, () => ({ users: [] })],
]

export function siteApi(context) {
  const { method, pathname } = context
  for (const [verb, pattern, handler] of routes) {
    const match = verb === method && pathname.match(pattern)
    if (match) return handler({ ...context, match })
  }
  const id = `${method} ${pathname}`
  if (process.env.RONOVI_TRACE && !reported.has(id)) {
    reported.add(id)
    console.log('unhandled', id)
  }
}
