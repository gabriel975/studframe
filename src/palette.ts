export interface PaletteColor {
  id: string
  name: string
  hex: string
  enabled: boolean
}

/**
 * Colors sampled from the user's reference photo of real bricks, plus the
 * lavender from their earlier video. The orange separator tool is not a color.
 */
export const DEFAULT_PALETTE: PaletteColor[] = [
  { id: 'white', name: 'White', hex: '#F2F3F2', enabled: true },
  { id: 'black', name: 'Black', hex: '#1B1B1D', enabled: true },
  { id: 'dark-gray', name: 'Dark Gray', hex: '#5A5E63', enabled: true },
  { id: 'light-gray', name: 'Light Gray', hex: '#A6ACB2', enabled: true },
  { id: 'yellow', name: 'Bright Yellow', hex: '#F4C430', enabled: true },
  { id: 'tan', name: 'Tan / Sand', hex: '#D9C08B', enabled: true },
  { id: 'orange', name: 'Orange', hex: '#E86A17', enabled: true },
  { id: 'red', name: 'Brick Red', hex: '#B84A39', enabled: true },
  { id: 'brown', name: 'Dark Brown', hex: '#4A2E20', enabled: true },
  { id: 'dark-green', name: 'Dark Green', hex: '#236B43', enabled: true },
  { id: 'lime', name: 'Lime / Light Green', hex: '#7EB54E', enabled: true },
  { id: 'dark-blue', name: 'Dark Blue', hex: '#224B8F', enabled: true },
  { id: 'powder-blue', name: 'Light / Powder Blue', hex: '#8BA7C9', enabled: true },
  { id: 'lavender', name: 'Light Purple / Lavender', hex: '#B695D8', enabled: true },
]

export function clonePalette(colors: PaletteColor[] = DEFAULT_PALETTE): PaletteColor[] {
  return colors.map((color) => ({ ...color }))
}

export function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value)
}

export function normalizeHex(value: string): string | null {
  const trimmed = value.trim()
  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`
  return isHexColor(withHash) ? withHash.toUpperCase() : null
}
