export const publicUser = user => ({ id: user.id, name: user.username, displayName: user.displayName, hasVerifiedBadge: !!user.verified })
export const page = (data = []) => ({ previousPageCursor: null, nextPageCursor: null, data })
