import test from 'node:test'
import assert from 'node:assert/strict'
import { paginateAgreement } from '../../src/utils/agreementPagination.js'

test('keeps rows and footer on a page when they fit exactly', () => {
  assert.deepEqual(paginateAgreement({ rows: [20, 30], firstRoom: 80, laterRoom: 100, footerHeight: 30 }), [[0, 1]])
})

test('continues equipment on later pages without losing order', () => {
  const pages = paginateAgreement({ rows: [40, 40, 40, 40, 40], firstRoom: 60, laterRoom: 110, footerHeight: 20 })
  assert.deepEqual(pages, [[0], [1, 2], [3, 4]])
  assert.deepEqual(pages.flat(), [0, 1, 2, 3, 4])
})

test('moves the footer to a separate page when remaining space is insufficient', () => {
  assert.deepEqual(paginateAgreement({ rows: [45, 45], firstRoom: 100, laterRoom: 120, footerHeight: 30 }), [[0, 1], []])
})

test('preserves the first-page customer section when equipment must start on page two', () => {
  assert.deepEqual(paginateAgreement({ rows: [70], firstRoom: 40, laterRoom: 120, footerHeight: 30 }), [[], [0]])
})
