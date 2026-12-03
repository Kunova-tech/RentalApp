import { useLanguage } from '../contexts/LanguageContext'
import { EyeIcon, PencilIcon, TrashIcon } from '../components/icons'
import RowActions from '../components/RowActions'

// The Action column every table ends with: view, edit and (kept apart) delete.
// labelOf: (row) => the row's name, read out with the buttons
// on:      { view, edit, remove } — (row) => …, for the actions that work so far
export default function useActionColumn(labelOf, on = {}, { byStatus = false, readOnly = false } = {}) {
  const { t } = useLanguage()
  return {
    key: 'action',
    label: t('table.action'),
    className: 'action-col',
    render: (row) => (
      <RowActions
        label={labelOf(row)}
        actions={[
          { label: t('row.view'), icon: EyeIcon, onClick: on.view && (() => on.view(row)) },
          { label: t('row.edit'), icon: PencilIcon, onClick: on.edit && (() => on.edit(row)) },
          { label: t('row.delete'), icon: TrashIcon, danger: true, onClick: on.remove && (() => on.remove(row)) },
        ].filter((action, index) => readOnly ? index === 0 : !byStatus || (row.status === 'disable' ? action.danger : !action.danger))}
      />
    ),
  }
}
