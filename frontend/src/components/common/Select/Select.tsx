import React, { useState, useRef, useEffect } from 'react';
import useClickOutside from 'lib/hooks/useClickOutside';
import DropdownArrowIcon from 'components/common/Icons/DropdownArrowIcon';

import * as S from './Select.styled';

export interface SelectProps<T> {
  options?: SelectOption<T>[];
  id?: string;
  'aria-labelledby'?: string;
  name?: string;
  selectSize?: 'M' | 'L';
  minWidth?: string;
  value?: T;
  defaultValue?: T;
  placeholder?: string;
  disabled?: boolean;
  onChange?: (option: T) => void;
  isThemeMode?: boolean;
  formatSelectedOption?: (option: SelectOption<T>) => string;
}

export interface SelectOption<T> {
  label: string | number | React.ReactElement;
  value: T;
  disabled?: boolean;
}

// Use the generic type T for forwardRef
const Select = <T extends object>(
  {
    options = [],
    value,
    defaultValue,
    selectSize = 'L',
    placeholder = '',
    disabled = false,
    onChange,
    isThemeMode,
    formatSelectedOption,
    ...props
  }: SelectProps<T>,
  ref?: React.Ref<HTMLUListElement>
) => {
  const [selectedOption, setSelectedOption] = useState(value);
  const [showOptions, setShowOptions] = useState(false);
  const selectContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelectedOption(value);
  }, [value]);

  const showOptionsHandler = () => {
    if (!disabled) setShowOptions(!showOptions);
  };

  const onSelectKeyDown = (event: React.KeyboardEvent<HTMLUListElement>) => {
    if (disabled) return;
    if (event.key === 'Escape') {
      setShowOptions(false);
      event.currentTarget.focus();
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!showOptions) {
        setShowOptions(true);
        requestAnimationFrame(() => {
          const enabledOptions =
            selectContainerRef.current?.querySelectorAll<HTMLElement>(
              '[role="option"][tabindex="0"]'
            );
          (event.key === 'ArrowUp'
            ? enabledOptions?.[enabledOptions.length - 1]
            : enabledOptions?.[0]
          )?.focus();
        });
        return;
      }
      const optionsInMenu = Array.from(
        event.currentTarget.querySelectorAll<HTMLElement>(
          '[role="option"][tabindex="0"]'
        )
      ).filter((option) => option.tabIndex === 0);
      const current = optionsInMenu.indexOf(
        document.activeElement as HTMLElement
      );
      let next = event.key === 'ArrowDown' ? current + 1 : current - 1;
      if (current === -1) {
        next = event.key === 'ArrowDown' ? 0 : optionsInMenu.length - 1;
      }
      optionsInMenu[
        (next + optionsInMenu.length) % optionsInMenu.length
      ]?.focus();
    } else if (event.key === 'Enter' || event.key === ' ') {
      if (event.target === event.currentTarget) {
        event.preventDefault();
        setShowOptions(!showOptions);
      }
    }
  };

  const clickOutsideHandler = () => setShowOptions(false);
  useClickOutside(selectContainerRef, clickOutsideHandler);

  const updateSelectedOption = (option: SelectOption<T>) => {
    if (!option.disabled) {
      setSelectedOption(option.value);

      if (onChange) {
        onChange(option.value);
      }

      setShowOptions(false);
    }
  };

  const displayedOption = options.find(
    (option) => option.value === (defaultValue || selectedOption)
  );

  // eslint-disable-next-line no-nested-ternary
  const displayedOptionLabel = displayedOption
    ? formatSelectedOption
      ? formatSelectedOption(displayedOption)
      : displayedOption.label
    : placeholder;

  return (
    <div ref={selectContainerRef}>
      <S.Select
        role="listbox"
        selectSize={selectSize}
        disabled={disabled}
        onClick={showOptionsHandler}
        onKeyDown={onSelectKeyDown}
        isThemeMode={isThemeMode}
        ref={ref}
        tabIndex={0}
        {...props}
      >
        <S.SelectedOptionWrapper>
          <S.SelectedOption
            role="option"
            tabIndex={-1}
            isThemeMode={isThemeMode}
          >
            {displayedOptionLabel}
          </S.SelectedOption>
        </S.SelectedOptionWrapper>
        {showOptions && (
          <S.OptionList>
            {options?.map((option) => (
              <S.Option
                value={option.value.toString()}
                key={option.value.toString()}
                disabled={option.disabled}
                aria-disabled={option.disabled}
                onClick={() => updateSelectedOption(option)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    event.stopPropagation();
                    selectContainerRef.current
                      ?.querySelector<HTMLElement>('[role="listbox"]')
                      ?.focus();
                    updateSelectedOption(option);
                  }
                }}
                tabIndex={option.disabled ? -1 : 0}
                role="option"
              >
                {option.label}
              </S.Option>
            ))}
          </S.OptionList>
        )}
        <DropdownArrowIcon isOpen={showOptions} />
      </S.Select>
    </div>
  );
};

Select.displayName = 'Select';

export default React.forwardRef(Select) as <T>(
  props: SelectProps<T> & React.RefAttributes<HTMLUListElement>
) => React.ReactElement;
