export interface SectionInfo {
  id: string
  parentId: string | null
  name: string
  description: string | null
  sortOrder: number
  rules: string | null
  postCount: number
}

export interface SectionTree extends SectionInfo {
  children: SectionTree[]
}
