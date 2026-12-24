import { Children, Fragment, isValidElement, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Check, ChevronDown } from 'lucide-react'

interface ThemedOptionProps {
  value?: string | number
  disabled?: boolean
  children?: ReactNode
  'data-dot-color'?: string
}

type ThemedSelectChangeEvent = { target: { value: string } }

export interface ThemedSelectOption {
  value: string | number
  label: ReactNode
  disabled?: boolean
  dotColor?: string
}

export interface ThemedSelectProps {
  children?: ReactNode
  options?: ThemedSelectOption[]
  value?: string | number
  defaultValue?: string | number
  onChange?: (event: ThemedSelectChangeEvent) => void
  disabled?: boolean
  id?: string
  name?: string
  required?: boolean
  className?: string
  style?: CSSProperties
  'aria-label'?: string
  'aria-labelledby'?: string
  'aria-describedby'?: string
}

export function ThemedSelect({
  children,
  options: providedOptions = [],
  value,
  defaultValue,
  onChange,
  disabled = false,
  id,
  name,
  required,
  className = '',
  style,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledby,
  'aria-describedby': ariaDescribedby,
}: ThemedSelectProps) {
  const generatedId = useId()
  const triggerId = id ?? `themed-select-${generatedId}`
  const listboxId = `${triggerId}-listbox`
  const rootRef = useRef<HTMLDivElement>(null)
  const controlled = value !== undefined
  const [internalValue, setInternalValue] = useState(String(defaultValue ?? ''))
  const currentValue = String(controlled ? value : internalValue)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)

  const options: Array<{ value: string; label: ReactNode; disabled: boolean; dotColor?: string }> = providedOptions.map((option) => ({
    value: String(option.value),
    label: option.label,
    disabled: Boolean(option.disabled),
    dotColor: option.dotColor,
  }))
  const collectOptions = (nodes: ReactNode) => {
    Children.toArray(nodes).forEach((node) => {
      if (!isValidElement<ThemedOptionProps>(node)) return
      if (node.type === Fragment) {
        collectOptions(node.props.children)
        return
      }
      if (node.type !== 'option') return
      options.push({
        value: String(node.props.value ?? ''),
        label: node.props.children,
        disabled: Boolean(node.props.disabled),
        dotColor: node.props['data-dot-color'],
      })
    })
  }
  collectOptions(children)

  const selectedIndex = options.findIndex((option) => option.value === currentValue)
  const selectedOption = options[selectedIndex]
  const firstEnabledIndex = options.findIndex((option) => !option.disabled)
  const lastEnabledIndex = options.reduce((last, option, index) => option.disabled ? last : index, -1)
  const findEnabledIndex = (start: number, direction: 1 | -1) => {
    let index = start
    while (index >= 0 && index < options.length && options[index]?.disabled) index += direction
    return index >= 0 && index < options.length ? index : -1
  }

  useEffect(() => {
    if (!open) return
    const handleOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false)
    }
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', handleOutsidePointer)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointer)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [open])

  const chooseOption = (option: (typeof options)[number]) => {
    if (option.disabled || disabled) return
    if (!controlled) setInternalValue(option.value)
    onChange?.({ target: { value: option.value } })
    setOpen(false)
  }

  const openMenu = (index = selectedIndex >= 0 ? selectedIndex : firstEnabledIndex) => {
    setActiveIndex(index >= 0 && !options[index]?.disabled ? index : firstEnabledIndex)
    setOpen(true)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!open) openMenu()
      else setActiveIndex((current) => {
        const start = current < 0 ? firstEnabledIndex : current + 1
        return findEnabledIndex(start, 1) >= 0 ? findEnabledIndex(start, 1) : firstEnabledIndex
      })
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) openMenu(selectedIndex >= 0 ? selectedIndex : lastEnabledIndex)
      else setActiveIndex((current) => {
        const start = current < 0 ? options.length - 1 : current - 1
        if (findEnabledIndex(start, -1) >= 0) return findEnabledIndex(start, -1)
        for (let index = options.length - 1; index >= 0; index -= 1) {
          if (!options[index]?.disabled) return index
        }
        return -1
      })
    } else if (event.key === 'Home') {
      event.preventDefault()
      if (!open) setOpen(true)
      setActiveIndex(firstEnabledIndex)
    } else if (event.key === 'End') {
      event.preventDefault()
      if (!open) setOpen(true)
      for (let index = options.length - 1; index >= 0; index -= 1) {
        if (!options[index]?.disabled) {
          setActiveIndex(index)
          break
        }
      }
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (!open) openMenu()
      else if (activeIndex >= 0 && options[activeIndex]) chooseOption(options[activeIndex])
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  const activeOption = open && activeIndex >= 0 ? options[activeIndex] : undefined

  return (
    <div ref={rootRef} className="relative w-full min-w-0">
      {name && <input type="hidden" name={name} value={currentValue} disabled={disabled} />}
      <button
        id={triggerId}
        type="button"
        role="combobox"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledby}
        aria-describedby={ariaDescribedby}
        aria-required={required || undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={activeOption ? `${listboxId}-option-${activeIndex}` : undefined}
        onClick={() => open ? setOpen(false) : openMenu()}
        onKeyDown={handleKeyDown}
        className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-[#e6e0d4] bg-white px-3 py-2 text-left text-sm text-[#09090b] outline-none transition-colors focus-visible:border-[#d9c39b] focus-visible:ring-2 focus-visible:ring-[#d9c39b] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#262626] dark:bg-[#141414] dark:text-[#fafafa] ${className}`}
        style={{ minHeight: style?.minHeight }}
      >
        <span className="min-w-0 truncate">{selectedOption?.label ?? currentValue}</span>
        <ChevronDown
          aria-hidden="true"
          size={16}
          className={`shrink-0 text-[#6b6257] transition-transform duration-200 dark:text-[#b8b2a8] ${open ? 'rotate-180' : ''}`}
        />
      </button>

      <div
        id={listboxId}
        role="listbox"
        aria-label={ariaLabel ? `${ariaLabel} options` : undefined}
        aria-hidden={!open}
        className={`absolute left-0 right-0 top-full z-[60] mt-1 max-h-60 overflow-y-auto rounded-xl border border-[#e6e0d4] bg-white p-1 text-[#09090b] shadow-lg transition duration-150 dark:border-[#262626] dark:bg-[#141414] dark:text-[#fafafa] ${open ? 'scale-100 opacity-100' : 'pointer-events-none -translate-y-1 scale-95 opacity-0'}`}
      >
        {options.map((option, index) => {
          const selected = option.value === currentValue
          const active = index === activeIndex
          return (
            <div
              key={`${option.value}-${index}`}
              id={`${listboxId}-option-${index}`}
              data-value={option.value}
              role="option"
              aria-selected={selected}
              aria-disabled={option.disabled || undefined}
              onMouseEnter={() => !option.disabled && setActiveIndex(index)}
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                chooseOption(option)
              }}
              className={`flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${selected ? 'bg-[#f0e2c8] font-medium text-[#09090b] dark:bg-[#f0e2c8]/15 dark:text-[#f0e2c8]' : active ? 'bg-[#f7f0e4] dark:bg-[#262626]' : 'hover:bg-[#f7f0e4] dark:hover:bg-[#262626]'} ${option.disabled ? 'pointer-events-none opacity-45' : ''}`}
              tabIndex={-1}
            >
              {option.dotColor && <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: option.dotColor }} />}
              <span className="min-w-0 flex-1">{option.label}</span>
              {selected && <Check aria-hidden="true" size={15} className="shrink-0 opacity-75" />}
            </div>
          )
        })}
      </div>
    </div>
  )
}
