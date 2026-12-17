export type PieceGroup = 'Bricks' | 'Plates' | 'Specialty'
export type PieceKind = 'box' | 'corner' | 'slope'

export interface PieceDef {
  id: string
  label: string
  group: PieceGroup
  supercategory: 'brick' | 'plate' | 'slope'
  kind: PieceKind
  studsX: number
  studsZ: number
  /** Body height in millimetres, excluding studs. */
  height: number
}

const BRICK_H = 9.6
const PLATE_H = 3.2

function brick(id: string, label: string, studsX: number, studsZ: number): PieceDef {
  return {
    id,
    label,
    group: 'Bricks',
    supercategory: 'brick',
    kind: 'box',
    studsX,
    studsZ,
    height: BRICK_H,
  }
}

function plate(id: string, label: string, studsX: number, studsZ: number): PieceDef {
  return {
    id,
    label,
    group: 'Plates',
    supercategory: 'plate',
    kind: 'box',
    studsX,
    studsZ,
    height: PLATE_H,
  }
}

export const PIECES: PieceDef[] = [
  brick('brick_2x4', 'Brick 2×4', 2, 4),
  brick('brick_2x3', 'Brick 2×3', 2, 3),
  brick('brick_2x2', 'Brick 2×2', 2, 2),
  brick('brick_1x4', 'Brick 1×4', 1, 4),
  brick('brick_1x2', 'Brick 1×2', 1, 2),
  brick('brick_1x1', 'Brick 1×1', 1, 1),
  plate('plate_2x4', 'Plate 2×4', 2, 4),
  plate('plate_2x3', 'Plate 2×3', 2, 3),
  plate('plate_2x2', 'Plate 2×2', 2, 2),
  plate('plate_1x6', 'Plate 1×6', 1, 6),
  plate('plate_1x4', 'Plate 1×4', 1, 4),
  plate('plate_1x2', 'Plate 1×2', 1, 2),
  plate('plate_1x1', 'Plate 1×1', 1, 1),
  {
    id: 'plate_corner_2x2',
    label: 'Corner plate 2×2',
    group: 'Specialty',
    supercategory: 'plate',
    kind: 'corner',
    studsX: 2,
    studsZ: 2,
    height: PLATE_H,
  },
  {
    id: 'slope_2x2',
    label: 'Slope 2×2',
    group: 'Specialty',
    supercategory: 'slope',
    kind: 'slope',
    studsX: 2,
    studsZ: 2,
    height: BRICK_H,
  },
]

export function getPiece(id: string): PieceDef {
  const piece = PIECES.find((entry) => entry.id === id)
  if (!piece) throw new Error(`Unknown piece ${id}`)
  return piece
}
