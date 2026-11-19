import { Children, type ReactNode } from 'react';
import { Select, type SelectOption, type SelectProps as BaseSelectProps, type SelectValue } from './Select';

export type { SelectOption, SelectValue };

export type CustomSelectProps = Omit<BaseSelectProps<any>, 'options' | 'onChange'> & {
  children?: ReactNode;
  onChange?: (event: { target: { value: string } }) => void;
};

export function CustomSelect({ children, value, onChange, ...props }: CustomSelectProps) {
  const options = Children.toArray(children)
    .map((child: any) => ({
      value: String(child?.props?.value ?? ''),
      label: child?.props?.children ?? '',
      disabled: Boolean(child?.props?.disabled),
    }))
    .filter((item) => item.value !== '');

  return (
    <Select
      {...props}
      value={value}
      options={options}
      onChange={(next) => onChange?.({ target: { value: String(next) } })}
    />
  );
}
