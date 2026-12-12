import { useTranslation } from 'react-i18next'

import { RibbonField } from '../Ribbon'
import { ACCENTS, INPUT_CLASS, type Accent } from './styles'

export interface FieldSpec<F extends string> {
  id: F
  // How much the arrows of the field add or take away.
  step: string
}

interface FieldInputsProps<F extends string> {
  // The tool's texts: the label of field `id` is `${tool}.fields.${id}`.
  tool: string
  fields: FieldSpec<F>[]
  values: Record<F, string>
  onChange: (id: F, value: string) => void
}

// Number fields. What is typed is kept as text, and read when the analysis runs.
export function FieldInputs<F extends string>({
  tool,
  fields,
  values,
  onChange,
}: FieldInputsProps<F>) {
  const { t } = useTranslation()
  return (
    <>
      {fields.map((field) => (
        <RibbonField key={field.id} label={t(`${tool}.fields.${field.id as string}`)}>
          <input
            type="number"
            dir="ltr"
            step={field.step}
            inputMode="decimal"
            value={values[field.id]}
            onChange={(event) => onChange(field.id, event.target.value)}
            className={`${INPUT_CLASS} w-24`}
          />
        </RibbonField>
      ))}
    </>
  )
}

interface ChoiceButtonsProps<T extends string> {
  accent: Accent
  label: string
  options: readonly T[]
  value: T
  text: (option: T) => string
  onChange: (option: T) => void
}

// One choice out of a few, as buttons that stay pressed.
export function ChoiceButtons<T extends string>({
  accent,
  label,
  options,
  value,
  text,
  onChange,
}: ChoiceButtonsProps<T>) {
  return (
    <div className="flex flex-col gap-1 text-xs">
      <span>{label}</span>
      <div role="group" aria-label={label} className="flex flex-wrap gap-1">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            onClick={() => onChange(option)}
            className={ACCENTS[accent].choice}
          >
            {text(option)}
          </button>
        ))}
      </div>
    </div>
  )
}
