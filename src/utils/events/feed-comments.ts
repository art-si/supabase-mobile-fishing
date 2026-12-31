import type { InjectionKey } from 'vue'
import type { Post } from '@/utils/shared/models'

export type FeedComments = { post: Post; onCount: (value: number) => void }
export const feedCommentsKey: InjectionKey<(request: FeedComments) => void> = Symbol('feed-comments')
