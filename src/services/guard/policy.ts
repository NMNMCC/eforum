/**
 * Static permission policy — defines what each role can do.
 *
 * Values:
 *   true      — always allowed
 *   false     — never allowed
 *   "own"     — allowed only on own content
 *   "section" — allowed in sections where the user is a moderator
 */
export const Policy = {
  admin: {
    post: {
      create: true,
      read: true,
      update: true,
      remove: true,
      pin: true,
      lock: true,
      unlock: true,
      unpin: true,
    },
    comment: {create: true, read: true, update: true, remove: true},
    section: {create: true, read: true, update: true, remove: true},
    report: {read: true, resolve: true},
    user: {read: true, ban: true, assign_role: true},
    config: {read: true, update: true},
    announcement: {read: true, create: true},
    banned_word: {read: true, create: true, remove: true},
    audit: {read: true},
    stats: {read: true},
  },
  moderator: {
    post: {
      create: true,
      read: true,
      update: "section",
      remove: "section",
      pin: "section",
      lock: "section",
      unlock: "section",
      unpin: "section",
    },
    comment: {create: true, read: true, update: "section", remove: "section"},
    section: {read: true},
    report: {read: "section", resolve: "section"},
  },
  user: {
    post: {create: true, read: true, update: "own", remove: "own"},
    comment: {create: true, read: true, update: "own", remove: "own"},
    section: {read: true},
    report: {create: true},
    announcement: {read: true},
  },
} as const
