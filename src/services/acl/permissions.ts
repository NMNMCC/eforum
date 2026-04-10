export type PermissionScope = "global" | "local" | "both"

export interface PermissionDef {
  readonly key: string
  readonly scope: PermissionScope
}

const def = <K extends string>(
  key: K,
  scope: PermissionScope
): PermissionDef & {readonly key: K} => ({key, scope})

// ── Section permissions (local only) ──
export const S_READ = def("s_read", "local")
export const S_POST = def("s_post", "local")
export const S_REPLY = def("s_reply", "local")
export const S_EDIT = def("s_edit", "local")
export const S_DELETE = def("s_delete", "local")
export const S_VOTE = def("s_vote", "local")
export const S_REPORT = def("s_report", "local")
export const S_ATTACH = def("s_attach", "local")
export const S_SEARCH = def("s_search", "local")

// ── Moderator permissions (global + local) ──
export const M_EDIT = def("m_edit", "both")
export const M_DELETE = def("m_delete", "both")
export const M_LOCK = def("m_lock", "both")
export const M_PIN = def("m_pin", "both")
export const M_MOVE = def("m_move", "both")
export const M_REPORT = def("m_report", "both")
export const M_BAN = def("m_ban", "global")
export const M_WARN = def("m_warn", "global")

// ── Admin permissions (global only) ──
export const A_BOARD = def("a_board", "global")
export const A_SECTION = def("a_section", "global")
export const A_USER = def("a_user", "global")
export const A_BAN = def("a_ban", "global")
export const A_ROLE = def("a_role", "global")
export const A_GROUP = def("a_group", "global")
export const A_ANNOUNCE = def("a_announce", "global")
export const A_WORDS = def("a_words", "global")
export const A_AUDIT = def("a_audit", "global")

// ── User permissions (global only) ──
export const U_PROFILE = def("u_profile", "global")
export const U_AVATAR = def("u_avatar", "global")
export const U_SIG = def("u_sig", "global")
export const U_SEARCH = def("u_search", "global")

/** Registry of every permission — used for validation and iteration. */
export const PERMISSIONS = {
  s_read: S_READ,
  s_post: S_POST,
  s_reply: S_REPLY,
  s_edit: S_EDIT,
  s_delete: S_DELETE,
  s_vote: S_VOTE,
  s_report: S_REPORT,
  s_attach: S_ATTACH,
  s_search: S_SEARCH,
  m_edit: M_EDIT,
  m_delete: M_DELETE,
  m_lock: M_LOCK,
  m_pin: M_PIN,
  m_move: M_MOVE,
  m_report: M_REPORT,
  m_ban: M_BAN,
  m_warn: M_WARN,
  a_board: A_BOARD,
  a_section: A_SECTION,
  a_user: A_USER,
  a_ban: A_BAN,
  a_role: A_ROLE,
  a_group: A_GROUP,
  a_announce: A_ANNOUNCE,
  a_words: A_WORDS,
  a_audit: A_AUDIT,
  u_profile: U_PROFILE,
  u_avatar: U_AVATAR,
  u_sig: U_SIG,
  u_search: U_SEARCH,
} as const

export type Permission = keyof typeof PERMISSIONS

export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as Permission[]

export const isPermission = (value: string): value is Permission => value in PERMISSIONS

/** ACL three-state values */
export const ACL_ALLOW = 1 as const
export const ACL_DENY = 0 as const
export const ACL_NEVER = -1 as const

export type AclSetting = typeof ACL_ALLOW | typeof ACL_NEVER

/** Default role definitions for seeding */
export const DEFAULT_ROLES = {
  ROLE_USER_STANDARD: {
    type: "u_" as const,
    description: "Standard user permissions",
    permissions: ["u_profile", "u_avatar", "u_sig", "u_search"] as Permission[],
  },
  ROLE_SECTION_STANDARD: {
    type: "s_" as const,
    description: "Standard section permissions",
    permissions: [
      "s_read",
      "s_post",
      "s_reply",
      "s_edit",
      "s_delete",
      "s_vote",
      "s_report",
      "s_search",
    ] as Permission[],
  },
  ROLE_SECTION_READONLY: {
    type: "s_" as const,
    description: "Read-only section permissions",
    permissions: ["s_read", "s_search"] as Permission[],
  },
  ROLE_MOD_STANDARD: {
    type: "m_" as const,
    description: "Standard moderator permissions",
    permissions: ["m_edit", "m_delete", "m_lock", "m_pin", "m_report"] as Permission[],
  },
  ROLE_MOD_FULL: {
    type: "m_" as const,
    description: "Full moderator permissions",
    permissions: [
      "m_edit",
      "m_delete",
      "m_lock",
      "m_pin",
      "m_move",
      "m_report",
      "m_ban",
      "m_warn",
    ] as Permission[],
  },
  ROLE_ADMIN_STANDARD: {
    type: "a_" as const,
    description: "Standard admin permissions",
    permissions: [
      "a_board",
      "a_section",
      "a_user",
      "a_ban",
      "a_announce",
      "a_words",
      "a_audit",
    ] as Permission[],
  },
  ROLE_ADMIN_FULL: {
    type: "a_" as const,
    description: "Full admin permissions",
    permissions: [
      "a_board",
      "a_section",
      "a_user",
      "a_ban",
      "a_role",
      "a_group",
      "a_announce",
      "a_words",
      "a_audit",
    ] as Permission[],
  },
} as const
