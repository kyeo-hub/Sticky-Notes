// Note data model
// Note {
//   id: string        // nanoid
//   title: string
//   content: string
//   categoryId: string | null
//   color: string     // hex, e.g. "#fef08a"
//   pinned: boolean
//   createdAt: string // ISO 8601
//   updatedAt: string // ISO 8601
// }

// Category data model
// Category {
//   id: string
//   name: string
//   color: string
// }

const DEFAULT_COLORS = ['#fef08a', '#bbf7d0', '#bfdbfe', '#fecaca', '#e9d5ff', '#fed7aa'];

const NOTE_COLORS = DEFAULT_COLORS;

module.exports = { NOTE_COLORS };
