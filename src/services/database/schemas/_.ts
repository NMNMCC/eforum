import {sql} from "drizzle-orm"
import {customType, integer} from "drizzle-orm/sqlite-core"
import {parse, stringify} from "uuid"

/**
 * UUID stored as a 16-byte BLOB instead of 36-char TEXT.
 * Saves ~55% storage per column and keeps indexes compact.
 * Transparently converts to/from string at the driver boundary.
 */
export const uuid = customType<{data: string; jsonData: string; driverData: Uint8Array}>({
  dataType: () => "blob",
  toDriver: value => parse(value),
  fromDriver: value => stringify(value),
  fromJson: value => {
    if (!value) return null as any
    const matches = (value as string).match(/.{2}/g)
    return matches ? stringify(new Uint8Array(matches.map(b => parseInt(b, 16)))) : (null as any)
  },
})

/** Reusable created/updated timestamp columns — spread into table definitions: `{ ...audition }`. */
export const audition = {
  createdAt: integer("created_at", {mode: "timestamp_ms"})
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .notNull(),
  updatedAt: integer("updated_at", {mode: "timestamp_ms"})
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
}
