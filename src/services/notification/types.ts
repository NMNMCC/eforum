import type {NotificationType} from "../../enums"

export interface NotificationInfo {
  id: string
  type: NotificationType
  actorId: string | null
  target: string | null
  targetId: string | null
  content: string
  isRead: boolean
  createdAt: number
}
