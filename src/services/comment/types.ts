import type {CommentStatus} from "../../enums"

export interface CommentInfo {
  id: string
  postId: string
  userId: string
  parentId: string | null
  quoteId: string | null
  content: string
  floor: number
  status: CommentStatus
  voteScore: number
  createdAt: Date
  updatedAt: Date
  authorName: string
  authorAvatarUrl: string | null
}
