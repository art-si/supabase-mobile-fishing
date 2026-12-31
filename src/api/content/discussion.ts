import type { Comment, CommentPage } from '@/utils/shared/models'
import type { CommentAttempt } from '@/utils/content/comments'
import { read, write } from './repository'
import { sessionRequest } from '../account/session'
import {
  deleteSpotComment, saveSpotComment, spotComments,
  type SpotCommunitySummary, type SpotDiscussion
} from '../map/spot-community'

export type DiscussionItem = SpotDiscussion & { status?: Comment['status'] }
export interface CommentAccess {
  enabled: boolean
  review?: boolean
  read: boolean
  write: boolean
  reply: boolean
}
export function commentAccess(scope: 'posts' | 'spots') {
  return sessionRequest<CommentAccess>('/rest/v1/rpc/fishing_comment_access', { method: 'POST', data: { scope } }, false)
}

export async function discussionPage(target: string, cursor: string | null, userId: string): Promise<{
  items: DiscussionItem[]; next: string | null; total: number; summary?: SpotCommunitySummary
}> {
  if (target.startsWith('post:')) {
    const page = await read<CommentPage>('comments', { id: target.slice(5), cursor })
    return { ...page, items: page.items.map(item => ({
      ...item, media: item.media ?? [], own: !!userId && item.author?.id === userId,
      reply_to_id: item.reply_to_id ?? null, reply_to: item.reply_to ?? null
    })) }
  }
  const page = await spotComments(target, cursor)
  return { ...page, total: page.summary.comments, next: page.next ?? null }
}

export function publishComment(target: string, attempt: CommentAttempt) {
  if (target.startsWith('post:')) return write('comment', { ...attempt, post_id: target.slice(5) })
  return saveSpotComment(target, attempt.id, attempt.body, attempt.reply_to_id, attempt.media)
}

export async function removeComment(target: string, id: string) {
  if (!target.startsWith('post:')) return deleteSpotComment(target, id)
  await write('delete_comment', { id, post_id: target.slice(5) })
}
