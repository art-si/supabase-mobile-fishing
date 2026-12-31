import type { Audience, ContentStatus, Media, Post, Profile } from '../shared/models'
export type ReviewType = 'post' | 'spot' | 'comment'
export type ReviewDecision = 'published' | 'rejected' | 'hidden'
export interface ReviewCursor {
  created_at: string
  id: string
  type: ReviewType
}
export interface ReviewSummary {
  is_update?: boolean
  id: string
  type: ReviewType
  title: string
  author: Profile
  audience: Audience
  created_at: string
}
export interface ReviewItem extends ReviewSummary {
  current?: ReviewItem
  body: string
  revision: number
  status: ContentStatus
  details: Record<string, string>
  media: Media[]
}
export interface ReviewQueue {
  items: ReviewSummary[]
  next: ReviewCursor | null
}
export interface OwnReviewStatus {
  status: ContentStatus
  reason: string
}
export const reviewLabels = {
  pending: '待审核',
  published: '已通过审核',
  rejected: '审核未通过',
  hidden: '暂时隐藏',
  deleted: '已删除'
}

// Spot discussions and legacy comment responses omit status for visible rows.
export function isPublished(status?: ContentStatus) {
  return status === undefined || status === 'published'
}

export function postReviewLabel(post: Pick<Post, 'status' | 'content_update'>) {
  if (!isPublished(post.status)) return reviewLabels[post.status]
  if (post.content_update) return post.content_update.status === 'pending' ? '修改待审核' : '修改未通过审核'
  return ''
}

export const decisionLabels: Record<ReviewDecision, string> = {
  published: '通过审核',
  rejected: '退回内容',
  hidden: '隐藏内容'
}
