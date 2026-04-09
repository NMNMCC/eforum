import type {Role} from "../../enums"

export interface UserRole {
  id: string
  userId: string
  role: Role
  sectionId: string | null
}
