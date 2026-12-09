const form = document.querySelector('form')
const customer = document.querySelector('#customer')
const device = document.querySelector('#device')
const generate = document.querySelector('#generate')
const importKey = document.querySelector('#import')
const keySetup = document.querySelector('#key-setup')
const result = document.querySelector('#result')

function updateKeyStatus(ready) {
  keySetup.hidden = ready
  generate.disabled = !ready
}

function showResult(message, kind = 'error') {
  result.dataset.kind = kind
  result.textContent = message
}

window.licenseManager.keyStatus().then(updateKeyStatus).catch((error) => {
  updateKeyStatus(false)
  showResult(error.message)
})

importKey.addEventListener('click', async () => {
  importKey.disabled = true
  showResult('')
  let ready = false
  try {
    const response = await window.licenseManager.importKey()
    ready = Boolean(response.ready)
    showResult(response.error || '')
  } catch (error) {
    showResult(error.message)
  } finally {
    importKey.disabled = false
    updateKeyStatus(ready)
    if (ready) customer.focus()
  }
})

form.addEventListener('submit', async (event) => {
  event.preventDefault()
  generate.disabled = true
  showResult('')
  try {
    const response = await window.licenseManager.issue(customer.value.trim(), device.value.trim().toUpperCase())
    if (response.error) showResult(response.error)
    else if (response.saved) showResult(`License saved to ${response.saved}`, 'success')
  } catch (error) {
    showResult(error.message)
  } finally {
    generate.disabled = false
  }
})
