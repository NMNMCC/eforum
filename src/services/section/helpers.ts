import type {SectionInfo, SectionTree} from "./types"

export const buildTree = (flat: SectionInfo[]): SectionTree[] => {
  const map = new Map<string, SectionTree>()
  const roots: SectionTree[] = []

  for (const s of flat) {
    map.set(s.id, {...s, children: []})
  }

  for (const node of map.values()) {
    if (node.parentId && map.has(node.parentId)) {
      map.get(node.parentId)!.children.push(node)
    } else {
      roots.push(node)
    }
  }

  return roots
}
