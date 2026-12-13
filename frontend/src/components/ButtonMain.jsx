import React from 'react';
import './styles/ButtonMain.css';

/**
 * The dark, pressable button.
 *   size:    "lg" (64px, screen-level actions) | "md" (48px, secondary rows)
 *   loading: shows the three-bar spinner and blocks clicks
 */
const ButtonMain = ({ text, disable, loading = false, size = "lg", onClick, style, className = "", type = "button", ...otherProps }) => {
  return (
    <button
      type={type}
      className={`ness-btn ness-btn--dark ness-btn--${size} ${className}`}
      disabled={disable || loading}
      aria-busy={loading || undefined}
      onClick={onClick}
      style={style}
      {...otherProps}
    >
      {loading && (
        <span className="ness-btn__bars" aria-hidden="true"><i /><i /><i /></span>
      )}
      <span className="ness-btn__label">{text}</span>
    </button>
  );
};

export default ButtonMain;
