export interface SelectOption { value: string; label: string; }

export function filterSelectOptions(options: SelectOption[], query: string): SelectOption[] {
  const normalized = query.toLocaleLowerCase('fil-PH');
  return options.filter(option => option.label.toLocaleLowerCase('fil-PH').includes(normalized));
}
