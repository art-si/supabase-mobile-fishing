import type { Comment } from '../shared/models'
import { isPublished } from './moderation'

export const commentPlaceholder = '分享钓鱼经验'

export function commentReceipt(reply: boolean, review: boolean, item?: Pick<Comment, 'status'>) {
  const label = reply ? '回复' : '评论'
  if (item && isPublished(item.status)) return label + '已发表'
  if (item?.status === 'pending' || (review && !item)) return label + '已提交，审核通过后展示'
  return label + '已提交'
}

export interface CommentAttempt {
  id: string
  post_id: string
  body: string
  reply_to_id: string | null
  media: { id: string }[]
}
/** An unchanged retry has the same command identity; editing never silently reuses it. */
export function commentAttempt(
  previous: CommentAttempt | undefined,
  post: string,
  body: string,
  reply: string | null,
  newId: () => string,
  media: readonly {id:string}[] = []
): CommentAttempt {
  const text = body.trim()
  const attachments=media.map(asset=>({id:asset.id}))
  if (previous?.post_id === post && previous.body === text && previous.reply_to_id === reply && JSON.stringify(previous.media||[])===JSON.stringify(attachments))
    return previous
  return { id: newId(), post_id: post, body: text, reply_to_id: reply, media:attachments }
}
export function mergeComments(existing: Comment[], older: Comment[]) {
  const ids = new Set(existing.map((item) => item.id))
  return [...existing, ...older.filter((item) => !ids.has(item.id))]
}

/** Keep a reply readable even when its parent is deleted or on another page. */
export function commentThreads<T extends { id: string; reply_to_id?: string | null; reply_to?: unknown }>(items: T[]) {
  const index = new Map(items.map(item => [item.id, item]))
  const threads = new Map<string, { root: T; replies: T[] }>()
  for (const item of items) {
    let root = item
    const seen = new Set([item.id])
    while (root.reply_to && root.reply_to_id) {
      const parent = index.get(root.reply_to_id)
      if (!parent || seen.has(parent.id)) break
      seen.add(parent.id)
      root = parent
    }
    if (!threads.has(root.id)) threads.set(root.id, { root, replies: [] })
    if (item !== root) threads.get(root.id)!.replies.push(item)
  }
  return [...threads.values()]
}
