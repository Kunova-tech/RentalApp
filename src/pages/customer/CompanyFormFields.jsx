import FormField from '../../components/FormField'
import { useLanguage } from '../../contexts/LanguageContext'
import { COMPANY_FIELDS, COMPANY_REQUIRED_FIELDS, CUSTOMER_FIELD_LIMITS } from '../../utils/customers'

export default function CompanyFormFields({ idPrefix, values, errors, saving, change, blur, firstFieldRef }) {
  const { t } = useLanguage()
  const field = (name, extra = {}) => ({
    id: `${idPrefix}-${name}`,
    name,
    required: COMPANY_REQUIRED_FIELDS.includes(name) && COMPANY_FIELDS.some((key) => values[key].trim()),
    disabled: saving,
    maxLength: CUSTOMER_FIELD_LIMITS[name],
    value: values[name],
    onChange: change(name),
    onBlur: blur(name),
    error: errors[name] ? t(errors[name]) : '',
    ...extra,
  })

  const labelOf = (name) => t(`field.${name}`)

  return (
    <section className="form-section" aria-label={t('addCustomer.section.company')}>
      <div className="form-grid">
        <FormField
          ref={firstFieldRef}
          {...field('company', {
            label: labelOf('company'),
            autoComplete: 'organization',
            placeholder: t('field.company.ph'),
          })}
        />
        <FormField
          {...field('companyNo', {
            label: labelOf('companyNo'),
            placeholder: t('field.companyNo.ph'),
            hint: t('field.companyNo.hint'),
          })}
        />
        <FormField
          {...field('companyLocation', {
            multiline: true,
            autoComplete: 'street-address',
            label: labelOf('companyLocation'),
            placeholder: t('field.companyLocation.ph'),
          })}
        />
        {/* Contact person: grouped so the short labels still make sense */}
        <fieldset className="form-subgroup">
          <legend>{t('field.repGroup')}</legend>
          <div className="form-grid">
            <FormField
              {...field('rep', {
                label: t('field.rep.short'),
                optional: true,
                autoComplete: 'off',
                placeholder: t('field.rep.ph'),
              })}
            />
            <FormField
              {...field('repPhone', {
                label: t('field.repPhone.short'),
                optional: true,
                type: 'tel',
                inputMode: 'tel',
                placeholder: t('field.phone.ph'),
              })}
            />
          </div>
        </fieldset>
      </div>
    </section>
  )
}
