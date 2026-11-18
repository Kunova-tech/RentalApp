import { DetailNote, DetailRow, DetailSection } from '../components/DetailList'
import SidePanel from '../components/SidePanel'
import { BuildingIcon, ContactIcon, PencilIcon, UserIcon } from '../components/icons'
import { useLanguage } from '../js/context'
import { displayNameOf, initials, typeOf } from '../js/customers'
import '../css/CustomerPage.css'

const TYPE_BADGE = { company: 'badge--blue', individual: 'badge--green' }

// "View" for one customer: everything from the Add Customer form, in groups.
// A customer can have customer details, company details, or both; a missing
// group shows a short note instead of empty rows.
// Design only: Edit Customer does nothing yet.
export default function CustomerDetailsPanel({ customer, onClose }) {
  const { t } = useLanguage()
  if (!customer) return null

  const name = displayNameOf(customer)
  const type = typeOf(customer)
  const hasCustomer = Boolean(customer.name)
  const hasCompany = Boolean(customer.company)

  return (
    <SidePanel
      open
      title={name}
      media={
        <span className={`side-panel__media customer-cell__avatar--${type}`} aria-hidden="true">
          {initials(name)}
        </span>
      }
      subtitle={<span className={`badge ${TYPE_BADGE[type]}`}>{t(`customer.type.${type}`)}</span>}
      onRequestClose={onClose}
      footer={
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            {t('form.close')}
          </button>
          <button type="button" className="btn btn--primary">
            <PencilIcon width={18} height={18} />
            {t('customerView.edit')}
          </button>
        </div>
      }
    >
      <DetailSection icon={UserIcon} tone="blue" title={t('addCustomer.section.customer')}>
        {hasCustomer ? (
          <>
            <DetailRow label={t('field.name')} value={customer.name} />
            <DetailRow label={t('field.phone')} value={customer.phone} copy />
            <DetailRow label={t('field.location')} value={customer.location} />
          </>
        ) : (
          <DetailNote>{t('customerView.companyOnly')}</DetailNote>
        )}
      </DetailSection>

      <DetailSection icon={BuildingIcon} tone="teal" title={t('addCustomer.section.company')}>
        {hasCompany ? (
          <>
            <DetailRow label={t('field.company')} value={customer.company} />
            <DetailRow label={t('field.companyNo')} value={customer.companyNo} copy />
            <DetailRow label={t('field.companyLocation')} value={customer.companyLocation} />
          </>
        ) : (
          <DetailNote>{t('customerView.individual')}</DetailNote>
        )}
      </DetailSection>

      {hasCompany && (
        <DetailSection icon={ContactIcon} tone="violet" title={t('field.repGroup')}>
          <DetailRow label={t('field.rep.short')} value={customer.rep} />
          <DetailRow label={t('field.repPhone.short')} value={customer.repPhone} copy copyLabel={t('field.repPhone')} />
        </DetailSection>
      )}
    </SidePanel>
  )
}
