import type {PointAction} from "../../enums"

export interface PointBalance {
  userId: string
  totalPoints: number
  level: number
}

export interface PointTransaction {
  id: string
  action: PointAction
  points: number
  referenceId: string | null
  createdAt: number
}

export interface BadgeInfo {
  id: string
  name: string
  description: string | null
  icon: string | null
  awardedAt?: number
}
