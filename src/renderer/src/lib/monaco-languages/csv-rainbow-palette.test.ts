import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  CSV_RAINBOW_DARK,
  CSV_RAINBOW_LIGHT,
  CSV_RAINBOW_TEXT_CLASSES,
  csvRainbowTextClass
} from './csv-rainbow-palette'

const mainCss = fs.readFileSync(new URL('../../assets/main.css', import.meta.url), 'utf8')

function block(selector: string): string {
  return new RegExp(`^${selector} {([\\s\\S]*?)\\n}`, 'm').exec(mainCss)?.[1] ?? ''
}

function rainbowTokens(css: string): string[] {
  return [...css.matchAll(/--csv-rainbow-(\d+):\s*(#[0-9a-f]{6});/gi)]
    .sort((a, b) => Number(a[1]) - Number(b[1]))
    .map((match) => match[2]!.toLowerCase())
}

// Why: Monaco's source view and the table view must paint a column the same color.
describe('csv rainbow palette', () => {
  it('mirrors the --csv-rainbow-* tokens in main.css for both themes', () => {
    expect(rainbowTokens(block(':root'))).toEqual([...CSV_RAINBOW_LIGHT])
    expect(rainbowTokens(block('\\.dark'))).toEqual([...CSV_RAINBOW_DARK])
  })

  it('exposes every color to Tailwind so the table utilities generate', () => {
    const themeBlock = block('@theme inline')
    CSV_RAINBOW_TEXT_CLASSES.forEach((_, index) => {
      expect(themeBlock).toContain(
        `--color-csv-rainbow-${index + 1}: var(--csv-rainbow-${index + 1});`
      )
    })
  })

  it('cycles table columns through the palette', () => {
    expect(csvRainbowTextClass(0)).toBe('text-csv-rainbow-1')
    expect(csvRainbowTextClass(9)).toBe('text-csv-rainbow-10')
    expect(csvRainbowTextClass(10)).toBe('text-csv-rainbow-1')
  })
})
