// French messages for native form validation. Browsers show their own
// language otherwise (e.g. "Please fill out this field" on an en-US browser
// even though the site is French).

type FieldState = {
  validity: Pick<ValidityState, 'valueMissing' | 'typeMismatch' | 'tooShort' | 'patternMismatch'>
  type: string
  minLength?: number
}
type ValidatedField = FieldState & { setCustomValidity: (message: string) => void }

export function frenchValidationMessage(el: FieldState): string {
  const v = el.validity
  if (v.valueMissing) return 'Ce champ est obligatoire.'
  if (v.typeMismatch && el.type === 'email') return 'Saisis une adresse email valide (ex. nom@domaine.fr).'
  if (v.typeMismatch && el.type === 'url') return 'Saisis une adresse web valide (ex. https://...).'
  if (v.tooShort) return `Saisis au moins ${el.minLength ?? 1} caractères.`
  if (v.patternMismatch || v.typeMismatch) return 'Le format saisi n’est pas valide.'
  return ''
}

type FieldEvent = { currentTarget: ValidatedField }

/** Spread on <input>/<textarea>/<select>: `{...frValidation}`. */
export const frValidation = {
  onInvalid: (e: FieldEvent) => {
    e.currentTarget.setCustomValidity('')
    e.currentTarget.setCustomValidity(frenchValidationMessage(e.currentTarget))
  },
  onInput: (e: FieldEvent) => e.currentTarget.setCustomValidity(''),
}
