import {Effect} from "effect"
import {expect, layer} from "@effect/vitest"

import {Section, SectionError} from "../../src/services/section"
import {SectionTestLayer} from "../helpers"

layer(SectionTestLayer)("Section service", it => {
  it.effect("creates a section and returns its id", () =>
    Effect.gen(function* () {
      const section = yield* Section
      const result = yield* section.create({name: "General Discussion"})
      expect(result.id).toBeDefined()
      expect(typeof result.id).toBe("string")
    })
  )

  it.effect("creates a child section with parentId", () =>
    Effect.gen(function* () {
      const section = yield* Section
      const parent = yield* section.create({name: "Parent"})
      const child = yield* section.create({name: "Child", parentId: parent.id})
      const fetched = yield* section.get(child.id)
      expect(fetched.parentId).toBe(parent.id)
    })
  )

  it.effect("gets a section by id", () =>
    Effect.gen(function* () {
      const section = yield* Section
      const created = yield* section.create({name: "Fetch Me", description: "desc", sortOrder: 5})
      const fetched = yield* section.get(created.id)
      expect(fetched.name).toBe("Fetch Me")
      expect(fetched.description).toBe("desc")
      expect(fetched.sortOrder).toBe(5)
    })
  )

  it.effect("get returns SectionError for nonexistent id", () =>
    Effect.gen(function* () {
      const section = yield* Section
      const result = yield* section.get("00000000-0000-0000-0000-000000000000").pipe(Effect.flip)
      expect(result).toBeInstanceOf(SectionError)
      expect((result as SectionError).reason).toBe("not_found")
    })
  )

  it.effect("lists sections including created ones", () =>
    Effect.gen(function* () {
      const section = yield* Section
      const created = yield* section.create({name: `list-test-${Date.now()}`})
      const list = yield* section.list()
      expect(list.some(s => s.id === created.id)).toBe(true)
    })
  )

  it.effect("builds a tree with parent-child relationships", () =>
    Effect.gen(function* () {
      const section = yield* Section
      const parent = yield* section.create({name: `tree-parent-${Date.now()}`})
      yield* section.create({name: `tree-child-${Date.now()}`, parentId: parent.id})
      const tree = yield* section.tree()
      const parentNode = tree.find(s => s.id === parent.id)
      expect(parentNode).toBeDefined()
      expect(parentNode!.children.length).toBeGreaterThanOrEqual(1)
    })
  )

  it.effect("updates a section", () =>
    Effect.gen(function* () {
      const section = yield* Section
      const created = yield* section.create({name: "Before"})
      yield* section.update(created.id, {name: "After", description: "updated"})
      const fetched = yield* section.get(created.id)
      expect(fetched.name).toBe("After")
      expect(fetched.description).toBe("updated")
    })
  )

  it.effect("update returns SectionError for nonexistent id", () =>
    Effect.gen(function* () {
      const section = yield* Section
      const result = yield* section
        .update("00000000-0000-0000-0000-000000000000", {name: "x"})
        .pipe(Effect.flip)
      expect(result).toBeInstanceOf(SectionError)
    })
  )

  it.effect("removes a section", () =>
    Effect.gen(function* () {
      const section = yield* Section
      const created = yield* section.create({name: "To Remove"})
      yield* section.remove(created.id)
      const result = yield* section.get(created.id).pipe(Effect.flip)
      expect(result).toBeInstanceOf(SectionError)
    })
  )

  it.effect("remove returns SectionError for nonexistent id", () =>
    Effect.gen(function* () {
      const section = yield* Section
      const result = yield* section.remove("00000000-0000-0000-0000-000000000000").pipe(Effect.flip)
      expect(result).toBeInstanceOf(SectionError)
    })
  )
})
