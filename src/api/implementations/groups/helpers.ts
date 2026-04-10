export const mapSection = (s: {
  id: string
  parentId: string | null
  name: string
  description: string | null
  sortOrder: number
  rules: string | null
  postCount: number
}) => ({
  id: s.id,
  name: s.name,
  description: s.description,
  parentId: s.parentId,
  sortOrder: s.sortOrder,
  rules: s.rules,
  postCount: s.postCount,
  createdAt: 0,
})
