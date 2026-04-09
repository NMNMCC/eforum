import type {ModerationAction, ReportStatus, ReportTarget} from "../../enums"

export interface ReportInfo {
  id: string
  reporterId: string
  reporterName: string
  target: ReportTarget
  targetId: string
  reason: string
  status: ReportStatus
  resolvedBy: string | null
  resolvedAt: number | null
  createdAt: number
}

export interface ModerationLogInfo {
  id: string
  actorId: string
  action: ModerationAction
  target: string
  targetId: string
  reason: string | null
  createdAt: number
}
