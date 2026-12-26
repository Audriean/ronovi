import { all, get } from './db.mjs'
import { logout } from './accounts.mjs'
import { catalogApi, thumbnails } from './catalog.mjs'
import { messageRoutes } from './messages.mjs'
import { socialRoutes } from './social.mjs'
import { isOnline } from './profile.mjs'
import { fixedRoutes } from './fixed.mjs'
import { page, publicUser } from './shapes.mjs'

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
const reported = new Set()

const routes = [
  ...socialRoutes,
  ...messageRoutes,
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
  ['GET', /^\/_h\/apis\/transaction-records\/v1\/users\/\d+\/transactions$/, ({ user, query }) => {
    if (!user) return
    const kind = { csadjustment: 'adjustment', purchase: 'purchase' }[query.get('transactionType')?.toLowerCase()]
    return page(!kind ? [] : all('SELECT * FROM transactions WHERE userId = ? AND kind = ? ORDER BY id DESC LIMIT 100', user.id, kind).map(t => ({
      id: t.id, idHash: t.id.toString(16).padStart(8, '0'), transactionType: kind === 'purchase' ? 'Purchase' : 'CS Adjustment', created: new Date(t.createdAt).toISOString(), isPending: false,
      agent: { id: 0, type: 'User', name: 'Rovix' }, details: { name: t.description }, currency: { amount: t.amount, type: 'Robux' }, purchaseToken: null,
    })))
  }],
  ['GET', /^\/_h\/apis\/transaction-records\/v1\/users\/\d+\/transaction-types$/, ({ user }) => {
    if (!user) return
    const has = kind => !!get('SELECT id FROM transactions WHERE userId = ? AND kind = ? LIMIT 1', user.id, kind)
    return { HasPurchase: has('purchase'), HasSale: false, HasCurrencyPurchase: false, HasPremiumStipend: false, HasPendingRobux: false, HasCSAdjustment: has('adjustment') }
  }],
  ['GET', /^\/_h\/apis\/transaction-records\/v1\/users\/\d+\/transaction-totals$/, ({ user, query }) => {
    if (!user) return
    const days = { Day: 1, Week: 7, Month: 30, Year: 365 }[query.get('timeFrame')]
    const sums = get(`SELECT COALESCE(SUM(MAX(amount, 0)), 0) AS incoming, COALESCE(SUM(MIN(amount, 0)), 0) AS outgoing, COALESCE(SUM(CASE WHEN kind = 'purchase' THEN amount END), 0) AS purchases
      FROM transactions WHERE userId = ? AND createdAt >= ?`, user.id, days ? Date.now() - days * 86400000 : 0)
    return { salesTotal: 0, purchasesTotal: sums.purchases, currencyPurchasesTotal: 0, premiumStipendsTotal: 0, groupPayoutsTotal: 0, pendingRobuxTotal: 0, csAdjustmentTotal: sums.incoming + sums.outgoing - sums.purchases, incomingRobuxTotal: sums.incoming, outgoingRobuxTotal: sums.outgoing }
  }],
  ['POST', /^\/_h\/apis\/user-profile-api\/v1\/user\/profiles\/get-profiles$/, ({ body }) => ({
    profileDetails: (Array.isArray(body.userIds) ? body.userIds : []).slice(0, 100).map(Number).filter(Number.isSafeInteger)
      .map(id => get('SELECT * FROM users WHERE id = ?', id)).filter(Boolean)
      .map(u => ({ userId: u.id, names: { combinedName: u.displayName, username: u.username, displayName: u.displayName, alias: '', contactName: '', platformName: '' }, isVerified: !!u.verified, isDeleted: false, platformProfileId: '' })),
  })],
  ['POST', /^\/_h\/thumbnails\/v1\/batch$/, async ({ body, user }) => ({ data: await thumbnails(!Array.isArray(body) ? [] : user ? body : body.map(item => ({ ...item, type: 'Signed out' }))) })],
  ['GET', /^\/_h\/thumbnails\/v1\/(users\/[\w-]+|assets|games\/icons|places\/gameicons|groups\/icons|bundles\/thumbnails|badges\/icons)$/, async ({ query, match, user }) => {
    const type = match[1].startsWith('users/') ? match[1].slice(6) : user && { assets: 'Asset', 'bundles/thumbnails': 'BundleThumbnail' }[match[1]]
    const ids = [...query.entries()].filter(([key]) => /ids(\[\])?$/i.test(key)).flatMap(([, value]) => value.split(','))
    return { data: await thumbnails(ids.map(targetId => ({ targetId, type, size: query.get('size') }))) }
  }],
  ['GET', /^\/_h\/apis\/games-autocomplete\/v1\/get-suggestion\/(.+)$/, ({ match }) => ({ prefix: match[1], algorithmName: 'site', entries: [] })],
  ['POST', /^\/_h\/presence\/v1\/presence\/users$/, ({ body }) => ({
    userPresences: (Array.isArray(body.userIds) ? body.userIds : []).slice(0, 100).map(userId => ({ userPresenceType: Number(isOnline(Number(userId) || 0)), lastLocation: 'Website', placeId: null, rootPlaceId: null, gameId: null, universeId: null, userId })),
  })],
  ['GET', /^\/_h\/users\/v1\/gender$/, ({ user }) => user && { gender: user.gender }],
  ['GET', /^\/_h\/users\/v1\/birthdate$/, ({ user }) => {
    if (!user) return
    const [birthYear, birthMonth, birthDay] = user.birthday.split('-').map(Number)
    return { birthMonth, birthDay, birthYear }
  }],
  ...fixedRoutes,
]

export async function siteApi(context) {
  const fromCatalog = await catalogApi(context)
  if (fromCatalog) return fromCatalog.result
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
