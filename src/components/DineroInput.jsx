import { miles, aNumero } from '../lib/moneda.js';

// Campo de dinero: mientras escribes se ve 1.200.000; por dentro guarda el número.
export default function DineroInput({ value, onChange, disabled, ariaLabel, placeholder }) {
  return (
    <input
      type="text" inputMode="numeric" autoComplete="off"
      aria-label={ariaLabel} placeholder={placeholder} disabled={disabled}
      value={value === '' || value === null || value === undefined ? '' : miles(value)}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '') === '' ? '' : aNumero(e.target.value))}
    />
  );
}
