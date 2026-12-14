import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { rentalPeriodCalendar } from '../../src/utils/rentalPeriod.js'

test('measurement and paged agreements render without editing handlers or duplicate field IDs', async () => {
  const vite = await createServer({ root: fileURLToPath(new URL('../../', import.meta.url)), server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  try {
    const { default: AgreementPaper } = await vite.ssrLoadModule('/src/pages/agreement/AgreementPaper.jsx')
    const { LanguageContext } = await vite.ssrLoadModule('/src/contexts/LanguageContext.js')
    const { AuthContext } = await vite.ssrLoadModule('/src/contexts/AuthContext.js')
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
    assert.match(render({ customizing: true }), /aria-label="agreement.ownerSignatureHeading"[^>]*value="For Sample Company"/)
    assert.match(render({
      printLayout: true, header: { ...props.header, ownerSignatureHeading: 'Authorized Owner Signature' },
    }), /class="agr-sign__who">Authorized Owner Signature<\/p>/)
    const paged = render({ printPlan: [[0], []] })
    assert.equal((paged.match(/class="agr-sheet"/g) || []).length, 2)
    const ids = [...paged.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1])
    assert.equal(new Set(ids).size, ids.length)

    const equipmentControls = {
      readOnly: false, printPlan: [[0], []], showEmptyEquipmentRow: true,
      processControls: { equipment: 'Draft equipment picker' }, onAddEquipment() {},
      addEquipmentDisabled: true,
      addEquipmentHint: 'No more in-stock machines or eligible Processes for this rental.',
    }
    const editingPages = render(equipmentControls)
    const printedPages = render({ ...equipmentControls, readOnly: true, printLayout: true })
    for (const markup of [editingPages, printedPages]) {
      assert.equal((markup.match(/class="agr-sheet"/g) || []).length, 2)
    }
    assert.match(editingPages, /Draft equipment picker/)
    assert.match(editingPages, /agreement\.addEquipment/)
    assert.match(editingPages, /class="agr-add-equipment-hint" role="status">No more in-stock machines or eligible Processes for this rental\./)
    assert.doesNotMatch(printedPages, /Draft equipment picker|agreement\.addEquipment|No more in-stock machines/)

    const { start, end } = rentalPeriodCalendar({
      rentalDate: '2026-12-02', endDate: '2027-01-01', onChange() {}, t: (key) => key,
    })
    const hirePeriod = render({
      readOnly: false,
      template: [...props.template, { id: 'delivery', title: 'Delivery & Period', place: 'card', fields: [
        { id: 'hireFrom', label: 'Hire From', type: 'date' },
        { id: 'hireTo', label: 'Hire To', type: 'date' },
      ] }],
      values: { ...props.values, hireFrom: '2026-12-02', hireTo: '2027-01-01' },
      hireDates: { hireFrom: start, hireTo: end },
    })
    assert.match(hirePeriod, /<input[^>]*min="1000-01-01"[^>]*aria-label="Hire From"[^>]*value="02\/12\/2026"/)
    assert.match(hirePeriod, /<input[^>]*min="2026-12-02"[^>]*aria-label="Hire To"[^>]*value="01\/01\/2027"/)

    const priced = {
      values: { ...props.values, hireFrom: '2026-11-01', hireTo: '2026-11-29', mobDemob: '20' },
      items: [{ ...props.items[0], rate: '800' }, { ...props.items[0], id: 'another-item', rate: '800' }],
    }
    const prorated = render({ ...priced, prorate: true })
    assert.equal((prorated.match(/agr-items__amount">773\.33<\/td>/g) || []).length, 2)
    assert.match(prorated, /agr-sum__value">1,546\.66</)
    assert.match(prorated, />1,566\.66</)
    assert.match(render(priced), /agr-items__amount">800\.00<\/td>/)

    const { default: AgreementPage } = await vite.ssrLoadModule('/src/pages/agreement/AgreementPage.jsx')
    const agreementPage = createElement(AuthContext.Provider, { value: { user: { role: 'super_admin' } } }, createElement(AgreementPage))
    const returnDraft = {
      id: 'return-draft', ...priced,
      values: { ...priced.values, hireFrom: '', hireTo: '' },
      items: priced.items.map((item) => ({ ...item, rentalAmount: 773.33 })),
      machines: props.machines,
    }
    const returnAgreement = renderToStaticMarkup(createElement(LanguageContext.Provider,
      { value: { t: (key) => key } }, createElement(MemoryRouter, {
        initialEntries: [{ pathname: '/agreement', state: { agreementKind: 'return', processAgreementDrafts: [returnDraft] } }],
      }, agreementPage)))
    assert.equal((returnAgreement.match(/agr-items__amount">773\.33<\/td>/g) || []).length, 2)
    assert.match(returnAgreement, />1,566\.66</)
    const recalculatedReturn = render({ ...priced, kind: 'return', prorate: true,
      items: priced.items.map((item) => ({ ...item, rentalAmount: 25 })) })
    assert.equal((recalculatedReturn.match(/agr-items__amount">773\.33<\/td>/g) || []).length, 2)
    assert.match(recalculatedReturn, />1,566\.66</)
    assert.match(returnAgreement, />agreement\.back</)
    const returnTemplate = renderToStaticMarkup(createElement(LanguageContext.Provider,
      { value: { t: (key) => key } }, createElement(MemoryRouter, {
        initialEntries: [{ pathname: '/agreement', state: { agreementKind: 'return' } }],
      }, agreementPage)))
    assert.match(returnTemplate, /id="agr-panel-return"[\s\S]*aria-label="agreement.addReturnedMachine"/)
    assert.match(returnTemplate, /<aside class="agr-return-source"[^>]*>[\s\S]*id="agr-return-source"/)
    assert.match(returnTemplate, /aria-expanded="true" aria-controls="agr-return-source-content"/)
    assert.match(returnTemplate, /role="tab"[^>]*id="agr-tab-rental-rental"|id="agr-tab-rental-rental"[^>]*role="tab"/)
    assert.match(returnTemplate, /role="tab"[^>]*id="agr-tab-return-return"|id="agr-tab-return-return"[^>]*role="tab"/)
    assert.doesNotMatch(returnTemplate, />agreement\.back</)
    for (const label of ['agreement.addMachine', 'agreement.addReturnedMachine']) {
      assert.match(returnTemplate, new RegExp(`aria-label="${label}" data-focus="add-equipment"[^>]*disabled=""[^>]*><span class="dropdown__value">agreement.addMachineShort</span>`))
    }

    const processControls = {
      company: (id) => createElement('button', { id }, 'Select company'),
      equipment: createElement('button', null, 'Add In Stock machine'),
      machinePicker: (item) => createElement('button', null, `Change ${item.unit}`),
      removeMachine() {},
      removeEmptyEquipment() {},
    }
    const editable = render({
      readOnly: false,
      printPlan: [[0], []],
      items: [{ ...props.items[0], machineId: 'sample' }],
      processControls,
      onAddEquipment() {},
    })
    const [, equipmentSheet, footerSheet] = editable.split('class="agr-sheet"')
    assert.match(equipmentSheet, /<\/table><div class="agr-equipment-controls"><button[^>]*agr-add-equipment/)
    assert.doesNotMatch(footerSheet, /agr-add-equipment/)
    assert.doesNotMatch(render({ readOnly: false, printLayout: true, printPlan: [[0], []], onAddEquipment() {} }), /agr-add-equipment/)
    assert.match(editable, /<label[^>]*for="agr-rental-customer">Name<\/label><button id="agr-rental-customer">Select company/)
    assert.match(editable, /<th>Equipment<\/th>/)
    assert.doesNotMatch(editable, /Add In Stock machine/)
    assert.match(editable, /agr-unit--removable[^>]*>.*?agr-remove-machine/)
    assert.match(editable, /class="agr-equipment-row-picker"><button>Change SAMPLE-001<\/button>/)
    assert.doesNotMatch(paged, /Select company|Add In Stock machine|agr-equipment-row-picker/)

    const unpriced = render({
      readOnly: false,
      items: [{ ...props.items[0], machineId: 'sample', rate: '', per: 'week' }],
      processControls,
    }).match(/<tbody>(.*?)<\/tbody>/)[1]
    assert.match(unpriced, /<input[^>]*aria-label="agreement.rateLabel"[^>]*value=""/)
    assert.doesNotMatch(unpriced, /placeholder="0\.00"/)
    assert.match(unpriced, /<option value="week" selected="">\/ week<\/option>/)
    assert.match(unpriced, /<option value="rental">\/ rental<\/option>/)
    assert.match(unpriced, /<td class="agr-num agr-items__amount"><\/td>/)

    // Removing a row updates the items before the layout effect can remeasure the pages.
    const empty = render({ readOnly: false, printPlan: [[0]], items: [], machines: [], processControls })
    assert.match(empty, /<tbody><\/tbody>/)
    assert.doesNotMatch(empty, /SAMPLE-001|agr-remove-machine/)

    const preview = render({ readOnly: false, printPlan: [[]], items: [], machines: [], processControls, showEmptyEquipmentRow: true })
    const previewRow = preview.match(/<tbody>(.*?)<\/tbody>/)[1]
    assert.match(previewRow, /<div class="agr-equipment-empty-picker"><button>Add In Stock machine<\/button><\/div>/)
    assert.match(previewRow, /class="[^"]*agr-remove-machine" aria-label="agreement.removeEmptyEquipment"/)
    for (const label of ['Model', 'Unit No.', 'Serial No.']) {
      assert.ok(previewRow.includes(`<span>${label}</span><span>: </span><span></span>`))
    }
    assert.equal((previewRow.match(/<td\b/g) || []).length, 6)
    assert.equal((previewRow.match(/<input[^>]*disabled=""[^>]*value=""/g) || []).length, 2)
    assert.match(previewRow, /<select[^>]*disabled=""><option value="" selected=""><\/option><\/select>/)
    assert.match(previewRow, /<td class="agr-num agr-items__amount"><\/td>/)
    assert.equal((preview.match(/Add In Stock machine/g) || []).length, 1)
    assert.match(preview, /class="agr-sum__value">0\.00</)
    assert.doesNotMatch(preview, /SAMPLE-001|800\.00/)

    const selected = render({
      items: [{ ...props.items[0], unit: 'UNIT-001' }],
      machines: [{ ...props.machines[0], unitNo: 'UNIT-001' }],
    })
    assert.match(selected, /UNIT-001/)
    assert.doesNotMatch(selected, /agr-equipment-empty-picker/)

    const addingEquipment = render({ readOnly: false, printPlan: [[0]], processControls, showEmptyEquipmentRow: true })
    assert.equal((addingEquipment.match(/Add In Stock machine/g) || []).length, 1)
    assert.equal((addingEquipment.match(/class="agr-sheet"/g) || []).length, 1)
    assert.match(addingEquipment, /<\/tr><tr class="agr-equipment-picker-row"><td class="agr-items__no"><\/td><td><div class="agr-unit agr-unit--removable">/)

    const remaining = render({ printPlan: [[0], [1]] })
    assert.equal((remaining.match(/<tbody><tr>/g) || []).length, 1)

    const added = render({ printPlan: [[]] })
    assert.match(added, /<tbody><tr>/)
  } finally {
    await vite.close()
  }
})
