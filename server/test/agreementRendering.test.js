import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'

test('measurement and paged agreements render without editing handlers or duplicate field IDs', async () => {
  const vite = await createServer({ root: fileURLToPath(new URL('../../', import.meta.url)), server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  try {
    const { default: AgreementPaper } = await vite.ssrLoadModule('/src/pages/agreement/AgreementPaper.jsx')
    const { LanguageContext } = await vite.ssrLoadModule('/src/contexts/LanguageContext.js')
    const props = {
      readOnly: true,
      header: { name: 'Sample Company', title: 'RENTAL AGREEMENT', terms: 'Sample terms' },
      template: [
        { id: 'document', place: 'doc', fields: [{ id: 'no', label: 'Agreement No.', type: 'text' }] },
        { id: 'hirer', title: 'Hirer', place: 'card', fields: [{ id: 'customer', label: 'Name', type: 'text' }] },
      ],
      values: { no: '00001', customer: 'Customer' },
      machines: [{ id: 'sample', unitNo: 'SAMPLE-001', brand: 'Sample', model: 'Model', type: 'genset' }],
      items: [{ id: 'sample-item', unit: 'SAMPLE-001', rate: '100', per: 'month', qty: '1' }],
    }
    const render = (extra) => renderToStaticMarkup(createElement(LanguageContext.Provider,
      { value: { t: (key) => key } }, createElement(AgreementPaper, { ...props, ...extra })))

    assert.match(render({ printPlan: 'measure', printLayout: true }), /SAMPLE-001/)
    const paged = render({ printPlan: [[0], []] })
    assert.equal((paged.match(/class="agr-sheet"/g) || []).length, 2)
    const ids = [...paged.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1])
    assert.equal(new Set(ids).size, ids.length)

    const processControls = {
      company: createElement('button', null, 'Select company'),
      equipment: createElement('button', null, 'Add In Stock machine'),
      removeMachine() {},
    }
    const editable = render({
      readOnly: false,
      printPlan: [[0], []],
      items: [{ ...props.items[0], machineId: 'sample' }],
      processControls,
    })
    assert.match(editable, /<h3[^>]*>Hirer<\/h3><button>Select company/)
    assert.equal((editable.match(/Add In Stock machine/g) || []).length, 1)
    assert.match(editable, /<th class="agr-equipment-heading">Equipment<div class="agr-equipment-picker">/)
    assert.match(editable, /agr-unit--removable[^>]*>.*?agr-remove-machine/)
    assert.doesNotMatch(paged, /Select company|Add In Stock machine/)

    // Removing a row updates the items before the layout effect can remeasure the pages.
    const empty = render({ readOnly: false, printPlan: [[0]], items: [], machines: [], processControls })
    assert.match(empty, /Add In Stock machine/)
    assert.match(empty, /<tbody><\/tbody>/)
    assert.doesNotMatch(empty, /SAMPLE-001|agr-remove-machine/)

    const remaining = render({ printPlan: [[0], [1]] })
    assert.equal((remaining.match(/<tbody><tr>/g) || []).length, 1)

    const added = render({ printPlan: [[]] })
    assert.match(added, /<tbody><tr>/)
  } finally {
    await vite.close()
  }
})
