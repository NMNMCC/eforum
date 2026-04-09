import type {PostStatus} from "../../enums"

export interface PostInfo {
  id: string
  userId: string
  sectionId: string
  title: string
  status: PostStatus
  isPinned: boolean
  voteScore: number
  commentCount: number
  viewCount: number
  createdAt: Date
  updatedAt: Date
  authorName: string
}

export interface PostDetail extends PostInfo {
  content: string
  lastReplyAt: number | null
  authorAvatarUrl: string | null
  sectionName: string
  tags: Array<{id: string; name: string}>
}

export interface DraftInfo {
  id: string
  sectionId: string | null
  title: string | null
  content: string | null
  updatedAt: Date
}
