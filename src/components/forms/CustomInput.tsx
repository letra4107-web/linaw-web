import { useId, type InputHTMLAttributes, type ReactNode } from 'react';
import './form-controls.css';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> & {
  label?: string;
  hint?: string;
  error?: string;
  icon?: ReactNode;
  wrapperClassName?: string;
};

export function CustomInput({ label, hint, error, icon, wrapperClassName = '', className = '', id, required, disabled, readOnly, ...inputProps }: Props) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [inputProps['aria-describedby'], hintId, errorId].filter(Boolean).join(' ') || undefined;
  const control = <span className="ll-input-control" data-invalid={Boolean(error) || undefined} data-disabled={Boolean(disabled) || undefined} data-readonly={Boolean(readOnly) || undefined}>
    {icon && <span className="ll-input-icon" aria-hidden="true">{icon}</span>}
    <input {...inputProps} id={inputId} required={required} disabled={disabled} readOnly={readOnly} aria-invalid={error ? true : inputProps['aria-invalid']} aria-describedby={describedBy} className={`ll-input ${className}`} />
  </span>;
  return <div className={`ll-input-field ${wrapperClassName}`.trim()}>
    {label ? <label htmlFor={inputId} className="ll-input-label">{label}{required && <span aria-hidden="true"> *</span>}</label> : null}
    {control}
    {hint && <small id={hintId} className="ll-input-hint">{hint}</small>}
    {error && <small id={errorId} className="ll-input-error" role="alert">{error}</small>}
  </div>;
}
