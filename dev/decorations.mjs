import { run } from './db.mjs'
import { ApiError } from './http.mjs'
import { effect, frame, plate } from './public/brand/decorations.js'

// What a player shows on their profile. An item that is no longer on the list counts as none.
export const frameOf = user => frame(user.frameId)
export const plateOf = user => plate(user.plateId)
export const effectOf = user => effect(user.effectId)

export function saveDecorations(user, body) {
  const chosen = [['frame', frame], ['plate', plate], ['effect', effect]].map(([name, find]) => {
    const id = body[name] ?? null
    if (id !== null && !find(id)) throw new ApiError(400, 'That decoration is not available.')
    return id
  })
  run('UPDATE users SET frameId = ?, plateId = ?, effectId = ? WHERE id = ?', ...chosen, user.id)
  return { frame: frame(chosen[0]), plate: plate(chosen[1]), effect: effect(chosen[2]) }
}
