// Rooms and row heights use the same units (millimetres in the document view).
export function paginateAgreement({ rows, firstRoom, laterRoom, footerHeight }) {
  const pages = []
  let page = []
  let room = firstRoom
  rows.forEach((height, index) => {
    if (height > room) {
      pages.push(page)
      page = []
      room = laterRoom
    }
    page.push(index)
    room -= height
  })
  if (room < footerHeight) {
    pages.push(page)
    page = []
  }
  pages.push(page)
  return pages
}
