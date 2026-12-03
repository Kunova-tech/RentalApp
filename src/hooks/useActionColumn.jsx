import { useLanguage } from '../contexts/LanguageContext'
import { EyeIcon, PencilIcon, TrashIcon } from '../components/icons'
import RowActions from '../components/RowActions'

// The Action column every table ends with: view, edit and (kept apart) delete.
// labelOf: (row) => the row's name, read out with the buttons
// on:      { view, edit, remove } — (row) => …, for the actions that work so far
export default function useActionColumn(labelOf, on = {}) {
  const { t } = useLanguage()
  return {
    key: 'action',
    label: t('table.action'),
    className: 'action-col',
    render: (row) => {
      const disabled = row.status === 'disable'
      const actions = disabled && on.remove
        ? [{ label: t('row.delete'), icon: TrashIcon, danger: true, onClick: () => on.remove(row) }]
        : [
          on.view && { label: t('row.view'), icon: EyeIcon, onClick: () => on.view(row) },
          !disabled && on.edit && { label: t('row.edit'), icon: PencilIcon, onClick: () => on.edit(row) },
        ].filter(Boolean)
      return actions.length ? <RowActions label={labelOf(row)} actions={actions} /> : null
    },
  }
}
