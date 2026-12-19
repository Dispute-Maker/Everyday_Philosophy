import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";

type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type">;

export function PasswordInput({
  className = "",
  disabled,
  ...rest
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="ep-password-field">
      <input
        {...rest}
        type={visible ? "text" : "password"}
        className={`${className} ep-password-field__input`.trim()}
        disabled={disabled}
      />
      <button
        type="button"
        className="ep-password-toggle"
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        title={visible ? "Hide password" : "Show password"}
        disabled={disabled}
        onClick={() => setVisible((prev) => !prev)}
      >
        {visible ? (
          <EyeOff size={17} strokeWidth={1.85} aria-hidden="true" />
        ) : (
          <Eye size={17} strokeWidth={1.85} aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
