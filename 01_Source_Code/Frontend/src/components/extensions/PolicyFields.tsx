import { useId } from 'react'
import type { AnswersJson, EffectivePolicy } from './types'

interface Props {
  policy: Pick<EffectivePolicy, 'field_definitions' | 'invalid_fields' | 'missing_fields'>
  answers_json: AnswersJson
  onChange: (answers_json: AnswersJson) => void
}

export function PolicyFields({ policy, answers_json, onChange }: Props) {
  const prefix = useId()
  function update(key: string, value?: string | number | boolean) {
    const next = { ...answers_json }
    if (value === undefined) delete next[key]
    else Object.defineProperty(next, key, { value, enumerable: true, configurable: true, writable: true })
    onChange(next)
  }
  return (
    <fieldset className="grid gap-3">
      <legend className="font-semibold">Case information</legend>
      {policy.field_definitions.map(field => {
        const id = prefix + field.key
        const value = Object.hasOwn(answers_json, field.key) ? answers_json[field.key] : undefined
        const message = policy.invalid_fields.includes(field.key) ? 'Check this answer.'
          : policy.missing_fields.includes(field.key) ? 'An answer is needed.' : ''
        const props = {
          id, required: field.required, 'aria-invalid': Boolean(message),
          'aria-describedby': message ? id + '-hint' : undefined,
          className: 'rounded-lg border border-[var(--color-hairline)] bg-[var(--color-surface)] px-3 py-2 text-[var(--color-ink)]',
        }
        return <div key={field.key} className="grid gap-1">
          <label htmlFor={id}>{field.label}</label>
          {field.type === 'select' || field.type === 'boolean' ? (
            <select {...props} value={String(value ?? '')} onChange={event => {
              const raw = event.target.value
              update(field.key, raw === '' ? undefined : field.type === 'boolean' ? raw === 'true' : raw)
            }}>
              <option value="">Choose an answer</option>
              {field.type === 'boolean' ? <><option value="true">Yes</option><option value="false">No</option></>
                : field.options?.map(option => <option key={option}>{option}</option>)}
            </select>
          ) : <input {...props} type={field.type} value={String(value ?? '')} onChange={event => {
            const input = event.currentTarget
            update(field.key, input.value === '' ? undefined : field.type === 'number' ? input.valueAsNumber : input.value)
          }} />}
          {message && <small id={id + '-hint'}>{message}</small>}
        </div>
      })}
    </fieldset>
  )
}
