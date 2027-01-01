import { expect, type Page } from '@playwright/test'

/**
 * iPhones zoom in when someone taps a text field smaller than 16px, and stay zoomed in. Swiping is off on a zoomed
 * page, so every text field has to be at least that big. Whatever is typed must also fit in its field.
 */
export async function expectPhoneSizedFields(page: Page, count: number) {
  const fields = page.locator('input:not([type="checkbox"], [type="radio"], [type="file"]):visible, textarea:visible')
  await expect(fields).toHaveCount(count)
  const problems = await fields.evaluateAll(elements => (elements as HTMLInputElement[]).flatMap(field => {
    const name = field.getAttribute('aria-label') ?? field.closest('label')?.textContent ?? field.id
    const size = parseFloat(getComputedStyle(field).fontSize)
    return [
      ...size < 16 ? [`${name}: ${size}px`] : [],
      ...field.value && field.scrollWidth > field.clientWidth + 1 ? [`${name}: "${field.value}" is cut off`] : [],
    ]
  }))
  expect(problems).toEqual([])
}
